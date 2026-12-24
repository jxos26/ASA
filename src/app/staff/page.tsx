import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { dateRange, STATUS_LABEL } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { canRun, requireStaff } from "@/lib/staff";
import type { Tournament } from "@/lib/types";
import { createTournament } from "./actions";

export const metadata: Metadata = { title: "Staff" };

async function Dashboard() {
  const me = await requireStaff("/staff");
  if (me.status !== "approved") {
    return <p className="rounded-lg border bg-card p-5">Your account ({me.email}) is waiting for approval. The administrator or a coach approves new staff; then this page shows your tournaments.</p>;
  }
  const { data } = await (await asa()).from("tournaments").select(TOURNAMENT_COLUMNS).order("starts_on", { ascending: false, nullsFirst: true });
  const list = (data ?? []) as Tournament[];
  return (
    <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
      <section>
        <h2 className="mb-3 text-xl font-bold">Tournaments you work on</h2>
        {list.length ? (
          <ul className="divide-y rounded-lg border bg-card">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/staff/tournaments/${t.id}`} className="flex flex-wrap items-baseline justify-between gap-2 p-4 hover:bg-accent">
                  <span className="font-semibold">{t.name}</span>
                  <span className="text-sm text-muted-foreground">{dateRange(t.starts_on, t.ends_on)}. {STATUS_LABEL[t.status]}{t.is_public ? "" : ", not public"}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">{canRun(me) ? "No tournaments yet. Create the first one." : "When an organizer adds you to a tournament, it appears here. Your umpire matches are under My matches."}</p>}
      </section>
      {canRun(me) && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 text-xl font-bold">New tournament</h2>
          <ActionForm action={createTournament} className="grid gap-3">
            <Field label="Name" name="name" required minLength={2} placeholder="ASA Open 2027" />
            <Field label="Venue" name="venue" />
            <div className="grid grid-cols-2 gap-3"><Field label="First day" name="starts_on" type="date" /><Field label="Last day" name="ends_on" type="date" /></div>
            <Button type="submit">Create</Button>
          </ActionForm>
        </section>
      )}
    </div>
  );
}

export default function StaffHome() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold [font-stretch:85%]">Tournaments</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Dashboard /></Suspense>
    </>
  );
}
