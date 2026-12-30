"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { MatchTimer, RECEIVER, ShuttleMark } from "@/components/live-match";
import { Button } from "@/components/ui/button";
import { gameState, matchState } from "@/lib/scoring";
import { playersOf, serveNow, type Serve, type ServeGame, type Side } from "@/lib/serve";
import { latestSender } from "@/lib/offline-save";
import { createClient, explain } from "@/lib/supabase/client";
import { matchLabel, type UmpireMatch } from "../match";

// The no-show wait: before game 1, if a side has not arrived, the umpire starts it. At 0:00 it disappears; the umpire
// asks the players whether to wait or claim the walkover (an organizer records walkovers). Kept on this phone so a
// reload does not reset it.
const WAIT_MIN = 5;
const clockNow = () => Date.now();
type Wait = { side: 1 | 2; until: number } | null;

function NoShowWait({ matchId, names }: { matchId: string; names: string[] }) {
  const key = `asa-wait-${matchId}`;
  const [wait, setWait] = useState<Wait>(null);
  const [now, setNow] = useState(0);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    try { const w = JSON.parse(localStorage.getItem(key) ?? "null"); if (w?.until) setWait(w); } catch { /* no storage: memory only */ }   // eslint-disable-line react-hooks/set-state-in-effect
  }, [key]);
  useEffect(() => {
    if (!wait) return;
    const tick = () => setNow(clockNow());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [wait]);
  const save = (w: Wait) => {
    setWait(w); setAsking(false);
    try { if (w) localStorage.setItem(key, JSON.stringify(w)); else localStorage.removeItem(key); } catch { /* private mode */ }
  };

  if (!wait) {
    return asking ? (
      <div className="mx-4 mt-3 grid gap-2 rounded-lg border border-white/25 p-3">
        <p className="font-semibold">Who has not arrived? They get {WAIT_MIN} minutes.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {([1, 2] as const).map((s) => <Button key={s} variant="outline" className="min-h-12 whitespace-normal text-asa-navy" onClick={() => save({ side: s, until: clockNow() + WAIT_MIN * 60_000 })}>Waiting for {names[s - 1]}</Button>)}
        </div>
        <button type="button" className="min-h-11 text-sm underline" onClick={() => setAsking(false)}>Never mind, everyone is here</button>
      </div>
    ) : (
      <button type="button" onClick={() => setAsking(true)} className="mx-4 mt-3 min-h-11 rounded-lg border border-white/30 px-3 text-sm font-semibold text-white/90 hover:bg-white/10">
        A side has not arrived? Start the {WAIT_MIN}-minute wait
      </button>
    );
  }

  const left = Math.ceil((wait.until - (now || clockNow())) / 1000);
  if (left <= 0) return null;          // time is up: the timer just goes away; the umpire asks the players and goes on
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const absent = names[wait.side - 1];
  return (
    <div role="timer" aria-live="off" className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-asa-yellow px-4 py-3 text-asa-navy">
      <p className="font-semibold">Waiting for {absent}</p>
      <span className="text-3xl font-extrabold tabular-nums" aria-label={`${Math.floor(left / 60)} minutes ${left % 60} seconds left`}>{mmss(left)}</span>
      <Button className="min-h-11 bg-asa-navy text-white" onClick={() => save(null)}>They arrived</Button>
    </div>
  );
}

type Snap = { games: number[][]; serve: Serve };
type Pending = Snap & { finish: boolean };          // the newest score not saved yet (also kept on the phone)

/** The request never reached the database (no signal), as opposed to the database refusing it. */
const offlineError = (e: { code?: string; message: string }) =>
  (typeof navigator !== "undefined" && !navigator.onLine) || (!e.code && /fetch|network|load failed|timed? ?out|abort/i.test(e.message));

