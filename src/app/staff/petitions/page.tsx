import type { Metadata } from "next";
import { Suspense } from "react";
import { PetitionList, type Petition } from "@/components/staff/petition-list";
import { canRun, requireStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Petitions" };

// Petitions of every active tournament you run, open ones first, with the decision form.
async function List() {
  const me = await requireStaff("/staff/petitions");
  if (!canRun(me)) return <p className="text-muted-foreground">Only organizers, coaches and the administrator decide petitions.</p>;
  const db = (await createClient()).schema("asa");
  const { data: dash } = await db.rpc("staff_dashboard");
  const tournaments = (dash ?? []) as { tournament_id: string; name: string }[];
  const lists = await Promise.all(tournaments.map(async (t) => ({ t, petitions: ((await db.rpc("list_petitions", { p_tournament: t.tournament_id })).data ?? []) as Petition[] })));
  const withAny = lists.filter((l) => l.petitions.length);
  if (!withAny.length) return <p className="rounded-xl border bg-card p-5 text-muted-foreground">No petitions yet. Players file them from the public tournament page, next to each registered name.</p>;
  return (
    <div className="space-y-8">
      {withAny.map(({ t, petitions }) => (
        <section key={t.tournament_id}>
          <h2 className="mb-3 text-xl font-bold">{t.name} <span className="text-base font-normal text-muted-foreground">({petitions.filter((p) => p.status === "open").length} open)</span></h2>
          <PetitionList petitions={petitions} tournament={{ id: t.tournament_id, name: t.name }} />
        </section>
      ))}
    </div>
  );
}

export default function PetitionsPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-extrabold [font-stretch:85%]">Petitions</h1>
      <p className="mb-6 text-muted-foreground">Players who believe someone is above their category&apos;s level. Review each with due process, then mark it upheld or dismissed with a note.</p>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><List /></Suspense>
    </>
  );
}
