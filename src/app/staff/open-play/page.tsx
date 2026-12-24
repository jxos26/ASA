import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { opCreate } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import type { OpSession } from "@/lib/open-play";
import { requireStaff } from "@/lib/staff";

export const metadata: Metadata = { title: "Open Play" };

async function Sessions() {
  const me = await requireStaff("/staff/open-play");
  if (me.status !== "approved") return <p className="text-muted-foreground">Your account is waiting for approval.</p>;
  const { data } = await (await asa()).from("open_play_sessions").select("*").order("created_at", { ascending: false }).limit(30);
  const list = (data ?? []) as OpSession[];
  return (
    <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
      <ul className="divide-y rounded-lg border bg-card">
        {list.length ? list.map((s) => (
          <li key={s.id}><Link href={`/staff/open-play/${s.id}`} className="flex justify-between gap-3 p-4 hover:bg-accent">
            <span className="font-semibold">{s.name}</span><span className="text-sm text-muted-foreground">{s.status === "open" ? "Running" : "Closed"}, {s.created_at.slice(0, 10)}</span>
          </Link></li>
        )) : <li className="p-4 text-muted-foreground">No sessions yet.</li>}
      </ul>
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 text-xl font-bold">Start a session</h2>
        <ActionForm action={opCreate} className="grid gap-3">
          <Field label="Name" name="name" required minLength={2} placeholder="Friday Open Play" />
          <Field label="Courts" name="courts" type="number" min={1} max={20} defaultValue={4} />
          <Choice label="Game" name="per_court" defaultValue="4" options={[["4", "Doubles (4 players)"], ["2", "Singles (2 players)"]]} />
          <Button type="submit">Start</Button>
        </ActionForm>
      </section>
    </div>
  );
}

export default function OpenPlayAdmin() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold [font-stretch:85%]">Open Play</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Sessions /></Suspense>
    </>
  );
}
