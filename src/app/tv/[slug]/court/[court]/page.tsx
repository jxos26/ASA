import type { Metadata } from "next";
import { Suspense } from "react";
import { courtsOf } from "@/components/court-board";
import { LiveBoard } from "@/components/live-board";
import { loadBoard } from "@/lib/tournament-page";

export const metadata: Metadata = { title: "Live scoreboard: one court" };

// The TV beside one court, live (components/tv-boards.tsx, CourtTv): the match being played, or the next one.
async function OneCourt({ params }: { params: PageProps<"/tv/[slug]/court/[court]">["params"] }) {
  const { slug, court } = await params;
  const { t, categories, labels, clubs } = await loadBoard(slug);
  const { all } = courtsOf(categories, t.court_count);
  return <LiveBoard name={t.name} initial={all} courtCount={t.court_count} labels={labels} clubs={clubs} only={decodeURIComponent(court).trim()} />;
}

export default function CourtTvPage({ params }: PageProps<"/tv/[slug]/court/[court]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the court…</main>}><OneCourt params={params} /></Suspense>;
}
