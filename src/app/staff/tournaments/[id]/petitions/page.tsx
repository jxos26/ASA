import type { Metadata } from "next";
import { Suspense } from "react";
import { PetitionDesk } from "@/components/staff/petition-desk";
import type { Petition } from "@/components/staff/petition-list";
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
  return (
    <div className="space-y-6">
      <StaffHead title="Petitions" practice={isPractice(d.t.name)}
        sub={<>Playing levels only. Age groups are checked with birth certificates.{d.t.petition_closes_at ? ` Players can file until ${moment(d.t.petition_closes_at)}.` : ""}</>} />
      <PetitionDesk petitions={all} />
    </div>
  );
}

export default function PetitionsPage(props: PageProps<"/staff/tournaments/[id]/petitions">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Petitions {...props} /></Suspense>;
}
