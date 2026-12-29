import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { ScheduleRow, TournamentTabs } from "@/components/tournament-parts";
import { asa } from "@/lib/asa";
import { manila, roundName } from "@/lib/format";
import { loadTournament } from "@/lib/tournament-page";

export const metadata: Metadata = { title: "Schedule" };

const dayLabel = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

async function Schedule({ params, searchParams }: PageProps<"/tournaments/[slug]/schedule">) {
  const { slug } = await params;
  const sp = await searchParams;
  const d = await loadTournament(slug);
  const { t, categories, labels } = d;
  const { data: staff } = await (await asa()).rpc("can_manage", { t: t.id });
  const visible = t.schedule_public || d.hidden || !!staff;
  const all = categories.flatMap((v) => v.matches.filter((m) => m.scheduled_at && (m.kind === "extra" || v.category.draw_status === "published"))
    .map((m) => ({ m, v, ...manila(m.scheduled_at!) })));
  const days = [...new Set(all.map((x) => x.date))].sort();
  const pickDay = typeof sp.day === "string" && days.includes(sp.day) ? sp.day
    : days.find((day) => all.some((x) => x.date === day && x.m.status !== "finished")) ?? days[0];
  const cat = typeof sp.c === "string" ? sp.c : "";
  const shown = all.filter((x) => x.date === pickDay && (!cat || x.v.category.id === cat))
    .sort((a, b) => a.time.localeCompare(b.time) || (a.m.court ?? "").localeCompare(b.m.court ?? "", undefined, { numeric: true }));
  const times = [...new Set(shown.map((x) => x.time))];
  const link = (q: Record<string, string>) => `/tournaments/${t.slug}/schedule?${new URLSearchParams({ ...(pickDay ? { day: pickDay } : {}), ...(cat ? { c: cat } : {}), ...q })}`;

  return (
    <div className="asa-dark flex-1">
      <header className="mx-auto w-full max-w-6xl px-4 pt-10 pb-6">
        <p className="text-sm text-white/60"><Link href={`/tournaments/${t.slug}`} className="hover:text-white">{t.name}</Link></p>
        <h1 className="text-5xl font-extrabold uppercase [font-stretch:75%]">Match schedule</h1>
        {!t.schedule_public && visible && <p className="mt-2 inline-block rounded bg-asa-yellow px-2 py-1 text-sm font-semibold text-asa-navy">Staff preview: players do not see this schedule until it is published in Match Control.</p>}
      </header>
      <TournamentTabs slug={t.slug} current="schedule" schedule />
      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} />
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
        {!visible ? <p className="rounded-xl border bg-card p-6 text-lg">The schedule is published here before the tournament. Check back soon.</p>
          : !days.length ? <p className="rounded-xl border bg-card p-6 text-lg">No matches have a time yet.</p> : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {days.map((day) => (
                <Link key={day} href={link({ day })} aria-current={day === pickDay ? "page" : undefined}
                  className={`rounded-lg px-4 py-2 font-semibold ${day === pickDay ? "bg-asa-yellow text-asa-navy" : "border bg-card hover:border-white/40"}`}>{dayLabel(day)}</Link>
              ))}
              <form className="ml-auto flex items-center gap-2" action={`/tournaments/${t.slug}/schedule`}>
                {pickDay && <input type="hidden" name="day" value={pickDay} />}
                <label htmlFor="cat" className="text-sm text-muted-foreground">Category</label>
                <select id="cat" name="c" defaultValue={cat} className="h-10 rounded-lg border bg-card px-2 text-sm">
                  <option value="">All categories</option>
                  {categories.filter((v) => all.some((x) => x.v.category.id === v.category.id)).map((v) => <option key={v.category.id} value={v.category.id}>{v.category.name}</option>)}
                </select>
                <button type="submit" className="h-10 rounded-lg border px-3 text-sm font-semibold hover:bg-white/10">Show</button>
              </form>
            </div>
            <p className="text-sm text-muted-foreground">Times are planned and can move on the day; follow the court TVs and the umpire&apos;s call. <Link href={`/tournaments/${t.slug}/players`} className="text-asa-link underline">Find a player</Link> to see only their matches.</p>
            {times.map((time) => (
              <section key={time} aria-label={time}>
                <h2 className="mb-2 flex items-center gap-3 text-2xl font-extrabold tabular-nums [font-stretch:80%]">{time}<span className="h-px flex-1 bg-white/10" /></h2>
                <ul className="divide-y rounded-xl border bg-card">
                  {shown.filter((x) => x.time === time).map((x) => <ScheduleRow key={x.m.id} m={x.m} cat={x.v.category.name} round={roundName(x.m, x.v.lastRound)} labels={labels} />)}
                </ul>
              </section>
            ))}
            {!shown.length && <p className="text-muted-foreground">No matches for this choice.</p>}
          </>
        )}
      </div>
    </div>
  );
}

export default function SchedulePage(props: PageProps<"/tournaments/[slug]/schedule">) {
  return <Suspense fallback={<div className="asa-dark min-h-dvh flex-1 px-4 py-16 text-center text-white/70">Loading the schedule…</div>}><Schedule {...props} /></Suspense>;
}
