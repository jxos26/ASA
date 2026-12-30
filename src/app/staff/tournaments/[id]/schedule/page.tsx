import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { publishSchedule, runAutoSchedule, saveMatchRules, saveScheduleSetup } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { clock, manila, splitCategory, when } from "@/lib/format";
import { SectionTabs } from "@/components/staff/section-tabs";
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

// "U14 Girls' Singles" -> "U14 GS" for the timetable cells
const SHORT: Record<string, string> = { "boys' singles": "BS", "girls' singles": "GS", "boys' doubles": "BD", "girls' doubles": "GD", "mixed doubles": "XD",
  "men's doubles": "MD", "women's doubles": "WD", "men's singles": "MS", "women's singles": "WS" };
const short = (name: string) => { const { group, event } = splitCategory(name); const e = SHORT[event.toLowerCase()]; return e ? `${group} ${e}` : name; };
const weekday = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

// Schedule (design board 7): four steps (hours, rest, fill, check), then the timetable by court and time.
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

  // the timetable: day -> time -> court -> match
  const clash = new Set(conflicts.flatMap((x) => [x.a.id, x.b.id]));
  const table = new Map<string, Map<string, Map<string, (typeof live)[number]>>>();
  for (const m of live) {
    if (!m.court || !m.scheduled_at) continue;
    const { date, time } = manila(m.scheduled_at);
    const dayRow = table.get(date) ?? new Map(); table.set(date, dayRow);
    const row = dayRow.get(time) ?? new Map(); dayRow.set(time, row);
    row.set(m.court, m);
  }
  const courts = Array.from({ length: t.court_count }, (_, i) => String(i + 1));
  const step = !days.length ? "hours" : !open.length || scheduled < open.length ? "fill" : "check";
  const sections = [
    { key: "hours", label: "1. Hours", info: `${days.filter((x) => x.on).length} days, ${t.court_count} courts` },
    { key: "rest", label: "2. Rest and limits", info: md.ready ? `${md.extras.rest_slots} match rest${juniorGroups.length ? `, juniors ${md.extras.junior_rest_slots}` : ""}` : "Not set" },
    { key: "fill", label: "3. Fill", info: `${scheduled} of ${open.length} placed` },
    { key: "check", label: "4. Check", info: !md.ready ? "Needs step 2" : conflicts.length ? `${conflicts.length} conflict${conflicts.length > 1 ? "s" : ""}` : "No conflicts", danger: conflicts.length > 0 },
  ];
  const restOptions = [0, 1, 2, 3, 4].map((n) => [String(n), n ? `${n} match${n > 1 ? "es" : ""} (${n * t.match_minutes} min)` : "None"] as [string, string]);

  return (
    <div className="space-y-6">
      <StaffHead title="Schedule" practice={isPractice(t.name)} sub={`${scheduled} of ${open.length} matches to play have a court and time. ${t.schedule_public ? "Players can see it." : "Not public yet."}`}>
        <Link href={`/tournaments/${t.slug}/schedule`} target="_blank" className="inline-flex min-h-11 items-center rounded-lg border border-asa-navy bg-white px-4.5 font-bold text-asa-navy">See the public schedule</Link>
        <ActionForm action={publishSchedule} confirm={t.schedule_public ? undefined : conflicts.length ? `There ${conflicts.length === 1 ? "is 1 conflict" : `are ${conflicts.length} conflicts`}. Publish anyway?` : undefined}>
          {ids}<input type="hidden" name="public" value={t.schedule_public ? "0" : "1"} />
          <Button type="submit" variant={t.schedule_public ? "outline" : "default"} className="min-h-11 px-4.5">{t.schedule_public ? "Hide the schedule" : "Publish schedule"}</Button>
        </ActionForm>
      </StaffHead>

      <SectionTabs sections={sections} start={step} across label="Schedule steps">
        <div data-sec="hours" className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">When and where you play</h2>
          <ActionForm action={saveScheduleSetup} className="grid content-start gap-3">
            {ids}
            <p className="text-sm text-muted-foreground">Manila time; 00:00 means midnight.</p>
            {days.length ? days.map((x, i) => (
              <div key={x.date} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name={`day_${i}_date`} value={x.date} />
                <label className="flex min-h-11 min-w-48 items-center gap-2 font-medium"><input type="checkbox" name={`day_${i}_on`} defaultChecked={x.on} className="size-5" />{weekday(x.date)}</label>
                <Field label="From" name={`day_${i}_start`} type="time" defaultValue={x.start} className="w-32" />
                <Field label="To" name={`day_${i}_end`} type="time" defaultValue={x.end} className="w-32" />
              </div>
            )) : <p className="text-sm text-destructive">Set the first and last day in Settings first.</p>}
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Minutes per match" name="match_minutes" type="number" min={10} max={180} defaultValue={t.match_minutes} className="w-36" />
              <Field label="Courts" name="court_count" type="number" min={1} max={40} defaultValue={t.court_count} className="w-24" />
              <Button type="submit" className="min-h-11 px-4.5">Save hours</Button>
            </div>
            <p className="text-sm text-muted-foreground">Room for about {slots * t.court_count} matches ({slots} time slots × {t.court_count} courts).</p>
          </ActionForm>
        </div>

        <div data-sec="rest" className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Rest and latest start</h2>
          <p className="text-muted-foreground">
            A player in several categories is one person (name and birth date): the schedule never gives them two matches at once, and keeps this rest between their matches.
            {md.ready && ` ${triples} players have 3 or more entries, ${doubles} have 2.`}
          </p>
          {!md.ready ? <p className="text-sm text-asa-warn">Run the match-day SQL (20261230110000_match_day.sql) to set these.</p> : (
            <ActionForm action={saveMatchRules} className="grid gap-3">
              <input type="hidden" name="id" value={t.id} />
              <div className="flex flex-wrap items-end gap-3">
                <Choice label="Rest for everyone" name="rest_slots" defaultValue={String(md.extras.rest_slots)} className="w-52 [&_select]:min-h-11" options={restOptions} />
                {juniorGroups.length > 0 && <Choice label="Rest for juniors (age groups)" name="junior_rest_slots" defaultValue={String(md.extras.junior_rest_slots)} className="w-56 [&_select]:min-h-11" options={restOptions} />}
              </div>
              {juniorGroups.length > 0 && (
                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-sm font-medium">Latest start per age group (empty = until the end of the day)</legend>
                  <div className="flex flex-wrap gap-3">
                    {juniorGroups.map((g) => <Field key={g} label={`${g} latest start`} name={`latest_${g}`} type="time" defaultValue={md.extras.latest_start[g] ?? ""} className="w-36" />)}
                  </div>
                </fieldset>
              )}
              <Button type="submit" className="min-h-11 w-fit px-4.5">Save rest and limits</Button>
            </ActionForm>
          )}
        </div>

        <div data-sec="fill" className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Fill the timetable</h2>
          <p className="text-muted-foreground">Earlier rounds go first, a knockout match comes after the matches that lead to it, and nobody plays two matches at once.</p>
          <div className="flex flex-wrap gap-2.5">
            <ActionForm action={runAutoSchedule}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="mode" value="fill" /><Button type="submit" className="min-h-11 px-4.5">Fill empty matches</Button></ActionForm>
            <ActionForm action={runAutoSchedule} confirm="Plan every match that has not started again? Times you set by hand will change.">
              <input type="hidden" name="id" value={t.id} /><input type="hidden" name="mode" value="replan" /><Button type="submit" variant="outline" className="min-h-11 px-4.5">Plan everything again</Button>
            </ActionForm>
          </div>
          <p className="text-sm text-muted-foreground">Planning again replaces every time and court of matches that have not started. After the group stage, make the knockout on the category page, then fill again.</p>
        </div>

        <div data-sec="check" className="flex flex-col gap-3">
          {!md.ready ? <p className="text-muted-foreground">Conflicts are checked after the match-day SQL has run.</p>
            : !conflicts.length ? (<>
              <h2 className="text-xl font-bold text-asa-ok">No conflicts</h2>
              <p>{live.some((m) => m.scheduled_at) ? "Everyone gets their full rest. You can publish the schedule." : "Nothing is scheduled yet. Fill the timetable first."}</p>
            </>) : (<>
              <h2 className="text-xl font-bold text-destructive">{conflicts.length === 1 ? "One player has too little rest" : `${conflicts.length} times a player has too little rest`}</h2>
              <p>Move one of the matches in Match Control (Manage), or plan everything again. Red cells in the timetable are these matches.</p>
              <ul className="divide-y rounded-lg border text-sm">
                {conflicts.slice(0, 50).map((x, i) => (
                  <li key={i} className="p-3"><span className="font-semibold">{x.name}</span>: {when(x.a.at)} ({x.a.label}) and {when(x.b.at)} ({x.b.label}). {x.gap < 0 ? "At the same time." : `${x.gap} min rest; needs ${x.need}.`}</li>
                ))}
              </ul>
            </>)}
        </div>
      </SectionTabs>

      {[...table.keys()].sort().map((date, i) => {
        const rows = table.get(date)!;
        return (
          <details key={date} open={i === 0} className="group">
            <summary className="mb-3 flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">{weekday(date)} <span className="text-base font-normal text-muted-foreground">({[...rows.values()].reduce((n, r) => n + r.size, 0)} matches)</span></h2>
              <ul aria-label="What the colors mean" className="flex flex-wrap gap-4 text-sm">
                <li className="flex items-center gap-2"><span aria-hidden className="size-4 rounded bg-[#cfe5f7]" />Age group</li>
                <li className="flex items-center gap-2"><span aria-hidden className="size-4 rounded bg-[#e6e3f5]" />Playing level</li>
                <li className="flex items-center gap-2"><span aria-hidden className="size-4 rounded border border-[#a3271f] bg-[#fbe3e1]" />Rest conflict</li>
              </ul>
            </summary>
            <div className="overflow-x-auto rounded-xl border bg-card px-3 py-1">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead><tr className="border-b text-muted-foreground"><th scope="col" className="p-2">Time</th>{courts.map((c) => <th key={c} scope="col" className="p-2">Court {c}</th>)}</tr></thead>
                <tbody>
                  {[...rows.keys()].sort().map((time) => (
                    <tr key={time} className="border-b last:border-0">
                      <th scope="row" className="p-2 whitespace-nowrap">{clock(time)}</th>
                      {courts.map((c) => {
                        const m = rows.get(time)?.get(c), k = m && cat.get(m.category_id);
                        return (
                          <td key={c} className="p-1">
                            {m ? <div title={k?.name} className={`rounded-md border px-2 py-1.5 font-semibold whitespace-nowrap text-asa-navy ${clash.has(m.id) ? "border-[#a3271f] bg-[#fbe3e1]" : k && isJunior(k) ? "border-transparent bg-[#cfe5f7]" : "border-transparent bg-[#e6e3f5]"}`}>{k ? short(k.name) : "Extra"}</div>
                              : <span className="block px-2 py-1.5 text-muted-foreground">Free</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
      {table.size > 0 && <p className="text-sm text-muted-foreground">BS and GS are singles. BD, GD, MD and WD are doubles. XD is mixed doubles.</p>}
    </div>
  );
}

export default function SchedulePage(props: PageProps<"/staff/tournaments/[id]/schedule">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Schedule {...props} /></Suspense>;
}
