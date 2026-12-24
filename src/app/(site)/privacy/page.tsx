import type { Metadata } from "next";
import { PageHead } from "@/components/brand";

export const metadata: Metadata = { title: "Privacy" };

const ITEMS = [
  ["What we keep", "For each registration: the players' names, dates of birth, gender, club, and an email or phone number to reach you. If a tournament asks for an ID photo, the photo and the age read from it."],
  ["Who sees it", "The public sees only the names in a draw, the schedule and the scores. Dates of birth, contact details and ID photos are seen only by the organizers of that tournament."],
  ["ID photos", "Kept in private storage and opened only through short-lived links for the organizers. Each photo is deleted on the date the tournament sets, at most 30 days after the event."],
  ["Staff accounts", "Coaches, organizers and umpires sign in with an email and password. Players never need an account."],
  ["Questions or removal", "Ask any ASA organizer, and we will show or delete what we keep about you."],
];

export default function Privacy() {
  return (
    <>
      <PageHead title="Privacy" lede="What we keep about players, who sees it, and for how long." />
      <dl className="mx-auto w-full max-w-3xl space-y-6 px-4 py-12">
        {ITEMS.map(([t, d]) => (
          <div key={t}><dt className="text-lg font-bold">{t}</dt><dd className="mt-1 text-muted-foreground">{d}</dd></div>
        ))}
      </dl>
    </>
  );
}
