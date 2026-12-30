// The auto-schedule: puts matches into court and time slots over the playing days.
// Rules: a match only starts after the matches that feed it (knockout) have been played, with a rest slot in between;
// nobody plays two slots in a row (one slot of rest), even across categories (people are matched by name and birth date);
// earlier rounds go first; courts fill from 1 up. Pure functions: tested in tests/schedule.test.ts.

export type Day = { date: string; start: string; end: string };   // "2027-02-06", "08:00", "20:00" (Manila time)
export type PlanMatch = {
  id: string; category: string; round: number; position: number;
  people: string[];                 // who plays (known players only), as personKey() keys
  feeders: string[];                // matches that must be played first (their winners play here)
  fixed?: { slot: number; court: string };   // already scheduled and kept
  rest?: number;                    // free slots its players need before it (default REST; more for juniors if set)
  latest?: string;                  // "18:00": it may not start later than this (age groups)
};

/** One person across all their entries: name (case and spaces ignored) and birth date. Same as asa._person_key. */
export const personKey = (name: string, birth: string | null) => `${name.trim().replace(/\s+/g, " ").toLowerCase()}|${birth ?? ""}`;
export type Slot = { index: number; at: string; date: string; time: string };

const REST = 1;   // free slots a player gets between two matches

/** Every start time over the playing days, one match length apart. */
export function slotsOf(days: Day[], minutes: number): Slot[] {
  const out: Slot[] = [];
  for (const d of days) {
    const [sh, sm] = d.start.split(":").map(Number), [eh, em] = d.end.split(":").map(Number);
    const startMin = sh * 60 + sm, endMin = eh * 60 + em <= startMin ? 24 * 60 : eh * 60 + em;   // an end of 00:00 = midnight
    for (let t = startMin; t + minutes <= endMin; t += minutes) {
      const time = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
      out.push({ index: out.length, date: d.date, time, at: new Date(`${d.date}T${time}:00+08:00`).toISOString() });
    }
  }
  return out;
}

/** Assigns each match a slot and a court. Returns the plan and the matches that did not fit. */
export function autoSchedule(matches: PlanMatch[], slots: Slot[], courts: string[], from = "") {   // from: ISO time; earlier slots are never used for new matches
  const placed = new Map<string, { slot: number; court: string }>();
  const busy = new Set<string>();                       // "slot|court"
  const last = new Map<string, number>();               // person -> last slot played
  const play = (m: PlanMatch, slot: number, court: string) => {
    placed.set(m.id, { slot, court });
    busy.add(`${slot}|${court}`);
    for (const p of m.people) last.set(p, Math.max(last.get(p) ?? -99, slot));
  };
  for (const m of matches) if (m.fixed) play(m, m.fixed.slot, m.fixed.court);

  const queue = matches.filter((m) => !m.fixed)
    .sort((a, b) => a.round - b.round || a.position - b.position || a.category.localeCompare(b.category));
  const rested = (m: PlanMatch, slot: number) => m.people.every((p) => (last.get(p) ?? -99) <= slot - (m.rest ?? REST) - 1);
  const fed = (m: PlanMatch, slot: number) => m.feeders.every((f) => { const s = placed.get(f); return s !== undefined && s.slot <= slot - (m.rest ?? REST) - 1; });
  const early = (m: PlanMatch, s: Slot) => !m.latest || s.time <= m.latest;

  for (const s of slots) {
    if (!queue.length) break;
    if (from && s.at <= from) continue;                  // already gone (re-running the schedule mid-tournament)
    for (const court of courts) {
      if (busy.has(`${s.index}|${court}`)) continue;
      const i = queue.findIndex((m) => early(m, s) && fed(m, s.index) && rested(m, s.index));
      if (i < 0) break;                                  // nothing else can start in this slot
      play(queue[i], s.index, court);
      queue.splice(i, 1);
    }
  }
  const plan = matches.filter((m) => !m.fixed && placed.has(m.id))
    .map((m) => ({ match: m.id, court: placed.get(m.id)!.court, at: slots[placed.get(m.id)!.slot].at }));
  return { plan, unplaced: queue.map((m) => m.id) };
}

export type Booked = { id: string; at: string; people: { key: string; name: string }[]; rest: number; label: string };

/**
 * Players whose scheduled matches are at the same time or closer than their rest allows (also across categories,
 * e.g. someone with three entries). The database already refuses the same time; this also catches too little rest
 * after times were changed by hand. `minutes` = match length.
 */
export function restConflicts(matches: Booked[], minutes: number) {
  const byPerson = new Map<string, { name: string; ms: Booked[] }>();
  for (const m of matches) for (const p of m.people) {
    const x = byPerson.get(p.key) ?? { name: p.name, ms: [] };
    x.ms.push(m);
    byPerson.set(p.key, x);
  }
  const out: { name: string; a: Booked; b: Booked; gap: number; need: number }[] = [];
  for (const { name, ms } of byPerson.values()) {
    const sorted = ms.sort((x, y) => x.at.localeCompare(y.at));
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1], b = sorted[i];
      const gap = (Date.parse(b.at) - Date.parse(a.at)) / 60_000 - minutes;      // free minutes between the two
      const need = Math.max(a.rest, b.rest) * minutes;
      if (gap < need) out.push({ name, a, b, gap, need });
    }
  }
  return out.sort((x, y) => x.b.at.localeCompare(y.b.at));
}

/** The slot a stored start time falls in (for keeping matches that are already scheduled), or -1. */
export const slotAt = (slots: Slot[], at: string | null) => (at ? slots.findIndex((s) => s.at === new Date(at).toISOString()) : -1);

/** The official guidelines (VII-B, VII-E): for a doubles category with this many pairs, how many groups and how many go
 *  through from each. null = not in the guidelines' table (the committee decides). */
export function rulebookGroups(pairs: number): { groups: number; advance: number } | null {
  if (pairs === 3) return { groups: 1, advance: 2 };                       // one group, top 2 play the final
  if (pairs >= 7 && pairs <= 8) return { groups: 2, advance: 2 };          // top 2 each: semifinals
  if (pairs >= 9 && pairs <= 12) return { groups: 3, advance: 2 };         // six qualifiers: two best winners skip the quarterfinals
  if (pairs >= 13 && pairs <= 16) return { groups: 4, advance: 1 };        // group winners: semifinals
  return null;
}
