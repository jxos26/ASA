"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps a page current on match day: when any match of these categories changes in the database,
 * the page reloads its data (the database stays the source of truth). Every 30 seconds as a fallback.
 */
export function LiveRefresh({ categoryIds, every = 30 }: { categoryIds: string[]; every?: number }) {
  const router = useRouter();
  const key = categoryIds.join(",");
  useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 400); };   // many changes at once = one reload
    const supabase = createClient();
    const channel = supabase.channel(`matches:${key}`)
      .on("postgres_changes", { event: "*", schema: "asa", table: "matches", filter: `category_id=in.(${key})` }, soon)
      .subscribe();
    const poll = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, every * 1000);
    return () => { clearTimeout(timer); clearInterval(poll); void supabase.removeChannel(channel); };
  }, [key, every, router]);
  return null;
}
