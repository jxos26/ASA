"use client";

import { CalendarClock, ClipboardCheck, Gavel, History, Home, LayoutGrid, MonitorPlay, Settings, Trophy, UserCheck, Users, Whistle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

// The staff menu. Choose the tournament once (the switcher), then everything for it sits under it:
// Home, Entries, Categories and draws, Schedule, Match Control, Check-in, Petitions, Settings.
// The chosen tournament is remembered (cookie asa_t), so pages outside a tournament still show its menu.
export type NavTournament = { id: string; name: string; practice: boolean; to_decide: number; petitions_open: number };
type Props = { role: string | null; tournaments: NavTournament[]; remembered: string | null };

const ID = /^\/staff\/tournaments\/([0-9a-f-]{36})(\/.*)?$/;

/** The tournament the menu is about: the one in the address, else the remembered one, else the first live one. */
function useCurrent({ tournaments, remembered }: Props) {
  const path = usePathname();
  const m = path.match(ID);
  const id = m?.[1] ?? (tournaments.some((t) => t.id === remembered) ? remembered : (tournaments.find((t) => !t.practice) ?? tournaments[0])?.id) ?? null;
  useEffect(() => {
    if (!m?.[1]) return;
    // whole site, so My matches (/umpire) keeps the chosen tournament; the old /staff-only cookie would win there, so drop it
    document.cookie = "asa_t=; path=/staff; max-age=0";
    document.cookie = `asa_t=${m[1]}; path=/; max-age=31536000; samesite=lax`;
  }, [m?.[1]]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { path, id, rest: m?.[2] ?? "", t: tournaments.find((x) => x.id === id) };
}

type Item = { href: string; label: string; short: string; icon: LucideIcon; count?: number; match?: string };

function tournamentItems(id: string, t?: NavTournament): Item[] {
  const b = `/staff/tournaments/${id}`;
  return [
    { href: b, label: "Home", short: "Home", icon: Home },
    { href: `${b}/entries`, label: "Entries", short: "Entries", icon: ClipboardCheck, count: t?.to_decide },
    { href: `${b}/categories`, label: "Categories and draws", short: "Draws", icon: LayoutGrid },
    { href: `${b}/schedule`, label: "Schedule", short: "Schedule", icon: CalendarClock },
    { href: `${b}/control`, label: "Match Control", short: "Courts", icon: MonitorPlay },
    { href: `${b}/check-in`, label: "Check-in", short: "Check-in", icon: UserCheck },
    { href: `${b}/petitions`, label: "Petitions", short: "Petitions", icon: Gavel, count: t?.petitions_open },
    { href: `${b}/settings`, label: "Settings", short: "Settings", icon: Settings },
    { href: `${b}/history`, label: "History", short: "History", icon: History },
  ];
}

const isOn = (path: string, href: string, exact: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
const Count = ({ n, on }: { n?: number; on: boolean }) =>
  n ? <span className={`ml-auto min-w-6 rounded-full px-2 text-center text-xs font-bold leading-5 ${on ? "bg-asa-navy text-white" : "bg-white text-asa-navy"}`}>{n}</span> : null;

/** The tournament picker: changing it opens the same section of the other tournament. */
function Switcher({ props, cur }: { props: Props; cur: ReturnType<typeof useCurrent> }) {
  const router = useRouter();
  if (!props.tournaments.length) return null;
  return (
    <div className="grid gap-1.5">
      <label htmlFor="staff-tournament" className="px-1 text-xs text-white/70">Tournament</label>
      <select id="staff-tournament" value={cur.id ?? ""} onChange={(e) => router.push(`/staff/tournaments/${e.target.value}${cur.rest.split("/").slice(0, 2).join("/")}`)}
        className="min-h-11 w-full rounded-lg border border-white/30 bg-white/10 px-2 text-sm font-semibold text-white [&>option]:text-asa-navy">
        {!cur.t && cur.id && <option value={cur.id}>This tournament</option>}
        {props.tournaments.map((t) => <option key={t.id} value={t.id}>{t.practice ? `PRACTICE: ${t.name.replace(/^practice:\s*/i, "")}` : t.name}</option>)}
      </select>
      {cur.t?.practice && <p className="px-1 text-xs font-semibold text-asa-yellow">Practice copy: changes here never reach the real tournament.</p>}
    </div>
  );
}

export function SideNav(props: Props) {
  const cur = useCurrent(props);
  const runs = props.role === "admin" || props.role === "coach" || props.role === "organizer";
  const link = (i: Item, exact: boolean) => {
    const on = isOn(cur.path, i.href, exact);
    return (
      <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
        className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold ${on ? "bg-asa-yellow text-asa-navy" : "text-white hover:bg-white/10"}`}>
        <i.icon aria-hidden className="size-5 shrink-0" />{i.label}<Count n={i.count} on={on} />
      </Link>
    );
  };
  return (
    <div className="grid gap-5">
      {runs && <Switcher props={props} cur={cur} />}
      {runs && cur.id && <nav aria-label="This tournament" className="grid gap-0.5">{tournamentItems(cur.id, cur.t).map((i, n) => link(i, n === 0))}</nav>}
      <nav aria-label="All of ASA" className="grid gap-0.5 border-t border-white/15 pt-4">
        {runs && link({ href: "/staff/tournaments", label: "All tournaments", short: "", icon: Trophy }, true)}
        {(props.role === "admin" || props.role === "coach") && link({ href: "/staff/team", label: "Team and roles", short: "", icon: Users }, false)}
        {link({ href: "/umpire", label: "My matches", short: "", icon: Whistle }, false)}
      </nav>
    </div>
  );
}

/** Phones: the match-day sections of the chosen tournament at the bottom (the full menu is under Menu at the top). */
export function BottomNav(props: Props) {
  const cur = useCurrent(props);
  const runs = props.role === "admin" || props.role === "coach" || props.role === "organizer";
  const items: Item[] = runs && cur.id
    ? tournamentItems(cur.id, cur.t).filter((i) => ["Home", "Entries", "Courts", "Check-in", "Petitions"].includes(i.short))
    : [{ href: "/staff", label: "Home", short: "Home", icon: Home }, { href: "/umpire", label: "My matches", short: "Matches", icon: Whistle }];
  return (
    <nav aria-label="Match day" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-white/10 bg-asa-navy pb-[env(safe-area-inset-bottom)] text-white lg:hidden">
      {items.map((i, n) => {
        const on = isOn(cur.path, i.href, n === 0);
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
            className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${on ? "bg-asa-yellow text-asa-navy" : "text-white/80"}`}>
            <i.icon aria-hidden className="size-5" />{i.short}
            {i.count ? <span className="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">{i.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
