import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { archiveExtra, correct, enterResult, extraMatch, outcome, planMatch, umpiresByCourt } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { LiveRefresh } from "@/components/live-refresh";
import { CourtCall, type CourtCard, type QueueRow } from "@/components/staff/court-call";
import { BIG_OUTLINE, NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { clock, localInput, roundName, score, when } from "@/lib/format";
import { isJunior, isPractice, matchDay, tournamentPage } from "@/lib/staff-data";
import { MATCH_COLUMNS, type Match } from "@/lib/types";

export const metadata: Metadata = { title: "Match Control" };

// Match Control on match day: the courts (live, called, late, free) with "Put match here", the matches up next,
// umpires by court, and a light list of every match. Editing forms load only for the match you open (?m=),
// and the extra-match form only when asked (?extra=1), so the page stays small on a phone.
type Umpire = { user_id: string; email: string; role: string };

const SHOW = 25;
const LATE_MS = 10 * 60_000;
const staffName = (email: string) => email.split("@")[0];
const nowMs = () => Date.now();            // server render: one moment per request
const hidden = (m: Match) => <><input type="hidden" name="match" value={m.id} /><input type="hidden" name="version" value={m.version} /></>;
const TABS = [["ready", "Ready"], ["waiting", "Waiting for players"], ["finished", "Finished"]] as const;

async function Control({ params, searchParams }: PageProps<"/staff/tournaments/[id]/control">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/control");
  if (!d.manage) return <NotManager />;
  const { t, categories, entries } = d;
  const db = await asa();
  const published = new Set(categories.filter((c) => c.draw_status === "published").map((c) => c.id));
  const [{ data: ms }, { data: ump }, md] = await Promise.all([
    db.from("matches").select(MATCH_COLUMNS).in("category_id", categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null).order("round").order("position"),
    db.rpc("list_umpires", { t: id }),
    matchDay(id),
  ]);
  const catOf = new Map(categories.map((c) => [c.id, c]));
  const all = ((ms ?? []) as Match[]).filter((m) => m.kind === "extra" || published.has(m.category_id));
  const umpires = (ump ?? []) as Umpire[];
  const who = new Map(umpires.map((u) => [u.user_id, staffName(u.email)]));
  const label = new Map(entries.map((e) => [e.id, e.label]));
  const arrived = new Map(entries.map((e) => [e.id, !!e.checked_in_at]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const lastRound = new Map(categories.map((c) => [c.id, Math.max(0, ...all.filter((m) => m.category_id === c.id && m.kind === "knockout").map((m) => m.round))]));
  const name = (e: string | null) => (e ? label.get(e) ?? "Withdrawn" : "To be decided");
  const what = (m: Match) => `${catName.get(m.category_id) ?? ""}, ${roundName(m, lastRound.get(m.category_id) ?? 0)}`;
  const now = nowMs();

  // the courts: 1..N plus any other court name in use
  const courts = [...new Set([...Array.from({ length: t.court_count }, (_, i) => String(i + 1)), ...all.map((m) => m.court?.trim()).filter((c): c is string => !!c)])];
  const called = (m: Match) => m.status === "ready" && !!m.court && !!m.scheduled_at && Date.parse(m.scheduled_at) <= now;
  const cards: CourtCard[] = courts.map((c) => {
    const live = all.filter((m) => m.court?.trim() === c && m.status === "in_progress").sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""))[0];
    const call = all.filter((m) => m.court?.trim() === c && called(m)).sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""))[0];
    const m = live ?? call;
    if (!m) return { court: c, state: "free" };
    const cur = m.games.at(-1);
    return { court: c, state: live ? "live" : now - Date.parse(m.scheduled_at!) > LATE_MS ? "late" : "called", a: name(m.entry1_id), b: name(m.entry2_id),
      score: live && cur ? cur.join("-") : undefined, umpire: m.umpire_id ? `Umpire: ${who.get(m.umpire_id) ?? "assigned"}` : undefined };
  });
  // each person's other matches (a player may be in three categories): playing now elsewhere, or still resting
  const ppl = (m: Match) => [m.entry1_id, m.entry2_id].flatMap((e) => (e ? md.byEntry.get(e) ?? [] : []));
  const playingOn = new Map<string, string>(), restUntil = new Map<string, number>();
  for (const m of all) {
    const rest = (catOf.get(m.category_id) && isJunior(catOf.get(m.category_id)!) ? md.extras.junior_rest_slots : md.extras.rest_slots) * t.match_minutes * 60_000;
    for (const p of ppl(m)) {
      if (m.status === "in_progress") playingOn.set(p.person_key, m.court ?? "another court");
      if (m.status === "finished" && m.finished_at) restUntil.set(p.person_key, Math.max(restUntil.get(p.person_key) ?? 0, Date.parse(m.finished_at) + rest));
    }
  }
  const first = (n: string) => n.split(" ")[0];
  const queue: QueueRow[] = all.filter((m) => m.status === "ready" && !called(m))
    .sort((a, b) => (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9")).slice(0, 30)
    .map((m) => {
      const ps = ppl(m);
      const busy = ps.filter((p) => playingOn.has(p.person_key)).map((p) => `${first(p.full_name)} is playing on Court ${playingOn.get(p.person_key)}`);
      const resting = ps.filter((p) => (restUntil.get(p.person_key) ?? 0) > now).map((p) => `${first(p.full_name)} rests until ${clock(localInput(new Date(restUntil.get(p.person_key)!).toISOString()).slice(11))}`);
      const away = md.ready ? ps.filter((p) => !p.arrived_at).map((p) => first(p.full_name)) : [];
      const missing = md.ready ? away.length : [m.entry1_id, m.entry2_id].filter((e) => e && !arrived.get(e)).length;
      const notes = [...busy, ...resting, ...(away.length ? [`Not here yet: ${away.join(", ")}`] : !md.ready && missing ? [`${missing === 2 ? "Both sides" : "1 side"} not checked in`] : [])];
      return {
        id: m.id, version: m.version, time: m.scheduled_at ? clock(localInput(m.scheduled_at).slice(11)) : "No time", a: name(m.entry1_id), b: name(m.entry2_id), cat: what(m),
        note: (notes.length ? notes.join(". ") + "." : "Ready. Everyone has arrived.") + (m.court ? ` Planned for Court ${m.court}.` : ""),
        arrived: !notes.length, busy: busy.length > 0, court: m.court ?? "", at: m.scheduled_at ?? "",
      };
    });

  // the light list of every match, filtered; forms only for the opened one
  const sp = await searchParams;
  const tab = (TABS.find(([k]) => k === sp.s) ?? TABS[0])[0];
  const fc = typeof sp.c === "string" ? sp.c : "", q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase(), every = sp.all === "1";
  const inTab = (m: Match) => (tab === "ready" ? m.status === "ready" || m.status === "in_progress" : tab === "waiting" ? m.status === "pending" : m.status === "finished");
  const list = all.filter((m) => inTab(m) && (!fc || m.category_id === fc) && (!q || `${name(m.entry1_id)} ${name(m.entry2_id)}`.toLowerCase().includes(q)))
    .sort((a, b) => (tab === "finished" ? (b.finished_at ?? "").localeCompare(a.finished_at ?? "") : (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9")));
  const qs = (o: Record<string, string>) => `?${new URLSearchParams({ s: tab, ...(fc ? { c: fc } : {}), ...(q ? { q } : {}), ...o })}`;
  const open = all.find((m) => m.id === sp.m);

  return (
    <div className="space-y-8">
      <LiveRefresh categoryIds={categories.map((c) => c.id)} />
      <StaffHead title="Match Control" practice={isPractice(t.name)} sub={`${t.name}. ${all.filter((m) => m.status === "in_progress").length} live, ${all.filter((m) => m.status === "finished").length} of ${all.length} played.`}>
        <Link href={`/tv/${t.slug}`} target="_blank" className={BIG_OUTLINE}>Open TV screens</Link>
        <Link href={`/staff/tournaments/${id}/schedule`} className={BIG_OUTLINE}>Edit schedule</Link>
      </StaffHead>

      {!all.length ? <p className="rounded-xl border bg-card p-5 text-muted-foreground">No published draws yet. Make and publish the draws first (Categories and draws), then the matches show here.</p> : (
        <>
          <CourtCall courts={cards} queue={queue} />

          <section id="umpires" aria-labelledby="ump-h" className="scroll-mt-4 rounded-xl border bg-card p-5">
            <h2 id="ump-h" className="text-xl font-bold">Umpires by court</h2>
            <p className="mb-3 text-sm text-muted-foreground">One choice covers every match on that court that has not started. {all.filter((m) => (m.status === "pending" || m.status === "ready") && !m.umpire_id).length} matches have no umpire yet.</p>
            <ActionForm action={umpiresByCourt} className="grid gap-3">
              <input type="hidden" name="id" value={id} />
              <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
                {courts.map((c) => (
                  <Choice key={c} label={`Court ${c}`} name={`court_${c}`} defaultValue="" className="[&_select]:min-h-11"
                    options={[["", "Leave as is"], ...umpires.map((u) => [u.user_id, staffName(u.email)] as [string, string])]} />
                ))}
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="replace" className="size-5" /> Also replace umpires already assigned</label>
              <Button type="submit" className="min-h-11 w-fit">Assign umpires</Button>
            </ActionForm>
          </section>

          <section aria-labelledby="list-h">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 id="list-h" className="text-xl font-bold">All matches</h2>
              <nav aria-label="Match status" className="flex flex-wrap gap-1.5">
                {TABS.map(([k, l]) => <Link key={k} href={`?s=${k}`} aria-current={k === tab ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold ${k === tab ? "bg-asa-navy text-white" : "bg-background hover:bg-accent"}`}>{l}</Link>)}
              </nav>
            </div>
            <form role="search" aria-label="Filter the matches" className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3 text-sm">
              <input type="hidden" name="s" value={tab} />
              <label className="grid gap-1"><span className="font-medium">Category</span>
                <select name="c" defaultValue={fc} className="min-h-11 rounded-md border bg-background px-2">
                  <option value="">All categories</option>
                  {categories.filter((c) => published.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1"><span className="font-medium">Player</span><input name="q" defaultValue={q} placeholder="Name" className="min-h-11 w-44 rounded-md border bg-background px-2" /></label>
              <Button type="submit" className="min-h-11">Filter</Button>
              {(fc || q) && <Link href={`?s=${tab}`} className="inline-flex min-h-11 items-center text-asa-link underline">Clear</Link>}
            </form>
            {list.length ? (
              <ul className="divide-y rounded-xl border bg-card">
                {(every ? list : list.slice(0, SHOW)).map((m) => (
                  <li key={m.id} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 ${m.id === open?.id ? "bg-asa-yellow/30" : ""}`}>
                    <span className="min-w-0 flex-1 basis-72">
                      <span className="block text-xs text-muted-foreground">{what(m)}{m.court ? `, Court ${m.court}` : ""}{m.scheduled_at ? `, ${when(m.scheduled_at)}` : ""}{m.umpire_id ? `, ${who.get(m.umpire_id) ?? "umpire"}` : ""}</span>
                      <span className="font-medium">{name(m.entry1_id)} <span className="text-muted-foreground">vs</span> {name(m.entry2_id)}</span>
                      {m.status === "finished" && <span className="ml-2 tabular-nums text-muted-foreground">{score(m.games)}</span>}
                      {m.status === "in_progress" && <span className="ml-2 font-semibold text-asa-red">Live</span>}
                    </span>
                    <Link href={`${qs({ m: m.id })}#manage`} className="inline-flex min-h-11 items-center font-semibold text-asa-link underline" aria-label={`Manage ${name(m.entry1_id)} vs ${name(m.entry2_id)}, ${what(m)}`}>Manage</Link>
                  </li>
                ))}
              </ul>
            ) : <p className="rounded-xl border bg-card p-4 text-muted-foreground">No matches here{fc || q ? " for this filter" : ""}.</p>}
            {!every && list.length > SHOW && <p className="mt-2 text-sm text-muted-foreground">Showing {SHOW} of {list.length}. Filter above, or <Link href={qs({ all: "1" })} className="text-asa-link underline">show all {list.length}</Link>.</p>}
          </section>

          {open && <Manage m={open} title={`${name(open.entry1_id)} vs ${name(open.entry2_id)}`} what={what(open)} names={[name(open.entry1_id), name(open.entry2_id)]} courts={courts} umpires={umpires} close={qs({})} />}

          <section aria-labelledby="extra-h" className="rounded-xl border bg-card p-5">
            <h2 id="extra-h" className="text-xl font-bold">Extra match</h2>
            <p className="mb-3 text-sm text-muted-foreground">A friendly match outside the draw. It never changes official results.</p>
            {sp.extra === "1" ? categories.filter((c) => published.has(c.id)).map((c) => {
              const ok = entries.filter((e) => e.category_id === c.id && e.status === "approved");
              return ok.length > 1 && (
                <ActionForm key={c.id} action={extraMatch} className="mb-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="category" value={c.id} />
                  <Choice label={c.name} name="a" options={ok.map((e) => [e.id, e.label])} />
                  <Choice label="against" name="b" options={ok.map((e) => [e.id, e.label])} defaultValue={ok[1].id} />
                  <Button variant="outline" type="submit" className="min-h-11" aria-label={`Add an extra match in ${c.name}`}>Add</Button>
                </ActionForm>
              );
            }) : <Link href={qs({ extra: "1" })} className={BIG_OUTLINE}>Add an extra match</Link>}
          </section>
        </>
      )}
    </div>
  );
}

/** The one match being edited: court, time and umpire; a result, walkover or retirement; or a correction. */
function Manage({ m, title, what, names, courts, umpires, close }: { m: Match; title: string; what: string; names: [string, string]; courts: string[]; umpires: Umpire[]; close: string }) {
  const both = m.entry1_id && m.entry2_id;
  return (
    <section id="manage" aria-labelledby="manage-h" className="scroll-mt-4 space-y-5 rounded-xl border-2 border-asa-navy bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="manage-h" className="text-xl font-bold">{title}</h2><p className="text-sm text-muted-foreground">{what}</p></div>
        <Link href={close} className="inline-flex min-h-11 items-center font-semibold text-asa-link underline">Close</Link>
      </div>
      {m.status !== "finished" && (
        <ActionForm action={planMatch} keep className="flex flex-wrap items-end gap-2">
          {hidden(m)}
          <input type="hidden" name="was_court" value={m.court ?? ""} /><input type="hidden" name="was_at" value={localInput(m.scheduled_at)} /><input type="hidden" name="was_umpire" value={m.umpire_id ?? ""} />
          <Choice label="Court" name="court" defaultValue={m.court ?? ""} className="w-32" options={[["", "None"], ...courts.map((c) => [c, `Court ${c}`] as [string, string])]} />
          <Field label="Start (Manila)" name="at" type="datetime-local" defaultValue={localInput(m.scheduled_at)} className="w-56" />
          <Choice label="Umpire" name="umpire" defaultValue={m.umpire_id ?? ""} className="min-w-44 flex-1" options={[["", "Nobody yet"], ...umpires.map((u) => [u.user_id, staffName(u.email)] as [string, string])]} />
          <Button type="submit" className="min-h-11" aria-label={`Save court, time and umpire for ${title}`}>Save</Button>
        </ActionForm>
      )}
      {both && m.status !== "finished" && (
        <div className="grid gap-4 rounded-lg bg-muted/50 p-4">
          <ActionForm action={enterResult} className="flex flex-wrap items-end gap-2">
            {hidden(m)}
            <Field label={`Final score (${names[0]} first)`} name="games" placeholder="31-25" required className="w-64" />
            <Button type="submit" className="min-h-11" aria-label={`Save the result of ${title}`}>Save result</Button>
          </ActionForm>
          <ActionForm action={outcome} className="flex flex-wrap items-end gap-2" confirm="Record this result? The winner moves on.">
            {hidden(m)}
            <Choice label="Without a full match" name="outcome" defaultValue="" required options={[["", "Choose"], ["walkover", "Walkover"], ["retired", "Retired"], ["disqualified", "Disqualified"]]} />
            <Choice label="Winner" name="winner" defaultValue="" required options={[["", "Choose the winner"], ["1", names[0]], ["2", names[1]]]} className="min-w-48" />
            <Field label="Reason" name="reason" required className="min-w-48 flex-1" />
            <Button variant="outline" type="submit" className="min-h-11" aria-label={`Record a walkover or retirement for ${title}`}>Record</Button>
          </ActionForm>
          {m.kind === "extra" && (
            <ActionForm action={archiveExtra} confirm="Remove this extra match?">
              {hidden(m)}<input type="hidden" name="reason" value="Removed in Match Control" />
              <Button variant="destructive" type="submit" className="min-h-11">Remove extra match</Button>
            </ActionForm>
          )}
        </div>
      )}
      {m.status === "finished" && (
        <ActionForm action={correct} className="grid gap-2 rounded-lg bg-muted/50 p-4">
          {hidden(m)}
          <p className="font-semibold">Correct this result ({score(m.games)})</p>
          <Field label={`Correct score (${names[0]} first)`} name="games" defaultValue={score(m.games)} required />
          <Field label="Reason (kept in the history)" name="reason" required />
          {m.next_match_id && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="cascade" className="size-5" /> If the next match has started, reset it and the matches after it</label>}
          {m.kind === "group" && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="cascade" className="size-5" /> If the knockout is already made, save anyway (it does not change by itself)</label>}
          <Button type="submit" className="min-h-11 w-fit" aria-label={`Save the correction for ${title}`}>Save correction</Button>
        </ActionForm>
      )}
    </section>
  );
}

export default function ControlPage(props: PageProps<"/staff/tournaments/[id]/control">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Control {...props} /></Suspense>;
}
