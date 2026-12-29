import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHead } from "@/components/brand";
import { asa } from "@/lib/asa";
import { categoryFacts, dateRange, posterUrl } from "@/lib/format";
import { publicTournament } from "@/lib/public";
import type { Category } from "@/lib/types";
import { RegisterForm } from "./form";

export const metadata: Metadata = { title: "Register" };

// "U12 Boys' Singles" -> group "U12", event "Boys' Singles", so the form can list categories by age group or level
const EVENT = /s+((?:Boys'?|Girls'?|Men's|Women's|Mixed|Open)s+(?:Singles|Doubles))$/i;
function split(name: string) {
  const m = name.match(EVENT);
  return m ? { group: name.slice(0, m.index).trim() || "Other", event: m[1] } : { group: "Other", event: name };
}

async function Registration({ params }: { params: PageProps<"/tournaments/[slug]/register">["params"] }) {
  const { slug } = await params;
  const t = await publicTournament(slug);
  if (!t) notFound();
  const db = await asa();
  const { data } = await db.from("categories").select("*").eq("tournament_id", t.id).eq("draw_status", "none").order("sort").order("name");
  const cats = (data ?? []) as Category[];
  const { data: held } = await db.from("entries").select("category_id").in("category_id", cats.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).eq("status", "approved");
  const taken = (id: string) => (held ?? []).filter((e) => e.category_id === id).length;
  const open = t.status === "registration_open" && (!t.reg_closes_at || new Date(t.reg_closes_at) > new Date());

  return (
    <>
      <PageHead title={`Register: ${t.name}`} lede={`${dateRange(t.starts_on, t.ends_on)}${t.venue ? `, ${t.venue}` : ""}. Players do not need an account.`} />
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        {!open || !cats.length ? (
          <p className="text-lg">Registration for this tournament is not open. <Link href={`/tournaments/${t.slug}`} className="text-asa-link underline">Back to the tournament</Link></p>
        ) : (
          <RegisterForm photo={t.require_id_photo} fee={t.fee_note || undefined} payment={t.payment_info || undefined} qr={posterUrl(t.payment_qr_path) ?? undefined} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || undefined}
            categories={cats.map((c) => {
              const { group, event } = split(c.name), year = Number((t.starts_on ?? "").slice(0, 4)) || new Date().getFullYear();
              return { id: c.id, name: c.name, discipline: c.discipline, facts: categoryFacts(c) + (c.min_entries ? `. ${c.capacity} places; at least ${c.min_entries} entries are needed, or the category is dissolved` : ""),
                requirements: [c.requirements, c.benchmark && `Benchmark players: ${c.benchmark.split("\n").map((b) => b.trim()).filter(Boolean).join("; ")}.`].filter(Boolean).join(" "), full: taken(c.id) >= c.capacity, event,
                kind: c.max_age != null ? "age" as const : "level" as const,
                group: c.max_age != null ? `${group} (born ${year - c.max_age} or later)` : group };
            })} />
        )}
      </div>
    </>
  );
}

export default function RegisterPage({ params }: PageProps<"/tournaments/[slug]/register">) {
  return <Suspense fallback={<div className="mx-auto min-h-dvh w-full max-w-2xl px-4 py-16 text-muted-foreground">Loading…</div>}><Registration params={params} /></Suspense>;
}
