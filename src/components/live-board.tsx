"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { courtsFrom, type CourtMatch } from "@/components/court-board";
import { BigTv, CourtTv } from "@/components/tv-boards";
import { createClient } from "@/lib/supabase/client";
import type { Match } from "@/lib/types";

// The TV boards, live. When an umpire saves a point, the database sends the changed match to every TV at once
// (Supabase Realtime); the score shows straight away from that message, without reloading the page. Each match carries
// a version, so a slower, older copy (a page reload) can never put an earlier score back. The page still reloads every
// 30 seconds, and at once when matches are added or removed (a knockout made), for everything else.
export function LiveBoard({ name, initial, courtCount, labels, clubs, only }: {
  name: string; initial: CourtMatch[]; courtCount: number; labels: Record<string, string>; clubs: Record<string, string>; only?: string;
}) {
  const router = useRouter();
  const [fresh, setFresh] = useState<Record<string, Partial<Match> & { version: number }>>({});   // newest rows from the live messages
  const key = [...new Set(initial.map((x) => x.m.category_id))].sort().join(",");

  useEffect(() => {
    if (!key) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 400); };
    const supabase = createClient();
    const channel = supabase.channel(`board:${key}`)
      .on("postgres_changes", { event: "*", schema: "asa", table: "matches", filter: `category_id=in.(${key})` }, (msg) => {
        const row = msg.new as Partial<Match> & { id?: string; version?: number };
        if (msg.eventType === "UPDATE" && row.id && typeof row.version === "number") {
          const id = row.id, version = row.version;
          setFresh((f) => ((f[id]?.version ?? -1) >= version ? f : { ...f, [id]: { ...row, version } }));
        } else reload();                                    // a match added or removed: reload the page
      })
      .subscribe();
    const poll = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 30_000);
    return () => { clearTimeout(timer); clearInterval(poll); void supabase.removeChannel(channel); };
  }, [key, router]);

  // the page's copy, with any newer live version laid over it
  const all = initial.map((x) => {
    const f = fresh[x.m.id];
    return f && f.version > x.m.version ? { ...x, m: { ...x.m, ...f } as Match } : x;
  });
  const { courts, live, next } = courtsFrom(all, courtCount);
  return only ? <CourtTv court={only} live={live(only)} next={next(only)} labels={labels} clubs={clubs} />
    : <BigTv name={name} courts={courts} liveOf={live} nextOf={next} labels={labels} clubs={clubs} />;
}
