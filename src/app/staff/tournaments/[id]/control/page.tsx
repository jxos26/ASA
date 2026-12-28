import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { archiveExtra, correct, enterResult, extraMatch, outcome, planMatch } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { courtsOf, type CourtMatch } from "@/components/court-board";
import { Choice, Field } from "@/components/field";
import { LiveRefresh } from "@/components/live-refresh";
import { MatchTimer } from "@/components/live-match";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { localInput, roundName, score, when } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { requireStaff } from "@/lib/staff";
import type { Match, Tournament } from "@/lib/types";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Match Control" };

type Umpire = { user_id: string; email: string; role: string };
type Ctx = { labels: Record<string, string>; umpires: Umpire[]; courts: string[]; who: Map<string, string> };

const name = (labels: Record<string, string>, id: string | null) => (id ? labels[id] ?? "Withdrawn" : "To be decided");
const hidden = (m: Match) => <><input type="hidden" name="match" value={m.id} /><input type="hidden" name="version" value={m.version} /></>;

/** The two sides of a match, with the live or final score when there is one. */
function Sides({ x, labels }: { x: CourtMatch; labels: Record<string, string> }) {
  const m = x.m, cur = m.games.at(-1) ?? [0, 0];
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{x.cat}, {roundName(m, x.last)}</p>
      {([1, 2] as const).map((s) => (
        <p key={s} className={`flex justify-between gap-3 ${m.status === "finished" && m.winner_slot === s ? "font-bold" : "font-medium"}`}>
          <span className="truncate">{name(labels, s === 1 ? m.entry1_id : m.entry2_id)}</span>
          {m.status === "in_progress" && <span className="font-bold tabular-nums">{cur[s - 1]}</span>}
          {m.status === "finished" && <span className="tabular-nums">{m.games.map((g) => g[s - 1]).join(" ")}</span>}
        </p>
      ))}
    </div>
  );
}

/** Court, start time and umpire for one match, saved together. */
function Plan({ m, ctx }: { m: Match; ctx: Ctx }) {
  return (
    <ActionForm action={planMatch} className="flex flex-wrap items-end gap-2">
      {hidden(m)}
      <input type="hidden" name="was_court" value={m.court ?? ""} /><input type="hidden" name="was_at" value={localInput(m.scheduled_at)} />
      <input type="hidden" name="was_umpire" value={m.umpire_id ?? ""} />
      <Choice label="Court" name="court" defaultValue={m.court ?? ""} className="w-28" options={[["", "None"], ...ctx.courts.map((c) => [c, `Court ${c}`] as [string, string])]} />
      <Field label="Start (Manila)" name="at" type="datetime-local" defaultValue={localInput(m.scheduled_at)} className="w-52" />
      <Choice label="Umpire" name="umpire" defaultValue={m.umpire_id ?? ""} className="min-w-44 flex-1"
        options={[["", "Nobody yet"], ...ctx.umpires.map((u) => [u.user_id, u.email] as [string, string])]} />
      <Button type="submit">Save</Button>
    </ActionForm>
  );
}

/** Result by hand, walkover/retired/disqualified, or removing an extra match: tucked away, used rarely. */
function ResultTools({ m }: { m: Match }) {
  if (!m.entry1_id || !m.entry2_id) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-asa-link">Enter a result, walkover or retirement</summary>
      <div className="mt-3 grid gap-3 rounded-md bg-muted/60 p-3">
        <ActionForm action={enterResult} className="flex flex-wrap items-end gap-2">
          {hidden(m)}
          <Field label="Final score (side 1 first)" name="games" placeholder="31-25" required className="w-56" />
          <Button size="sm" type="submit">Save result</Button>
        </ActionForm>
        <ActionForm action={outcome} className="flex flex-wrap items-end gap-2" confirm="Record this result? The winner moves on.">
          {hidden(m)}
          <Choice label="Without a full match" name="outcome" options={[["walkover", "Walkover"], ["retired", "Retired"], ["disqualified", "Disqualified"]]} />
          <Choice label="Winner" name="winner" options={[["1", "Side 1 (top)"], ["2", "Side 2 (bottom)"]]} />
          <Field label="Reason" name="reason" required className="min-w-48 flex-1" />
          <Button size="sm" variant="outline" type="submit">Record</Button>
        </ActionForm>
        {m.kind === "extra" && (
          <ActionForm action={archiveExtra} confirm="Remove this extra match?">
            {hidden(m)}<input type="hidden" name="reason" value="Removed in Match Control" />
            <Button size="sm" variant="destructive" type="submit">Remove extra match</Button>
          </ActionForm>
        )}
      </div>
    </details>
  );
}

