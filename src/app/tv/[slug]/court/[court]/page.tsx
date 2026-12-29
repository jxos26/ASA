import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand";
import { CourtBox, courtsOf } from "@/components/court-board";
import { LiveRefresh } from "@/components/live-refresh";
import { publicTournament } from "@/lib/public";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Live scoreboard: one court" };

// The TV beside one court: that court's match, large, with the serve, the red timer and the next matches on this court.
async function OneCourt({ params }: { params: PageProps<"/tv/[slug]/court/[court]">["params"] }) {
  const { slug, court } = await params;
  const t = await publicTournament(slug, { preview: true });
  if (!t) notFound();
  const { categories, labels } = await tournamentView(t);
  const c = decodeURIComponent(court).trim();
  const { live, next } = courtsOf(categories, t.court_count);
  return (
    <main className="flex min-h-dvh flex-col bg-asa-navy p-3 text-white sm:p-6 lg:h-dvh lg:overflow-hidden">
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} every={10} />
      <header className="mb-4 flex shrink-0 items-center gap-3 sm:gap-4">
        <Logo height={44} priority />
        <h1 className="min-w-0 truncate text-base font-bold text-white/80 sm:text-2xl">{t.name}</h1>
        <Link href={`/tv/${t.slug}`} className="ml-auto shrink-0 text-sm text-white/40 hover:text-white/70">All courts</Link>
      </header>
      <div className="grid flex-1 lg:min-h-0"><CourtBox court={c} live={live(c)} next={next(c)} labels={labels} big /></div>
    </main>
  );
}

export default function CourtTvPage({ params }: PageProps<"/tv/[slug]/court/[court]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the court…</main>}><OneCourt params={params} /></Suspense>;
}
