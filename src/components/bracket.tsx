import { MatchLine } from "@/components/match-line";
import { roundName } from "@/lib/format";
import type { Match } from "@/lib/types";

/** A knockout bracket: one column per round, scrolling sideways on small screens. */
export function Bracket({ matches, labels, lastRound }: { matches: Match[]; labels: Record<string, string>; lastRound: number }) {
  const ko = matches.filter((m) => m.kind === "knockout");
  if (!ko.length) return null;
  const rounds = [...new Set(ko.map((m) => m.round))].sort((a, b) => a - b);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2" role="region" aria-label="Knockout bracket" tabIndex={0}>
      <div className="flex min-w-max gap-4">
        {rounds.map((r) => {
          const col = ko.filter((m) => m.round === r).sort((a, b) => a.position - b.position);
          return (
            <section key={r} className="flex w-64 flex-col">
              <h4 className="mb-2 text-sm font-semibold text-muted-foreground">{roundName(col[0], lastRound)}</h4>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {col.map((m) => <MatchLine key={m.id} m={m} labels={labels} lastRound={lastRound} showRound={false} />)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
