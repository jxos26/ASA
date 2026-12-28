import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand";
import { CourtBox, courtsOf } from "@/components/court-board";
import { LiveRefresh } from "@/components/live-refresh";
import { publicTournament } from "@/lib/public";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Live scoreboard: all courts" };

// The big screen (e.g. the cafe): every court at once, each with its live score, serve, red timer and what is next.
// One court's own TV: /tv/<tournament>/court/<number>.
async function Board({ params }: { params: PageProps<"/tv/[slug]">["params"] }) {
  const { slug } = await params;
  const t = await publicTournament(slug, { preview: true });       // staff can open a hidden tournament's board (e.g. a practice copy)
  if (!t) notFound();
  const { categories, labels } = await tournamentView(t);
  const { courts, live, next } = courtsOf(categories, t.court_count);
  const cols = courts.length <= 4 ? "grid-cols-2" : courts.length <= 6 ? "grid-cols-3" : courts.length <= 8 ? "grid-cols-4" : courts.length <= 10 ? "grid-cols-5" : "grid-cols-6";
  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-asa-navy p-4 text-white">
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} every={10} />
      <header className="mb-3 flex shrink-0 items-center gap-4">
        <Logo height={40} priority />
        <h1 className="truncate text-3xl font-extrabold [font-stretch:80%]">{t.name}</h1>
        <span className="ml-auto text-sm text-white/50">Live scores</span>
      </header>
      <div className={`grid min-h-0 flex-1 auto-rows-fr gap-3 ${cols}`}>
        {courts.map((c) => <CourtBox key={c} court={c} live={live(c)} next={next(c)} labels={labels} />)}
      </div>
    </main>
  );
}

export default function TvPage({ params }: PageProps<"/tv/[slug]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the scoreboard…</main>}><Board params={params} /></Suspense>;
}
