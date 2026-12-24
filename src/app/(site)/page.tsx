import Image from "next/image";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { CourtFloor, Shuttle } from "@/components/brand";
import { Scenes } from "@/components/scenes";
import { TournamentCard } from "@/components/tournament-card";
import { GALLERY } from "@/content/gallery";
import { publicTournaments } from "@/lib/public";

const TILE = ["bg-asa-red text-white", "bg-asa-blue text-white", "bg-asa-purple text-white", "bg-asa-green text-asa-navy", "bg-asa-yellow text-asa-navy"];

async function NextTournaments() {
  const { current } = await publicTournaments();
  if (!current.length) return <p className="text-muted-foreground">New tournaments are announced here. <Link className="text-asa-link underline" href="/tournaments">See past results</Link>.</p>;
  return <div className="grid gap-4 md:grid-cols-3">{current.slice(0, 3).map((t) => <TournamentCard key={t.id} t={t} />)}</div>;
}

export default function Home() {
  return (
    <>
      <section className="relative overflow-hidden bg-asa-navy text-white">
        <CourtFloor />
        <div className="relative mx-auto grid max-w-6xl items-center gap-6 px-4 pt-14 pb-28 md:grid-cols-[1.3fr_1fr] md:pt-24 md:pb-40">
          <div>
            <h1 className="font-extrabold tracking-tight">
              <span className="block overflow-hidden pb-1 text-xl font-semibold text-white/80 [font-stretch:110%] md:text-2xl">
                <span className="rise-line block" style={{ "--i": 0 } as CSSProperties}>Experience ASA.</span>
              </span>
              {/* "Legends start here." always on exactly two lines, sized to fit the screen */}
              <span className="mt-2 block text-[clamp(3.4rem,16vw,8rem)] leading-[0.9] [font-stretch:75%]">
                <span className="block overflow-hidden pb-[0.06em]"><span className="rise-line block whitespace-nowrap" style={{ "--i": 1 } as CSSProperties}>Legends</span></span>
                <span className="block overflow-hidden pb-[0.06em]"><span className="rise-line block whitespace-nowrap text-asa-yellow" style={{ "--i": 2 } as CSSProperties}>start here.</span></span>
              </span>
            </h1>
            <p className="fade-up mt-6 max-w-xl text-lg text-white/80">
              Arimao Sports Academy is a home for badminton, built by a family and shared with a community. Train with us, play in our tournaments and follow every match live.
            </p>
            <div className="fade-up mt-7 flex flex-wrap items-center gap-4">
              <Link href="/tournaments" className="rounded-md bg-asa-yellow px-5 py-3 font-semibold text-asa-navy hover:bg-asa-yellow/90 focus-visible:outline-2 focus-visible:outline-white">See tournaments</Link>
              <Link href="/about" className="font-semibold text-white underline-offset-4 hover:underline">Read our story</Link>
            </div>
          </div>
          <Shuttle className="shuttle-in mx-auto w-60 md:w-full md:max-w-md" />
        </div>
      </section>

      <Scenes />

      <section className="mx-auto w-full max-w-6xl px-4 py-14" aria-labelledby="next">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="next" className="text-3xl font-extrabold [font-stretch:85%]">Tournaments</h2>
          <Link href="/tournaments" className="text-asa-link underline-offset-4 hover:underline">All tournaments and results</Link>
        </div>
        <Suspense fallback={<p className="text-muted-foreground">Loading tournaments…</p>}>
          <NextTournaments />
        </Suspense>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 pb-14" aria-labelledby="moments">
        <h2 id="moments" className="text-3xl font-extrabold [font-stretch:85%]">Moments</h2>
        <p className="mt-1 mb-6 text-muted-foreground">Tournaments we joined, our parties, and the training days in between.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {GALLERY.map((g, i) => (
            <figure key={g.title} className={`relative flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-lg p-4 ${g.photo ? "" : TILE[i % TILE.length]} ${i === 0 ? "col-span-2 md:row-span-2 md:aspect-auto" : ""}`}>
              {g.photo && <Image src={`/gallery/${g.photo}`} alt={g.alt || g.title} fill sizes="(min-width: 768px) 33vw, 50vw" className="object-cover" />}
              <figcaption className={`relative ${g.photo ? "rounded bg-asa-navy/80 p-2 text-white" : ""}`}>
                <span className="block text-lg font-bold leading-tight">{g.title}</span>
                <span className="text-sm opacity-80">{g.when}{g.photo ? "" : ". Photos coming soon"}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="border-t bg-card">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 md:grid-cols-[1fr_1.2fr]">
          <p className="text-3xl leading-tight font-extrabold [font-stretch:85%]">A boy’s passion sparked his father’s purpose.</p>
          <div className="space-y-3 text-lg text-muted-foreground">
            <p>He left his job to coach, and to serve the community that grew around the courts.</p>
            <p>Today ASA is a hub for badminton players of every level. We share tips, stories and updates to help each other grow, and to play with excellence.</p>
            <Link href="/about" className="inline-block font-semibold text-asa-link underline-offset-4 hover:underline">Read our story</Link>
          </div>
        </div>
      </section>
    </>
  );
}
