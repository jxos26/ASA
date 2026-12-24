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
