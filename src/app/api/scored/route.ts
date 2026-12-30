import { revalidateTag } from "next/cache";
import { PUBLIC_TAG } from "@/lib/public-cache";
import { createClient } from "@/lib/supabase/server";

// The umpire's phone calls this after each saved point, so the public pages and TV boards (public-cache.ts) show the
// new score at once instead of after their 30 seconds. Signed-in staff only. Clearing the cache is all it does.
export async function POST() {
  const { data } = await (await createClient()).auth.getClaims();
  if (!data) return new Response(null, { status: 401 });
  revalidateTag(PUBLIC_TAG, { expire: 0 });
  return new Response(null, { status: 204 });
}
