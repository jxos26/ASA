// One tournament as its staff pages need it (Home, Entries, Categories, Check-in…): the tournament, whether the
// signed-in person runs it, its categories and the entries with their counts. Cached for one request, so the
// menu and the page share one load.
import { notFound } from "next/navigation";
import { cache } from "react";
import { asa } from "@/lib/asa";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import type { Counts } from "@/lib/stage";
import { requireStaff, type Me } from "@/lib/staff";
import type { Category, Tournament } from "@/lib/types";

export type StaffEntry = { id: string; category_id: string; label: string; status: string; seed: number | null; checked_in_at: string | null };
const NONE = "00000000-0000-0000-0000-000000000000";

export const staffTournament = cache(async (id: string) => {
  const db = await asa();
  const { data } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle();
  if (!data) return null;
  const [{ data: manage }, { data: cats }] = await Promise.all([
    db.rpc("can_manage", { t: id }),
    db.from("categories").select("*").eq("tournament_id", id).order("sort").order("name"),
  ]);
  const categories = (cats ?? []) as Category[];
  const { data: ents } = await db.from("entries").select("id, category_id, label, status, seed, checked_in_at")
    .in("category_id", categories.map((c) => c.id).concat(NONE)).order("created_at");
  const entries = (ents ?? []) as StaffEntry[];
  const counts = (cid: string): Counts => {
    const mine = entries.filter((e) => e.category_id === cid);
    return { approved: mine.filter((e) => e.status === "approved").length, pending: mine.filter((e) => e.status === "pending").length, waitlisted: mine.filter((e) => e.status === "waitlisted").length };
  };
  return { t: data as Tournament, manage: !!manage, categories, entries, counts };
});

export type StaffTournament = NonNullable<Awaited<ReturnType<typeof staffTournament>>>;

/** For a tournament staff page: the signed-in person and the tournament (404 when it does not exist). */
export async function tournamentPage(id: string, path: string): Promise<{ me: Me; d: StaffTournament }> {
  const me = await requireStaff(`/staff/tournaments/${id}${path}`);
  const d = await staffTournament(id);
  if (!d) notFound();
  return { me, d };
}

// ---- match day: one person across their entries, rest and latest start, fees (migration 20261230110000)
export type Person = { entry_id: string; person_key: string; full_name: string; birth_date: string | null; arrived_at: string | null };
export type Extras = { rest_slots: number; junior_rest_slots: number; latest_start: Record<string, string>; fee_totals: number[] };
const NO_EXTRAS: Extras = { rest_slots: 1, junior_rest_slots: 1, latest_start: {}, fee_totals: [] };

/** Everyone in the tournament's registrations (with arrival), the match-day settings and the amounts paid. */
export const matchDay = cache(async (id: string) => {
  const db = await asa();
  const [{ data: ppl }, { data: ex }, { data: pay }] = await Promise.all([
    db.rpc("entry_people", { p_tournament: id }), db.rpc("tournament_extras", { p_id: id }), db.rpc("entry_payments", { p_tournament: id }),
  ]);
  const people = (ppl ?? []) as Person[];
  const byEntry = new Map<string, Person[]>();
  for (const p of people) byEntry.set(p.entry_id, [...(byEntry.get(p.entry_id) ?? []), p]);
  return {
    people, byEntry, extras: { ...NO_EXTRAS, ...((ex as Extras[] | null)?.[0] ?? {}) },
    paid: new Map(((pay ?? []) as { entry_id: string; amount_paid: number }[]).map((r) => [r.entry_id, r.amount_paid])),
    ready: ppl != null,                                     // false until the match-day SQL has run
  };
});

/** Age-group (junior) categories get the junior rest and the latest start of their group. */
export const isJunior = (c: Pick<Category, "max_age">) => c.max_age != null && c.max_age < 18;

/** What one player pays in total for k entries: fee_totals[k-1]; past the list, each extra entry costs the last step. */
export function feeFor(k: number, totals: number[]) {
  if (!k || !totals.length) return 0;
  if (k <= totals.length) return totals[k - 1];
  const step = totals.length > 1 ? totals.at(-1)! - totals.at(-2)! : totals[0];
  return totals.at(-1)! + (k - totals.length) * step;
}

/** Practice copies are named "PRACTICE…" (kept out of the live to-do list and marked in the menu). */
export const isPractice = (name: string) => /practice|test copy/i.test(name);
