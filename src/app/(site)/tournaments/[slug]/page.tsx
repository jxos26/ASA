import { Calendar, MapPin, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CourtFloor } from "@/components/brand";
import { CategoryDraw } from "@/components/category-draw";
import { Countdown } from "@/components/countdown";
import { LiveRefresh } from "@/components/live-refresh";
import { ShuttleMark } from "@/components/live-match";
import { MatchLine } from "@/components/match-line";
import { Poster } from "@/components/tournament-card";
import { CategoryGrid, PlayerSearch, Podium, StatsRow, TournamentTabs } from "@/components/tournament-parts";
import { categoryFacts, clock, dateRange, FORMAT_LABEL, longDay, moment, startsAt, STATUS_LABEL } from "@/lib/format";
import { publicTournament } from "@/lib/public";
import { loadTournament } from "@/lib/tournament-page";

// The shared-link preview (Messenger, Facebook): the tournament's name, date and venue; the picture is ./opengraph-image.tsx.
export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]">): Promise<Metadata> {
  const t = await publicTournament((await params).slug);
  if (!t) return { title: "Tournament" };
  const description = [t.ends_on && t.ends_on !== t.starts_on ? dateRange(t.starts_on, t.ends_on) : longDay(t.starts_on), t.venue].filter(Boolean).join(", ");
  return { title: t.name, description, openGraph: { title: t.name, description, siteName: "Arimao Sports Academy", type: "website", locale: "en_PH", url: `/tournaments/${t.slug}` } };
}

