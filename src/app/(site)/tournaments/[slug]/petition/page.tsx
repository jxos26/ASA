import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { asa } from "@/lib/asa";
import { moment } from "@/lib/format";
import { publicTournament } from "@/lib/public";
import { PetitionForm } from "./form";

export const metadata: Metadata = { title: "File a petition" };

async function Petition({ params, searchParams }: PageProps<"/tournaments/[slug]/petition">) {
  const { slug } = await params;
  const { entry } = await searchParams;
  const t = await publicTournament(slug);
  if (!t) notFound();
  const db = await asa();
  const [{ data: reg }, { data: cats }] = await Promise.all([
    db.rpc("public_entries", { p_tournament: t.id }),
    db.from("categories").select("id, name, min_age, max_age").eq("tournament_id", t.id).order("sort").order("name"),
  ]);
  const registered = (reg ?? []) as { entry_id: string; category_id: string; label: string }[];
  const groups = ((cats ?? []) as { id: string; name: string; min_age: number | null; max_age: number | null }[])
    .filter((c) => c.min_age == null && c.max_age == null)   // levels only: age groups are checked against birth certificates
    .map((c) => ({ category: c.name, entries: registered.filter((r) => r.category_id === c.id).map((r) => ({ id: r.entry_id, label: r.label })) }))
    .filter((g) => g.entries.length);
  const open = !["draft", "completed", "cancelled"].includes(t.status) && (!t.petition_closes_at || new Date(t.petition_closes_at) > new Date());
  const back = <Link href={`/tournaments/${t.slug}`} className="text-asa-link underline">Back to the tournament</Link>;

  return (
    <>
      <PageHead title="File a petition" lede={`${t.name}. If you believe a registered player is above the level of their category, tell the organizers here. Age groups have no petitions: the organizers check every player's birth certificate.`} />
      <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-10">
        {!open ? <p className="text-lg">Petitions for this tournament are closed. {back}</p>
          : !groups.length ? <p className="text-lg">No one is registered yet, so there is no one to petition. {back}</p> : (
          <>
            <p className="text-muted-foreground">
              The organizers review every petition with due process and may contact you. Your name and contact are seen only by them.
              {t.petition_closes_at ? ` Petitions close ${moment(t.petition_closes_at)}.` : ""}
            </p>
            <PetitionForm groups={groups} entry={typeof entry === "string" ? entry : undefined} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || undefined} />
          </>
        )}
      </div>
    </>
  );
}

export default function PetitionPage(props: PageProps<"/tournaments/[slug]/petition">) {
  return <Suspense fallback={<div className="mx-auto min-h-dvh w-full max-w-2xl px-4 py-16 text-muted-foreground">Loading…</div>}><Petition {...props} /></Suspense>;
}
