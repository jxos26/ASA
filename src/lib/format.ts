import type { Category, Match, TournamentStatus } from "@/lib/types";

// All dates and times are shown in the academy's time zone, whatever the viewer's device says.
export const SITE_TZ = "Asia/Manila";

export const STATUS_LABEL: Record<TournamentStatus, string> = {
  draft: "Draft", upcoming: "Upcoming", registration_open: "Registration open", registration_closed: "Registration closed",
  ongoing: "Ongoing", completed: "Completed", cancelled: "Cancelled",
};

export const FORMAT_LABEL: Record<Category["format"], string> = {
  single_elimination: "Knockout", round_robin: "Round robin", groups_knockout: "Groups, then knockout",
};

export function categoryFacts(c: Pick<Category, "discipline" | "gender" | "level" | "min_age" | "max_age">) {
  const who = { men: "Men's", women: "Women's", mixed: "Mixed", open: "Open" }[c.gender];
  const age = c.min_age != null && c.max_age != null ? `ages ${c.min_age}-${c.max_age}`
    : c.min_age != null ? `${c.min_age} and over` : c.max_age != null ? `${c.max_age} and under` : null;
  return [`${who} ${c.discipline}`, c.level === "open" ? null : c.level[0].toUpperCase() + c.level.slice(1), age].filter(Boolean).join(", ");
}

export function day(d: string | null) {
  if (!d) return "";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
}

export function dateRange(a: string | null, b: string | null) {
  if (!a) return "Dates to be announced";
  return !b || a === b ? day(a) : `${day(a)} to ${day(b)}`;
}

export function when(ts: string | null) {
  if (!ts) return "";
  return new Intl.DateTimeFormat("en-PH", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: SITE_TZ }).format(new Date(ts));
}

/** "Final", "Semifinal", "Quarterfinal", "Round of 16" for knockout rounds; "Group 2, round 1" for groups. */
export function roundName(m: Pick<Match, "kind" | "round" | "group_no">, lastRound: number) {
  if (m.kind === "extra") return "Extra match";
  if (m.kind === "group") return m.group_no ? `Group ${m.group_no}, round ${m.round}` : `Round ${m.round}`;
  const left = lastRound - m.round;
  return left === 0 ? "Final" : left === 1 ? "Semifinal" : left === 2 ? "Quarterfinal" : `Round of ${2 ** (left + 1)}`;
}

export const score = (games: number[][]) => games.map((g) => g.join("-")).join(", ");

/** Value for <input type="datetime-local"> in the academy's time zone. */
export function localInput(ts: string | null) {
  if (!ts) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: SITE_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** A datetime-local value typed in the academy's time zone (UTC+8, no daylight saving) as an ISO time. */
export const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+08:00`).toISOString() : null);

/** "Saturday, February 6, 2027" */
export function longDay(d: string | null) {
  if (!d) return "Date to be announced";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "full", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
}

/** "8:00 AM" from a database time ("08:00:00"). */
export function clock(t: string | null) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** When play starts, in Manila time (8 AM when no time is set), for the countdown. */
export const startsAt = (t: { starts_on: string | null; start_time: string | null }) =>
  t.starts_on ? new Date(`${t.starts_on}T${(t.start_time ?? "08:00").slice(0, 5)}:00+08:00`).toISOString() : null;

/** The public address of a tournament poster in Supabase Storage. */
export const posterUrl = (path: string | null) =>
  path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/posters/${path}` : null;

/** "Jan 16, 2027, 11:59 PM" in the academy's time zone. */
export function moment(ts: string | null) {
  if (!ts) return "";
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: SITE_TZ }).format(new Date(ts));
}

/** "2027-02-06" and "08:30" for a time, in the academy's time zone (for grouping a schedule by day and time). */
export function manila(ts: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: SITE_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** A pair's clubs as one short line: "ASA / Smashers", "ASA" when both share one, "" when none was given. */
export function clubLine(clubs: string | null | undefined) {
  const parts = (clubs ?? "").split(" / ").map((x) => x.trim()).filter((x) => x && x.toLowerCase() !== "none");
  return [...new Set(parts)].join(" / ");
}

// "U12 Boys' Singles" -> group "U12", event "Boys' Singles" (the age group or level, then the event)
const EVENT = /\s+((?:Boys'?|Girls'?|Men's|Women's|Mixed|Open)\s+(?:Singles|Doubles))$/i;
export function splitCategory(name: string) {
  const m = name.match(EVENT);
  return m ? { group: name.slice(0, m.index).trim() || "Other", event: m[1] } : { group: "Other", event: name };
}
