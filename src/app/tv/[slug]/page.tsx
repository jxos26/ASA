import type { Metadata } from "next";
import { Suspense } from "react";
import { courtsOf } from "@/components/court-board";
import { LiveBoard } from "@/components/live-board";
import { loadBoard } from "@/lib/tournament-page";

export const metadata: Metadata = { title: "Live scoreboard: all courts" };

// The big screen (e.g. the cafe): every court at once, live (components/tv-boards.tsx, BigTv).
// One court's own TV: /tv/<tournament>/court/<number>.
async function Board({ params }: { params: PageProps<"/tv/[slug]">["params"] }) {
  const { slug } = await params;
  const { t, categories, labels, clubs } = await loadBoard(slug);        // signed-out screens share the brief cache; staff can open a hidden board
  const { all } = courtsOf(categories, t.court_count);
  return <LiveBoard name={t.name} initial={all} courtCount={t.court_count} labels={labels} clubs={clubs} />;
}

export default function TvPage({ params }: PageProps<"/tv/[slug]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the scoreboard…</main>}><Board params={params} /></Suspense>;
}
