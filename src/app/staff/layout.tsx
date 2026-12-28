import Link from "next/link";
import { Logo } from "@/components/brand";
import { signOut } from "@/app/(site)/sign-in/actions";

const NAV = [
  { href: "/staff", label: "Tournaments" },
  // Open Play is hidden for now; put this back to show it: { href: "/staff/open-play", label: "Open Play" },
  { href: "/staff/team", label: "Team" },
  { href: "/umpire", label: "My matches" },
];

// The staff area. Each page checks the signed-in account; the database checks every action again.
export default function StaffLayout({ children }: LayoutProps<"/staff">) {
  return (
    <>
      <header className="bg-asa-navy text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5">
          <Link href="/staff" className="flex items-center gap-2 font-extrabold [font-stretch:85%]">
            <Logo height={26} />ASA Staff
          </Link>
          <nav aria-label="Staff" className="-mx-2 flex flex-wrap items-center text-sm">
            {NAV.map((n) => <Link key={n.href} href={n.href} className="rounded px-2 py-2 text-white/85 hover:text-white">{n.label}</Link>)}
            <Link href="/" className="rounded px-2 py-2 text-white/60 hover:text-white">Public site</Link>
            <form action={signOut}><button className="rounded px-2 py-2 text-white/60 hover:text-white">Sign out</button></form>
          </nav>
        </div>
      </header>
      <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</div>
    </>
  );
}
