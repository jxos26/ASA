import { CalendarDays, ClipboardCheck, Gavel, Radio, Wallet, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { STATUS_TONE } from "@/components/tournament-card";
import { buttonVariants } from "@/components/ui/button";
import { dateRange, moment, STATUS_LABEL } from "@/lib/format";
import { canRun, isBoss, requireStaff } from "@/lib/staff";
import { isPractice } from "@/lib/staff-data";
import { createClient } from "@/lib/supabase/server";
import type { TournamentStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard" };

// The staff home: what needs doing now, the key numbers, match day, and the coming tournaments.
type Row = { tournament_id: string; name: string; slug: string; status: TournamentStatus; is_public: boolean; starts_on: string | null; ends_on: string | null;
  reg_closes_at: string | null; petition_closes_at: string | null; is_today: boolean; to_decide: number; approved: number; waitlisted: number;
  unpaid: number; petitions_open: number; matches: number; finished: number; live: number; no_umpire: number; late: number };

const sum = (rows: Row[], k: keyof Row) => rows.reduce((n, r) => n + Number(r[k]), 0);
const manilaNow = () => new Date(Date.now() + 8 * 3600_000);                       // Manila clock, read through the UTC getters
const daysUntil = (d: string | null) =>
  d ? Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(manilaNow().toISOString().slice(0, 10) + "T00:00:00Z")) / 86400_000) : null;

