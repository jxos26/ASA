import Link from "next/link";
import type { ReactNode } from "react";

// The top of every tournament staff page: title, one line about it, the page's main buttons; a practice banner.
export function StaffHead({ title, sub, practice, children }: { title: string; sub?: ReactNode; practice?: boolean; children?: ReactNode }) {
  return (
    <div className="space-y-3">
      {practice && <p className="rounded-lg bg-asa-yellow px-4 py-2 text-sm font-semibold text-asa-navy">Practice copy. Nothing here reaches the real tournament or its players.</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">{title}</h1>
          {sub && <p className="mt-1 text-muted-foreground">{sub}</p>}
        </div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
    </div>
  );
}

export const NotManager = () => (
  <p className="rounded-lg border bg-card p-5">Only organizers of this tournament can open this page. Your umpire matches are under <Link href="/umpire" className="underline">My matches</Link>.</p>
);

/** A 44 px-high button-looking link (match-day touch size). */
export const BIG = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 font-semibold";
export const BIG_PRIMARY = `${BIG} bg-asa-navy text-white hover:bg-asa-navy/90`;
export const BIG_OUTLINE = `${BIG} border border-input bg-background hover:bg-accent`;
