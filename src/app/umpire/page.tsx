import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/(site)/sign-in/actions";
import { matchLabel, myMatches } from "./data";

export const metadata: Metadata = { title: "My matches" };

async function MatchList() {
  const matches = await myMatches("/umpire");
  return matches.length === 0 ? (
    <p className="rounded-lg border bg-card p-5 text-muted-foreground">
      No matches are assigned to you right now. When an organizer assigns you a match, it appears here. Pull down or reload to check again.
    </p>
  ) : (
    <ul className="grid gap-3">
      {matches.map((m) => (
        <li key={m.match_id}>
          <Link href={`/umpire/${m.match_id}`} className="block rounded-lg border bg-card p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring hover:border-asa-link">
            <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
              <span>{m.category}, {matchLabel(m)}</span>
              <span>{m.court ? `Court ${m.court}` : "No court yet"}</span>
            </div>
            <div className="mt-2 text-lg font-semibold leading-snug">
              {m.side1 ?? "To be decided"} <span className="font-normal text-muted-foreground">vs</span> {m.side2 ?? "To be decided"}
            </div>
            {m.status === "in_progress" && <div className="mt-1 text-sm font-medium text-asa-ok">In progress: {m.games.map((g) => g.join("-")).join(", ")}</div>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function UmpirePage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6">
      <header className="mb-5 flex items-baseline justify-between gap-4">
        <h1 className="text-3xl font-bold [font-stretch:85%]">My matches</h1>
        <form action={signOut}>
          <Button variant="ghost" size="sm" type="submit">Sign out</Button>
        </form>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading your matches…</p>}>
        <MatchList />
      </Suspense>
    </main>
  );
}
