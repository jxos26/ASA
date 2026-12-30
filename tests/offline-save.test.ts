// Offline scoring (src/lib/offline-save.ts): without signal the newest score is kept and sent once the signal is back;
// a point is never counted twice (only whole scores are sent, newest last); a database refusal stops and is reported.
import assert from 'node:assert/strict';
import { latestSender, type Outcome } from '../src/lib/offline-save.ts';

type S = { points: number };

{
  let online = false;
  const sent: number[] = [];                       // every score that reached the "database"
  const tries: number[] = [];
  let release: () => void = () => {};
  const offlineSeen: boolean[] = [];
  const s = latestSender<S>({
    send: async (x): Promise<Outcome> => { tries.push(x.points); if (!online) return { ok: false, offline: true }; sent.push(x.points); return { ok: true }; },
    wait: () => new Promise<void>((r) => { release = r; }),     // the test decides when the retry happens
    onOffline: (o) => offlineSeen.push(o),
  });

  const done = s.push({ points: 1 });              // no signal: the first try fails and waits
  await new Promise((r) => setTimeout(r, 0));
  s.push({ points: 2 }); s.push({ points: 3 }); s.push({ points: 4 });   // the umpire keeps scoring meanwhile
  assert.deepEqual(s.waiting, { points: 4 }, 'only the newest score waits');
  release(); await new Promise((r) => setTimeout(r, 0));                 // a retry while still offline
  assert.deepEqual(sent, [], 'nothing reached the database without signal');
  online = true; release();                                              // the signal is back
  assert.equal(await done, true, 'the push resolves once everything is saved');
  assert.deepEqual(sent, [4], 'the newest score was sent exactly once (points 1-3 are inside it)');
  assert.equal(s.waiting, null, 'nothing waits any more');
  assert.equal(offlineSeen[0], true, 'the screen was told it is offline');
  assert.equal(offlineSeen.at(-1), false, 'and that it is back online');
  assert.ok(tries.every((t, i) => i === 0 || t >= tries[i - 1]), `scores were tried in order, never an older one after a newer (${tries})`);
}

{ // a score tapped while the previous one is being sent goes right after it, in order
  const sent: number[] = [];
  let finishFirst: () => void = () => {};
  const s = latestSender<S>({
    send: (x) => new Promise<Outcome>((r) => { if (x.points === 1) finishFirst = () => { sent.push(1); r({ ok: true }); }; else { sent.push(x.points); r({ ok: true }); } }),
    wait: async () => {},
  });
  const p = s.push({ points: 1 });
  s.push({ points: 2 });
  finishFirst();
  assert.equal(await p, true);
  assert.deepEqual(sent, [1, 2], 'both saved, in order');
}

{ // the database refuses (for example someone changed the match on another phone): stop, report, nothing left waiting
  const errors: unknown[] = [];
  const s = latestSender<S>({ send: async () => ({ ok: false, offline: false, error: 'stale' }), wait: async () => {}, onError: (e) => errors.push(e) });
  assert.equal(await s.push({ points: 7 }), false, 'a refusal resolves false');
  assert.deepEqual(errors, ['stale'], 'and is reported once');
  assert.equal(s.waiting, null, 'nothing keeps retrying');
}

console.log('offline scoring: all checks passed');
