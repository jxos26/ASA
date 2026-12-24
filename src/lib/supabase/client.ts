import { createBrowserClient } from "@supabase/ssr";

/** Supabase in the browser, sharing the signed-in session through cookies. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
}

/** A database error in plain words. "stale" = someone else saved first (SQLSTATE PT409 from step 35). */
export function explain(error: { code?: string; message: string } | null) {
  if (!error) return null;
  if (error.code === "PT409") return { stale: true, message: error.message };
  if (error.code === "PT403") return { stale: false, message: error.message };
  if (/fetch|network/i.test(error.message)) return { stale: false, message: "No connection. The score is kept on this phone and saves with your next tap or when you confirm the result." };
  return { stale: false, message: error.message };
}
