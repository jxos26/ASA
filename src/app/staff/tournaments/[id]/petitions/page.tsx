import type { Metadata } from "next";
import { Suspense } from "react";
import { PetitionList, type Petition } from "@/components/staff/petition-list";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { asa } from "@/lib/asa";
import { moment } from "@/lib/format";
import { isPractice, tournamentPage } from "@/lib/staff-data";

export const metadata: Metadata = { title: "Petitions" };

async function Petitions({ params }: PageProps<"/staff/tournaments/[id]/petitions">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/petitions");
  if (!d.manage) return <NotManager />;
  const { data } = await (await asa()).rpc("list_petitions", { p_tournament: id });
  const all = (data ?? []) as Petition[];
  const open = all.filter((p) => p.status === "open"), decided = all.filter((p) => p.status !== "open");
  return (
    <div className="space-y-8">
      <StaffHead title="Petitions" practice={isPractice(d.t.name)}
        sub={<>{d.t.name}. Level categories only (age groups are checked against birth certificates).{d.t.petition_closes_at ? ` Players can file until ${moment(d.t.petition_closes_at)}.` : ""}</>} />
      <section aria-labelledby="open-h">
        <h2 id="open-h" className="mb-3 text-xl font-bold">Open ({open.length})</h2>
        {open.length ? <PetitionList petitions={open} /> : <p className="rounded-lg border bg-card p-4 text-muted-foreground">No open petitions.</p>}
      </section>
      {decided.length > 0 && (
        <section aria-labelledby="done-h">
          <h2 id="done-h" className="mb-1 text-xl font-bold">Decided ({decided.length})</h2>
          <p className="mb-3 text-sm text-muted-foreground">Decisions are locked. Reopen one only with a reason; it is kept in the history.</p>
          <PetitionList petitions={decided} />
        </section>
      )}
    </div>
  );
}

export default function PetitionsPage(props: PageProps<"/staff/tournaments/[id]/petitions">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Petitions {...props} /></Suspense>;
}