/** Waits `ms`, or less if the phone says it is back online. */
const waitForSignal = (ms: number) => new Promise<void>((resolve) => {
  const done = () => { clearTimeout(t); window.removeEventListener("online", done); resolve(); };
  const t = setTimeout(done, ms);
  window.addEventListener("online", done);
});

// Tap a side to give it the point. Every change is saved to the database, which checks it again (asa.save_score),
// together with the rally order, so the TV boards can show who serves. Saves go one at a time in order, each carrying
// the match version, so a second phone can never silently overwrite this one.
export function Scorer({ match, clubs = ["", ""] }: { match: UmpireMatch; clubs?: [string, string] }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const rules = match.rules;
  const doubles = match.discipline === "doubles";
  const [games, setGames] = useState<number[][]>(match.games);
  const [serve, setServe] = useState<Serve>(match.serve ?? { games: [] });
  const [started, setStarted] = useState(match.started_at);
  const [undo, setUndo] = useState<Snap[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(0);
  const version = useRef(match.version);
  const [offline, setOffline] = useState(false);
  const [unsent, setUnsent] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const KEY = `asa-score-${match.match_id}`;
  const keep = (p: Pending | null) => {
    try { if (p) localStorage.setItem(KEY, JSON.stringify({ ...p, base: version.current })); else localStorage.removeItem(KEY); } catch { /* private mode: memory only */ }
  };

  const state = matchState(games, rules);
  const complete = state.ok && state.complete;
  const wins = state.ok ? state.wins : [0, 0];
  const names = [match.side1 ?? "Side 1", match.side2 ?? "Side 2"];
  const people = [playersOf(match.side1), playersOf(match.side2)];
  const over = (g: number[] | undefined) => !!g && typeof gameState(g[0], g[1], rules) === "number";
  const lastOver = over(games.at(-1));
  // the game the next point belongs to, and whether it still needs its serve set up (only before its first point)
  const idx = games.length === 0 ? 0 : lastOver ? games.length : games.length - 1;
  const cur = lastOver ? [0, 0] : games[idx] ?? [0, 0];
  const sg: ServeGame | undefined = serve.games[idx];
  const needSetup = !complete && !sg && cur[0] + cur[1] === 0;
  const now = sg && sg.rallies.length === cur[0] + cur[1] ? serveNow(sg) : null;     // null for an older match scored without it
  // the interval when the leader first reaches 11 (half of 21); in the deciding game the players also change ends then
  const half = Math.ceil(rules.points / 2), before = undo.at(-1)?.games[idx] ?? [0, 0];
  const interval = !complete && !lastOver && Math.max(...cur) === half && Math.min(...cur) < half && Math.max(...before) < half;
  const deciding = idx === rules.bestOf - 1;

  // Offline scoring. Every save carries the WHOLE score (games and rally order) and the match version, so sending the
  // newest score once is enough and can never count a point twice. Without signal the newest unsent score is kept
  // (also on the phone, for a reload) and sent by itself when the connection is back; scoring goes on meanwhile.
  const senderRef = useRef<ReturnType<typeof latestSender<Pending>> | null>(null);
  const makeSender = () => {
    const s = latestSender<Pending>({
      send: async (p) => {
        setSaving((n) => n + 1);
        const { data, error } = await supabase.schema("asa").rpc("save_score", {
          p_match: match.match_id, p_games: p.games, p_version: version.current, p_finish: p.finish, p_serve: p.serve,
        });
        setSaving((n) => n - 1);
        if (error && offlineError(error)) return { ok: false, offline: true };
        if (error) return { ok: false, offline: false, error };
        version.current = data as number;
        void fetch("/api/scored", { method: "POST" }).catch(() => {});      // public pages and TVs show the point at once
        return { ok: true };
      },
      wait: waitForSignal,
      onOffline: setOffline,
      onSettled: () => {
        setProblem(null);
        if (s.waiting) keep(s.waiting); else { keep(null); setUnsent(false); }   // a newer score waits: store it against the new version
      },
      onError: (error) => {
        const e = explain(error as { code?: string; message: string });
        if (e) { setProblem(e.message); if (e.stale) setStale(true); }
      },
    });
    return s;
  };

  function save(next: number[][], finish: boolean, srv: Serve) {
    const p = { games: next, serve: srv, finish };
    keep(p);
    setUnsent(true);
    senderRef.current ??= makeSender();             // made on the first save (a tap), never while drawing the screen
    return senderRef.current.push(p);
  }

  // an unsent score from before a reload: send it, unless someone changed the match from another phone meanwhile
  useEffect(() => {
    let saved: { games: number[][]; serve: Serve; finish: boolean; base: number } | null = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* no storage on this phone */ }
    if (!saved) return;
    if (saved.base !== match.version) { keep(null); return; }
    /* eslint-disable react-hooks/set-state-in-effect -- restoring the score kept on this phone, once */
    setGames(saved.games);
    setServe(saved.serve);
    /* eslint-enable react-hooks/set-state-in-effect */
    void save(saved.games, saved.finish, saved.serve);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  function change(next: number[][], srv: Serve) {
    setUndo((u) => [...u, { games, serve }]);
    setGames(next);
    setServe(srv);
    void save(next, false, srv);
  }

  function startGame(first: Side, right: [0 | 1, 0 | 1]) {
    const srv = { games: [...serve.games.slice(0, idx), { first, right, rallies: "" }] };
    if (!started) setStarted(new Date().toISOString());          // the match clock starts with the first game
    change(games, srv);
  }

  function point(side: 0 | 1) {
    if (complete || stale || needSetup) return;
    const next = games.map((g) => [...g]);
    if (!next.length || over(next.at(-1))) next.push([0, 0]);    // previous game is over: this point starts the next
    next[next.length - 1][side]++;
    if (!matchState(next, rules).ok) return;
    const i = next.length - 1;
    const srv = serve.games[i] ? { games: serve.games.map((g, j) => (j === i ? { ...g, rallies: g.rallies + (side + 1) } : g)) } : serve;
    if (!started) setStarted(new Date().toISOString());
    change(next, srv);
  }

  function takeBack() {
    if (!undo.length || stale) return;
    const prev = undo[undo.length - 1];
    setUndo((u) => u.slice(0, -1));
    setGames(prev.games);
    setServe(prev.serve);
    void save(prev.games, false, prev.serve);
  }

  async function finish() {
    setFinishing(true);
    const ok = await save(games, true, serve);       // without signal this waits until the result is sent
    setFinishing(false);
    if (ok) router.push("/umpire");
  }

  const prevWinner = idx > 0 ? gameState(games[idx - 1][0], games[idx - 1][1], rules) : null;
  const who = (side: Side, player: 0 | 1) => (doubles ? people[side - 1][player] : names[side - 1]) ?? names[side - 1];

  return (
    <main className="flex min-h-dvh flex-col bg-asa-navy text-white">
      <header className="flex items-center justify-between gap-3 px-4 pt-3 text-sm text-white/75">
        <Link href="/umpire" className="shrink-0 rounded px-1 py-2 whitespace-nowrap underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white">← My matches</Link>
        <span className="truncate text-center">{match.category}, {matchLabel(match)}</span>
        <span className="flex shrink-0 items-center gap-2">
          {match.court && <span className="rounded bg-white/10 px-2 py-1 font-semibold text-white">Court {match.court}</span>}
          <MatchTimer since={started} className="rounded bg-white/10 px-2 py-1 text-base" />
        </span>
      </header>

      <p className="px-4 pt-3 text-center text-base font-semibold text-asa-yellow" aria-live="polite">
        {complete ? `Match over: ${names[state.ok && state.winner === 2 ? 1 : 0]} wins. Check the score, then confirm.`
          : needSetup ? `Game ${idx + 1}: set up the serve`
          : now ? <>{who(now.server.side, now.server.player)} serves to {who(now.receiver.side, now.receiver.player)}, from the {now.court} court</>
          : `Game ${idx + 1}`}
      </p>
      {interval && (
        <p role="status" className="mx-4 mt-2 rounded-lg bg-asa-yellow px-3 py-2 text-center font-bold text-asa-navy">
          Interval: up to 60 seconds.{deciding ? " Players change ends now." : ""}
        </p>
      )}

      {needSetup && idx === 0 && !started && <NoShowWait matchId={match.match_id} names={names} />}

      {needSetup ? (
        <ServeSetup key={idx} game={idx + 1} names={names} people={people} doubles={doubles} clubs={clubs} category={`${match.category}, ${matchLabel(match)}`}
          first={prevWinner === 2 ? 2 : 1} prev={idx > 0 ? games[idx - 1] : null} onStart={startGame} disabled={stale} />
      ) : (
        <div className="grid flex-1 grid-rows-2 gap-3 p-4">
          {([1, 2] as Side[]).map((side) => {
            const i = side - 1;
            const right = now?.right[i] ?? 0;
            const order: (0 | 1)[] = doubles ? [right, right === 0 ? 1 : 0] : [0];   // right-court player first
            return (
              <button key={side} type="button" onClick={() => point(i as 0 | 1)} disabled={complete || stale}
                aria-label={`Point to ${names[i]}. Now ${cur[i]} to ${cur[1 - i]}.`}
                className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 px-3 transition-colors active:scale-[0.99] disabled:opacity-60 focus-visible:outline-4 focus-visible:outline-asa-yellow ${
                  side === 1 ? "border-asa-blue/70 bg-asa-blue/15 active:bg-asa-blue/30" : "border-asa-purple/80 bg-asa-purple/20 active:bg-asa-purple/35"}`}>
                <span className="grid gap-1 text-center">
                  {order.map((p, row) => {
                    const serving = now?.server.side === side && now.server.player === p;
                    const receiving = now?.receiver.side === side && now.receiver.player === p;
                    return (
                      <span key={p} className={`flex items-center justify-center gap-2 text-lg leading-tight ${serving || receiving ? "font-bold" : "font-medium text-white/85"}`}>
                        {doubles && <span className="w-12 text-right text-xs font-normal text-white/55">{row === 0 ? "Right" : "Left"}</span>}
                        <span className={receiving ? RECEIVER : ""}>{doubles ? people[i][p] ?? names[i] : names[i]}</span>
                        <span className="w-12 text-left">
                          {serving && <ShuttleMark className="h-6" />}
                        </span>
                      </span>
                    );
                  })}
                  {clubs[i] && <span className="text-sm text-white/70">{clubs[i]}</span>}
                </span>
                <span className="text-[clamp(5rem,28vw,10rem)] leading-none font-extrabold tabular-nums [font-stretch:75%]">{cur[i]}</span>
                <span className="text-sm text-white/75">Games won: {wins[i]}</span>
              </button>
            );
          })}
        </div>
      )}

      <footer className="grid gap-3 px-4 pb-5">
        <p className="flex items-center justify-center gap-4 text-xs text-white/60">
          <span className="flex items-center gap-1"><ShuttleMark className="h-4" /> serving</span>
          <span className={RECEIVER}>receiving</span>
          {games.length > 0 && <span>Games: {games.map((g) => g.join("-")).join(", ")}</span>}
        </p>
        {problem && (
          <div role="alert" className="rounded-lg bg-white p-3 text-sm text-destructive">
            {problem}
            {stale && <Button size="sm" className="mt-2 w-full" onClick={() => window.location.reload()}>Reload the latest score</Button>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-12 border-white/40 bg-transparent text-white hover:bg-white/10" onClick={takeBack} disabled={!undo.length || stale}>Undo last point</Button>
          <Button className="h-12 bg-asa-yellow text-asa-navy hover:bg-asa-yellow/90" onClick={finish} disabled={!complete || stale || finishing || (saving > 0 && !offline)}>
            {finishing && offline ? "Result kept: sends when online" : finishing ? "Confirming…" : "Confirm result"}
          </Button>
        </div>
        {offline && (
          <p role="status" className="rounded-lg bg-asa-yellow px-3 py-2 text-center text-sm font-bold text-asa-navy">
            No signal. Keep scoring: the score is kept on this phone and sends by itself when the connection is back.
          </p>
        )}
        <p className="text-center text-xs text-white/60" aria-live="polite">{offline ? "Offline: not sent yet" : saving > 0 ? "Saving…" : unsent || problem ? "Not saved yet" : "Saved"}</p>
      </footer>
    </main>
  );
}

/** Before each game: who serves first and, in doubles, which player of each side starts in the right service court. */
function ServeSetup({ game, names, people, doubles, clubs, category, first, prev, onStart, disabled }: {
  game: number; names: string[]; people: string[][]; doubles: boolean; clubs: [string, string]; category: string; first: Side; prev: number[] | null;
  onStart: (first: Side, right: [0 | 1, 0 | 1]) => void; disabled: boolean;
}) {
  const [server, setServer] = useState<Side>(first);
  const [right, setRight] = useState<[0 | 1, 0 | 1]>([0, 0]);
  const pick = "rounded-lg border-2 px-3 py-3 text-base font-semibold transition-colors";
  const on = "border-asa-yellow bg-asa-yellow text-asa-navy", off = "border-white/25 bg-white/5 text-white hover:bg-white/10";
  return (
    <div className="mx-auto grid w-full max-w-xl flex-1 content-center gap-6 p-4">
      {game === 1 && (
        <section aria-label="Announce the players" className="rounded-xl border border-white/20 bg-white/5 p-4">
          <p className="font-semibold text-asa-yellow">Announce the players</p>
          <p className="mb-3 text-sm text-white/70">{category}</p>
          {([0, 1] as const).map((i) => (
            <div key={i} className={i === 1 ? "mt-3 border-t border-white/15 pt-3" : ""}>
              <p className="text-lg font-bold leading-snug">{doubles ? people[i].join(" and ") || names[i] : names[i]}</p>
              <p className="text-white/75">{clubs[i] || "No club given"}</p>
            </div>
          ))}
        </section>
      )}
      {prev && <p className="text-center text-white/75">Game {game - 1} ended {prev[0]}-{prev[1]}. The winner usually serves first.</p>}
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Who serves first?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([1, 2] as Side[]).map((s) => (
            <button key={s} type="button" onClick={() => setServer(s)} aria-pressed={server === s} className={`${pick} ${server === s ? on : off}`}>
              {names[s - 1]}{clubs[s - 1] && <span className="block text-sm font-normal opacity-80">{clubs[s - 1]}</span>}
            </button>
          ))}
        </div>
      </fieldset>
      {doubles && ([1, 2] as Side[]).map((s) => (
        <fieldset key={s} className="grid gap-2">
          <legend className="mb-2 font-semibold">{s === server ? "Serving side" : "Receiving side"}: who stands in the right court?</legend>
          <div className="grid grid-cols-2 gap-2">
            {([0, 1] as const).map((p) => (
              <button key={p} type="button" aria-pressed={right[s - 1] === p} className={`${pick} ${right[s - 1] === p ? on : off}`}
                onClick={() => setRight((r) => (s === 1 ? [p, r[1]] : [r[0], p]))}>{people[s - 1][p] ?? `Player ${p + 1}`}</button>
            ))}
          </div>
        </fieldset>
      ))}
      <Button disabled={disabled} onClick={() => onStart(server, right)} className="h-14 bg-asa-yellow text-lg text-asa-navy hover:bg-asa-yellow/90">Start game {game}</Button>
    </div>
  );
}
