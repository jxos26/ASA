import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { STATUS_TONE } from "@/components/tournament-card";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { dateRange, STATUS_LABEL } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { canRun, requireStaff } from "@/lib/staff";
import type { Tournament } from "@/lib/types";
import { createTournament } from "@/app/staff/actions";

export const metadata: Metadata = { title: "Tournaments" };

function Row({ t }: { t: Tournament }) {
  return (
    <li>
      <Link href={`/staff/tournaments/${t.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-accent">
        <span className="font-semibold">{t.name}</span>
        <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {dateRange(t.starts_on, t.ends_on)}
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_TONE[t.status] ?? "bg-muted text-muted-foreground ring-border"}`}>{STATUS_LABEL[t.status]}</span>
          {!t.is_public && <span className="rounded-full px-2 py-0.5 text-xs ring-1 ring-border">Hidden</span>}
        </span>
      </Link>
    </li>
  );
}

async function TournamentList() {
  const me = await requireStaff("/staff/tournaments");
  if (me.status !== "approved") {
    return <p className="rounded-lg border bg-card p-5">Your account ({me.email}) is waiting for approval. The administrator or a coach approves new staff; then this page shows your tournaments.</p>;
  }
  const { data } = await (await asa()).from("tournaments").select(TOURNAMENT_COLUMNS).order("starts_on", { ascending: false, nullsFirst: true });
  const list = (data ?? []) as Tournament[];
  const done = list.filter((t) => t.status === "completed" || t.status === "cancelled");
  const active = list.filter((t) => !done.includes(t));
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-6">
        <section>
          <h2 className="mb-3 text-xl font-bold">Running and coming up</h2>
          {active.length ? <ul className="divide-y rounded-lg border bg-card">{active.map((t) => <Row key={t.id} t={t} />)}</ul>
            : <p className="text-muted-foreground">{canRun(me) ? "No tournaments yet. Create one with the form." : "When an organizer adds you to a tournament, it appears here. Your umpire matches are under My matches."}</p>}
        </section>
        {done.length > 0 && (
          <details className="rounded-lg border bg-card">
            <summary className="cursor-pointer p-4 font-semibold">Finished and cancelled ({done.length})</summary>
            <ul className="divide-y border-t">{done.map((t) => <Row key={t.id} t={t} />)}</ul>
          </details>
        )}
      </div>
      {canRun(me) && (
        <section className="rounded-lg border bg-card p-5 lg:sticky lg:top-4">
          <h2 className="text-xl font-bold">New tournament</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">Start with the basics. On the next page you add the categories, poster, description, how to pay, and make it public.</p>
          <ActionForm action={createTournament} className="grid gap-3">
            <Field label="Name" name="name" required minLength={2} placeholder="ASA Open 2027" />
            <Field label="Venue" name="venue" placeholder="IBT Badminton Sports Complex, Iligan City" />
            <div className="grid grid-cols-2 gap-3"><Field label="First day" name="starts_on" type="date" required /><Field label="Last day" name="ends_on" type="date" /></div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Play starts at" name="start_time" type="time" defaultValue="08:00" />
              <span aria-hidden />
            </div>
            <Field label="Registration closes (Manila time)" name="reg_closes_at" type="datetime-local" />
            <Field label="Entry fee (short, for the cards)" name="fee_note" maxLength={200} placeholder="₱950 first entry, ₱850 second" />
            <Button type="submit" className="mt-1">Create and continue</Button>
          </ActionForm>
        </section>
      )}
    </div>
  );
}

export default function TournamentsPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold [font-stretch:85%]">Tournaments</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><TournamentList /></Suspense>
    </>
  );
}
