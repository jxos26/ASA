import { Calendar, MapPin, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CourtFloor } from "@/components/brand";
import { CategoryDraw } from "@/components/category-draw";
import { Countdown } from "@/components/countdown";
import { LiveRefresh } from "@/components/live-refresh";
import { MatchLine } from "@/components/match-line";
import { Poster, STATUS_TONE } from "@/components/tournament-card";
import { categoryFacts, clock, dateRange, FORMAT_LABEL, longDay, moment, startsAt, STATUS_LABEL } from "@/lib/format";
import { asa } from "@/lib/asa";
import { publicTournament } from "@/lib/public";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Tournament" };

const STAGE = { none: "Not drawn yet", draft: "Not drawn yet", published: "Drawn" } as const;

async function Tournament({ params }: { params: PageProps<"/tournaments/[slug]">["params"] }) {
  const { slug } = await params;
  const t = await publicTournament(slug, { preview: true });
  if (!t) notFound();
  const { categories, labels } = await tournamentView(t);
  // everyone registered (pending, approved, waiting list), names and clubs only: players can see who they might petition
  const { data: reg } = await (await asa()).rpc("public_entries", { p_tournament: t.id });
  const registered = (reg ?? []) as { entry_id: string; category_id: string; label: string; clubs: string; status: string }[];
  const petitionsOpen = !["draft", "completed", "cancelled"].includes(t.status) && (!t.petition_closes_at || new Date(t.petition_closes_at) > new Date());
  const open = t.status === "registration_open";
  const before = ["upcoming", "registration_open", "registration_closed"].includes(t.status);
  const start = startsAt(t);
  const drawn = categories.filter((v) => v.category.draw_status === "published");
  const all = categories.flatMap((v) => v.matches.map((m) => ({ m, v })));
  const live = all.filter(({ m }) => m.status === "in_progress");
  const next = all.filter(({ m }) => m.status === "ready" && m.scheduled_at).sort((a, b) => a.m.scheduled_at!.localeCompare(b.m.scheduled_at!)).slice(0, 12);
  const approved = (v: (typeof categories)[number]) => v.entries.filter((e) => e.status === "approved");
  const tiles = [
    { icon: Calendar, label: "Date", value: t.ends_on && t.ends_on !== t.starts_on ? dateRange(t.starts_on, t.ends_on) : longDay(t.starts_on), sub: t.start_time ? `Play starts ${clock(t.start_time)}` : "" },
    { icon: MapPin, label: "Venue", value: t.venue || "To be announced", sub: "" },
    { icon: Ticket, label: "Entry fee", value: t.fee_note || "See the details below", sub: "" },
  ];

  return (
    <>
      {(!t.is_public || t.status === "draft") && (
        <p className="bg-asa-yellow px-4 py-2 text-center text-sm font-semibold text-asa-navy">Preview for staff: the public cannot see this tournament yet. Make it public and change its status in Staff.</p>
      )}
      <section className="relative overflow-hidden bg-asa-navy text-white">
        <CourtFloor className="court-floor-low" />
        <div className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div>
            <span className={`inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold ring-1 ${STATUS_TONE[t.status] ?? "text-asa-navy ring-white/20"}`}>{STATUS_LABEL[t.status]}</span>
            <h1 className="mt-4 text-4xl leading-[0.95] font-extrabold tracking-tight [font-stretch:80%] md:text-6xl">{t.name}</h1>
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
              <a href={drawn.length ? "#draws" : "#categories"} className="rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">{drawn.length ? "View draws" : "Categories"}</a>
              <Link href={`/tv/${t.slug}`} className="rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Live scoreboard</Link>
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

      <LiveRefresh categoryIds={categories.map((v) => v.category.id)} />
      <div className="mx-auto w-full max-w-6xl space-y-14 px-4 py-12">
        {(live.length > 0 || next.length > 0) && (
          <section aria-labelledby="today">
            <h2 id="today" className="mb-4 text-2xl font-extrabold [font-stretch:85%]">On court now and next</h2>
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {[...live, ...next].map(({ m, v }) => (
                <div key={m.id}>
                  <p className="mb-1 text-xs text-muted-foreground">{v.category.name}</p>
                  <MatchLine m={m} labels={labels} lastRound={v.lastRound} />
                </div>
              ))}
            </div>
          </section>
        )}

        {drawn.length > 0 && (
          <section id="draws" aria-labelledby="draws-h" className="scroll-mt-4">
            <h2 id="draws-h" className="mb-4 text-2xl font-extrabold [font-stretch:85%]">Draws</h2>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/60 text-xs text-muted-foreground">
                  <tr><th className="px-4 py-2.5 font-semibold">Draw</th><th className="px-4 py-2.5 font-semibold">Size</th><th className="px-4 py-2.5 font-semibold">Type</th><th className="px-4 py-2.5 font-semibold">Stage</th></tr>
                </thead>
                <tbody className="divide-y">
                  {categories.map((v) => (
                    <tr key={v.category.id} className="hover:bg-accent/50">
                      <td className="px-4 py-2.5"><a href={`#c-${v.category.id}`} className="font-medium text-asa-link hover:underline">{v.category.name}</a></td>
                      <td className="px-4 py-2.5 tabular-nums">{approved(v).length}</td>
                      <td className="px-4 py-2.5">{FORMAT_LABEL[v.category.format]}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{v.podium.length ? "Finished" : STAGE[v.category.draw_status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {before && categories.length > 0 && (
          <section id="categories" aria-labelledby="cats-h" className="scroll-mt-4">
            <h2 id="cats-h" className="text-2xl font-extrabold [font-stretch:85%]">Categories</h2>
            <p className="mb-5 text-muted-foreground">{categories.length} categories{t.fee_note ? `. Entry fee: ${t.fee_note}` : ""}.</p>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((v) => {
                const c = v.category, n = approved(v).length, full = n >= c.capacity;
                return (
                  <li key={c.id} className="flex flex-col gap-2 rounded-lg border border-t-4 border-t-asa-blue bg-card p-4">
                    <h3 className="text-lg leading-tight font-extrabold [font-stretch:85%]">{c.name}</h3>
                    <p className="text-sm text-muted-foreground">{categoryFacts(c)}. {FORMAT_LABEL[c.format]}.</p>
                    {c.requirements && <p className="text-sm">{c.requirements}</p>}
                    <div className="mt-auto pt-2">
                      <div className="mb-1 flex justify-between text-xs"><span className="text-muted-foreground">Slots</span><span className={full ? "font-semibold text-destructive" : "font-semibold"}>{full ? "Full" : `${n} of ${c.capacity} taken`}</span></div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <div className={`h-full rounded-full ${full ? "bg-asa-red" : "bg-asa-green"}`} style={{ width: `${Math.min(100, (n / c.capacity) * 100)}%` }} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {t.description && (
          <section aria-labelledby="about-h" className="rounded-xl border bg-card p-6 md:p-8">
            <h2 id="about-h" className="mb-3 text-2xl font-extrabold [font-stretch:85%]">About this tournament</h2>
            <p className="max-w-3xl whitespace-pre-line">{t.description}</p>
          </section>
        )}

        {petitionsOpen && registered.length > 0 && (
          <p className="rounded-lg border border-asa-yellow bg-asa-yellow/15 p-4 text-sm">
            <span className="font-semibold">Petitions:</span> think a registered player is above the level of their category? Tap <span className="font-semibold">Petition</span> next to their name{t.petition_closes_at ? ` before ${moment(t.petition_closes_at)}` : ""}. The organizers review every petition with due process.
          </p>
        )}

        {categories.filter((v) => v.category.draw_status === "published" || registered.some((r) => r.category_id === v.category.id)).map((v) => {
          const c = v.category, ok = approved(v), mine = registered.filter((r) => r.category_id === c.id);
          return (
            <section key={c.id} id={`c-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-4">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
                <h2 id={`h-${c.id}`} className="text-2xl font-extrabold [font-stretch:85%]">{c.name}</h2>
                <p className="text-sm text-muted-foreground">{categoryFacts(c)}. {FORMAT_LABEL[c.format]}. {ok.length} of {c.capacity} places taken.</p>
              </div>
              {c.draw_status === "published" ? <CategoryDraw v={v} labels={labels} /> : (
                <div>
                  <h3 className="mb-2 font-semibold">Registered ({mine.length})</h3>
                  <ul className="divide-y rounded-lg border bg-card text-sm">
                    {mine.map((r) => (
                      <li key={r.entry_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                        <span><span className="font-medium">{r.label}</span>{r.clubs && <span className="text-muted-foreground">, {r.clubs}</span>}</span>
                        <span className="flex items-center gap-3">
                          <span className={`text-xs font-semibold ${r.status === "approved" ? "text-asa-ok" : r.status === "waitlisted" ? "text-asa-link" : "text-asa-warn"}`}>
                            {r.status === "approved" ? "Approved" : r.status === "waitlisted" ? "Waiting list" : "Pending"}
                          </span>
                          {petitionsOpen && <Link href={`/tournaments/${t.slug}/petition?entry=${r.entry_id}`} className="text-xs text-asa-link underline underline-offset-2">Petition</Link>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

export default function TournamentPage({ params }: PageProps<"/tournaments/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-6xl px-4 py-16 text-muted-foreground">Loading the tournament…</div>}>
      <Tournament params={params} />
    </Suspense>
  );
}
