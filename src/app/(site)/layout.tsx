import { cacheLife } from "next/cache";
import Link from "next/link";
import { Logo } from "@/components/brand";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/tournaments", label: "Tournaments" },
  // Open Play is hidden for now; put this back to show it: { href: "/open-play", label: "Open Play" },
];

// The public website: Home, About, Tournaments, Open Play, registration, and staff sign-in.
// The year for the copyright line, cached (a prerendered page may not read the clock directly).
async function year() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-asa-navy">
        Skip to content
      </a>
      <header className="bg-asa-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-asa-yellow">
            <Logo height={34} priority />
            <span className="font-brand text-[13px] leading-tight font-semibold tracking-[0.2em] uppercase sm:text-sm">Arimao Sports Academy</span>
          </Link>
          <nav aria-label="Main" className="-mx-2 flex flex-wrap items-center text-sm font-medium">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="rounded px-2 py-2 text-white/85 hover:text-white focus-visible:outline-2 focus-visible:outline-asa-yellow">
                {n.label}
              </Link>
            ))}
            <Link href="/staff" className="ml-2 rounded border border-white/30 px-3 py-1.5 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-asa-yellow">
              Staff
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" className="flex flex-1 flex-col">{children}</main>
      <footer className="bg-asa-navy text-white/75">
        <div className="mx-auto max-w-6xl px-4 py-10 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <Link href="/" className="flex items-center gap-3 rounded text-white focus-visible:outline-2 focus-visible:outline-asa-yellow">
              <Logo height={32} />
              <span className="leading-tight">
                <span className="font-brand block text-[13px] font-semibold tracking-[0.2em] uppercase">Arimao Sports Academy</span>
                <span className="block text-white/70">Legends start here.</span>
              </span>
            </Link>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-5">
              {NAV.map((n) => <Link key={n.href} href={n.href} className="py-2 hover:text-white">{n.label}</Link>)}
              <Link href="/privacy" className="py-2 hover:text-white">Privacy</Link>
            </nav>
          </div>
          <p className="mt-8 border-t border-white/15 pt-6 text-white/60">© {await year()} Arimao Sports Academy. All rights reserved.</p>
        </div>
      </footer>
    </>
  );
}
