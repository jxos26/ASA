import Link from "next/link";
import { dateRange, STATUS_LABEL } from "@/lib/format";
import type { Tournament } from "@/lib/types";

const TONE: Record<string, string> = {
  registration_open: "bg-asa-green/25 text-asa-ok", ongoing: "bg-asa-red/15 text-destructive", upcoming: "bg-asa-blue/15 text-asa-link",
};

export function TournamentCard({ t }: { t: Tournament }) {
  return (
    <Link href={`/tournaments/${t.slug}`}
      className="group flex flex-col gap-2 rounded-lg border bg-card p-5 outline-none hover:border-asa-link focus-visible:ring-2 focus-visible:ring-ring">
      <span className={`w-fit rounded px-2 py-0.5 text-xs font-semibold ${TONE[t.status] ?? "bg-muted text-muted-foreground"}`}>{STATUS_LABEL[t.status]}</span>
      <span className="text-xl font-bold leading-snug group-hover:text-asa-link">{t.name}</span>
      <span className="text-sm text-muted-foreground">{dateRange(t.starts_on, t.ends_on)}{t.venue ? `, ${t.venue}` : ""}</span>
    </Link>
  );
}
