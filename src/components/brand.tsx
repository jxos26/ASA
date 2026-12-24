import Image from "next/image";

/** A badminton court seen from above, in thin lines: the background of the navy page heads. */
export function CourtLines({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 1340 610" fill="none" stroke="currentColor" strokeWidth="4" aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full text-white/[0.07] ${className}`} preserveAspectRatio="xMidYMid slice">
      <rect x="2" y="2" width="1336" height="606" />
      <path d="M2 49h1336M2 561h1336M670 2v606M472 2v606M868 2v606M79 2v606M1261 2v606M2 305h470M868 305h470" />
    </svg>
  );
}

/** The ASA shuttlecock drawing. */
export function Shuttle({ className = "" }: { className?: string }) {
  return <Image src="/brand/shuttle.svg" alt="" width={560} height={430} className={className} priority />;
}

/** The navy head of a page: a title and a line, over the court lines. */
export function PageHead({ title, lede, children }: { title: string; lede?: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-asa-navy text-white">
      <CourtLines />
      <div className="relative mx-auto max-w-6xl px-4 py-12 md:py-16">
        <h1 className="text-4xl font-extrabold tracking-tight [font-stretch:80%] md:text-6xl">{title}</h1>
        {lede && <p className="mt-3 max-w-2xl text-lg text-white/80">{lede}</p>}
        {children}
      </div>
    </section>
  );
}
