"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** Reloads an Open Play board when its players or games change (every 20 seconds as a fallback). */
export function OpenPlayRefresh({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 300); };
    const supabase = createClient();
    const filter = `session_id=eq.${sessionId}`;
    const ch = supabase.channel(`op:${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "asa", table: "open_play_players", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "asa", table: "open_play_games", filter }, soon)
      .subscribe();
    const poll = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 20000);
    return () => { clearTimeout(timer); clearInterval(poll); void supabase.removeChannel(ch); };
  }, [sessionId, router]);
  return null;
}
