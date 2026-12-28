import { asa } from "@/lib/asa";
import type { Tournament } from "@/lib/types";

export const TOURNAMENT_COLUMNS = "id, slug, name, description, venue, starts_on, ends_on, reg_opens_at, reg_closes_at, status, rules, match_minutes, is_public, require_id_photo, photo_keep_days, poster_path, fee_note, payment_info, payment_qr_path, petition_closes_at, court_count, schedule_days, schedule_public, start_time, version";
const COLUMNS = TOURNAMENT_COLUMNS;

/** Tournaments the public may see (signed-in staff would also see drafts through row-level security, so filter here too). */
export async function publicTournaments() {
  const { data, error } = await (await asa()).from("tournaments").select(COLUMNS)
    .eq("is_public", true).neq("status", "draft").order("starts_on", { ascending: false, nullsFirst: true });
  if (error) throw new Error(`Could not load tournaments: ${error.message}`);
  const all = (data ?? []) as (Tournament & { categories: string[] })[];
  const { data: cats } = await (await asa()).from("categories").select("tournament_id, name")
    .in("tournament_id", all.length ? all.map((t) => t.id) : ["00000000-0000-0000-0000-000000000000"]).order("sort").order("name");
  for (const t of all) t.categories = (cats ?? []).filter((c) => c.tournament_id === t.id).map((c) => c.name);
  const past = all.filter((t) => t.status === "completed" || t.status === "cancelled");
  const current = all.filter((t) => !past.includes(t)).reverse();          // soonest first
  return { current, past };
}

/**
 * One public tournament by its link name, or null. With preview, staff who run it also get it while it is hidden
 * (row-level security still keeps hidden tournaments from everyone else).
 */
export async function publicTournament(slug: string, { preview = false } = {}) {
  let q = (await asa()).from("tournaments").select(COLUMNS).eq("slug", slug);
  if (!preview) q = q.eq("is_public", true).neq("status", "draft");
  const { data } = await q.maybeSingle();
  return (data as Tournament | null) ?? null;
}
