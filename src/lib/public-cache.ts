// The public tournament data, cached briefly and shared by every signed-out visitor (players, parents, TV boards).
// Read with the public key and no cookies, so everyone gets the same answer. Cleared at once (PUBLIC_TAG) whenever
// staff change something, a player registers, or an umpire saves a point; otherwise it refreshes every 30 seconds.
// Signed-in staff never use it: they always read live (and also see their hidden tournaments).
import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import type { Tournament } from "@/lib/types";
import { tournamentView, type Db } from "@/lib/view";

export const PUBLIC_TAG = "public-tournament-data";

const anon = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { db: { schema: "asa" }, auth: { persistSession: false } }).schema("asa") as unknown as Db;

/** A public tournament with its draws, results and registered names, or null when it is not public. */
export async function cachedTournament(slug: string) {
  "use cache";
  cacheTag(PUBLIC_TAG);
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });
  const db = anon();
  const { data } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("slug", slug).eq("is_public", true).neq("status", "draft").maybeSingle();
  if (!data) return null;
  const t = data as Tournament;
  const [view, { data: reg }] = await Promise.all([tournamentView(t, db), db.rpc("public_entries", { p_tournament: t.id })]);
  return { t, view, reg: reg ?? [] };
}
