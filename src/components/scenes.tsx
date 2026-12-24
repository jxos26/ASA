import Link from "next/link";
import { Reveal } from "@/components/reveal";

// The three scenes of the ASA teaser (train, play, follow): colour panels whose line drawings draw themselves
// and which open with a circular wipe once they come into view (reveal.tsx, globals.css .reveal).
// Every line has pathLength 1, so one dash covers it and stroke-dashoffset can draw it.

function Racket() {
  return (
    <svg viewBox="0 0 200 200" className="art" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" aria-hidden="true">
      <path className="dash" d="M28 150 C 40 70, 120 30, 175 40" strokeWidth="2.5" />
      <defs><clipPath id="racket-head"><ellipse cx="92" cy="78" rx="32" ry="42" /></clipPath></defs>
      <g transform="rotate(-38 92 78)">
        <path pathLength={1} clipPath="url(#racket-head)" d="M50 52h84M50 66h84M50 80h84M50 94h84M50 108h84M71 30v100M85 30v100M99 30v100M113 30v100" strokeWidth="2" />
        <ellipse pathLength={1} cx="92" cy="78" rx="34" ry="44" />
        <path pathLength={1} d="M92 122v54" strokeWidth="10" />
      </g>
      <path pathLength={1} d="M176 36l-14 10M176 36l-8 15M176 36l-16 4M176 36l-3 16" strokeWidth="3" />
    </svg>
  );
}

function Net() {
  return (
    <svg viewBox="0 0 200 200" className="art" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" aria-hidden="true">
      <path className="dash" d="M22 112 Q 100 0 178 118" strokeWidth="2.5" />
      <path pathLength={1} d="M0 180h200" strokeWidth="4" />
      <path pathLength={1} d="M40 108v72M160 108v72M40 108h120" />
      <path pathLength={1} d="M40 120h120M40 132h120M40 144h120M54 108v38M68 108v38M82 108v38M96 108v38M110 108v38M124 108v38M138 108v38M152 108v38" strokeWidth="1.5" />
      <path pathLength={1} d="M178 120l-12-10M178 120l-6-14M178 120l-15-4M178 120l1-15" strokeWidth="3" />
    </svg>
  );
}

function Court() {
  return (
    <svg viewBox="0 0 200 200" className="art" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" aria-hidden="true">
      <rect pathLength={1} x="52" y="18" width="96" height="164" />
      <path pathLength={1} d="M60 18v164M140 18v164M52 30h96M52 170h96M52 72h96M52 128h96M100 18v54M100 128v54" strokeWidth="2.5" />
      <path className="dash" d="M30 100h140" strokeWidth="3" />
      <circle pathLength={1} cx="100" cy="100" r="6" fill="currentColor" />
    </svg>
  );
}

const SCENES = [
  { title: "Train with us.", text: "Coaching for every level, from a first rally to a first final.", href: "/about", tone: "bg-asa-green text-asa-navy", art: <Racket /> },
  { title: "Play in tournaments.", text: "Register online, find your draw, and play for the podium.", href: "/tournaments", tone: "bg-asa-blue text-asa-navy", art: <Net /> },
  { title: "Follow matches live.", text: "Scores update point by point, on your phone and on the venue TV.", href: "/tournaments", tone: "bg-asa-purple text-white", art: <Court /> },
];

export function Scenes() {
  return (
    <section aria-label="What you can do at ASA">
      <Reveal className="grid md:grid-cols-3">
      {SCENES.map((s) => (
        <div key={s.title} data-reveal className="flex"><Link href={s.href} className={`scene group relative flex min-h-80 w-full flex-col justify-between gap-6 overflow-hidden p-7 outline-none focus-visible:ring-4 focus-visible:ring-asa-yellow focus-visible:ring-inset md:min-h-[26rem] ${s.tone}`}>
          <div>
            <h2 className="text-4xl leading-[0.95] font-extrabold tracking-tight [font-stretch:78%] lg:text-5xl">{s.title}</h2>
            <p className="mt-3 max-w-xs text-base opacity-85">{s.text}</p>
          </div>
          <div className="w-40 self-end transition-transform duration-300 group-hover:-translate-y-1 md:w-48">{s.art}</div>
        </Link></div>
      ))}
      </Reveal>
    </section>
  );
}
