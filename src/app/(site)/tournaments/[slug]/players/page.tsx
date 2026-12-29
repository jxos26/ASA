import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { PlayerSearch, ScheduleRow, TournamentTabs } from "@/components/tournament-parts";
import { manila, roundName } from "@/lib/format";
import { playersOf } from "@/lib/serve";
import { loadTournament } from "@/lib/tournament-page";

export const metadata: Metadata = { title: "Find a player" };

const STATUS = { approved: "Approved", pending: "Waiting for approval", waitlisted: "Waiting list" } as Record<string, string>;

async function Players({ params, searchParams }: PageProps<"/tournaments/[slug]/players">) {
  const { slug } = await params;
  const { q: raw } = await searchParams;
  const q = typeof raw === "string" ? raw.trim() : "";
  const d = await loadTournament(slug);
  const { t, categories, labels, registered } = d;
  const showTimes = t.schedule_public || d.hidden;
  const hits = q ? registered.filter((r) => playersOf(r.label).some((n) => n.toLowerCase().includes(q.toLowerCase()))) : [];
  const letters = [...new Set(d.names.map((n) => n[0]?.toUpperCase()).filter(Boolean))];

  return (
    <div className="asa-dark flex-1">
      <header className="mx-auto w-full max-w-6xl px-4 pt-10 pb-6">
        <p className="text-sm text-white/60"><Link href={`/tournaments/${t.slug}`} className="hover:text-white">{t.name}</Link></p>
        <h1 className="text-5xl font-extrabold uppercase [font-stretch:75%]">Find a player</h1>
      </header>
      <TournamentTabs slug={t.slug} current="players" schedule={showTimes} />
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} />
      <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8">
        <PlayerSearch slug={t.slug} names={d.names} q={q} />

        {q ? (
          hits.length ? hits.map((r) => {
            const v = categories.find((x) => x.category.id === r.category_id);
            const games = (v?.matches ?? []).filter((m) => m.entry1_id === r.entry_id || m.entry2_id === r.entry_id)
              .sort((a, b) => (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9") || a.round - b.round);
            const standing = v?.tables.flatMap((tb) => tb.rows.map((row) => ({ ...row, group: tb.group }))).find((row) => row.entry_id === r.entry_id);
            const place = v?.podium.find((p) => p.entry_id === r.entry_id);
            return (
              <section key={r.entry_id} className="overflow-hidden rounded-xl border bg-card">
                <header className="flex flex-wrap items-end justify-between gap-2 border-b p-4">
                  <div>
                    <h2 className="text-2xl font-extrabold [font-stretch:80%]">{r.label}</h2>
                    <p className="text-sm text-muted-foreground">
                      <Link href={`/tournaments/${t.slug}?c=${r.category_id}#category`} className="text-asa-link underline">{v?.category.name}</Link>
                      {r.clubs ? `, ${r.clubs}` : ""}
                    </p>
                  </div>
                  <p className="text-right text-sm">
                    {place ? <span className="font-bold text-asa-yellow">{place.place === 1 ? "Champion" : place.place === 2 ? "Runner-up" : "Semifinalist"}</span>
                      : standing ? <span>{standing.group ? `Group ${standing.group}: ` : ""}#{standing.rank}, {standing.won}-{standing.lost}</span>
                      : <span className="text-muted-foreground">{STATUS[r.status] ?? r.status}</span>}
                  </p>
                </header>
                {games.length ? (
                  <ul className="divide-y">
                    {games.map((m) => <ScheduleRow key={m.id} m={m} cat={v!.category.name} round={roundName(m, v!.lastRound)} labels={labels} highlight={q}
                      time={showTimes && m.scheduled_at ? `${new Date(manila(m.scheduled_at).date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", timeZone: "UTC" })} ${manila(m.scheduled_at).time}` : undefined} />)}
                  </ul>
                ) : <p className="p-4 text-muted-foreground">{v?.category.draw_status === "published" ? "No matches yet." : "Matches appear here once the draw is published."}</p>}
              </section>
            );
          }) : <p className="rounded-xl border bg-card p-6">No player found for “{q}”. Check the spelling, or pick a name below.</p>
        ) : null}

        {!q && d.names.length > 0 && (
          <section aria-labelledby="all-h">
            <h2 id="all-h" className="mb-3 text-2xl font-extrabold uppercase [font-stretch:75%]">All players ({d.names.length})</h2>
            <nav aria-label="Letters" className="mb-4 flex flex-wrap gap-1">{letters.map((l) => <a key={l} href={`#l-${l}`} className="grid size-8 place-items-center rounded border bg-card text-sm font-bold hover:border-white/40">{l}</a>)}</nav>
            {letters.map((l) => (
              <div key={l} id={`l-${l}`} className="mb-4 scroll-mt-16">
                <h3 className="mb-1 text-lg font-extrabold text-asa-yellow">{l}</h3>
                <ul className="grid gap-x-6 sm:grid-cols-2 md:grid-cols-3">
                  {d.names.filter((n) => n[0]?.toUpperCase() === l).map((n) => (
                    <li key={n}><Link href={`/tournaments/${t.slug}/players?q=${encodeURIComponent(n)}`} className="inline-block py-1.5 hover:text-asa-yellow hover:underline">{n}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
        {!d.names.length && <p className="text-muted-foreground">No players registered yet.</p>}
      </div>
    </div>
  );
}

export default function PlayersPage(props: PageProps<"/tournaments/[slug]/players">) {
  return <Suspense fallback={<div className="asa-dark min-h-dvh flex-1 px-4 py-16 text-center text-white/70">Loading…</div>}><Players {...props} /></Suspense>;
}
