// Scoring rules on the screen side. The same cases run against the database in tests/db.test.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matchState, gameState, STANDARD, type Rules } from '../src/lib/scoring.ts';

const cases = JSON.parse(fs.readFileSync(new URL('./scoring-cases.json', import.meta.url), 'utf8'));
let n = 0;
for (const c of cases) {
  const s = matchState(c.g, (c.rules as Rules) || STANDARD);
  assert.equal(s.ok, c.ok, `${JSON.stringify(c.g)} ok`);
  if (s.ok) assert.equal(s.winner, c.winner, `${JSON.stringify(c.g)} winner`);
  n++;
}
// every possible single game to 21: the side that is ahead wins exactly when the rules say so
for (let a = 0; a <= 30; a++) for (let b = 0; b <= 30; b++) {
  const s = gameState(a, b), hi = Math.max(a, b), lo = Math.min(a, b);
  const won = (hi === 21 && lo <= 19) || (hi > 21 && hi < 30 && hi - lo === 2) || (hi === 30 && lo >= 28 && lo < 30);
  if (won) assert.equal(s, a > b ? 1 : 2, `${a}-${b}`);
  else assert.notEqual(typeof s, 'number', `${a}-${b} should not be a finished game`);
}
console.log(`scoring: ${n} shared cases and every score up to 30-30 pass`);
