import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

/** Supabase for Server Components and Server Actions, signed in as the visitor (their cookies). */
export async function createClient() {
  // Signed-in data is per visitor, never prerendered. Supabase reads the clock (Date.now) to check the session,
  // which Next.js only allows after the request has started (docs: messages/blocking-prerender-current-time).
  await connection();
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        // Server Components cannot set cookies. That is fine: proxy.ts refreshes the session on every request.
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {}
      },
    },
  });
}
