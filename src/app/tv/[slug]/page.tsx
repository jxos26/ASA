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
  // phones and tablets: 1-2 columns and the page scrolls; big screens: every court fits on one screen
  const cols = courts.length <= 4 ? "lg:grid-cols-2" : courts.length <= 6 ? "lg:grid-cols-3" : courts.length <= 8 ? "lg:grid-cols-4" : courts.length <= 10 ? "lg:grid-cols-5" : "lg:grid-cols-6";
  return (
    <main className="flex min-h-dvh flex-col bg-asa-navy p-3 text-white sm:p-4 lg:h-dvh lg:overflow-hidden">
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} every={10} />
      <header className="mb-3 flex shrink-0 items-center gap-3 sm:gap-4">
        <Logo height={40} priority />
        <h1 className="min-w-0 truncate text-xl font-extrabold [font-stretch:80%] sm:text-3xl">{t.name}</h1>
        <span className="ml-auto hidden shrink-0 text-sm text-white/50 sm:inline">Live scores</span>
      </header>
      <div className={`grid gap-3 sm:grid-cols-2 lg:min-h-0 lg:flex-1 lg:auto-rows-fr ${cols}`}>
        {courts.map((c) => <CourtBox key={c} court={c} live={live(c)} next={next(c)} labels={labels} />)}
      </div>
    </main>
  );
}

export default function TvPage({ params }: PageProps<"/tv/[slug]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the scoreboard…</main>}><Board params={params} /></Suspense>;
}
