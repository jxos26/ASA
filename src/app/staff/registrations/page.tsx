import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { moment } from "@/lib/format";
import { canRun, requireStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Registrations" };

// Every registration waiting for a decision, across the tournaments you run. Each opens its category page to approve or reject.
type Entry = { entry_id: string; label: string; category_id: string; category_name: string; tournament_id: string; tournament_name: string;
  payment_status: "unpaid" | "paid" | "waived"; has_payment_proof: boolean; created_at: string };

async function List() {
  const me = await requireStaff("/staff/registrations");
  if (!canRun(me)) return <p className="text-muted-foreground">Only organizers, coaches and the administrator decide registrations.</p>;
  const { data, error } = await (await createClient()).schema("asa").rpc("entries_to_decide");
  if (error) return <p role="alert" className="text-destructive">{error.message}</p>;
  const entries = (data ?? []) as Entry[];
  if (!entries.length) return <p className="rounded-xl border bg-card p-5 text-muted-foreground">No registrations are waiting. New ones show here as players register.</p>;
  const tournaments = [...new Map(entries.map((e) => [e.tournament_id, e.tournament_name])).entries()];
  return (
    <div className="space-y-8">
      {tournaments.map(([tid, tname]) => {
        const mine = entries.filter((e) => e.tournament_id === tid);
        return (
          <section key={tid}>
            <h2 className="mb-3 text-xl font-bold"><Link href={`/staff/tournaments/${tid}`} className="hover:underline">{tname}</Link> <span className="text-base font-normal text-muted-foreground">({mine.length} waiting)</span></h2>
            <ul className="divide-y rounded-xl border bg-card">
              {mine.map((e) => (
                <li key={e.entry_id}>
                  <Link href={`/staff/tournaments/${tid}/entries?tab=decide&e=${e.entry_id}#entry`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-4 hover:bg-accent">
                    <span><span className="font-semibold">{e.label}</span> <span className="text-muted-foreground">in {e.category_name}</span>
                      <span className="block text-xs text-muted-foreground">Registered {moment(e.created_at)}</span></span>
                    <span className="flex items-center gap-2 text-sm">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${e.payment_status === "unpaid" ? "text-asa-warn ring-asa-warn/40" : "text-asa-ok ring-asa-ok/40"}`}>
                        {e.payment_status === "unpaid" ? (e.has_payment_proof ? "Proof sent, check it" : "Not paid") : e.payment_status === "paid" ? "Paid" : "Waived"}
                      </span>
                      <span className="font-medium underline">Review</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export default function RegistrationsPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-extrabold [font-stretch:85%]">Registrations</h1>
      <p className="mb-6 text-muted-foreground">Waiting for your decision, oldest first. Open one to see the player details, photos and proof of payment, then approve or reject it.</p>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><List /></Suspense>
    </>
  );
}
