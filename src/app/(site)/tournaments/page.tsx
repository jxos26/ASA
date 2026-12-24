import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { TournamentCard } from "@/components/tournament-card";
import { publicTournaments } from "@/lib/public";

export const metadata: Metadata = { title: "Tournaments" };

async function Lists() {
  const { current, past } = await publicTournaments();
  return (
    <>
      <section aria-labelledby="cur" className="mb-12">
        <h2 id="cur" className="mb-4 text-2xl font-extrabold [font-stretch:85%]">Current and upcoming</h2>
        {current.length ? <div className="grid gap-4 md:grid-cols-3">{current.map((t) => <TournamentCard key={t.id} t={t} />)}</div>
          : <p className="text-muted-foreground">No tournaments are open right now. New ones are announced here.</p>}
      </section>
      <section aria-labelledby="past">
        <h2 id="past" className="mb-4 text-2xl font-extrabold [font-stretch:85%]">Past tournaments and champions</h2>
        {past.length ? <div className="grid gap-4 md:grid-cols-3">{past.map((t) => <TournamentCard key={t.id} t={t} />)}</div>
          : <p className="text-muted-foreground">Results appear here after each tournament.</p>}
      </section>
    </>
  );
}

export default function Tournaments() {
  return (
    <>
      <PageHead title="Tournaments" lede="Draws, schedules, live scores and champions. Players do not need an account: open a tournament to find your matches." />
      <div className="mx-auto w-full max-w-6xl px-4 py-12">
        <Suspense fallback={<p className="text-muted-foreground">Loading tournaments…</p>}><Lists /></Suspense>
      </div>
    </>
  );
}