async function Tournament({ params, searchParams }: PageProps<"/tournaments/[slug]">) {
  const { slug } = await params;
  const { c: pick } = await searchParams;
  const d = await loadTournament(slug);
  const { t, categories, labels, registered } = d;
  const petitionsOpen = !["draft", "completed", "cancelled"].includes(t.status) && (!t.petition_closes_at || new Date(t.petition_closes_at) > new Date());
  const open = t.status === "registration_open";
  const before = ["upcoming", "registration_open", "registration_closed"].includes(t.status);
  const start = startsAt(t);
  const live = categories.flatMap((v) => v.matches.filter((m) => m.status === "in_progress").map((m) => ({ m, v })));
  // the category shown below the grid: the one picked, else the first with a draw, else the first with entries
  const v = categories.find((x) => x.category.id === pick)
    ?? categories.find((x) => x.category.draw_status === "published")
    ?? categories.find((x) => registered.some((r) => r.category_id === x.category.id))
    ?? categories[0];
  // petitions are for levels only: age groups are checked against birth certificates
  const petitionable = petitionsOpen && v != null && v.category.min_age == null && v.category.max_age == null;
  const mine = v ? registered.filter((r) => r.category_id === v.category.id) : [];
  const tiles = [
    { icon: Calendar, label: "Date", value: t.ends_on && t.ends_on !== t.starts_on ? dateRange(t.starts_on, t.ends_on) : longDay(t.starts_on), sub: t.start_time ? `Play starts ${clock(t.start_time)}` : "" },
    { icon: MapPin, label: "Venue", value: t.venue || "To be announced", sub: "" },
    { icon: Ticket, label: "Entry fee", value: t.fee_note || "See the details below", sub: "" },
  ];

  return (
    <div className="asa-dark flex-1">
      {d.hidden && <p className="bg-asa-yellow px-4 py-2 text-center text-sm font-semibold text-asa-navy">Preview for staff: the public cannot see this tournament yet. Make it public and change its status in Staff.</p>}
      <section className="relative overflow-hidden">
        <CourtFloor className="court-floor-low" />
        <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div>
            <span className="inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-asa-navy">{STATUS_LABEL[t.status]}</span>
            <h1 className="mt-4 text-4xl leading-[0.95] font-extrabold tracking-tight uppercase [font-stretch:75%] md:text-6xl">{t.name}</h1>
            <p className="mt-3 text-white/75">Hosted by Arimao Sports Academy</p>
            <dl className="mt-8 grid gap-3 sm:grid-cols-3">
              {tiles.map(({ icon: Icon, label, value, sub }) => (
                <div key={label} className="rounded-lg bg-white/[0.07] p-4 ring-1 ring-white/15">
                  <dt className="flex items-center gap-1.5 text-xs text-white/70"><Icon aria-hidden className="size-3.5 text-asa-yellow" />{label}</dt>
                  <dd className="mt-1 leading-snug font-semibold">{value}</dd>
                  {sub && <dd className="text-sm text-white/70">{sub}</dd>}
                </div>
              ))}
            </dl>
            <div className="mt-8 flex flex-wrap gap-3">
              {open && <Link href={`/tournaments/${t.slug}/register`} className="rounded-md bg-asa-yellow px-5 py-3 font-semibold text-asa-navy hover:bg-asa-yellow/90">Register</Link>}
              <a href="#categories" className="rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Categories</a>
              {(t.schedule_public || d.hidden) && <Link href={`/tournaments/${t.slug}/schedule`} className="rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Schedule</Link>}
            </div>
            {open && t.reg_closes_at && <p className="mt-4 text-sm text-white/75">Registration closes {moment(t.reg_closes_at)}.</p>}
          </div>
          <div className="space-y-4">
            {t.poster_path && <Poster t={t} sizes="(min-width: 1024px) 40vw, 100vw" className="aspect-[4/5] rounded-xl ring-1 ring-white/20" />}
            {before && start && (
              <div className="rounded-xl bg-white/[0.07] p-5 ring-1 ring-white/15">
                <p className="mb-3 text-sm font-semibold text-asa-yellow">Countdown to the first serve</p>
                <Countdown to={start} />
              </div>
            )}
          </div>
        </div>
      </section>

      <TournamentTabs slug={t.slug} current="overview" schedule={t.schedule_public || d.hidden} />
      <LiveRefresh categoryIds={categories.map((x) => x.category.id)} />

      <div className="mx-auto w-full max-w-6xl space-y-14 px-4 py-10">
        <section aria-label="At a glance" className="space-y-4">
          <StatsRow stats={d.stats} />
          {d.names.length > 0 && (
            <div className="rounded-xl border bg-card p-4">
              <p className="mb-2 font-semibold">Find your matches</p>
              <PlayerSearch slug={t.slug} names={d.names} />
            </div>
          )}
        </section>

        {live.length > 0 && (
          <section aria-labelledby="live-h">
            <h2 id="live-h" className="mb-4 flex items-center gap-2 text-3xl font-extrabold uppercase [font-stretch:75%]"><span className="size-3 animate-pulse rounded-full bg-asa-red" />On court now</h2>
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {live.map(({ m, v: cv }) => (
                <div key={m.id}><p className="mb-1 text-xs text-muted-foreground">{cv.category.name}{m.court ? `, court ${m.court}` : ""}</p><MatchLine m={m} labels={labels} lastRound={cv.lastRound} /></div>
              ))}
            </div>
          </section>
        )}

        {categories.length > 0 && (
          <section id="categories" aria-labelledby="cats-h" className="scroll-mt-16">
            <h2 id="cats-h" className="text-3xl font-extrabold uppercase [font-stretch:75%]">Tournament categories</h2>
            <p className="mb-4 text-sm text-muted-foreground">{categories.length} categories. Pick one to see its draw, standings and results.</p>
            <CategoryGrid slug={t.slug} categories={categories} registered={registered} selected={v?.category.id} before={before} />
          </section>
        )}

        {v && (
          <section id="category" aria-labelledby="cat-h" className="scroll-mt-16 space-y-6">
            <div>
              <h2 id="cat-h" className="flex items-baseline gap-3 text-4xl font-extrabold italic uppercase [font-stretch:75%] md:text-5xl">
                <ShuttleMark className="h-[0.8em]" />{v.category.name}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{categoryFacts(v.category)}. {FORMAT_LABEL[v.category.format]}{v.category.requirements ? `. ${v.category.requirements}` : ""}</p>
              {before && (
                <p className="mt-2 text-sm">
                  <span className="font-semibold">{mine.length} of {v.category.capacity} places taken.</span>
                  {v.category.min_entries ? <> At least <span className="font-semibold">{v.category.min_entries} entries</span> are needed, or the category is dissolved.</> : null}
                </p>
              )}
              {v.category.benchmark && (
                <div className="mt-3 rounded-lg border bg-card p-4 text-sm">
                  <p className="font-semibold">Benchmark players</p>
                  <p className="mb-2 text-muted-foreground">The reference players for this level. If you play above their level, this is not your category.</p>
                  <ul className="list-disc space-y-0.5 pl-5">{v.category.benchmark.split("\n").map((b) => b.trim()).filter(Boolean).map((b) => <li key={b}>{b}</li>)}</ul>
                </div>
              )}
            </div>
            {v.category.draw_status === "published" ? (
              <>
                <Podium podium={v.podium} final={v.matches.find((m) => m.kind === "knockout" && m.round === v.lastRound)} />
                <CategoryDraw v={v} labels={labels} podium={false} />
              </>
            ) : (
              <div className="space-y-3">
                {petitionable && mine.length > 0 && (
                  <p className="rounded-lg border border-asa-yellow/50 bg-asa-yellow/10 p-4 text-sm">
                    <span className="font-semibold">Petitions:</span> think a registered player is above the level of this category? Tap <span className="font-semibold">Petition</span> next to their name{t.petition_closes_at ? ` before ${moment(t.petition_closes_at)}` : ""}. The organizers review every petition with due process.
                  </p>
                )}
                <h3 className="font-semibold">Registered ({mine.length})</h3>
                {mine.length ? (
                  <ul className="divide-y rounded-lg border bg-card text-sm">
                    {mine.map((r) => (
                      <li key={r.entry_id} id={`c-${r.entry_id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                        <span><span className="font-medium">{r.label}</span>{r.clubs && <span className="text-muted-foreground">, {r.clubs}</span>}</span>
                        <span className="flex items-center gap-3">
                          <span className={`text-xs font-semibold ${r.status === "approved" ? "text-asa-ok" : r.status === "waitlisted" ? "text-asa-link" : "text-asa-warn"}`}>
                            {r.status === "approved" ? "Approved" : r.status === "waitlisted" ? "Waiting list" : "Pending"}
                          </span>
                          {petitionable && <Link href={`/tournaments/${t.slug}/petition?entry=${r.entry_id}`} className="text-xs text-asa-link underline underline-offset-2">Petition</Link>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="rounded-lg border bg-card p-4 text-muted-foreground">{open ? "No one yet. Be the first to register." : "No registrations."}</p>}
                <p className="text-sm text-muted-foreground">The draw appears here once registration closes.</p>
              </div>
            )}
          </section>
        )}

        {t.description && (
          <section aria-labelledby="about-h" className="rounded-xl border bg-card p-6 md:p-8">
            <h2 id="about-h" className="mb-3 text-3xl font-extrabold uppercase [font-stretch:75%]">About this tournament</h2>
            {/* long web addresses wrap instead of widening the page, and open as links */}
            <p className="max-w-3xl whitespace-pre-line text-white/85 [overflow-wrap:anywhere]">
              {t.description.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2
                ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-asa-link underline underline-offset-2">{part}</a>
                : part))}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

export default function TournamentPage(props: PageProps<"/tournaments/[slug]">) {
  return (
    <Suspense fallback={<div className="asa-dark min-h-dvh flex-1 px-4 py-16 text-center text-white/70">Loading the tournament…</div>}>
      <Tournament {...props} />
    </Suspense>
  );
}
