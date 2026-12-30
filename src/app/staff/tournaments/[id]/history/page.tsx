import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { asa } from "@/lib/asa";
import { moment, roundName, score, STATUS_LABEL, when } from "@/lib/format";
import { isPractice, tournamentPage } from "@/lib/staff-data";
import type { Match, TournamentStatus } from "@/lib/types";

export const metadata: Metadata = { title: "History" };

// The tournament's history (asa.events): who changed what, when, before and after, and why. Kept by the database for
// every change and impossible to edit or delete. Organizers of this tournament only (row-level security).
type Ev = { id: number; match_id: string | null; actor: string | null; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; reason: string; at: string };

const GROUPS: Record<string, { label: string; actions?: string[] }> = {
  all: { label: "Everything" },
  entries: { label: "Entries", actions: ["registered", "entry_approved", "entry_rejected", "entry_withdrawn", "entry_pending", "entry_waitlisted", "entry_from_waitlist", "entry_deleted", "payment", "checked_in", "check_in_undone"] },
  draws: { label: "Draws", actions: ["draw_generated", "draw_published", "draw_cleared", "draw_swapped", "knockout_made", "category_created", "category_updated"] },
  matches: { label: "Matches and results", actions: ["scheduled", "schedule", "umpire", "finish", "reset", "outcome", "correction", "corrected", "extra_created", "extra_archived"] },
  points: { label: "Points scored", actions: ["score"] },
  petitions: { label: "Petitions", actions: ["petition_filed", "petition_decided"] },
  settings: { label: "Settings", actions: ["tournament_created", "tournament_updated", "status", "staff"] },
  privacy: { label: "Private details opened", actions: ["private_details_viewed"] },
};
const PAGE = 100;
const s = (v: unknown) => (v == null ? "" : String(v));
const STATUS: Record<string, string> = { pending: "to decide", approved: "approved", rejected: "rejected", withdrawn: "withdrawn", waitlisted: "waiting list" };

