import type { Metadata } from "next";
import { Suspense } from "react";
import { checkIn, checkInPerson } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { NotManager } from "@/components/staff/staff-page";
import { asa } from "@/lib/asa";
import { when } from "@/lib/format";
import { isPractice, matchDay, tournamentPage } from "@/lib/staff-data";

export const metadata: Metadata = { title: "Check-in" };

// Phone check-in at the venue, one row per PLAYER (a player in three categories checks in once). Playing next first.
// An entry counts as arrived when all its players are. Before the match-day SQL: one row per entry.
type Row = { key: string; title: string; sub: string; at: string | null; on: boolean; fields: Record<string, string> };

async function CheckIn({ params, searchParams }: PageProps<"/staff/tournaments/[id]/check-in">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/check-in");
  if (!d.manage) return <NotManager />;
  const cats = new Map(d.categories.map((c) => [c.id, c.name]));
  const [{ data: ms }, md] = await Promise.all([
    (await asa()).from("matches").select("entry1_id, entry2_id, court, scheduled_at, status")
      .in("category_id", d.categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null).in("status", ["pending", "ready"]),
    matchDay(id),
  ]);
  const next = new Map<string, { at: string | null; court: string | null }>();      // entry -> its next match
  for (const m of (ms ?? []).sort((a, b) => (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9"))) {
    for (const e of [m.entry1_id, m.entry2_id]) if (e && !next.has(e)) next.set(e, { at: m.scheduled_at, court: m.court });
  }
  const approved = d.entries.filter((e) => e.status === "approved");
  const nextLine = (n?: { at: string | null; court: string | null }) => (n?.at ? `Next: ${when(n.at)}${n.court ? `, Court ${n.court}` : ""}` : "");

  let rows: Row[];
  if (md.ready) {
    const ok = new Set(approved.map((e) => e.id));
    const byPerson = new Map<string, { name: string; entries: string[]; on: boolean }>();
    for (const p of md.people) {
      if (!ok.has(p.entry_id)) continue;
      const x = byPerson.get(p.person_key) ?? { name: p.full_name, entries: [], on: !!p.arrived_at };
      x.entries.push(p.entry_id);
      byPerson.set(p.person_key, x);
    }
    rows = [...byPerson].map(([key, x]) => {
      const soonest = x.entries.map((e) => next.get(e)).filter((n) => n?.at).sort((a, b) => a!.at!.localeCompare(b!.at!))[0];
      const catNames = x.entries.map((e) => cats.get(d.entries.find((y) => y.id === e)!.category_id)).join(", ");
      return { key, title: x.name, sub: [`${x.entries.length > 1 ? `${x.entries.length} entries: ` : ""}${catNames}`, nextLine(soonest)].filter(Boolean).join(". "), at: soonest?.at ?? null, on: x.on,
        fields: { id, person: key, arrived: x.on ? "0" : "1" } };
    });
  } else {
    rows = approved.map((e) => ({ key: e.id, title: e.label, sub: [cats.get(e.category_id), nextLine(next.get(e.id))].filter(Boolean).join(". "), at: next.get(e.id)?.at ?? null,
      on: !!e.checked_in_at, fields: { entry: e.id, arrived: e.checked_in_at ? "0" : "1" } }));
  }
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const list = rows.filter((r) => !q || `${r.title} ${r.sub}`.toLowerCase().includes(q))
    .sort((a, b) => (a.at ?? "9").localeCompare(b.at ?? "9") || a.title.localeCompare(b.title));
  const here = rows.filter((r) => r.on).length;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {isPractice(d.t.name) && <p className="rounded-lg bg-asa-yellow px-4 py-2 text-sm font-semibold text-asa-navy">Practice copy.</p>}
      <header className="-mx-4 -mt-8 bg-asa-navy px-4 pt-5 pb-4 text-white lg:mx-0 lg:mt-0 lg:rounded-xl">
        <p className="text-sm text-white/75">{d.t.name}</p>
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">Check-in</h1>
          <strong className="text-lg text-asa-yellow" aria-live="polite">{here} of {rows.length} {md.ready ? "players" : "entries"} here</strong>
        </div>
      </header>
      <form role="search" className="grid gap-1.5">
        <label htmlFor="find" className="font-semibold">Find a player</label>
        <div className="flex gap-2">
          <input id="find" type="search" name="q" defaultValue={q} placeholder="Name or category" className="min-h-12 flex-1 rounded-lg border bg-background px-3 text-base" />
          <button type="submit" className="min-h-12 rounded-lg bg-asa-navy px-4 font-semibold text-white">Find</button>
        </div>
      </form>
      <p className="text-sm text-muted-foreground">{q ? `${list.length} found.` : `Playing next are listed first.${md.ready ? " A player in several categories checks in once." : ""}`}</p>
      {list.length ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {list.map((r) => (
            <li key={r.key} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0"><p className="font-semibold">{r.title}</p><p className="text-sm text-muted-foreground">{r.sub}</p></div>
              <ActionForm action={md.ready ? checkInPerson : checkIn}>
                {Object.entries(r.fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
                <button type="submit" aria-pressed={r.on} aria-label={r.on ? `Undo check-in for ${r.title}` : `Check in ${r.title}`}
                  className={`min-h-12 w-28 rounded-lg border-2 border-asa-navy font-bold ${r.on ? "bg-asa-navy text-white" : "bg-background text-asa-navy"}`}>
                  {r.on ? "Here" : "Check in"}
                </button>
              </ActionForm>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border bg-card p-5">{rows.length ? "No player matches. Check the spelling or search by category." : "No approved entries yet."}</p>}
    </div>
  );
}

export default function CheckInPage(props: PageProps<"/staff/tournaments/[id]/check-in">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><CheckIn {...props} /></Suspense>;
}
