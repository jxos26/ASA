"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { gameState, matchState } from "@/lib/scoring";
import { createClient, explain } from "@/lib/supabase/client";
import { matchLabel, type UmpireMatch } from "../match";

// Tap a side to give it the point. Every change is saved to the database, which checks it again (asa.save_score).
// Saves go one at a time in order, each carrying the match version, so a second phone can never silently overwrite this one.
export function Scorer({ match }: { match: UmpireMatch }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const rules = match.rules;
  const [games, setGames] = useState<number[][]>(match.games);
  const [undo, setUndo] = useState<number[][][]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(0);
  const version = useRef(match.version);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const state = matchState(games, rules);
  const complete = state.ok && state.complete;
  const wins = state.ok ? state.wins : [0, 0];
  const current = games.at(-1) ?? [0, 0];
  const names = [match.side1 ?? "Side 1", match.side2 ?? "Side 2"];

  function save(next: number[][], finish: boolean) {
    queue.current = queue.current.then(async () => {
      setSaving((n) => n + 1);
      const { data, error } = await supabase.schema("asa").rpc("save_score", {
        p_match: match.match_id, p_games: next, p_version: version.current, p_finish: finish,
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

  function change(next: number[][]) {
    setUndo((u) => [...u, games]);
    setGames(next);
    void save(next, false);
  }

  function point(side: 0 | 1) {
    if (complete || stale) return;
    const next = games.map((g) => [...g]);
    const last = next.at(-1);
    if (!last || typeof gameState(last[0], last[1], rules) === "number") next.push([0, 0]);   // previous game is over: start the next
    next[next.length - 1][side]++;
    if (matchState(next, rules).ok) change(next);
  }

  function takeBack() {
    if (!undo.length || stale) return;
    const prev = undo[undo.length - 1];
    setUndo((u) => u.slice(0, -1));
    setGames(prev);
    void save(prev, false);
  }

  async function finish() {
    if (await save(games, true)) router.push("/umpire");
  }

  const gameNo = Math.max(games.length, 1);
  const gameOver = games.length > 0 && typeof gameState(current[0], current[1], rules) === "number";

  return (
    <main className="flex min-h-dvh flex-col bg-asa-navy text-white">
      <header className="flex items-center justify-between gap-3 px-4 pt-3 text-sm text-white/75">
        <Link href="/umpire" className="shrink-0 whitespace-nowrap rounded px-1 py-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white">
          ← My matches
        </Link>
        <span className="text-right">{match.category}, {matchLabel(match)}{match.court ? `, court ${match.court}` : ""}</span>
      </header>

      <p className="px-4 pt-2 text-center text-base font-semibold text-asa-yellow" aria-live="polite">
        {complete ? `Match over: ${names[(state.ok && state.winner === 2) ? 1 : 0]} wins` : gameOver ? `Game ${gameNo} over. Tap a side to start game ${gameNo + 1}.` : `Game ${gameNo}`}
      </p>

      <div className="grid flex-1 grid-rows-2 gap-3 p-4">
        {[0, 1].map((side) => (
          <button
            key={side}
            type="button"
            onClick={() => point(side as 0 | 1)}
            disabled={complete || stale}
            aria-label={`Point to ${names[side]}. Now ${current[side]} to ${current[1 - side]}.`}
            className={`flex flex-col items-center justify-center rounded-xl border-2 px-3 transition-colors active:scale-[0.99] disabled:opacity-60 focus-visible:outline-4 focus-visible:outline-asa-yellow ${
              side === 0 ? "border-asa-blue/70 bg-asa-blue/15 active:bg-asa-blue/30" : "border-asa-purple/80 bg-asa-purple/20 active:bg-asa-purple/35"
            }`}
          >
            <span className="text-center text-lg font-semibold leading-tight">{names[side]}</span>
            <span className="text-[clamp(5rem,30vw,10rem)] font-extrabold leading-none tabular-nums [font-stretch:75%]">{current[side]}</span>
            <span className="text-sm text-white/75">Games won: {wins[side]}</span>
          </button>
        ))}
      </div>

      <footer className="grid gap-3 px-4 pb-5">
        {games.length > 1 && <p className="text-center text-sm text-white/75">Games: {games.map((g) => g.join("-")).join(", ")}</p>}
        {problem && (
          <div role="alert" className="rounded-lg bg-white p-3 text-sm text-destructive">
            {problem}
            {stale && (
              <Button size="sm" className="mt-2 w-full" onClick={() => window.location.reload()}>
                Reload the latest score
              </Button>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-12 border-white/40 bg-transparent text-white hover:bg-white/10" onClick={takeBack} disabled={!undo.length || stale}>
            Undo last point
          </Button>
          <Button className="h-12 bg-asa-yellow text-asa-navy hover:bg-asa-yellow/90" onClick={finish} disabled={!complete || stale || saving > 0}>
            Confirm result
          </Button>
        </div>
        <p className="text-center text-xs text-white/60">{saving > 0 ? "Saving…" : problem ? "Not saved yet" : "Saved"}</p>
      </footer>
    </main>
  );
}
