import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { openSessions } from "@/lib/open-play";

export const metadata: Metadata = { title: "Open Play" };

async function Sessions() {
  const s = await openSessions();
  if (!s.length) return <p className="text-muted-foreground">No Open Play session is running right now.</p>;
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {s.map((x) => (
        <li key={x.id}><Link href={`/open-play/${x.id}`} className="block rounded-lg border bg-card p-5 hover:border-asa-link">
          <span className="block text-xl font-bold">{x.name}</span><span className="text-sm text-muted-foreground">{x.courts} courts</span>
        </Link></li>
      ))}
    </ul>
  );
}

export default function OpenPlay() {
  return (
    <>
      <PageHead title="Open Play" lede="Casual games on club nights. The courts rotate fairly: whoever has played least and waited longest goes on next." />
      <div className="mx-auto w-full max-w-6xl px-4 py-10"><Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Sessions /></Suspense></div>
    </>
  );
}
