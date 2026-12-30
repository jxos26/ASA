import { MatchTimer, RECEIVER, ShuttleMark } from "@/components/live-match";
import { roundName, when } from "@/lib/format";
import { currentServe, playersOf } from "@/lib/serve";
import type { Match } from "@/lib/types";
import type { CategoryView } from "@/lib/view";

export type CourtMatch = { m: Match; cat: string; last: number };

/** Every match of a tournament with its category name, and the court numbers to show (1..court_count, plus any others in use). */
export function courtsOf(categories: CategoryView[], courtCount: number) {
  return courtsFrom(categories.flatMap((v) => v.matches.map((m) => ({ m, cat: v.category.name, last: v.lastRound }))), courtCount);
}

/** The same from a plain list of matches (the TV boards update this list live in the browser: live-board.tsx). */
export function courtsFrom(all: CourtMatch[], courtCount: number) {
  const named = new Set(all.map((x) => x.m.court?.trim()).filter(Boolean) as string[]);
  const courts = Array.from({ length: courtCount }, (_, i) => String(i + 1));
  for (const c of [...named].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) if (!courts.includes(c)) courts.push(c);
  const on = (court: string) => all.filter((x) => x.m.court?.trim() === court);
  return {
    all, courts,
    live: (court: string) => on(court).filter((x) => x.m.status === "in_progress").sort((a, b) => (b.m.started_at ?? "").localeCompare(a.m.started_at ?? ""))[0],
    next: (court: string) => on(court).filter((x) => x.m.status === "ready").sort((a, b) => (a.m.scheduled_at ?? "9").localeCompare(b.m.scheduled_at ?? "9")),
  };
}

/** One side of a live match: each player's name, with the shuttle beside the server (solid) or receiver (outline). */
function SideNames({ label, side, m, big }: { label: string; side: 1 | 2; m: Match; big: boolean }) {
  const cur = m.games.at(-1) ?? [0, 0];
  const s = currentServe(m.serve, m.games.length);
  const g = m.serve?.games?.[Math.max(m.games.length, 1) - 1];
  const known = s && g && g.rallies.length === cur[0] + cur[1];
  const names = playersOf(label);
  return (
    <span className="flex min-w-0 flex-col">
      {(names.length ? names : [label]).map((n, p) => {
        const serving = known && s.server.side === side && (names.length < 2 || s.server.player === p);
        const receiving = known && s.receiver.side === side && (names.length < 2 || s.receiver.player === p);
        return (
          <span key={p} className="flex min-w-0 items-center gap-2">
            <span className={`truncate ${receiving ? RECEIVER : ""}`}>{n}</span>
            {serving && <ShuttleMark className={big ? "h-[0.8em]" : "h-[0.85em]"} />}
            {serving && <span className="sr-only">(serving)</span>}
            {receiving && <span className="sr-only">(receiving)</span>}
          </span>
        );
      })}
    </span>
  );
}

/** One court: the match being played with its live score, serve and red timer, and what is next on this court. */
export function CourtBox({ court, live, next, labels, clubs = {}, big = false }: {
  court: string; live?: CourtMatch; next: CourtMatch[]; labels: Record<string, string>; clubs?: Record<string, string>; big?: boolean;
}) {
  const name = (id: string | null) => (id ? labels[id] ?? "Withdrawn" : "To be decided");
  const m = live?.m, cur = m?.games.at(-1) ?? [0, 0];
  const upcoming = next.slice(0, big ? 3 : 1);
  return (
    <section aria-label={`Court ${court}`} className={`flex min-h-0 flex-col overflow-hidden rounded-2xl ring-1 ${m ? "bg-white/[0.08] ring-asa-yellow/40" : "bg-white/[0.04] ring-white/10"} ${big ? "p-4 sm:p-8" : "p-4"}`}>
      <header className="flex items-center justify-between gap-3">
        <h2 className={`font-extrabold [font-stretch:80%] ${big ? "text-3xl sm:text-5xl" : "text-2xl"}`}>Court {court}</h2>
        {m && <MatchTimer since={m.started_at} className={big ? "text-2xl sm:text-4xl" : "text-xl"} />}
      </header>
      {m && live ? (
        <div className="flex flex-1 flex-col justify-center py-2">
          <p className={`truncate text-white/60 ${big ? "mb-2 text-base sm:mb-4 sm:text-2xl" : "mb-1 text-sm"}`}>{live.cat}, {roundName(m, live.last)}</p>
          {([1, 2] as const).map((side) => (
            <div key={side} className={`flex items-center justify-between gap-3 font-semibold ${side === 2 ? "border-t border-white/25" : ""} ${big ? "py-[0.35em] text-[clamp(1.4rem,4.5vw,4.5rem)] leading-tight" : "py-2.5 text-lg leading-snug sm:text-xl"}`}>
              <span className="flex min-w-0 flex-col">
                <SideNames label={name(side === 1 ? m.entry1_id : m.entry2_id)} side={side} m={m} big={big} />
                {clubs[(side === 1 ? m.entry1_id : m.entry2_id) ?? ""] && (
                  <span className={`truncate font-normal text-white/60 ${big ? "mt-1 text-[0.45em]" : "text-sm"}`}>{clubs[(side === 1 ? m.entry1_id : m.entry2_id)!]}</span>
                )}
              </span>
              <span className="flex shrink-0 items-baseline gap-3 tabular-nums">
                {m.games.slice(0, -1).map((g, i) => <span key={i} className={`text-white/45 ${big ? "text-[0.6em]" : "text-base"}`}>{g[side - 1]}</span>)}
                <span className={`min-w-[2ch] text-right font-extrabold text-asa-yellow ${big ? "text-[1.6em]" : "text-3xl"}`}>{cur[side - 1]}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className={`flex flex-1 items-center text-white/40 ${big ? "text-2xl sm:text-4xl" : "text-lg"}`}>Court free</p>
      )}
      <footer className={`mt-2 border-t border-white/10 pt-2 text-white/70 ${big ? "text-sm sm:text-2xl" : "text-xs"}`}>
        {upcoming.length ? upcoming.map((x, i) => (
          <p key={x.m.id} className="truncate">
            <span className="font-semibold text-asa-blue">{i === 0 ? "Next" : "Then"}:</span> {name(x.m.entry1_id)} vs {name(x.m.entry2_id)}
            <span className="text-white/45">, {x.cat}{x.m.scheduled_at ? `, ${when(x.m.scheduled_at)}` : ""}</span>
          </p>
        )) : <p className="text-white/40">Nothing else scheduled here yet</p>}
      </footer>
    </section>
  );
}
