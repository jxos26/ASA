import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { archiveExtra, assignUmpire, correct, enterResult, extraMatch, outcome, schedule } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { LiveRefresh } from "@/components/live-refresh";
import { MatchLine } from "@/components/match-line";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { localInput, score } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { requireStaff } from "@/lib/staff";
import type { Match, Tournament } from "@/lib/types";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Match Control" };

type Umpire = { user_id: string; email: string; role: string };

function MatchTools({ m, umpires }: { m: Match; umpires: Umpire[] }) {
  const hidden = <><input type="hidden" name="match" value={m.id} /><input type="hidden" name="version" value={m.version} /></>;
  const both = !!m.entry1_id && !!m.entry2_id;
  if (m.status === "finished") {
    return (
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-asa-link">Correct this result</summary>
        <ActionForm action={correct} className="mt-2 grid gap-2">
          {hidden}
          <Field label="Correct games (side 1 first)" name="games" defaultValue={score(m.games)} placeholder="21-15, 18-21, 21-19" required />
          <Field label="Reason (kept in the history)" name="reason" required />
          {m.next_match_id && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="cascade" /> If the next match has started, reset it and the matches after it</label>}
          <Button size="sm" type="submit">Save correction</Button>
        </ActionForm>
      </details>
    );
  }
  return (
    <details className="mt-2 text-sm"><summary className="cursor-pointer text-asa-link">Manage</summary>
      <div className="mt-2 grid gap-3">
        <ActionForm action={schedule} className="flex flex-wrap items-end gap-2">
          {hidden}
          <Field label="Court" name="court" defaultValue={m.court ?? ""} className="w-20" />
          <Field label="Start (Manila time)" name="at" type="datetime-local" defaultValue={localInput(m.scheduled_at)} />
          <Button size="sm" variant="outline" type="submit">Save</Button>
        </ActionForm>
        <ActionForm action={assignUmpire} className="flex flex-wrap items-end gap-2">
          {hidden}
          <Choice label="Umpire" name="umpire" defaultValue={m.umpire_id ?? ""} options={[["", "Nobody"], ...umpires.map((u) => [u.user_id, `${u.email} (${u.role})`] as [string, string])]} />
          <Button size="sm" variant="outline" type="submit">Assign</Button>
        </ActionForm>
        {both && (
          <ActionForm action={enterResult} className="flex flex-wrap items-end gap-2">
            {hidden}
            <Field label="Final result (side 1 first)" name="games" placeholder="21-15, 21-18" required />
            <Button size="sm" type="submit">Save result</Button>
          </ActionForm>
        )}
        {both && (
          <ActionForm action={outcome} className="flex flex-wrap items-end gap-2" confirm="Record this result? The winner moves on.">
            {hidden}
            <Choice label="Without a full match" name="outcome" options={[["walkover", "Walkover"], ["retired", "Retired"], ["disqualified", "Disqualified"]]} />
            <Choice label="Winner" name="winner" options={[["1", "Side 1"], ["2", "Side 2"]]} />
            <Field label="Reason" name="reason" required />
            <Button size="sm" variant="outline" type="submit">Record</Button>
          </ActionForm>
        )}
        {m.kind === "extra" && (
          <ActionForm action={archiveExtra} confirm="Remove this extra match?">
            {hidden}<input type="hidden" name="reason" value="Removed in Match Control" />
            <Button size="sm" variant="destructive" type="submit">Remove extra match</Button>
          </ActionForm>
        )}
      </div>
    </details>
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
  const who = new Map(umpires.map((u) => [u.user_id, u.email]));
  const all = view.categories.flatMap((v) => v.matches.filter((m) => m.kind === "extra" || v.category.draw_status === "published").map((m) => ({ m, v })));
  const groups: [string, typeof all][] = [
    ["On court", all.filter((x) => x.m.status === "in_progress")],
    ["Ready to play", all.filter((x) => x.m.status === "ready").sort((a, b) => (a.m.scheduled_at ?? "9").localeCompare(b.m.scheduled_at ?? "9"))],
    ["Waiting for players", all.filter((x) => x.m.status === "pending")],
    ["Finished", all.filter((x) => x.m.status === "finished")],
  ];

  return (
    <div className="space-y-8">
      <LiveRefresh categoryIds={view.categories.map((v) => v.category.id)} />
      <div>
        <p className="text-sm text-muted-foreground"><Link href={`/staff/tournaments/${id}`} className="underline">{t.name}</Link></p>
        <h1 className="text-3xl font-extrabold [font-stretch:85%]">Match Control</h1>
        <p className="text-muted-foreground">Courts, times, umpires and results. Umpires score their own matches on their phones; results appear here by themselves.</p>
      </div>
      {!all.length && <p className="text-muted-foreground">No published draws yet. Make and publish a draw on a category page.</p>}
      {groups.filter(([, xs]) => xs.length).map(([title, xs]) => (
        <section key={title}>
          <h2 className="mb-3 text-xl font-bold">{title} ({xs.length})</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {xs.map(({ m, v }) => (
              <div key={m.id} data-match={m.id}>
                <p className="mb-1 text-xs text-muted-foreground">{v.category.name}{m.umpire_id ? `, umpire ${who.get(m.umpire_id) ?? "assigned"}` : ""}</p>
                <MatchLine m={m} labels={view.labels} lastRound={v.lastRound} />
                <MatchTools m={m} umpires={umpires} />
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 text-xl font-bold">Extra match</h2>
        <p className="mb-3 text-sm text-muted-foreground">A friendly match outside the draw. It never changes official results.</p>
        {view.categories.map((v) => {
          const ok = v.entries.filter((e) => e.status === "approved");
          return ok.length > 1 && (
            <ActionForm key={v.category.id} action={extraMatch} className="mb-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="category" value={v.category.id} />
              <Choice label={v.category.name} name="a" options={ok.map((e) => [e.id, e.label])} />
              <Choice label="against" name="b" options={ok.map((e) => [e.id, e.label])} defaultValue={ok[1].id} />
              <Button size="sm" variant="outline" type="submit">Add</Button>
            </ActionForm>
          );
        })}
      </section>
    </div>
  );
}

export default function ControlPage({ params }: PageProps<"/staff/tournaments/[id]/control">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Control params={params} /></Suspense>;
}
