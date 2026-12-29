"use client";

import { ClipboardCheck, Gavel, LayoutDashboard, Trophy, Users, Whistle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// The staff menu: a sidebar on computers, a bar at the bottom on phones. Counts come from the dashboard (red badges).
export type NavCounts = { registrations: number; petitions: number; team: number };
type Item = { href: string; label: string; short: string; icon: LucideIcon; badge?: keyof NavCounts };

export function navItems(role: string | null): Item[] {
  const runs = role === "admin" || role === "coach" || role === "organizer";
  return [
    { href: "/staff", label: "Dashboard", short: "Home", icon: LayoutDashboard },
    ...(runs ? [
      { href: "/staff/tournaments", label: "Tournaments", short: "Events", icon: Trophy },
      { href: "/staff/registrations", label: "Registrations", short: "Entries", icon: ClipboardCheck, badge: "registrations" as const },
      { href: "/staff/petitions", label: "Petitions", short: "Petitions", icon: Gavel, badge: "petitions" as const },
    ] : []),
    ...(role === "admin" || role === "coach" ? [{ href: "/staff/team", label: "Team", short: "Team", icon: Users, badge: "team" as const }] : []),
    { href: "/umpire", label: "My matches", short: "Matches", icon: Whistle },
  ];
}

const isOn = (path: string, href: string) => (href === "/staff" ? path === href : path === href || path.startsWith(href + "/"));
const Badge = ({ n }: { n?: number }) => (n ? <span className="ml-auto min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-bold leading-5 text-white">{n}</span> : null);

export function SideNav({ role, counts }: { role: string | null; counts: NavCounts | null }) {
  const path = usePathname();
  return (
    <nav aria-label="Staff" className="grid gap-1">
      {navItems(role).map(({ href, label, icon: Icon, badge }) => (
        <Link key={href} href={href} aria-current={isOn(path, href) ? "page" : undefined}
          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${isOn(path, href) ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
          <Icon aria-hidden className="size-5 shrink-0" />{label}<Badge n={badge && counts?.[badge]} />
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav({ role, counts }: { role: string | null; counts: NavCounts | null }) {
  const path = usePathname();
  const items = navItems(role).filter((i) => i.href !== "/staff/team");      // Team is in the top bar on phones
  return (
    <nav aria-label="Staff" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-white/10 bg-asa-navy pb-[env(safe-area-inset-bottom)] text-white lg:hidden">
      {items.map(({ href, short, icon: Icon, badge }) => {
        const n = badge && counts?.[badge];
        return (
          <Link key={href} href={href} aria-current={isOn(path, href) ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${isOn(path, href) ? "text-asa-yellow" : "text-white/70"}`}>
            <Icon aria-hidden className="size-5" />{short}
            {n ? <span className="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
