import Link from "next/link";
import { Logo } from "@/components/brand";

// Any unknown address, or a tournament, match or page that does not exist (or is not public yet).
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-asa-navy px-4 py-16 text-center text-white">
      <Logo height={48} />
      <div>
        <h1 className="text-4xl font-extrabold [font-stretch:80%]">Page not found</h1>
        <p className="mt-2 max-w-md text-white/80">The link may be old, mistyped, or for a tournament that is not public yet. Umpires: a match opens only for the umpire it is assigned to.</p>
      </div>
      <nav aria-label="Where to go" className="flex flex-wrap justify-center gap-3">
        <Link href="/tournaments" className="rounded-md bg-asa-yellow px-5 py-3 font-semibold text-asa-navy hover:bg-asa-yellow/90">Tournaments</Link>
        <Link href="/" className="rounded-md border border-white/40 px-5 py-3 font-semibold hover:bg-white/10">Home</Link>
        <Link href="/staff" className="rounded-md border border-white/40 px-5 py-3 font-semibold hover:bg-white/10">Staff</Link>
      </nav>
    </main>
  );
}
