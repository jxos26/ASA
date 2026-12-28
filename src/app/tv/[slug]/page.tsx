import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand";
import { LiveRefresh } from "@/components/live-refresh";
import { roundName, when } from "@/lib/format";
import { publicTournament } from "@/lib/public";
import type { Match } from "@/lib/types";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Live scoreboard" };

function Row({ m, cat, labels, last, big }: { m: Match; cat: string; labels: Record<string, string>; last: number; big?: boolean }) {
  const name = (id: string | null) => (id ? labels[id] ?? "Withdrawn" : "To be decided");
  const cur = m.games.at(-1) ?? [0, 0];
  return (
    <li className={`rounded-xl bg-white/[0.07] ${big ? "p-5" : "p-3"}`}>
      <div className="flex justify-between gap-3 text-sm text-white/60">
        <span>{cat}, {roundName(m, last)}</span>
        <span>{m.court ? `Court ${m.court}` : ""}{m.status === "ready" && m.scheduled_at ? ` ${when(m.scheduled_at)}` : ""}</span>
      </div>
      {[1, 2].map((n) => {
        const won = m.status === "finished" && m.winner_slot === n;
        return (
          <div key={n} className={`mt-1 flex items-center justify-between gap-4 ${big ? "text-3xl" : "text-xl"} ${m.status === "finished" && !won ? "text-white/50" : ""}`}>
            <span className={`truncate ${won ? "font-bold text-asa-yellow" : "font-semibold"}`}>{name(n === 1 ? m.entry1_id : m.entry2_id)}</span>
            <span className="flex gap-3 tabular-nums">
              {m.status === "in_progress" && m.games.slice(0, -1).map((g, i) => <span key={i} className="text-white/50">{g[n - 1]}</span>)}
              {m.status === "in_progress" ? <span className="min-w-[2ch] text-right font-extrabold text-asa-yellow">{cur[n - 1]}</span>
                : m.status === "finished" ? m.games.map((g, i) => <span key={i}>{g[n - 1]}</span>) : null}
            </span>
          </div>
        );
      })}
    </li>
  );
}

async function Board({ params }: { params: PageProps<"/tv/[slug]">["params"] }) {
  const { slug } = await params;
  const t = await publicTournament(slug, { preview: true });       // staff can open a hidden tournament's board (e.g. a practice copy)
  if (!t) notFound();
  const { categories, labels } = await tournamentView(t);
  const all = categories.flatMap((v) => v.matches.map((m) => ({ m, cat: v.category.name, last: v.lastRound })));
  const live = all.filter((x) => x.m.status === "in_progress").sort((a, b) => (a.m.court ?? "").localeCompare(b.m.court ?? "", undefined, { numeric: true }));
  const next = all.filter((x) => x.m.status === "ready").sort((a, b) => (a.m.scheduled_at ?? "9").localeCompare(b.m.scheduled_at ?? "9")).slice(0, 8);
  const done = all.filter((x) => x.m.status === "finished").sort((a, b) => (b.m.finished_at ?? "").localeCompare(a.m.finished_at ?? "")).slice(0, 6);
  return (
    <main className="min-h-dvh bg-asa-navy p-6 text-white">
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} every={15} />
      <header className="mb-6 flex items-center gap-4">
        <Logo height={48} priority />
        <h1 className="text-4xl font-extrabold [font-stretch:80%]">{t.name}</h1>
      </header>
      <div className="grid gap-6 xl:grid-cols-[2fr_1fr_1fr]">
        <section><h2 className="mb-3 text-xl font-bold text-asa-red">On court now</h2>
          {live.length ? <ul className="grid gap-3 lg:grid-cols-2">{live.map((x) => <Row key={x.m.id} {...x} labels={labels} big />)}</ul> : <p className="text-white/60">No matches on court.</p>}</section>
        <section><h2 className="mb-3 text-xl font-bold text-asa-blue">Up next</h2>
          {next.length ? <ul className="grid gap-2">{next.map((x) => <Row key={x.m.id} {...x} labels={labels} />)}</ul> : <p className="text-white/60">Nothing waiting.</p>}</section>
        <section><h2 className="mb-3 text-xl font-bold text-asa-green">Just finished</h2>
          {done.length ? <ul className="grid gap-2">{done.map((x) => <Row key={x.m.id} {...x} labels={labels} />)}</ul> : <p className="text-white/60">No results yet.</p>}</section>
      </div>
    </main>
  );
}

export default function TvPage({ params }: PageProps<"/tv/[slug]">) {
  return <Suspense fallback={<main className="min-h-dvh bg-asa-navy p-6 text-white/70">Loading the scoreboard…</main>}><Board params={params} /></Suspense>;
}