function Stat({ icon: Icon, label, value, href, alert }: { icon: LucideIcon; label: string; value: number; href?: string; alert?: boolean }) {
  const body = (
    <>
      <span className={`hidden size-10 shrink-0 place-items-center rounded-lg sm:grid ${alert ? "bg-red-600/10 text-red-600" : "bg-asa-navy/5 text-asa-navy"}`}><Icon aria-hidden className="size-5" /></span>
      <span><span className="block text-2xl font-extrabold tabular-nums">{value}</span><span className="text-sm text-muted-foreground">{label}</span></span>
    </>
  );
  const cls = "flex items-center gap-3 rounded-xl border bg-card p-3 sm:p-4";
  return href ? <Link href={href} className={`${cls} hover:border-asa-navy/40`}>{body}</Link> : <div className={cls}>{body}</div>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function Dashboard() {
  const me = await requireStaff("/staff");
  if (me.status !== "approved") {
    return <p className="rounded-lg border bg-card p-5">Your account ({me.email}) is waiting for approval. The administrator or a coach approves new staff; then this page shows your tournaments.</p>;
  }
  const db = await createClient();
  const hour = manilaNow().getUTCHours();
  const hello = <h1 className="text-3xl font-extrabold [font-stretch:85%]">Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {me.email.split("@")[0]}</h1>;
  if (!canRun(me)) {
    return (
      <div className="space-y-4">{hello}
        <p className="text-muted-foreground">Your umpire matches are under My matches. They appear there when an organizer assigns you.</p>
        <Link href="/umpire" className={buttonVariants()}>My matches</Link>
      </div>
    );
  }
  const [{ data }, { data: staff }] = await Promise.all([
    db.schema("asa").rpc("staff_dashboard"),
    isBoss(me) ? db.rpc("list_staff") : Promise.resolve({ data: [] }),
  ]);
  const rows = (data ?? []) as Row[];
  const staffWaiting = ((staff ?? []) as { status: string }[]).filter((s) => s.status === "pending").length;
  const page = (r: Row) => `/staff/tournaments/${r.tournament_id}`;

  // what needs doing, most urgent first; each links to where it is done
  // practice copies keep their tasks on their own Home page, out of the live list
  const live = rows.filter((r) => !isPractice(r.name)), practice = rows.filter((r) => isPractice(r.name));
  const todo: { text: string; href: string; urgent?: boolean }[] = [];
  for (const r of live) {
    if (r.late) todo.push({ text: `${plural(r.late, "match", "matches")} running late in ${r.name}`, href: `${page(r)}/control`, urgent: true });
    if (r.no_umpire) todo.push({ text: `${plural(r.no_umpire, "match", "matches")} on a court without an umpire in ${r.name}`, href: `${page(r)}/control#umpires`, urgent: true });
  }
  for (const r of live) {
    if (r.petitions_open) todo.push({ text: `Decide ${plural(r.petitions_open, "petition", "petitions")} in ${r.name}`, href: `${page(r)}/petitions` });
    if (r.to_decide) todo.push({ text: `Decide ${plural(r.to_decide, "entry", "entries")} in ${r.name}`, href: `${page(r)}/entries` });
    if (r.unpaid) todo.push({ text: `${plural(r.unpaid, "entry has", "entries have")} not paid yet in ${r.name}`, href: `${page(r)}/entries?tab=unpaid` });
  }
  for (const r of practice) todo.push({ text: `Practice copy: ${r.name}`, href: page(r) });
  if (staffWaiting) todo.push({ text: `${plural(staffWaiting, "new staff account", "new staff accounts")} waiting for approval`, href: "/staff/team" });
  const today = rows.filter((r) => r.is_today || r.live > 0);

  return (
    <div className="space-y-8">
      <div>{hello}<p className="mt-1 text-muted-foreground">{rows.length ? `${plural(rows.length, "active tournament", "active tournaments")}.` : "No active tournaments."}</p></div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={ClipboardCheck} label="Entries to decide" value={sum(live, "to_decide")} href={live.length === 1 ? `${page(live[0])}/entries` : "/staff/registrations"} alert={sum(live, "to_decide") > 0} />
        <Stat icon={Wallet} label="Not paid yet" value={sum(live, "unpaid")} href={live.length === 1 ? `${page(live[0])}/entries?tab=unpaid` : "/staff/tournaments"} />
        <Stat icon={Gavel} label="Open petitions" value={sum(live, "petitions_open")} href={live.length === 1 ? `${page(live[0])}/petitions` : "/staff/petitions"} alert={sum(live, "petitions_open") > 0} />
        <Stat icon={Radio} label="Matches live now" value={sum(rows, "live")} href={today[0] ? `${page(today[0])}/control` : undefined} />
      </section>

      <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <section>
          <h2 className="mb-3 text-xl font-bold">To do</h2>
          {todo.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {todo.map((x) => (
                <li key={x.text}><Link href={x.href} className="flex items-center justify-between gap-3 p-4 hover:bg-accent">
                  <span className="flex items-center gap-3"><span aria-hidden className={`size-2.5 shrink-0 rounded-full ${x.urgent ? "bg-red-600" : "bg-asa-yellow"}`} />{x.text}</span>
                  <span className="shrink-0 text-sm font-medium underline">Open</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">Nothing needs you right now.</p>}
        </section>

        <section>
          <h2 className="mb-3 text-xl font-bold">Match day</h2>
          {today.length ? today.map((r) => (
            <div key={r.tournament_id} className="mb-3 rounded-xl border bg-card p-4">
              <p className="font-semibold">{r.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {r.live} live now, {r.finished} of {r.matches} played{r.late ? `, ${r.late} late` : ""}{r.no_umpire ? `, ${r.no_umpire} without an umpire` : ""}
              </p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Matches played" aria-valuenow={r.finished} aria-valuemax={r.matches}>
                <div className="h-full bg-asa-ok" style={{ width: `${r.matches ? (100 * r.finished) / r.matches : 0}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`${page(r)}/control`} className={buttonVariants({ size: "sm" })}>Match Control</Link>
                <Link href={`/tv/${r.slug}`} className={buttonVariants({ size: "sm", variant: "outline" })}>TV board</Link>
              </div>
            </div>
          )) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">No matches today. On match days the live courts, late matches and missing umpires show here.</p>}
        </section>
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-xl font-bold">Tournaments</h2>
          <Link href="/staff/tournaments" className="text-sm underline">All tournaments, or start a new one</Link>
        </div>
        {rows.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((r) => {
              const days = daysUntil(r.starts_on);
              return (
                <div key={r.tournament_id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <Link href={page(r)} className="font-semibold hover:underline">{r.name}</Link>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${STATUS_TONE[r.status] ?? "bg-muted text-muted-foreground ring-border"}`}>{STATUS_LABEL[r.status]}</span>
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <CalendarDays aria-hidden className="size-4" />{dateRange(r.starts_on, r.ends_on)}
                    {days !== null && days > 0 && <span className="font-semibold text-foreground">in {plural(days, "day", "days")}</span>}
                    {!r.is_public && <span className="rounded-full px-2 py-0.5 text-xs ring-1 ring-border">Hidden</span>}
                  </p>
                  <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="rounded-lg bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">Approved</dt><dd className="font-bold tabular-nums">{r.approved}</dd></div>
                    <div className="rounded-lg bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">To decide</dt><dd className="font-bold tabular-nums">{r.to_decide}</dd></div>
                    <div className="rounded-lg bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">Unpaid</dt><dd className="font-bold tabular-nums">{r.unpaid}</dd></div>
                  </dl>
                  {(r.reg_closes_at || r.petition_closes_at) && (
                    <p className="text-xs text-muted-foreground">
                      {r.reg_closes_at && <>Registration closes {moment(r.reg_closes_at)}. </>}
                      {r.petition_closes_at && <>Petitions close {moment(r.petition_closes_at)}.</>}
                    </p>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Link href={page(r)} className={buttonVariants({ size: "sm" })}>Manage</Link>
                    <Link href={`${page(r)}/control`} className={buttonVariants({ size: "sm", variant: "outline" })}>Match Control</Link>
                    {r.is_public && r.status !== "draft" && <Link href={`/tournaments/${r.slug}`} className={buttonVariants({ size: "sm", variant: "outline" })}>Public page</Link>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">No active tournaments. <Link href="/staff/tournaments" className="underline">Create one</Link>.</p>}
      </section>
    </div>
  );
}

export default function StaffHome() {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Dashboard /></Suspense>;
}
