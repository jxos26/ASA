import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { CategoryDraw } from "@/components/category-draw";
import { LiveRefresh } from "@/components/live-refresh";
import { MatchLine } from "@/components/match-line";
import { categoryFacts, dateRange, FORMAT_LABEL, STATUS_LABEL } from "@/lib/format";
import { publicTournament } from "@/lib/public";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Tournament" };

async function Tournament({ params }: { params: PageProps<"/tournaments/[slug]">["params"] }) {
  const { slug } = await params;
  const t = await publicTournament(slug);
  if (!t) notFound();
  const { categories, labels } = await tournamentView(t);
  const open = t.status === "registration_open";
  const all = categories.flatMap((v) => v.matches.map((m) => ({ m, v })));
  const live = all.filter(({ m }) => m.status === "in_progress");
  const next = all.filter(({ m }) => m.status === "ready" && m.scheduled_at).sort((a, b) => a.m.scheduled_at!.localeCompare(b.m.scheduled_at!)).slice(0, 12);

  return (
    <>
      <PageHead title={t.name} lede={`${dateRange(t.starts_on, t.ends_on)}${t.venue ? `, ${t.venue}` : ""}. ${STATUS_LABEL[t.status]}.`}>
        <div className="mt-6 flex flex-wrap gap-3">
          {open && <Link href={`/tournaments/${t.slug}/register`} className="rounded-md bg-asa-yellow px-5 py-3 font-semibold text-asa-navy hover:bg-asa-yellow/90">Register</Link>}
          <Link href={`/tv/${t.slug}`} className="rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Live scoreboard</Link>
        </div>
      </PageHead>
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} />
      <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10">
        {t.description && <p className="max-w-3xl text-lg whitespace-pre-line">{t.description}</p>}

        {categories.length > 1 && (
          <nav aria-label="Categories" className="flex flex-wrap gap-2">
            {categories.map((v) => <a key={v.category.id} href={`#c-${v.category.id}`} className="rounded-full border bg-card px-3 py-1 text-sm hover:border-asa-link">{v.category.name}</a>)}
          </nav>
        )}

        {(live.length > 0 || next.length > 0) && (
          <section aria-labelledby="today">
            <h2 id="today" className="mb-4 text-2xl font-extrabold [font-stretch:85%]">On court now and next</h2>
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {[...live, ...next].map(({ m, v }) => (
                <div key={m.id}>
                  <p className="mb-1 text-xs text-muted-foreground">{v.category.name}</p>
                  <MatchLine m={m} labels={labels} lastRound={v.lastRound} />
                </div>
              ))}
            </div>
          </section>
        )}

        {categories.map((v) => {
          const c = v.category, approved = v.entries.filter((e) => e.status === "approved");
          return (
            <section key={c.id} id={`c-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-4">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
                <h2 id={`h-${c.id}`} className="text-2xl font-extrabold [font-stretch:85%]">{c.name}</h2>
                <p className="text-sm text-muted-foreground">{categoryFacts(c)}. {FORMAT_LABEL[c.format]}. {approved.length} of {c.capacity} places taken.</p>
              </div>
              {c.requirements && <p className="mb-4 text-sm text-muted-foreground">{c.requirements}</p>}
              {c.draw_status === "published" ? <CategoryDraw v={v} labels={labels} />
                : approved.length > 0 ? (
                  <div>
                    <h3 className="mb-2 font-semibold">Registered</h3>
                    <ul className="grid gap-1 text-sm sm:grid-cols-2 md:grid-cols-3">{approved.map((e) => <li key={e.id}>{e.label}</li>)}</ul>
                  </div>
                ) : <p className="text-muted-foreground">{open ? "Be the first to register." : "No registrations yet."}</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}

export default function TournamentPage({ params }: PageProps<"/tournaments/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-6xl px-4 py-16 text-muted-foreground">Loading the tournament…</div>}>
      <Tournament params={params} />
    </Suspense>
  );
}