async function History({ params, searchParams }: PageProps<"/staff/tournaments/[id]/history">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/history");
  if (!d.manage) return <NotManager />;
  const sp = await searchParams;
  const g = typeof sp.g === "string" && GROUPS[sp.g] ? sp.g : "all";
  const who = typeof sp.who === "string" ? sp.who : "";
  const page = Math.max(0, Number(sp.page) || 0);
  const db = await asa();

  let q = db.from("events").select("id, match_id, actor, action, before, after, reason, at").eq("tournament_id", id).order("id", { ascending: false }).range(page * PAGE, page * PAGE + PAGE);
  q = GROUPS[g].actions ? q.in("action", GROUPS[g].actions!) : q.neq("action", "score");
  if (who === "none") q = q.is("actor", null); else if (who) q = q.eq("actor", who);
  const [{ data, error }, { data: ump }] = await Promise.all([q, db.rpc("list_umpires", { t: id })]);
  const rows = (data ?? []) as Ev[];
  const more = rows.length > PAGE;
  const shown = rows.slice(0, PAGE);

  // names for the ids in the history
  const staff = new Map(((ump ?? []) as { user_id: string; email: string }[]).map((u) => [u.user_id, u.email.split("@")[0]]));
  const entry = new Map(d.entries.map((e) => [e.id, e.label]));
  const cat = new Map(d.categories.map((c) => [c.id, c.name]));
  const matchIds = [...new Set(shown.map((e) => e.match_id).filter((x): x is string => !!x))];
  const { data: ms } = matchIds.length ? await db.from("matches").select("id, category_id, kind, round, group_no, entry1_id, entry2_id").in("id", matchIds) : { data: [] };
  const lastRound = (c: string) => Math.max(0, ...((ms ?? []) as Match[]).filter((m) => m.category_id === c && m.kind === "knockout").map((m) => m.round));
  const match = new Map(((ms ?? []) as Match[]).map((m) => [m.id, `${entry.get(m.entry1_id ?? "") ?? "To be decided"} vs ${entry.get(m.entry2_id ?? "") ?? "To be decided"} (${cat.get(m.category_id) ?? ""}, ${roundName(m, lastRound(m.category_id))})`]));
  const ent = (v: unknown) => entry.get(s(v)) ?? "a deleted registration";
  const person = (key: unknown) => s(key).split("|")[0].replace(/\b\w/g, (c) => c.toUpperCase());

  /** One history row in plain words. */
  function describe(e: Ev): { what: string; detail?: string } {
    const a = e.after ?? {}, b = e.before ?? {}, m = e.match_id ? match.get(e.match_id) ?? "a match" : "";
    if (e.action.startsWith("entry_") && e.action !== "entry_deleted" && e.action !== "entry_from_waitlist")
      return { what: `${ent(a.entry ?? b.entry)}: ${STATUS[s(b.status)] ?? s(b.status)} → ${STATUS[s(a.status)] ?? s(a.status)}` };
    switch (e.action) {
      case "registered": return { what: `New registration: ${ent(a.entry)}`, detail: cat.get(s(a.category)) };
      case "entry_from_waitlist": return { what: `${ent(a.entry ?? b.entry)} moved up from the waiting list` };
      case "entry_deleted": return { what: `Deleted the test registration ${s(b.label) || ent(b.entry)}` };
      case "payment": return { what: `${ent(a.entry)}: payment ${s(a.payment)}${a.amount != null ? `, ₱${Number(a.amount).toLocaleString("en-PH")} received` : ""}` };
      case "checked_in": return { what: `Checked in ${a.person ? person(a.person) : ent(a.entry)}` };
      case "check_in_undone": return { what: `Undid the check-in of ${a.person ? person(a.person) : ent(a.entry)}` };
      case "draw_generated": return { what: `Made a draft draw: ${cat.get(s(a.category)) ?? "a category"}`, detail: a.entries ? `${s(a.entries)} entries` : undefined };
      case "draw_published": return { what: `Published the draw: ${cat.get(s(a.category)) ?? "a category"}` };
      case "draw_cleared": return { what: `Threw away the draft draw: ${cat.get(s(a.category ?? b.category)) ?? "a category"}` };
      case "draw_swapped": return { what: `Swapped places in the draft draw: ${cat.get(s(a.category)) ?? "a category"}` };
      case "knockout_made": return { what: `Made the knockout from the group tables: ${cat.get(s(a.category)) ?? "a category"}` };
      case "category_created": return { what: `Added the category ${s(a.name)}` };
      case "category_updated": return { what: `Changed the category ${s(b.name) || cat.get(s(b.id)) || ""}`, detail: Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(", ") || undefined };
      case "scheduled": return { what: `Moved ${m}`, detail: `${b.court ? `Court ${s(b.court)}` : "no court"}${b.at ? `, ${when(s(b.at))}` : ""} → ${a.court ? `Court ${s(a.court)}` : "no court"}${a.at ? `, ${when(s(a.at))}` : ""}` };
      case "schedule": return { what: `Ran the auto-schedule: ${s(a.matches)} matches placed` };
      case "umpire": return { what: `Umpire for ${m}`, detail: `${b.umpire ? staff.get(s(b.umpire)) ?? "someone" : "nobody"} → ${a.umpire ? staff.get(s(a.umpire)) ?? "someone" : "nobody"}` };
      case "score": return { what: `Point: ${m}`, detail: Array.isArray(a.games) ? score(a.games as number[][]) : undefined };
      case "finish": return { what: `Result: ${m}`, detail: Array.isArray(a.games) ? `${score(a.games as number[][])}${a.outcome && a.outcome !== "played" ? ` (${s(a.outcome)})` : ""}` : undefined };
      case "petition_filed": return { what: `Petition filed against ${ent(a.entry)}` };
      case "petition_decided": return { what: `Petition decided: ${s(a.status)}` };
      case "status": return { what: `Stage changed: ${STATUS_LABEL[s(b.status) as TournamentStatus] ?? s(b.status)} → ${STATUS_LABEL[s(a.status) as TournamentStatus] ?? s(a.status)}` };
      case "tournament_created": return { what: "Created the tournament", detail: s(a.source) || undefined };
      case "tournament_updated": return { what: "Changed the settings", detail: Object.keys(a).map((k) => k.replace(/_/g, " ")).join(", ") };
      case "private_details_viewed": return { what: `Opened the private details of ${s(a.label) || ent(a.entry)}` };
      default: return { what: `${e.action.replace(/_/g, " ")}${m ? `: ${m}` : ""}`, detail: a && Object.keys(a).length ? Object.keys(a).join(", ") : undefined };
    }
  }

  const base = `/staff/tournaments/${id}/history`;
  const href = (o: Record<string, string>) => `${base}?${new URLSearchParams({ ...(g !== "all" ? { g } : {}), ...(who ? { who } : {}), ...o })}`;

  return (
    <div className="space-y-6">
      <StaffHead title="History" practice={isPractice(d.t.name)} sub={`${d.t.name}. Every change, who made it and when. Nobody can edit or delete this history.`} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="What to show" className="flex flex-wrap gap-1.5">
          {Object.entries(GROUPS).map(([k, v]) => (
            <Link key={k} href={`${base}?${new URLSearchParams({ ...(k !== "all" ? { g: k } : {}), ...(who ? { who } : {}) })}`} aria-current={k === g ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold ${k === g ? "bg-asa-navy text-white" : "bg-background hover:bg-accent"}`}>{v.label}</Link>
          ))}
        </nav>
        <form className="flex items-end gap-2">
          {g !== "all" && <input type="hidden" name="g" value={g} />}
          <label className="grid gap-1 text-sm"><span className="font-medium">Who</span>
            <select name="who" defaultValue={who} className="min-h-11 rounded-lg border bg-background px-2">
              <option value="">Everyone</option>
              <option value="none">Players and the system</option>
              {[...staff].map(([uid, n]) => <option key={uid} value={uid}>{n}</option>)}
            </select>
          </label>
          <button type="submit" className="min-h-11 rounded-lg border px-4 font-semibold hover:bg-accent">Show</button>
        </form>
      </div>
      {g === "all" && <p className="text-sm text-muted-foreground">Points scored are left out here (there are many). Choose &quot;Points scored&quot; to see them.</p>}

      {error ? <p role="alert" className="text-destructive">{error.message}</p> : shown.length ? (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Tournament history, newest first</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr><th scope="col" className="p-3">When</th><th scope="col" className="p-3">Who</th><th scope="col" className="p-3">What</th></tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const x = describe(e);
                return (
                  <tr key={e.id} className="border-b align-top last:border-0">
                    <td className="p-3 whitespace-nowrap tabular-nums text-muted-foreground">{moment(e.at)}</td>
                    <td className="p-3 whitespace-nowrap">{e.actor ? staff.get(e.actor) ?? "Staff (removed)" : <span className="text-muted-foreground">Player / system</span>}</td>
                    <td className="p-3">
                      <span className="font-medium">{x.what}</span>
                      {x.detail && <span className="block text-muted-foreground">{x.detail}</span>}
                      {e.reason && <span className="block">Reason: {e.reason}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">Nothing here yet.</p>}

      {(page > 0 || more) && (
        <nav aria-label="Pages" className="flex gap-3">
          {page > 0 && <Link href={href({ page: String(page - 1) })} className="inline-flex min-h-11 items-center rounded-lg border px-4 font-semibold hover:bg-accent">Newer</Link>}
          {more && <Link href={href({ page: String(page + 1) })} className="inline-flex min-h-11 items-center rounded-lg border px-4 font-semibold hover:bg-accent">Older</Link>}
        </nav>
      )}
    </div>
  );
}

export default function HistoryPage(props: PageProps<"/staff/tournaments/[id]/history">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><History {...props} /></Suspense>;
}
