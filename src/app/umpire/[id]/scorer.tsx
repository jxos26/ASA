"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { MatchTimer, ShuttleMark } from "@/components/live-match";
import { Button } from "@/components/ui/button";
import { gameState, matchState } from "@/lib/scoring";
import { playersOf, serveNow, type Serve, type ServeGame, type Side } from "@/lib/serve";
import { createClient, explain } from "@/lib/supabase/client";
import { matchLabel, type UmpireMatch } from "../match";

type Snap = { games: number[][]; serve: Serve };

// Tap a side to give it the point. Every change is saved to the database, which checks it again (asa.save_score),
// together with the rally order, so the TV boards can show who serves. Saves go one at a time in order, each carrying
// the match version, so a second phone can never silently overwrite this one.
export function Scorer({ match }: { match: UmpireMatch }) {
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
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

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

  function save(next: number[][], finish: boolean, srv: Serve) {
    queue.current = queue.current.then(async () => {
      setSaving((n) => n + 1);
      const { data, error } = await supabase.schema("asa").rpc("save_score", {
        p_match: match.match_id, p_games: next, p_version: version.current, p_finish: finish, p_serve: srv,
      });
      setSaving((n) => n - 1);
      const e = explain(error);
      if (e) {
        setProblem(e.message);
        if (e.stale) setStale(true);
        return false;
      }
      version.current = data as number;
      setProblem(null);
      return true;
    });
    return queue.current;
  }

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
    if (await save(games, true, serve)) router.push("/umpire");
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

      {needSetup ? (
        <ServeSetup key={idx} game={idx + 1} names={names} people={people} doubles={doubles}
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
                        <span>{doubles ? people[i][p] ?? names[i] : names[i]}</span>
                        <span className="w-12 text-left">
                          {serving && <ShuttleMark className="size-6 text-asa-yellow" />}
                          {receiving && <ShuttleMark receiver className="size-6 text-white" />}
                        </span>
                      </span>
                    );
                  })}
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
          <span className="flex items-center gap-1"><ShuttleMark className="size-4 text-asa-yellow" /> serving</span>
          <span className="flex items-center gap-1"><ShuttleMark receiver className="size-4" /> receiving</span>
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
          <Button className="h-12 bg-asa-yellow text-asa-navy hover:bg-asa-yellow/90" onClick={finish} disabled={!complete || stale || saving > 0}>Confirm result</Button>
        </div>
        <p className="text-center text-xs text-white/60">{saving > 0 ? "Saving…" : problem ? "Not saved yet" : "Saved"}</p>
      </footer>
    </main>
  );
}

/** Before each game: who serves first and, in doubles, which player of each side starts in the right service court. */
function ServeSetup({ game, names, people, doubles, first, prev, onStart, disabled }: {
  game: number; names: string[]; people: string[][]; doubles: boolean; first: Side; prev: number[] | null;
  onStart: (first: Side, right: [0 | 1, 0 | 1]) => void; disabled: boolean;
}) {
  const [server, setServer] = useState<Side>(first);
  const [right, setRight] = useState<[0 | 1, 0 | 1]>([0, 0]);
  const pick = "rounded-lg border-2 px-3 py-3 text-base font-semibold transition-colors";
  const on = "border-asa-yellow bg-asa-yellow text-asa-navy", off = "border-white/25 bg-white/5 text-white hover:bg-white/10";
  return (
    <div className="mx-auto grid w-full max-w-xl flex-1 content-center gap-6 p-4">
      {prev && <p className="text-center text-white/75">Game {game - 1} ended {prev[0]}-{prev[1]}. The winner usually serves first.</p>}
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Who serves first?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([1, 2] as Side[]).map((s) => (
            <button key={s} type="button" onClick={() => setServer(s)} aria-pressed={server === s} className={`${pick} ${server === s ? on : off}`}>{names[s - 1]}</button>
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
