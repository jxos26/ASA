import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { clock, manila, when } from "@/lib/format";
import { score } from "@/lib/format";
import { matchLabel, myFinished, myMatches, type FinishedMatch, type UmpireMatch } from "../data";

const OUTCOME: Record<string, string> = { walkover: "by walkover", retired: "after a retirement", disqualified: "by disqualification" };
const TAB = "flex min-h-11 items-center rounded-lg border border-asa-navy px-4 text-sm font-semibold";

/** Coming up / Finished, as links so the choice stays in the address. */
function Tabs({ tab, next, done }: { tab: string; next: number; done: number }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Your matches</h2>
      <nav aria-label="Filter matches" className="flex flex-wrap gap-1.5">
        {([["next", `Coming up (${next})`], ["done", `Finished (${done})`]] as const).map(([v, l]) => (
          <Link key={v} href={v === "next" ? "/umpire" : "/umpire?tab=done"} aria-current={tab === v ? "page" : undefined}
            className={`${TAB} ${tab === v ? "bg-asa-navy text-white" : "bg-white text-asa-navy hover:bg-accent"}`}>{l}</Link>
        ))}
      </nav>
    </div>
  );
}

function Finished({ list }: { list: FinishedMatch[] }) {
  if (!list.length) return <p className="rounded-xl border bg-card p-5 text-muted-foreground">No finished matches in the last 3 days.</p>;
  return (
    <ul className="overflow-hidden rounded-xl border bg-card">
      {list.map((m) => {
        const won = m.winner_slot === 1 ? m.side1 : m.side2;
        return (
          <li key={m.match_id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4.5 py-3.5 last:border-0">
            <div className="flex-[0_0_92px]"><strong className="text-lg">{m.scheduled_at ? clock(manila(m.scheduled_at).time) : "No time"}</strong><br /><span className="text-muted-foreground">{m.court ? `Court ${m.court}` : "No court"}</span></div>
            <div className="min-w-0 flex-[1_1_300px]">
              <strong>{m.side1 ?? "To be decided"}</strong> vs <strong>{m.side2 ?? "To be decided"}</strong>
              <br /><span className="text-sm text-muted-foreground">{m.category}, {matchLabel(m)}</span>
            </div>
            <div className="flex-[0_1_260px] text-sm font-semibold text-asa-ok">
              {m.outcome === "played" ? `Finished ${score(m.games)}` : `Finished ${OUTCOME[m.outcome] ?? ""}`}<br />
              <span className="font-normal text-muted-foreground">{won ?? "Winner"} won{m.finished_at ? `, ${when(m.finished_at)}` : ""}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const metadata: Metadata = { title: "My matches" };

// My matches (design board 5): the match being scored now on top, then the rest in playing order.
const timeOf = (m: UmpireMatch) => (m.scheduled_at ? clock(manila(m.scheduled_at).time) : "No time yet");

function Live({ m }: { m: UmpireMatch }) {
  const g = m.games.at(-1) ?? [0, 0];
  return (
    <section aria-label="Live now" className="flex flex-wrap items-center gap-6 rounded-xl bg-asa-navy p-6 text-white">
      <div className="min-w-0 flex-[1_1_380px]">
        <p className="mb-3 font-semibold text-asa-yellow">Live now{m.court ? ` on Court ${m.court}` : ""}</p>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2">
          <strong className="text-xl">{m.side1 ?? "To be decided"}</strong><strong className="text-4xl leading-none tabular-nums">{g[0]}</strong>
          <strong className="text-xl">{m.side2 ?? "To be decided"}</strong><strong className="text-4xl leading-none tabular-nums">{g[1]}</strong>
        </div>
        <p className="mt-3 text-white/80">{m.category}, {matchLabel(m)}</p>
      </div>
      <Link href={`/umpire/${m.match_id}`} className="flex min-h-14 flex-[0_1_220px] items-center justify-center rounded-lg bg-asa-yellow text-[17px] font-bold text-asa-navy">Continue scoring</Link>
    </section>
  );
}

async function MatchList({ searchParams }: { searchParams: PageProps<"/umpire">["searchParams"] }) {
  const tab = (await searchParams).tab === "done" ? "done" : "next";
  const [all, done] = await Promise.all([myMatches("/umpire"), myFinished()]);
  const live = all.filter((m) => m.status === "in_progress");
  const next = all.filter((m) => m.status !== "in_progress");
  return (
    <>
      {live.map((m) => <Live key={m.match_id} m={m} />)}
      <Tabs tab={tab} next={next.length} done={done.length} />
      {tab === "done" ? <Finished list={done} /> : next.length === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-muted-foreground">
          {live.length ? "Nothing else is assigned to you yet." : "No matches are assigned to you right now. When an organizer assigns you a match, it appears here. Reload to check again."}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {next.map((m, i) => (
            <li key={m.match_id} className={`flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4.5 py-3.5 last:border-0 ${i === 0 ? "bg-asa-yellow/25" : ""}`}>
              <div className="flex-[0_0_92px]"><strong className="text-lg" title={when(m.scheduled_at)}>{timeOf(m)}</strong><br /><span className="text-muted-foreground">{m.court ? `Court ${m.court}` : "No court yet"}</span></div>
              <div className="min-w-0 flex-[1_1_300px]">
                <strong>{m.side1 ?? "To be decided"}</strong> vs <strong>{m.side2 ?? "To be decided"}</strong>
                <br /><span className="text-sm text-muted-foreground">{m.category}, {matchLabel(m)}</span>
              </div>
              <div className="flex-[0_1_190px] text-sm font-semibold text-muted-foreground">{i === 0 ? "Your next match" : ""}</div>
              <Link href={`/umpire/${m.match_id}`} aria-label={`Set up ${m.side1 ?? "match"} vs ${m.side2 ?? ""}`}
                className="flex min-h-11 flex-[0_0_130px] items-center justify-center rounded-lg border border-asa-navy bg-white font-bold text-asa-navy hover:bg-accent">Set up match</Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function UmpirePage({ searchParams }: PageProps<"/umpire">) {
  return (
    <div className="flex flex-col gap-5.5">
      <header>
        <h1 className="text-3xl font-extrabold [font-stretch:85%]">My matches</h1>
        <p className="mt-1.5 text-muted-foreground">The matches an organizer gave you to umpire, in playing order.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading your matches…</p>}>
        <MatchList searchParams={searchParams} />
      </Suspense>
      <p className="text-muted-foreground">Can&apos;t umpire a match? Tell the court desk, so they can give it to someone else.</p>
    </div>
  );
}
