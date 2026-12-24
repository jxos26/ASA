import Image from "next/image";
import Link from "next/link";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/open-play", label: "Open Play" },
];

// The public website: Home, About, Tournaments, Open Play, registration, and staff sign-in.
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-asa-navy">
        Skip to content
      </a>
      <header className="bg-asa-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-asa-yellow">
            <Image src="/brand/asa-mark.png" alt="" width={40} height={40} className="size-10" priority />
            <span className="leading-tight">
              <span className="block text-lg font-extrabold tracking-tight [font-stretch:85%]">Arimao Sports Academy</span>
              <span className="block text-xs text-white/70">Badminton</span>
            </span>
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
      <div id="main" className="flex flex-1 flex-col">{children}</div>
      <footer className="bg-asa-navy text-white/75">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm">
          <p>Arimao Sports Academy. Legends start here.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1">
            {NAV.map((n) => <Link key={n.href} href={n.href} className="hover:text-white">{n.label}</Link>)}
            <Link href="/privacy" className="hover:text-white">Privacy</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
