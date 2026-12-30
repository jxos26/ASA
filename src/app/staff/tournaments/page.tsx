import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { dateRange, day, moment, STATUS_LABEL } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { canRun, requireStaff } from "@/lib/staff";
import { isPractice } from "@/lib/staff-data";
import type { Tournament } from "@/lib/types";
import { createTournament } from "@/app/staff/actions";

export const metadata: Metadata = { title: "All tournaments" };

// All tournaments (design board 10): coming up with their stage and numbers, practice copies, then finished ones.
type Dash = { tournament_id: string; approved: number; to_decide: number; unpaid: number; petitions_open: number; matches: number; finished: number };
const STEPS = ["Setup", "Registration", "Draws", "Schedule", "Match day", "Results"];
const BTN = "flex min-h-11 items-center rounded-lg px-5 font-bold";

function stepOf(t: Tournament, d?: Dash) {
  if (t.status === "draft" || t.status === "upcoming") return 0;
  if (t.status === "registration_open") return 1;
  if (t.status === "registration_closed") return d?.matches ? 3 : 2;
  if (t.status === "ongoing") return 4;
  return 5;
}

const Stat = ({ n, label }: { n: string | number; label: string }) => (
  <div><strong className="text-2xl leading-tight">{n}</strong><br /><span className="text-sm text-muted-foreground">{label}</span></div>
);

function Upcoming({ t, d }: { t: Tournament; d?: Dash }) {
  const now = stepOf(t, d);
  return (
    <article className="flex flex-col gap-5 rounded-xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3.5">
        <div className="min-w-0">
          <h3 className="text-[22px] font-bold">{t.name}</h3>
          <p className="mt-1 text-muted-foreground">{dateRange(t.starts_on, t.ends_on)}{t.venue ? `. ${t.venue}` : ""}{t.is_public ? "" : ". Hidden from players"}</p>
        </div>
        <Link href={`/staff/tournaments/${t.id}`} className={`${BTN} bg-asa-navy text-white`}>Open tournament</Link>
      </div>
      <ol aria-label="Stages" className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-1.5 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === now ? "step" : undefined}
            className={`border-t-[6px] pt-1.5 ${i < now ? "border-[#4f7a26] text-muted-foreground" : i === now ? "border-asa-navy font-bold" : "border-[#c5cadb] text-muted-foreground"}`}>{s}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-x-11 gap-y-3.5">
        <Stat n={(d?.approved ?? 0) + (d?.to_decide ?? 0)} label="entries" />
        <Stat n={d?.to_decide ?? 0} label="to decide" />
        <Stat n={d?.unpaid ?? 0} label="unpaid" />
        {d?.petitions_open ? <Stat n={d.petitions_open} label="open petitions" /> : null}
        {t.status === "registration_open" && t.reg_closes_at && <Stat n={moment(t.reg_closes_at).split(",")[0]} label="registration closes" />}
        {d?.matches ? <Stat n={`${d.finished} of ${d.matches}`} label="matches played" /> : null}
      </div>
    </article>
  );
}

