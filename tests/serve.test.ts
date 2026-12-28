// Serving and service courts (src/lib/serve.ts), checked against the doubles example of the BWF Laws of Badminton.
import assert from 'node:assert/strict';
import { serveNow, type ServeGame } from '../src/lib/serve.ts';

// Side 1 = A and B (A starts in the right court); side 2 = C and D (C starts in the right court). A serves first.
const NAMES = [['A', 'B'], ['C', 'D']];
const doubles = (rallies: string): ServeGame => ({ first: 1, right: [0, 0], rallies });
const who = (rallies: string) => {
  const s = serveNow(doubles(rallies));
  return `${NAMES[s.server.side - 1][s.server.player]}>${NAMES[s.receiver.side - 1][s.receiver.player]} ${s.court}`;
};

assert.equal(who(''), 'A>C right', '0-0: A serves from the right court to C');
assert.equal(who('1'), 'A>D left', '1-0: A and B swap courts; A serves again, from the left, to D');
assert.equal(who('12'), 'D>A left', '1-1: C and D win the serve; nobody moves; odd score, so D (left court) serves to A');
assert.equal(who('122'), 'D>B right', '1-2: C and D win on their serve and swap; D serves from the right to B');
assert.equal(who('1221'), 'B>D right', '2-2: A and B win the serve back; even score, so B (right court) serves to D');
assert.equal(who('12211'), 'B>C left', '3-2: A and B win on their serve and swap; B serves again, from the left, to C');
assert.deepEqual(serveNow(doubles('12211')).score, [3, 2], 'the score is counted');
assert.deepEqual(serveNow(doubles('12211')).right, [0, 1], 'A is back in the right court, D is in the right court');

// a different start: side 2 serves first and D starts in the right court
const s2 = serveNow({ first: 2, right: [1, 1], rallies: '' });
assert.equal(`${NAMES[s2.server.side - 1][s2.server.player]}>${NAMES[s2.receiver.side - 1][s2.receiver.player]}`, 'D>B', 'side 2 first, D and B in the right courts');

// singles: the server serves from the right on an even score and from the left on an odd score
const singles = (first: 1 | 2, rallies: string) => serveNow({ first, right: [0, 0], rallies });
assert.equal(singles(2, '22').court, 'right', 'side 2 serves at 2-0 from the right');
assert.equal(singles(2, '221').server.side, 1, 'side 1 wins the rally and serves');
assert.equal(singles(2, '221').court, 'left', 'side 1 has 1 point: serves from the left');

console.log('serve rules: all checks passed');
