import { asa } from "@/lib/asa";
import type { Tournament } from "@/lib/types";

export const TOURNAMENT_COLUMNS = "id, slug, name, description, venue, starts_on, ends_on, reg_opens_at, reg_closes_at, status, rules, match_minutes, is_public, require_id_photo, photo_keep_days, version";
const COLUMNS = TOURNAMENT_COLUMNS;

/** Tournaments the public may see (signed-in staff would also see drafts through row-level security, so filter here too). */
export async function publicTournaments() {
  const { data, error } = await (await asa()).from("tournaments").select(COLUMNS)
    .eq("is_public", true).neq("status", "draft").order("starts_on", { ascending: false, nullsFirst: true });
  if (error) throw new Error(`Could not load tournaments: ${error.message}`);
  const all = (data ?? []) as Tournament[];
  const past = all.filter((t) => t.status === "completed" || t.status === "cancelled");
  const current = all.filter((t) => !past.includes(t)).reverse();          // soonest first
  return { current, past };
}

/** One public tournament by its link name, or null. */
export async function publicTournament(slug: string) {
  const { data } = await (await asa()).from("tournaments").select(COLUMNS).eq("slug", slug).eq("is_public", true).neq("status", "draft").maybeSingle();
  return (data as Tournament | null) ?? null;
}
