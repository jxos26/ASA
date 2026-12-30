// The tournament rules in one place: what has to be true before draws, when a knockout can be made, and the stage
// a tournament is in. Screens use these to lock or show buttons; the server actions use them too, and the database
// checks again (asa._draw_lock, asa.advance_to_knockout).
import { moment } from "@/lib/format";
import type { Category, Match, Tournament } from "@/lib/types";

export type Counts = { approved: number; pending: number; waitlisted: number };
export type Check = { ok: boolean; text: string };

const passed = (ts: string | null, now: number) => !ts || Date.parse(ts) <= now;

/** The conditions for making draws, each met or not (shown as a checklist). */
export function drawChecks(t: Pick<Tournament, "status" | "reg_closes_at" | "petition_closes_at">, cats: { c: Category; n: Counts }[], now = Date.now()): Check[] {
  const regOpen = t.status === "registration_open";          // the stage decides: organizers may close before the deadline
  const pending = cats.reduce((s, x) => s + x.n.pending, 0);
  const short = cats.filter((x) => x.c.draw_status === "none" && x.n.approved > 0 && x.c.min_entries != null && x.n.approved < x.c.min_entries).length;
  return [
    { ok: !regOpen, text: regOpen && t.reg_closes_at ? `Registration is closed (closes ${moment(t.reg_closes_at)})` : "Registration is closed" },
    { ok: passed(t.petition_closes_at, now), text: passed(t.petition_closes_at, now) ? "Petitions are closed" : `Petitions are closed (close ${moment(t.petition_closes_at)})` },
    { ok: pending === 0, text: pending ? `Every entry is decided (${pending} still to decide)` : "Every entry is decided" },
    { ok: short === 0, text: short ? `Each category meets its minimum (${short} ${short === 1 ? "is" : "are"} short: lower the minimum if the committee allows)` : "Each category meets its minimum" },
  ];
}

/** Why this one category cannot be drawn now, or null when it can. Same rules as the database trigger. */
export function drawBlock(t: Pick<Tournament, "status" | "reg_closes_at" | "petition_closes_at">, c: Category, n: Counts, now = Date.now()): string | null {
  if (c.draw_status !== "none") return "There is already a draw.";
  if (t.status === "registration_open") return "Registration is still open. Close it (Settings, Stage) before making draws.";
  if (!passed(t.petition_closes_at, now)) return `Petitions close ${moment(t.petition_closes_at)}. Make draws after that.`;
  if (n.pending) return `Decide the ${n.pending} pending ${n.pending === 1 ? "entry" : "entries"} first.`;
  if (n.approved < 2) return "A draw needs at least 2 approved entries.";
  if (c.min_entries != null && n.approved < c.min_entries) return `${n.approved} of ${c.min_entries} entries needed. Lower the minimum in the settings if the committee allows.`;
  return null;
}

/** A group stage is complete: every group match has a result (the knockout can be made). */
export const groupsDone = (ms: Pick<Match, "kind" | "status">[]) => {
  const g = ms.filter((m) => m.kind === "group");
  return g.length > 0 && g.every((m) => m.status === "finished" || m.status === "cancelled");
};

export type Step = { label: string; state: "done" | "now" | "later"; note: string };

/** The tournament's stages, from setup to results, for the stage bar on the tournament home. */
export function stages(t: Tournament, x: { categories: number; drawn: number; withEntries: number; scheduled: number; open: number; finished: number; matches: number }, now = Date.now()): Step[] {
  const regDone = t.status !== "draft" && t.status !== "upcoming" && t.status !== "registration_open";
  const allDrawn = x.withEntries > 0 && x.drawn >= x.withEntries;
  const playing = t.status === "ongoing", over = t.status === "completed";
  return [
    { label: "Setup", state: x.categories && t.status !== "draft" ? "done" : "now", note: x.categories ? `${x.categories} categories` : "Add categories" },
    { label: "Registration", state: regDone ? "done" : t.status === "registration_open" ? "now" : "later",
      note: t.status === "registration_open" ? (t.reg_closes_at ? `Closes ${moment(t.reg_closes_at)}` : "Open now") : regDone ? "Closed" : "Not open yet" },
    { label: "Draws", state: allDrawn || over ? "done" : regDone ? "now" : "later",
      note: allDrawn ? "Made" : x.drawn ? `${x.drawn} of ${x.withEntries} made` : t.petition_closes_at && Date.parse(t.petition_closes_at) > now ? `After ${moment(t.petition_closes_at)}` : "After registration" },
    { label: "Schedule", state: x.matches && x.scheduled >= x.open ? "done" : allDrawn ? "now" : "later", note: x.matches ? `${x.scheduled} of ${x.open} matches timed` : "Needs draws" },
    { label: "Match day", state: over ? "done" : playing ? "now" : "later", note: playing ? `${x.finished} of ${x.matches} played` : t.starts_on ? `Starts ${t.starts_on}` : "No date yet" },
    { label: "Results", state: over ? "done" : "later", note: over ? "Completed" : "Not started" },
  ];
}
