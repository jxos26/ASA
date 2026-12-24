import { roundName, when } from "@/lib/format";
import type { Match } from "@/lib/types";

const OUTCOME = { walkover: "Walkover", retired: "Retired", disqualified: "Disqualified", played: "" } as const;

/** One match: both sides with their game scores, the winner in bold, and where/when or whether it is live. */
export function MatchLine({ m, labels, lastRound, showRound = true }: { m: Match; labels: Record<string, string>; lastRound: number; showRound?: boolean }) {
  const side = (n: 1 | 2) => {
    const id = n === 1 ? m.entry1_id : m.entry2_id;
    const won = m.status === "finished" && m.winner_slot === n;
    return (
      <div className={`flex items-center justify-between gap-3 ${won ? "font-bold" : m.status === "finished" ? "text-muted-foreground" : ""}`}>
        <span className="min-w-0 truncate">{id ? labels[id] ?? "Withdrawn" : <span className="text-muted-foreground italic">To be decided</span>}</span>
        <span className="flex gap-2 tabular-nums">{m.games.map((g, i) => <span key={i} className="w-6 text-right">{g[n - 1]}</span>)}</span>
      </div>
    );
  };
  const live = m.status === "in_progress";
  return (
    <div className={`rounded-md border bg-card p-3 text-sm ${live ? "border-asa-red/60 ring-1 ring-asa-red/30" : ""}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{showRound ? roundName(m, lastRound) : ""}</span>
        <span>
          {live ? <span className="font-semibold text-destructive">Live{m.court ? `, court ${m.court}` : ""}</span>
            : m.status === "finished" ? (OUTCOME[m.outcome ?? "played"] || "Final")
            : [m.court && `Court ${m.court}`, when(m.scheduled_at)].filter(Boolean).join(", ")}
        </span>
      </div>
      {side(1)}
      {side(2)}
    </div>
  );
}
