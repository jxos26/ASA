import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/(site)/sign-in/actions";
import { Logo } from "@/components/brand";
import { BottomNav, SideNav, type NavCounts } from "@/components/staff/staff-nav";
import { createClient } from "@/lib/supabase/server";

// The staff area: a sidebar on computers, a bottom bar on phones. Each page checks the signed-in account;
// the database checks every action again. Open Play is hidden for now (its pages stay at /staff/open-play).

/** Who is signed in and the red badge counts (registrations to decide, open petitions, staff waiting). */
async function navData(): Promise<{ role: string | null; counts: NavCounts | null }> {
  const db = await createClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims) return { role: null, counts: null };
  const { data: me } = await db.rpc("my_staff");
  const row = (me as { role: string; status: string }[] | null)?.[0];
  if (row?.status !== "approved") return { role: null, counts: null };
  const [{ data: dash }, { data: staff }] = await Promise.all([
    db.schema("asa").rpc("staff_dashboard"),
    row.role === "admin" || row.role === "coach" ? db.rpc("list_staff") : Promise.resolve({ data: [] }),
  ]);
  const rows = (dash ?? []) as { to_decide: number; petitions_open: number }[];
  return {
    role: row.role,
    counts: {
      registrations: rows.reduce((n, r) => n + r.to_decide, 0),
      petitions: rows.reduce((n, r) => n + r.petitions_open, 0),
      team: ((staff ?? []) as { status: string }[]).filter((s) => s.status === "pending").length,
    },
  };
}

async function Menus() {
  const { role, counts } = await navData();
  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 bg-asa-navy p-4 text-white lg:flex">
        <Link href="/staff" className="flex items-center gap-2 px-2 font-extrabold [font-stretch:85%]"><Logo height={28} />Staff</Link>
        <SideNav role={role} counts={counts} />
        <div className="mt-auto grid gap-1 text-sm">
          <Link href="/" className="rounded-lg px-3 py-2 text-white/60 hover:bg-white/10 hover:text-white">Public site</Link>
          <form action={signOut}><button className="w-full rounded-lg px-3 py-2 text-left text-white/60 hover:bg-white/10 hover:text-white">Sign out</button></form>
        </div>
      </aside>
      <BottomNav role={role} counts={counts} />
    </>
  );
}

export default function StaffLayout({ children }: LayoutProps<"/staff">) {
  return (
    <div className="flex flex-1">
      <Suspense fallback={<aside className="sticky top-0 hidden h-dvh w-60 shrink-0 bg-asa-navy lg:block" />}><Menus /></Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 bg-asa-navy px-4 py-2.5 text-white lg:hidden">
          <Link href="/staff" className="flex items-center gap-2 font-extrabold [font-stretch:85%]"><Logo height={24} />Staff</Link>
          <div className="flex items-center gap-1 text-sm">
            <Link href="/staff/team" className="rounded px-2 py-1.5 text-white/75">Team</Link>
            <form action={signOut}><button className="rounded px-2 py-1.5 text-white/60">Sign out</button></form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-24 lg:px-8 lg:pb-10">{children}</main>
      </div>
    </div>
  );
}
