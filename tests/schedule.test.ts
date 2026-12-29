// The auto-schedule (src/lib/schedule.ts): rest, knockout order, people in two categories, and what does not fit.
import assert from 'node:assert/strict';
import { autoSchedule, rulebookGroups, slotsOf, type PlanMatch } from '../src/lib/schedule.ts';

const slots = slotsOf([{ date: '2027-02-06', start: '08:00', end: '10:00' }, { date: '2027-02-07', start: '08:00', end: '09:00' }], 30);
assert.equal(slots.length, 6, '4 slots on day 1 (8:00-10:00), 2 on day 2');
assert.equal(slots[0].at, '2027-02-06T00:00:00.000Z', '8:00 Manila is midnight UTC');
assert.equal(slots[4].time, '08:00', 'day 2 starts again at 8:00');

// playing until midnight: an end of 00:00 means the end of the day (8:00 to 24:00 = 32 half-hour slots, the last at 23:30)
const late = slotsOf([{ date: '2027-01-09', start: '08:00', end: '00:00' }], 30);
assert.equal(late.length, 32, '8:00 to midnight gives 32 half-hour slots');
assert.equal(late.at(-1)!.time, '23:30', 'the last match starts at 23:30');
assert.equal(slotsOf([{ date: '2027-01-09', start: '08:00', end: '23:00' }], 30).length, 30, '8:00 to 23:00 gives 30 slots');

const M = (id: string, round: number, people: string[], feeders: string[] = [], category = 'A'): PlanMatch => ({ id, category, round, position: Number(id.slice(1)) || 0, people, feeders });
const slotOf = (plan: { match: string; at: string }[], id: string) => slots.findIndex((s) => s.at === plan.find((p) => p.match === id)!.at);

// a round robin of 4 (6 matches) on 2 courts
const rr = [M('r1', 1, ['a', 'b']), M('r2', 1, ['c', 'd']), M('r3', 2, ['a', 'c']), M('r4', 2, ['b', 'd']), M('r5', 3, ['a', 'd']), M('r6', 3, ['b', 'c'])];
const r = autoSchedule(rr, slots, ['1', '2']);
assert.equal(r.unplaced.length, 0, 'everything fits');
for (const p of ['a', 'b', 'c', 'd']) {
  const mine = rr.filter((m) => m.people.includes(p)).map((m) => slotOf(r.plan, m.id)).sort((x, y) => x - y);
  for (let i = 1; i < mine.length; i++) assert.ok(mine[i] - mine[i - 1] >= 2, `${p} always gets a slot of rest (${mine})`);
}
assert.equal(new Set(r.plan.map((p) => `${p.at}|${p.court}`)).size, r.plan.length, 'no court is used twice at the same time');

// knockout: the final comes after both semifinals, with rest
const ko = [M('s1', 1, ['a', 'b']), M('s2', 1, ['c', 'd']), M('f1', 2, [], ['s1', 's2'])];
const k = autoSchedule(ko, slots, ['1', '2', '3']);
assert.ok(slotOf(k.plan, 'f1') >= Math.max(slotOf(k.plan, 's1'), slotOf(k.plan, 's2')) + 2, 'the final waits for both semifinals plus a rest slot');

// the same person in two categories never plays at once or back to back
const two = [M('x1', 1, ['ana', 'ben'], [], 'Singles'), M('x2', 1, ['ana', 'cy', 'di', 'eve'], [], 'Doubles')];
const t = autoSchedule(two, slots, ['1', '2']);
assert.ok(Math.abs(slotOf(t.plan, 'x2') - slotOf(t.plan, 'x1')) >= 2, 'Ana gets rest between her singles and doubles');

// too many matches for the slots: the rest are reported, not squeezed in
const many = Array.from({ length: 20 }, (_, i) => M(`m${i}`, 1, [`p${i}a`, `p${i}b`]));
const full = autoSchedule(many, slots, ['1', '2']);
assert.equal(full.plan.length, 12, '6 slots x 2 courts = 12 matches');
assert.equal(full.unplaced.length, 8, 'the other 8 are reported as not fitting');

// matches already scheduled are kept, and their court and time are not reused
const kept = autoSchedule([{ ...M('k1', 1, ['a', 'b']), fixed: { slot: 0, court: '1' } }, M('k2', 1, ['c', 'd'])], slots, ['1']);
assert.equal(kept.plan.length, 1, 'only the new match is in the plan');
assert.equal(kept.plan[0].at, slots[1].at, 'it takes the next free slot on court 1');

// re-run mid-tournament: slots already gone are never used for new matches
const later = autoSchedule([M('n1', 2, ['g', 'h'])], slots, ['1'], slots[2].at);
assert.equal(later.plan[0].at, slots[3].at, 'the first slot after now, not 08:00 that morning');

// the guidelines' doubles table (VII-B, VII-E)
assert.deepEqual(rulebookGroups(3), { groups: 1, advance: 2 }, '3 pairs: one group, top 2 to the final');
assert.deepEqual(rulebookGroups(8), { groups: 2, advance: 2 }, '7-8 pairs: 2 groups, top 2');
assert.deepEqual(rulebookGroups(9), { groups: 3, advance: 2 }, '9-11 pairs: 3 groups, top 2');
assert.deepEqual(rulebookGroups(12), { groups: 3, advance: 2 }, '12 pairs: 3 groups of 4, top 2');
assert.deepEqual(rulebookGroups(13), { groups: 4, advance: 1 }, '13-15 pairs: 4 groups, winners');
assert.deepEqual(rulebookGroups(16), { groups: 4, advance: 1 }, '16 pairs: 4 groups of 4, winners');
assert.equal(rulebookGroups(5), null, '5 pairs is not in the table');
assert.equal(rulebookGroups(17), null, '17 pairs is not in the table');

console.log('auto-schedule: all checks passed');
