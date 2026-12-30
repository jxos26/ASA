import { cookies } from "next/headers";
import Link from "next/link";
import { cache, Suspense } from "react";
import { signOut } from "@/app/(site)/sign-in/actions";
import { Logo } from "@/components/brand";
import { BottomNav, SideNav, type NavTournament } from "@/components/staff/staff-nav";
import { isPractice } from "@/lib/staff-data";
import { createClient } from "@/lib/supabase/server";

// The staff area: the menu on the left on computers; on phones, the match-day sections at the bottom and the full
// menu under Menu at the top. Each page checks the signed-in account; the database checks every action again.

/** Who is signed in, and the active tournaments they run with what is waiting in each (for the menu). */
const navData = cache(async (): Promise<{ role: string | null; tournaments: NavTournament[]; remembered: string | null }> => {
  const db = await createClient();
  const remembered = (await cookies()).get("asa_t")?.value ?? null;
  const { data: claims } = await db.auth.getClaims();
  if (!claims) return { role: null, tournaments: [], remembered };
  const { data: me } = await db.rpc("my_staff");
  const row = (me as { role: string; status: string }[] | null)?.[0];
  if (row?.status !== "approved") return { role: null, tournaments: [], remembered };
  const { data: dash } = row.role === "umpire" ? { data: [] } : await db.schema("asa").rpc("staff_dashboard");
  const tournaments = ((dash ?? []) as { tournament_id: string; name: string; to_decide: number; petitions_open: number }[])
    .map((r) => ({ id: r.tournament_id, name: r.name, practice: isPractice(r.name), to_decide: r.to_decide, petitions_open: r.petitions_open }));
  return { role: row.role, tournaments, remembered };
});

const SignOut = ({ className }: { className: string }) => <form action={signOut}><button className={className}>Sign out</button></form>;

async function Menus() {
  const nav = await navData();
  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 overflow-y-auto bg-asa-navy p-4 text-white lg:flex">
        <Link href="/staff" className="flex items-center gap-2 px-2 font-extrabold [font-stretch:85%]"><Logo height={28} />Staff</Link>
        <SideNav {...nav} />
        <div className="mt-auto grid gap-1 text-sm">
          <Link href="/" className="flex min-h-11 items-center rounded-lg px-3 text-white/70 hover:bg-white/10 hover:text-white">Public site</Link>
          <SignOut className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-white/70 hover:bg-white/10 hover:text-white" />
        </div>
      </aside>
      <BottomNav {...nav} />
    </>
  );
}

/** Phones: the whole menu (with the tournament switcher) folded under "Menu". */
async function PhoneMenu() {
  const nav = await navData();
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-white/30 px-3 text-sm font-semibold">Menu</summary>
      <div className="absolute inset-x-0 top-full z-50 max-h-[80dvh] overflow-y-auto bg-asa-navy p-4 shadow-xl">
        <SideNav {...nav} />
        <div className="mt-4 grid gap-1 border-t border-white/15 pt-4 text-sm">
          <Link href="/" className="flex min-h-11 items-center rounded-lg px-3 text-white/70">Public site</Link>
          <SignOut className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-white/70" />
        </div>
      </div>
    </details>
  );
}

export default function StaffLayout({ children }: LayoutProps<"/staff">) {
  return (
    <div className="flex flex-1">
      <Suspense fallback={<aside className="sticky top-0 hidden h-dvh w-64 shrink-0 bg-asa-navy lg:block" />}><Menus /></Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative flex items-center justify-between gap-3 bg-asa-navy px-4 py-2.5 text-white lg:hidden">
          <Link href="/staff" className="flex items-center gap-2 font-extrabold [font-stretch:85%]"><Logo height={24} />Staff</Link>
          <Suspense fallback={null}><PhoneMenu /></Suspense>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 lg:px-8 lg:pb-10">{children}</main>
      </div>
    </div>
  );
}
