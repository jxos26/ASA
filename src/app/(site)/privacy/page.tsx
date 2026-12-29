import type { Metadata } from "next";
import { PageHead } from "@/components/brand";

export const metadata: Metadata = { title: "Privacy" };

const ITEMS = [
  ["What we keep", "For each registration: the players' names, dates of birth, gender, address, Facebook account, contact number and club, an email to reach you, the reference names you give, and a proof of payment if you send one. If a tournament asks for photos: a photo of each player and of their birth certificate or ID, and the birth date read from it."],
  ["Who sees it", "The public sees only the names in a draw, the schedule and the scores. Dates of birth, addresses, contact details, photos and proofs of payment are seen only by the organizers of that tournament."],
  ["Photos and proofs of payment", "Kept in private storage and opened only through short-lived links for the organizers. Each file is deleted on the date the tournament sets, at most 30 days after the event."],
  ["Photos and videos at the tournament", "Separate from the registration photos above, which are never published. At the tournament, ASA may take photos and videos and publish them with the players' names on its Facebook page and website, for documentation, announcements and future tournament publications. Registering means agreeing to this (the photo and video consent on the registration form, tournament guidelines section XIV)."],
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
