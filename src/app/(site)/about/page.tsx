import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/brand";

export const metadata: Metadata = { title: "Our story" };

const CHAPTERS = [
  { title: "How it started", body: ["It started with a boy and his love for badminton. His father saw what the game gave his son, and what it could give others.", "So he left his job to coach, and to serve the community."] },
  { title: "A hub for badminton", body: ["ASA is a home for everyone who loves the game, from first-time players to seasoned competitors.", "We share tips, stories and updates to inspire growth and excellence, on the court and off it."] },
  { title: "Play with us", body: ["Join a training session, enter one of our tournaments, or follow the live scores on match days."] },
];

export default function About() {
  return (
    <>
      <PageHead title="Our story" lede="A boy’s passion sparked his father’s purpose. This is how a family turned a love for badminton into an academy." />
      <section className="mx-auto w-full max-w-4xl px-4 py-14">
        <ol className="divide-y">
          {CHAPTERS.map((c) => (
            <li key={c.title} className="grid gap-3 py-8 md:grid-cols-[14rem_1fr]">
              <h2 className="text-2xl font-extrabold [font-stretch:85%]">{c.title}</h2>
              <div className="space-y-3 text-lg text-muted-foreground">{c.body.map((p) => <p key={p}>{p}</p>)}</div>
            </li>
          ))}
        </ol>
        <Link href="/tournaments" className="mt-4 inline-block rounded-md bg-asa-navy px-5 py-3 font-semibold text-white hover:bg-asa-navy/90">See tournaments</Link>
      </section>
    </>
  );
}
