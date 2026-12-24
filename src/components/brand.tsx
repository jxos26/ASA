import Image from "next/image";

/** The ASA mark at its real proportions (315 x 120). `height` sets the size. */
export function Logo({ height = 40, className = "", priority = false }: { height?: number; className?: string; priority?: boolean }) {
  return <Image src="/brand/asa-mark.png" alt="" width={Math.round((height * 315) / 120)} height={height} className={`w-auto ${className}`} style={{ height }} priority={priority} />;
}

/**
 * A badminton court seen in perspective, as the floor of the navy page heads (from the ASA teaser).
 * Drawn once at its true shape; the lines draw themselves on load (globals.css .court-floor).
 */
export function CourtFloor({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1340 610" fill="none" stroke="currentColor" strokeWidth="5" aria-hidden="true" className={`court-floor text-white ${className}`}>
      <rect x="3" y="3" width="1334" height="604" pathLength={1} />
      <path pathLength={1} d="M3 49h1334M3 561h1334M670 3v604M472 3v604M868 3v604M79 3v604M1261 3v604M3 305h469M868 305h469" />
    </svg>
  );
}

/** The ASA shuttlecock drawing. */
export function Shuttle({ className = "" }: { className?: string }) {
  return <Image src="/brand/shuttle.svg" alt="" width={560} height={430} className={className} priority />;
}

/** The navy head of a page: a title and a line, over the court floor. */
export function PageHead({ title, lede, children }: { title: string; lede?: string; children?: React.ReactNode }) {
  return (
    // three quarters of the home banner's height (about 748px on phones, 730px wider)
    <section className="relative flex min-h-[561px] items-center overflow-hidden bg-asa-navy text-white md:min-h-[548px]">
      <CourtFloor className="court-floor-low" />
      <div className="relative mx-auto w-full max-w-6xl px-4 pt-12 pb-24 md:pt-16 md:pb-28">
        <h1 className="text-4xl font-extrabold tracking-tight [font-stretch:80%] md:text-6xl">{title}</h1>
        {lede && <p className="mt-3 max-w-2xl text-lg text-white/80">{lede}</p>}
        {children}
      </div>
    </section>
  );
}
