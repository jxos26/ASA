import { Calendar, MapPin, Ticket } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CourtFloor, Logo } from "@/components/brand";
import { clock, dateRange, posterUrl, STATUS_LABEL } from "@/lib/format";
import type { Tournament } from "@/lib/types";

export const STATUS_TONE: Record<string, string> = {
  registration_open: "bg-asa-green/25 text-asa-ok ring-asa-green/50", ongoing: "bg-asa-red/15 text-destructive ring-asa-red/40",
  upcoming: "bg-asa-blue/15 text-asa-link ring-asa-blue/40", registration_closed: "bg-asa-yellow/30 text-asa-warn ring-asa-yellow/60",
};

/** The tournament poster on a blurred copy of itself (any shape fits), or the court and logo when there is none. */
export function Poster({ t, sizes, className = "" }: { t: Pick<Tournament, "name" | "poster_path">; sizes: string; className?: string }) {
  const src = posterUrl(t.poster_path);
  return (
    <div className={`relative overflow-hidden bg-asa-navy ${className}`}>
      {src ? (
        <>
          <Image src={src} alt="" fill sizes={sizes} className="scale-110 object-cover opacity-60 blur-2xl" />
          <Image src={src} alt={`${t.name} poster`} fill sizes={sizes} className="object-contain" />
        </>
      ) : (
        <div className="absolute inset-0 grid place-items-center text-white">
          <CourtFloor />
          <Logo height={56} className="relative" />
        </div>
      )}
    </div>
  );
}

const MAX_CHIPS = 6;

export function TournamentCard({ t }: { t: Tournament & { categories?: string[] } }) {
  const cats = t.categories ?? [];
  const facts = [
    { icon: Calendar, text: `${dateRange(t.starts_on, t.ends_on)}${t.start_time ? `, ${clock(t.start_time)}` : ""}` },
    t.venue && { icon: MapPin, text: t.venue },
    t.fee_note && { icon: Ticket, text: t.fee_note },
  ].filter(Boolean) as { icon: typeof Calendar; text: string }[];

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
      <Poster t={t} sizes="(min-width: 768px) 33vw, 100vw" className="aspect-[4/3]" />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <span className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATUS_TONE[t.status] ?? "bg-muted text-muted-foreground ring-border"}`}>{STATUS_LABEL[t.status]}</span>
        <h3 className="text-xl leading-snug font-extrabold [font-stretch:85%]">
          {/* the whole card is the link (the ::after covers it) */}
          <Link href={`/tournaments/${t.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{t.name}</Link>
        </h3>
        <ul className="space-y-1.5 text-sm text-muted-foreground">
          {facts.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-2"><Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-asa-link" />{text}</li>
          ))}
        </ul>
        {cats.length > 0 && (
          <ul aria-label="Categories" className="flex flex-wrap gap-1.5">
            {cats.slice(0, MAX_CHIPS).map((c) => <li key={c} className="rounded-md border bg-muted px-2 py-0.5 text-xs font-medium">{c}</li>)}
            {cats.length > MAX_CHIPS && <li className="px-1 py-0.5 text-xs text-muted-foreground">+{cats.length - MAX_CHIPS} more</li>}
          </ul>
        )}
        <span aria-hidden className="mt-auto rounded-md bg-asa-navy py-2.5 text-center text-sm font-semibold text-white group-hover:bg-asa-navy/90">Details</span>
      </div>
    </article>
  );
}
