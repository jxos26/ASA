import { Bracket } from "@/components/bracket";
import { MatchLine } from "@/components/match-line";
import { StandingsTable } from "@/components/standings-table";
import type { CategoryView } from "@/lib/view";

const PLACE = ["", "Champion", "Runner-up", "Third place"];

/** A category's results: podium, group tables, the knockout bracket, and group matches. */
export function CategoryDraw({ v, labels, podium = true }: { v: CategoryView; labels: Record<string, string>; podium?: boolean }) {
  const groupMatches = v.matches.filter((m) => m.kind === "group");
  const extra = v.matches.filter((m) => m.kind === "extra");
  const ko = v.matches.filter((m) => m.kind === "knockout");
  const through = ko.length ? new Set(ko.flatMap((m) => [m.entry1_id, m.entry2_id]).filter((x): x is string => !!x)) : undefined;
  if (!v.matches.length) return <p className="text-muted-foreground">The draw is published here once registration closes.</p>;
  return (
    <div className="space-y-6">
      {podium && v.podium.length > 0 && (
        <ol className="flex flex-wrap gap-3" aria-label="Podium">
          {v.podium.map((p) => (
            <li key={p.entry_id + p.place} className={`rounded-md px-4 py-3 ${p.place === 1 ? "bg-asa-yellow text-asa-navy" : "border bg-card"}`}>
              <span className="block text-xs font-semibold">{PLACE[p.place] ?? `Place ${p.place}`}</span>
              <span className="text-lg font-bold">{p.label}</span>
            </li>
          ))}
        </ol>
      )}
      {v.tables.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {v.tables.map((t) => (
            <StandingsTable key={t.group ?? 0} title={t.group ? `Group ${t.group}` : "Table"} rows={t.rows}
              advance={v.category.format === "groups_knockout" ? v.category.advance : undefined} through={through} />
          ))}
        </div>
      )}
      <Bracket matches={v.matches} labels={labels} lastRound={v.lastRound} />
      {groupMatches.length > 0 && (
        <details className="rounded-md border bg-card p-3" open={v.category.format === "round_robin"}>
          <summary className="cursor-pointer font-semibold">{v.category.format === "groups_knockout" ? "Group matches" : "All matches"} ({groupMatches.length})</summary>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {groupMatches.map((m) => <MatchLine key={m.id} m={m} labels={labels} lastRound={v.lastRound} />)}
          </div>
        </details>
      )}
      {extra.length > 0 && (
        <div className="grid gap-2 md:grid-cols-3">{extra.map((m) => <MatchLine key={m.id} m={m} labels={labels} lastRound={v.lastRound} />)}</div>
      )}
    </div>
  );
}