async function TournamentList() {
  const me = await requireStaff("/staff/tournaments");
  if (me.status !== "approved") {
    return <p className="rounded-lg border bg-card p-5">Your account ({me.email}) is waiting for approval. The administrator or a coach approves new staff; then this page shows your tournaments.</p>;
  }
  const db = await asa();
  const [{ data }, { data: dash }] = await Promise.all([
    db.from("tournaments").select(TOURNAMENT_COLUMNS).order("starts_on", { ascending: true, nullsFirst: false }),
    db.rpc("staff_dashboard"),
  ]);
  const list = (data ?? []) as Tournament[];
  const byId = new Map(((dash ?? []) as Dash[]).map((d) => [d.tournament_id, d]));
  const done = list.filter((t) => t.status === "completed" || t.status === "cancelled").reverse();
  const live = list.filter((t) => !done.includes(t));
  const real = live.filter((t) => !isPractice(t.name)), practice = live.filter((t) => isPractice(t.name));

  return (
    <div className="flex flex-col gap-5.5">
      {canRun(me) && (
        <details className="group">
          <summary className={`${BTN} w-fit cursor-pointer list-none bg-asa-navy text-white`}><span className="group-open:hidden">New tournament</span><span className="hidden group-open:inline">Close form</span></summary>
          <section aria-label="New tournament" className="mt-4 flex flex-col gap-4 rounded-xl border bg-card p-6">
            <div><h2 className="text-xl font-bold">New tournament</h2><p className="mt-1 text-muted-foreground">Players won&apos;t see it until you make it public. On the next page you add the categories, poster, description and how to pay.</p></div>
            <ActionForm action={createTournament} className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Name" name="name" required minLength={2} placeholder="ASA Open 2027" />
                <Field label="First day" name="starts_on" type="date" required />
                <Field label="Last day" name="ends_on" type="date" />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Venue" name="venue" placeholder="IBT Badminton Sports Complex, Iligan City" />
                <Field label="Play starts at" name="start_time" type="time" defaultValue="08:00" />
                <Field label="Registration closes (Manila time)" name="reg_closes_at" type="datetime-local" />
              </div>
              <Field label="Entry fee (short, for the cards)" name="fee_note" maxLength={200} placeholder="₱950 first entry, ₱850 second" />
              <Button type="submit" className="min-h-11 w-fit px-5">Create tournament</Button>
            </ActionForm>
          </section>
        </details>
      )}

      <section className="flex flex-col gap-3.5">
        <h2 className="text-xl font-bold">Coming up</h2>
        {real.length ? real.map((t) => <Upcoming key={t.id} t={t} d={byId.get(t.id)} />)
          : <p className="text-muted-foreground">{canRun(me) ? "No tournaments coming up. Start one with New tournament." : "When an organizer adds you to a tournament, it appears here. Your umpire matches are under My matches."}</p>}
      </section>

      {practice.length > 0 && (
        <section className="flex flex-col gap-3.5">
          <div><h2 className="text-xl font-bold">Practice</h2><p className="mt-0.5 text-muted-foreground">Safe for training. Nothing here reaches real players.</p></div>
          {practice.map((t) => {
            const d = byId.get(t.id);
            return (
              <article key={t.id} className="flex flex-wrap items-center justify-between gap-3.5 rounded-xl border border-[#c9c632] bg-[#fbfade] px-6 py-5 text-asa-navy">
                <div><h3 className="text-lg font-bold">{t.name.replace(/^practice:\s*/i, "")}</h3>
                  <p className="mt-1">{dateRange(t.starts_on, t.ends_on)}. {d?.matches ? `${d.finished} of ${d.matches} matches played.` : STATUS_LABEL[t.status]}</p></div>
                <Link href={`/staff/tournaments/${t.id}`} className={`${BTN} border border-asa-navy bg-white text-asa-navy`}>Open practice</Link>
              </article>
            );
          })}
        </section>
      )}

      {done.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">Finished</h2>
          <div className="overflow-x-auto rounded-xl border bg-card px-4 py-1">
            <table className="w-full min-w-[560px] text-left">
              <thead><tr className="border-b text-sm text-muted-foreground"><th scope="col" className="w-1/2 p-2.5">Tournament</th><th scope="col" className="p-2.5">Date</th><th scope="col" className="p-2.5">Status</th><th scope="col" className="p-2.5">Results</th></tr></thead>
              <tbody>
                {done.map((t) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <th scope="row" className="p-2.5"><Link href={`/staff/tournaments/${t.id}`} className="hover:underline">{t.name}</Link></th>
                    <td className="p-2.5">{day(t.starts_on)}</td>
                    <td className="p-2.5">{STATUS_LABEL[t.status]}</td>
                    <td className="p-2.5">{t.is_public && t.status === "completed" ? <Link href={`/tournaments/${t.slug}`} className="flex min-h-11 items-center font-bold text-asa-link">View</Link> : <span className="text-muted-foreground">Not public</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export default function TournamentsPage() {
  return (
    <div className="flex flex-col gap-5.5">
      <header>
        <h1 className="text-3xl font-extrabold [font-stretch:85%]">All tournaments</h1>
        <p className="mt-1.5 text-muted-foreground">Open a tournament to work on it, or start a new one.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><TournamentList /></Suspense>
    </div>
  );
}
