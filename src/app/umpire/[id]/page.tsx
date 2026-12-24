import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { myMatches } from "../data";
import { Scorer } from "./scorer";

export const metadata: Metadata = { title: "Scoring" };

async function MatchScorer({ params }: { params: PageProps<"/umpire/[id]">["params"] }) {
  const { id } = await params;
  const match = (await myMatches(`/umpire/${id}`)).find((m) => m.match_id === id);
  if (!match) notFound();                       // not assigned to you, already finished, or does not exist
  return <Scorer match={match} />;
}

export default function ScorePage({ params }: PageProps<"/umpire/[id]">) {
  return (
    <Suspense fallback={<main className="flex min-h-dvh items-center justify-center bg-asa-navy text-white/75">Loading the match…</main>}>
      <MatchScorer params={params} />
    </Suspense>
  );
}
