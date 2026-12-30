import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UmpireMatch } from "./match";

export { matchLabel, type UmpireMatch } from "./match";



/** The signed-in umpire's playable matches. Sends visitors who are not signed in to the sign-in page. */
export async function myMatches(back: string): Promise<UmpireMatch[]> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth) redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  const { data, error } = await supabase.schema("asa").rpc("my_matches");
  if (error) throw new Error(`Could not load your matches: ${error.message}`);
  return (data ?? []) as UmpireMatch[];
}

export type FinishedMatch = Pick<UmpireMatch, "match_id" | "tournament" | "category" | "kind" | "group_no" | "round" | "match_no" | "court" | "scheduled_at" | "games" | "side1" | "side2">
  & { finished_at: string | null; outcome: string; winner_slot: 1 | 2 };

/** The signed-in umpire's matches that ended in the last 3 days (empty until 20261231110000_my_finished.sql has run). */
export async function myFinished(): Promise<FinishedMatch[]> {
  const { data } = await (await createClient()).schema("asa").rpc("my_finished_matches");
  return (data ?? []) as FinishedMatch[];
}