function Row({ x, ctx }: { x: CourtMatch; ctx: Ctx }) {
  return (
    <li data-match={x.m.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)] lg:items-start">
      <Sides x={x} labels={ctx.labels} />
      <div className="grid gap-2">
        <Plan m={x.m} ctx={ctx} />
        <ResultTools m={x.m} />
      </div>
    </li>
  );
}

async function Control({ params }: { params: PageProps<"/staff/tournaments/[id]/control">["params"] }) {
  const { id } = await params;
  await requireStaff(`/staff/tournaments/${id}/control`);
  const db = await asa();
  const { data: tr } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle();
  if (!tr) notFound();
  const t = tr as Tournament;
  const { data: manage } = await db.rpc("can_manage", { t: id });
  if (!manage) return <p>Only organizers of this tournament can use Match Control. Your umpire matches are under <Link href="/umpire" className="underline">My matches</Link>.</p>;
  const [view, { data: ump }] = await Promise.all([tournamentView(t), db.rpc("list_umpires", { t: id })]);
  const umpires = (ump ?? []) as Umpire[];
  const board = courtsOf(view.categories.map((v) => ({ ...v, matches: v.matches.filter((m) => m.kind === "extra" || v.category.draw_status === "published") })), t.court_count);
  const ctx: Ctx = { labels: view.labels, umpires, courts: board.courts, who: new Map(umpires.map((u) => [u.user_id, u.email])) };
  const all = board.all;
  const onCourt = all.filter((x) => x.m.status === "in_progress");
  const ready = all.filter((x) => x.m.status === "ready").sort((a, b) => (a.m.scheduled_at ?? "9").localeCompare(b.m.scheduled_at ?? "9"));
  const waiting = all.filter((x) => x.m.status === "pending");
  const done = all.filter((x) => x.m.status === "finished").sort((a, b) => (b.m.finished_at ?? "").localeCompare(a.m.finished_at ?? ""));
  const list = "divide-y rounded-lg border bg-card";

  return (
    <div className="space-y-8">
      <LiveRefresh categoryIds={view.categories.map((v) => v.category.id)} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground"><Link href={`/staff/tournaments/${id}`} className="underline">{t.name}</Link></p>
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">Match Control</h1>
          <p className="text-muted-foreground">Put matches on courts and give them an umpire. Umpires score on their phones; scores appear here and on the TVs by themselves.</p>
        </div>
        <div className="text-sm">
          <p className="mb-1 font-semibold">TV screens</p>
          <p className="flex flex-wrap gap-1.5">
            <Link href={`/tv/${t.slug}`} target="_blank" className="rounded-md bg-asa-navy px-2.5 py-1 font-semibold text-white">All courts (cafe)</Link>
            {board.courts.map((c) => <Link key={c} href={`/tv/${t.slug}/court/${encodeURIComponent(c)}`} target="_blank" className="rounded-md border px-2 py-1 hover:bg-accent">Court {c}</Link>)}
          </p>
        </div>
      </div>

      {!all.length && <p className="rounded-lg border bg-card p-5 text-muted-foreground">No published draws yet. Make and publish a draw on a category page, then plan the matches here.</p>}

      {all.length > 0 && (
        <section aria-labelledby="courts-h">
          <h2 id="courts-h" className="mb-3 text-xl font-bold">Courts</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {board.courts.map((c) => {
              const live = board.live(c), next = board.next(c)[0];
              return (
                <li key={c} className={`rounded-lg border p-3 text-sm ${live ? "border-asa-green bg-asa-green/10" : "bg-card"}`}>
                  <p className="flex items-center justify-between font-bold">Court {c}{live && <MatchTimer since={live.m.started_at} className="text-xs" />}</p>
                  {live ? (
                    <p className="mt-1 leading-snug">
                      {name(ctx.labels, live.m.entry1_id)} <span className="font-bold tabular-nums">{(live.m.games.at(-1) ?? [0, 0]).join("-")}</span> {name(ctx.labels, live.m.entry2_id)}
                      {live.m.umpire_id && <span className="block text-xs text-muted-foreground">Umpire: {ctx.who.get(live.m.umpire_id) ?? "assigned"}</span>}
                    </p>
                  ) : <p className="mt-1 text-muted-foreground">Free</p>}
                  {next && <p className="mt-1 truncate text-xs text-muted-foreground">Next: {name(ctx.labels, next.m.entry1_id)} vs {name(ctx.labels, next.m.entry2_id)}{next.m.scheduled_at ? `, ${when(next.m.scheduled_at)}` : ""}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {onCourt.length > 0 && (
        <section aria-labelledby="live-h">
          <h2 id="live-h" className="mb-3 text-xl font-bold">Playing now ({onCourt.length})</h2>
          <ul className={list}>{onCourt.map((x) => <Row key={x.m.id} x={x} ctx={ctx} />)}</ul>
        </section>
      )}

      {ready.length > 0 && (
        <section aria-labelledby="ready-h">
          <h2 id="ready-h" className="mb-1 text-xl font-bold">Ready to play ({ready.length})</h2>
          <p className="mb-3 text-sm text-muted-foreground">Both sides are known. Choose a court, a start time and an umpire, then Save. The umpire sees it under My matches.</p>
          <ul className={list}>{ready.map((x) => <Row key={x.m.id} x={x} ctx={ctx} />)}</ul>
        </section>
      )}

      {waiting.length > 0 && (
        <details className="rounded-lg border bg-card">
          <summary className="cursor-pointer p-4 font-semibold">Waiting for players ({waiting.length})</summary>
          <p className="px-4 pb-2 text-sm text-muted-foreground">These start when earlier matches finish. You can already give them a court.</p>
          <ul className="divide-y border-t">{waiting.map((x) => <Row key={x.m.id} x={x} ctx={ctx} />)}</ul>
        </details>
      )}

      {done.length > 0 && (
        <details className="rounded-lg border bg-card">
          <summary className="cursor-pointer p-4 font-semibold">Finished ({done.length})</summary>
          <ul className="divide-y border-t">
            {done.map((x) => (
              <li key={x.m.id} data-match={x.m.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)] lg:items-start">
                <Sides x={x} labels={ctx.labels} />
                <details className="text-sm"><summary className="cursor-pointer text-asa-link">Correct this result</summary>
                  <ActionForm action={correct} className="mt-2 grid gap-2 rounded-md bg-muted/60 p-3">
                    {hidden(x.m)}
                    <Field label="Correct score (side 1 first)" name="games" defaultValue={score(x.m.games)} required />
                    <Field label="Reason (kept in the history)" name="reason" required />
                    {x.m.next_match_id && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="cascade" /> If the next match has started, reset it and the matches after it</label>}
                    <Button size="sm" type="submit" className="w-fit">Save correction</Button>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer p-4 font-semibold">Add an extra match</summary>
        <div className="border-t p-4">
          <p className="mb-3 text-sm text-muted-foreground">A friendly match outside the draw. It never changes official results.</p>
          {view.categories.map((v) => {
            const ok = v.entries.filter((e) => e.status === "approved");
            return ok.length > 1 && (
              <ActionForm key={v.category.id} action={extraMatch} className="mb-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="category" value={v.category.id} />
                <Choice label={v.category.name} name="a" options={ok.map((e) => [e.id, e.label])} />
                <Choice label="against" name="b" options={ok.map((e) => [e.id, e.label])} defaultValue={ok[1].id} />
                <Button size="sm" variant="outline" type="submit">Add</Button>
              </ActionForm>
            );
          })}
        </div>
      </details>
    </div>
  );
}

export default function ControlPage({ params }: PageProps<"/staff/tournaments/[id]/control">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Control params={params} /></Suspense>;
}
