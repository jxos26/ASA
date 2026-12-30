import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { clubLine } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { myMatches } from "../data";
import { Scorer } from "./scorer";

export const metadata: Metadata = { title: "Scoring" };

/** Each side's club(s), for the umpire to announce the players (from the tournament's list of registered names). */
async function clubsOf(matchId: string): Promise<[string, string]> {
  const db = (await createClient()).schema("asa");
  const { data: m } = await db.from("matches").select("entry1_id, entry2_id, category_id").eq("id", matchId).maybeSingle();
  if (!m) return ["", ""];
  const { data: c } = await db.from("categories").select("tournament_id").eq("id", m.category_id).maybeSingle();
  const { data: reg } = c ? await db.rpc("public_entries", { p_tournament: c.tournament_id }) : { data: [] };
  const club = (e: string | null) => clubLine(((reg ?? []) as { entry_id: string; clubs: string }[]).find((r) => r.entry_id === e)?.clubs);
  return [club(m.entry1_id), club(m.entry2_id)];
}

async function MatchScorer({ params }: { params: PageProps<"/umpire/[id]">["params"] }) {
  const { id } = await params;
  const match = (await myMatches(`/umpire/${id}`)).find((m) => m.match_id === id);
  if (!match) notFound();                       // not assigned to you, already finished, or does not exist
  return <Scorer match={match} clubs={await clubsOf(id)} />;
}

export default function ScorePage({ params }: PageProps<"/umpire/[id]">) {
  return (
    <Suspense fallback={<main className="flex min-h-dvh items-center justify-center bg-asa-navy text-white/75">Loading the match…</main>}>
      <MatchScorer params={params} />
    </Suspense>
  );
}
