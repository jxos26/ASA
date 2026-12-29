import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.arimaosportsacademy.com";

// Public pages and every public tournament. Read with the public key and no cookies, so it can be cached.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { db: { schema: "asa" }, auth: { persistSession: false } });
  const { data } = await db.from("tournaments").select("slug").eq("is_public", true).neq("status", "draft");
  return [
    ...["", "/tournaments", "/about", "/open-play", "/privacy"].map((p) => ({ url: `${SITE}${p}` })),
    ...(data ?? []).flatMap((t) => [`/tournaments/${t.slug}`, `/tournaments/${t.slug}/schedule`].map((p) => ({ url: `${SITE}${p}` }))),
  ];
}
