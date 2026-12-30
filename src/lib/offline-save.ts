// Offline saving for the umpire's phone: always send the NEWEST state, one at a time, retrying while there is no signal.
// Each state is complete (the whole score), so a retry or a skipped in-between state can never count a point twice.
// Pure and tested (tests/offline-save.test.ts); the scorer plugs in the real save, storage and screen updates.

export type Outcome = { ok: true } | { ok: false; offline: true } | { ok: false; offline: false; error: unknown };

export function latestSender<T>(o: {
  send: (state: T) => Promise<Outcome>;      // try once
  wait: (ms: number) => Promise<void>;       // pause before trying again (shorter when the phone is back online)
  onOffline?: (offline: boolean) => void;
  onError?: (error: unknown) => void;        // the database refused it (not a lost connection): stop and show why
  onSettled?: (state: T) => void;            // this state was saved (or refused) and is no longer waiting
}) {
  let pending: T | null = null;
  let run: Promise<boolean> | null = null;

  const loop = async () => {
    let delay = 2000;
    while (pending !== null) {
      const state = pending;
      const r = await o.send(state);
      if (!r.ok && r.offline) {
        o.onOffline?.(true);
        await o.wait(delay);
        delay = Math.min(delay * 2, 15000);
        continue;                            // try again with whatever is newest by then
      }
      o.onOffline?.(false);
      if (pending === state) pending = null;
      o.onSettled?.(state);
      if (!r.ok) { pending = null; o.onError?.(r.error); return false; }
    }
    return true;
  };

  return {
    /** Queue the newest state; resolves true once everything queued so far is saved, false if the database refused. */
    push(state: T): Promise<boolean> {
      pending = state;
      run ??= loop().finally(() => { run = null; });
      return run;
    },
    get waiting() { return pending; },
  };
}
