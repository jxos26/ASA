import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase with the secret key: bypasses row-level security. Server code only (the import above stops it
 * from ever reaching a browser). Used for public registration after the anti-bot check, ID photo storage,
 * and the photo clean-up. Everything else runs as the signed-in visitor.
 */
export function adminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || key.endsWith("xxx")) throw new Error("SUPABASE_SECRET_KEY is not set on the server.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
