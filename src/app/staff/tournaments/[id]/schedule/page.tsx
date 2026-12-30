import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { publishSchedule, runAutoSchedule, saveMatchRules, saveScheduleSetup } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { splitCategory, when } from "@/lib/format";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { restConflicts, slotsOf } from "@/lib/schedule";
import { isJunior, isPractice, matchDay, tournamentPage } from "@/lib/staff-data";
import type { Tournament } from "@/lib/types";

export const metadata: Metadata = { title: "Schedule" };

/** The playing days of the tournament (saved ones, or every day from the first to the last day, from the start time to 20:00). */
function playingDays(t: Tournament) {
  if (t.schedule_days.length) return t.schedule_days.map((d) => ({ ...d, on: true }));
  const out: { date: string; start: string; end: string; on: boolean }[] = [];
  if (!t.starts_on) return out;
  const last = t.ends_on ?? t.starts_on;
  for (let d = new Date(t.starts_on + "T00:00:00Z"); d.toISOString().slice(0, 10) <= last && out.length < 7; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push({ date: d.toISOString().slice(0, 10), start: (t.start_time ?? "08:00").slice(0, 5), end: "20:00", on: true });
  }
  return out;
}

// Schedule: playing days and hours, then one click to fill every match into court and time slots, then publish.
async function Schedule({ params }: PageProps<"/staff/tournaments/[id]/schedule">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/schedule");
  if (!d.manage) return <NotManager />;
  const t = d.t;
  const published = new Set(d.categories.filter((c) => c.draw_status === "published").map((c) => c.id));
  const [{ data: ms }, md] = await Promise.all([
    (await asa()).from("matches").select("id, status, court, scheduled_at, kind, category_id, entry1_id, entry2_id, round, group_no")
      .in("category_id", d.categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null).in("status", ["pending", "ready", "in_progress"]),
    matchDay(id),
  ]);
  const live = (ms ?? []).filter((m) => m.kind === "extra" || published.has(m.category_id));
  const open = live.filter((m) => m.status !== "in_progress");
  const scheduled = open.filter((m) => m.court && m.scheduled_at).length;
  // players with two matches too close (also across categories: one person = name + birth date)
  const cat = new Map(d.categories.map((c) => [c.id, c]));
  const restOf = (cid: string) => { const c = cat.get(cid); return c && isJunior(c) ? md.extras.junior_rest_slots : md.extras.rest_slots; };
  const conflicts = restConflicts(live.filter((m) => m.scheduled_at).map((m) => ({
    id: m.id, at: m.scheduled_at!, rest: restOf(m.category_id), label: `${cat.get(m.category_id)?.name ?? ""}${m.court ? `, Court ${m.court}` : ""}`,
    people: [m.entry1_id, m.entry2_id].flatMap((e) => (e ? md.byEntry.get(e) ?? [] : [])).map((p) => ({ key: p.person_key, name: p.full_name })),
  })), t.match_minutes);
  const juniorGroups = [...new Set(d.categories.filter(isJunior).map((c) => splitCategory(c.name).group))];
  const multi = new Map<string, number>();
  for (const p of md.people) multi.set(p.person_key, (multi.get(p.person_key) ?? 0) + 1);
  const triples = [...multi.values()].filter((n) => n >= 3).length, doubles = [...multi.values()].filter((n) => n === 2).length;
  const days = playingDays(t);
  const ids = <><input type="hidden" name="id" value={t.id} /><input type="hidden" name="version" value={t.version} /></>;
  const slots = slotsOf(days.filter((x) => x.on), t.match_minutes).length;      // same count the auto-schedule uses (00:00 = midnight)

  return (
    <div className="space-y-8">
      <StaffHead title="Schedule" practice={isPractice(t.name)} sub={`${t.name}. ${scheduled} of ${open.length} matches to play have a court and time. ${t.schedule_public ? "Public." : "Not public yet."}`}>
        <Link href={`/tournaments/${t.slug}/schedule`} target="_blank" className="inline-flex min-h-11 items-center rounded-lg border px-4 font-semibold hover:bg-accent">See the public schedule</Link>
      </StaffHead>

      <section aria-labelledby="days-h" className="rounded-xl border bg-card p-5">
        <h2 id="days-h" className="mb-3 text-xl font-bold">1. Playing days and hours</h2>
        <ActionForm action={saveScheduleSetup} className="grid content-start gap-3">
          {ids}
          <p className="text-sm text-muted-foreground">Manila time; 00:00 means midnight.</p>
          {days.length ? days.map((x, i) => (
            <div key={x.date} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name={`day_${i}_date`} value={x.date} />
              <label className="flex min-h-11 min-w-40 items-center gap-2 text-sm font-medium"><input type="checkbox" name={`day_${i}_on`} defaultChecked={x.on} className="size-5" />
                {new Date(x.date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}</label>
              <Field label="From" name={`day_${i}_start`} type="time" defaultValue={x.start} className="w-32" />
              <Field label="To" name={`day_${i}_end`} type="time" defaultValue={x.end} className="w-32" />
            </div>
          )) : <p className="text-sm text-destructive">Set the first and last day in Settings first.</p>}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Minutes per match" name="match_minutes" type="number" min={10} max={180} defaultValue={t.match_minutes} className="w-36" />
            <Field label="Courts" name="court_count" type="number" min={1} max={40} defaultValue={t.court_count} className="w-24" />
            <Button type="submit" variant="outline" className="min-h-11">Save days and hours</Button>
          </div>
          <p className="text-xs text-muted-foreground">Room for about {slots * t.court_count} matches ({slots} time slots × {t.court_count} courts). Players always get at least one slot of rest.</p>
        </ActionForm>
      </section>

      <section aria-labelledby="rules-h" className="rounded-xl border bg-card p-5">
        <h2 id="rules-h" className="mb-1 text-xl font-bold">Rest and latest start</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          A player in several categories is one person (name and birth date): the schedule never gives them two matches at once, and keeps this rest between their matches.
          {md.ready && ` ${triples} players have 3 or more entries, ${doubles} have 2.`}
        </p>
        {!md.ready ? <p className="text-sm text-asa-warn">Run the match-day SQL (20261230110000_match_day.sql) to set these.</p> : (
          <ActionForm action={saveMatchRules} className="grid gap-3">
            <input type="hidden" name="id" value={t.id} />
            <div className="flex flex-wrap items-end gap-3">
              <Choice label="Rest for everyone" name="rest_slots" defaultValue={String(md.extras.rest_slots)} className="w-52 [&_select]:min-h-11"
                options={[0, 1, 2, 3, 4].map((n) => [String(n), n ? `${n} match${n > 1 ? "es" : ""} (${n * t.match_minutes} min)` : "None"] as [string, string])} />
              {juniorGroups.length > 0 && <Choice label="Rest for juniors (age groups)" name="junior_rest_slots" defaultValue={String(md.extras.junior_rest_slots)} className="w-56 [&_select]:min-h-11"
                options={[0, 1, 2, 3, 4].map((n) => [String(n), n ? `${n} match${n > 1 ? "es" : ""} (${n * t.match_minutes} min)` : "None"] as [string, string])} />}
            </div>
            {juniorGroups.length > 0 && (
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">Latest start per age group (empty = until the end of the day)</legend>
                <div className="flex flex-wrap gap-3">
                  {juniorGroups.map((g) => <Field key={g} label={g} name={`latest_${g}`} type="time" defaultValue={md.extras.latest_start[g] ?? ""} className="w-32" />)}
                </div>
              </fieldset>
            )}
            <Button type="submit" variant="outline" className="min-h-11 w-fit">Save rest and latest start</Button>
          </ActionForm>
        )}
      </section>

      <section aria-labelledby="fill-h" className="rounded-xl border bg-card p-5">
        <h2 id="fill-h" className="mb-1 text-xl font-bold">2. Fill the schedule</h2>
        <p className="mb-3 text-sm text-muted-foreground">Puts every match on a court and a time: earlier rounds first, a knockout match after the matches that lead to it, and rest for every player, also across categories.</p>
        <div className="flex flex-wrap gap-2">
          <ActionForm action={runAutoSchedule}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="mode" value="fill" /><Button type="submit" className="min-h-11">Schedule matches without a time</Button></ActionForm>
          <ActionForm action={runAutoSchedule} confirm="Plan every match that has not started again? Times you set by hand will change.">
            <input type="hidden" name="id" value={t.id} /><input type="hidden" name="mode" value="replan" /><Button type="submit" variant="outline" className="min-h-11">Plan everything again</Button>
          </ActionForm>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">After the group stage, make the knockout (category page), then run it again to schedule the knockout matches.</p>
      </section>

      <section aria-labelledby="conf-h" className={`rounded-xl border-2 p-5 ${conflicts.length ? "border-destructive/60 bg-destructive/5" : "border-asa-ok/40 bg-card"}`}>
        <h2 id="conf-h" className="mb-1 text-xl font-bold">Player conflicts</h2>
        {!md.ready ? <p className="text-sm text-muted-foreground">Shown after the match-day SQL has run.</p>
          : !conflicts.length ? <p className="text-sm">No player has two matches at once or too close together{live.some((m) => m.scheduled_at) ? "" : " (nothing scheduled yet)"}.</p> : (
          <>
            <p className="mb-3 text-sm">{conflicts.length} {conflicts.length === 1 ? "player has" : "times a player has"} less rest than set. Move one of the matches in Match Control (Manage), or plan everything again.</p>
            <ul className="divide-y rounded-lg border bg-card text-sm">
              {conflicts.slice(0, 50).map((x, i) => (
                <li key={i} className="p-3"><span className="font-semibold">{x.name}</span>: {when(x.a.at)} ({x.a.label}) and {when(x.b.at)} ({x.b.label}). {x.gap < 0 ? "At the same time." : `${x.gap} min rest; needs ${x.need}.`}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="pub-h" className="rounded-xl border bg-card p-5">
        <h2 id="pub-h" className="mb-3 text-xl font-bold">3. Show it to players</h2>
        <ActionForm action={publishSchedule} className="flex flex-wrap items-center gap-2">
          {ids}<input type="hidden" name="public" value={t.schedule_public ? "0" : "1"} />
          <Button type="submit" variant={t.schedule_public ? "outline" : "default"} className="min-h-11">{t.schedule_public ? "Hide the schedule" : "Publish the schedule"}</Button>
        </ActionForm>
      </section>
    </div>
  );
}

export default function SchedulePage(props: PageProps<"/staff/tournaments/[id]/schedule">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Schedule {...props} /></Suspense>;
}
