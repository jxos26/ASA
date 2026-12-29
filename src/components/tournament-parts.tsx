import { Medal, Search, Trophy } from "lucide-react";
import Link from "next/link";
import { splitCategory } from "@/lib/format";
import type { Registered, TournamentData } from "@/lib/tournament-page";
import type { CategoryView, Podium as PodiumRow } from "@/lib/view";

/** The tabs of a tournament: overview, schedule, find a player, live scores. */
export function TournamentTabs({ slug, current, schedule }: { slug: string; current: "overview" | "schedule" | "players"; schedule: boolean }) {
  const tabs = [
    { key: "overview", href: `/tournaments/${slug}`, label: "Overview" },
    ...(schedule ? [{ key: "schedule", href: `/tournaments/${slug}/schedule`, label: "Schedule" }] : []),
    { key: "players", href: `/tournaments/${slug}/players`, label: "Find a player" },
    { key: "live", href: `/tv/${slug}`, label: "Live scores" },
  ];
  return (
    <nav aria-label="Tournament" className="sticky top-0 z-20 border-b border-white/10 bg-asa-navy/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto px-4">
        {tabs.map((t) => (
          <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined}
            className={`shrink-0 border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${t.key === current ? "border-asa-yellow text-white" : "border-transparent text-white/60 hover:text-white"}`}>
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Categories, players, entries and matches played, as big numbers. */
export function StatsRow({ stats }: { stats: TournamentData["stats"] }) {
  const items = [
    { label: "Categories", value: stats.categories },
    { label: "Players", value: stats.players },
    { label: "Entries", value: stats.entries },
    { label: "Matches played", value: stats.matches ? `${stats.played}/${stats.matches}` : "0" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((s) => (
        <div key={s.label} className="rounded-xl border bg-card p-4">
          <dt className="text-xs font-semibold text-muted-foreground">{s.label}</dt>
          <dd className="mt-1 text-4xl font-extrabold tabular-nums [font-stretch:80%]">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Search a player by name (suggestions as you type); opens their matches. */
export function PlayerSearch({ slug, names, q = "" }: { slug: string; names: string[]; q?: string }) {
  return (
    <form action={`/tournaments/${slug}/players`} role="search" className="flex gap-2">
      <label htmlFor="player-q" className="sr-only">Search a player</label>
      <div className="relative flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input id="player-q" name="q" defaultValue={q} list="player-names" autoComplete="off" placeholder="Type a player's name"
          className="h-12 w-full rounded-lg border bg-card pr-3 pl-9 text-base text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />
        <datalist id="player-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </div>
      <button type="submit" className="h-12 rounded-lg bg-asa-yellow px-5 font-semibold text-asa-navy hover:bg-asa-yellow/90">Search</button>
    </form>
  );
}

/** Every category as a tile: entries, matches played, the champion once known. The chosen one is highlighted. */
export function CategoryGrid({ slug, categories, registered, selected, before }: {
  slug: string; categories: CategoryView[]; registered: Registered[]; selected?: string; before: boolean;
}) {
  // many categories: one short list per age group or level ("U10", "Level G"), in the organizer's order
  const groups: { name: string; items: CategoryView[] }[] = [];
  for (const v of categories) {
    const name = splitCategory(v.category.name).group;
    if (groups.at(-1)?.name === name) groups.at(-1)!.items.push(v); else groups.push({ name, items: [v] });
  }
  if (categories.length <= 6 || groups.length < 2) return <Cards slug={slug} items={categories} registered={registered} selected={selected} before={before} />;
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h3 className="mb-2 text-sm font-bold tracking-wide text-asa-yellow">{g.name}</h3>
          <Cards slug={slug} items={g.items} registered={registered} selected={selected} before={before} short />
        </section>
      ))}
    </div>
  );
}

function Cards({ slug, items, registered, selected, before, short }: {
  slug: string; items: CategoryView[]; registered: Registered[]; selected?: string; before: boolean; short?: boolean;   // short: under its group heading, "Boys' Singles"
}) {
  return (
    <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3">
      {items.map((v) => {
        const c = v.category, n = registered.filter((r) => r.category_id === c.id).length;
        const ms = v.matches.filter((m) => m.kind !== "extra"), played = ms.filter((m) => m.status === "finished").length;
        const champ = v.podium.find((p) => p.place === 1);
        const on = selected === c.id;
        return (
          <li key={c.id}>
            <Link href={`/tournaments/${slug}?c=${c.id}#category`} scroll={false} aria-current={on ? "true" : undefined}
              className={`flex h-full flex-col gap-1 rounded-lg border p-3 transition-colors ${on ? "border-asa-yellow bg-asa-yellow/10" : "bg-card hover:border-white/40"}`}>
              <span className="leading-tight font-bold [font-stretch:85%]">{short ? splitCategory(c.name).event : c.name}</span>
              <span className="text-xs text-muted-foreground">
                {before ? `${n} of ${c.capacity} places${c.min_entries ? `, needs ${c.min_entries}` : ""}` : ms.length ? `${played} of ${ms.length} matches played, ${n} entries` : `${n} entries, draw coming`}
              </span>
              {champ && <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-asa-yellow"><Trophy aria-hidden className="size-3.5" />{champ.label}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** One match in a schedule or a player's list: time, court, category and round, both sides with the score, and its state. */
export function ScheduleRow({ m, cat, round, labels, time, highlight }: {
  m: import("@/lib/types").Match; cat: string; round: string; labels: Record<string, string>; time?: string; highlight?: string;
}) {
  const name = (id: string | null) => (id ? labels[id] ?? "Withdrawn" : "To be decided");
  const cur = m.games.at(-1) ?? [0, 0];
  const mark = (s: string) => (highlight && s.toLowerCase().includes(highlight.toLowerCase()) ? "text-asa-yellow" : "");
  return (
    <li className={`grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 px-4 py-3 ${m.status === "in_progress" ? "bg-asa-red/10" : ""}`}>
      <span className="text-center">
        {time && <span className="block text-lg leading-none font-extrabold tabular-nums">{time}</span>}
        <span className="mt-1 inline-block rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-white/80">{m.court ? `Court ${m.court}` : "Court TBA"}</span>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs text-muted-foreground">{cat}, {round}</span>
        {([1, 2] as const).map((s) => {
          const label = name(s === 1 ? m.entry1_id : m.entry2_id), won = m.status === "finished" && m.winner_slot === s;
          return (
            <span key={s} className={`flex justify-between gap-3 ${won ? "font-bold" : m.status === "finished" ? "text-white/55" : "font-medium"}`}>
              <span className={`truncate ${mark(label)}`}>{label}</span>
              <span className="shrink-0 tabular-nums">
                {m.status === "in_progress" ? <span className="font-extrabold text-asa-yellow">{cur[s - 1]}</span> : m.status === "finished" ? m.games.map((g) => g[s - 1]).join("  ") : ""}
              </span>
            </span>
          );
        })}
      </span>
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${m.status === "in_progress" ? "bg-asa-red text-white" : m.status === "finished" ? "bg-white/10 text-white/70" : "bg-asa-blue/20 text-asa-link"}`}>
        {m.status === "in_progress" ? "LIVE" : m.status === "finished" ? "Final" : m.status === "ready" ? "Up next" : "Waiting"}
      </span>
    </li>
  );
}

function PodiumCard({ rows, title, big = false, medal = "" }: { rows: PodiumRow[]; title: string; big?: boolean; medal?: string }) {
  if (!rows.length) return <div className="hidden md:block" />;
  return (
    <div className={`flex flex-col items-center gap-2 rounded-2xl border p-5 text-center ${big ? "border-asa-yellow/60 bg-asa-yellow/10 md:-mt-4 md:py-8" : "bg-card"}`}>
      <span className={`grid place-items-center rounded-full ${big ? "size-16 bg-asa-yellow text-asa-navy" : `size-12 ${medal}`}`}>
        {big ? <Trophy aria-hidden className="size-8" /> : <Medal aria-hidden className="size-6" />}
      </span>
      <span className={`text-xs font-bold ${big ? "text-asa-yellow" : "text-muted-foreground"}`}>{title}</span>
      {rows.map((r) => <span key={r.entry_id} className={`leading-tight font-extrabold [font-stretch:85%] ${big ? "text-2xl" : "text-lg"}`}>{r.label}</span>)}
    </div>
  );
}

/** Official results: the champion in the middle, runner-up and semifinalists beside. */
export function Podium({ podium }: { podium: PodiumRow[] }) {
  if (!podium.length) return null;
  const third = podium.filter((p) => p.place >= 3);
  return (
    <section aria-label="Official results" className="rounded-2xl border bg-card/40 p-5">
      <h3 className="mb-5 text-center text-2xl font-extrabold [font-stretch:80%]">Official results</h3>
      <div className="grid items-end gap-3 md:grid-cols-3">
        <PodiumCard rows={podium.filter((p) => p.place === 2)} title="Runner-up" medal="bg-white/15 text-white" />
        <PodiumCard rows={podium.filter((p) => p.place === 1)} title="Champion" big />
        <PodiumCard rows={third} title={third.length > 1 ? "Semifinalists" : "Third place"} medal="bg-[#CD7F32]/30 text-[#F0B27A]" />
      </div>
    </section>
  );
}
