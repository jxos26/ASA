import type { Rules } from "@/lib/scoring";

// Shared by the server pages and the scoring screen in the browser (so no server-only imports here).

/** One row of asa.my_matches() (supabase-step35.sql): a match assigned to the signed-in umpire. */
export type UmpireMatch = {
  match_id: string;
  tournament: string;
  category: string;
  kind: "knockout" | "group" | "extra";
  group_no: number | null;
  round: number;
  match_no: number;
  court: string | null;
  scheduled_at: string | null;
  status: "ready" | "in_progress";
  games: number[][];
  version: number;
  side1: string | null;
  side2: string | null;
  rules: Rules;
  started_at: string | null;
  serve: import("@/lib/serve").Serve | null;
  discipline: "singles" | "doubles";
};

export function matchLabel(m: Pick<UmpireMatch, "kind" | "round" | "match_no" | "group_no">) {
  if (m.kind === "extra") return `Extra match ${m.match_no}`;
  return `${m.group_no ? `Group ${m.group_no}, round` : "Round"} ${m.round}, match ${m.match_no}`;
}
