import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { drawAll, publishAll } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { BIG_OUTLINE, BIG_PRIMARY, NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { dateRange, moment } from "@/lib/format";
import { drawChecks, stages } from "@/lib/stage";
import { isPractice, tournamentPage } from "@/lib/staff-data";

export const metadata: Metadata = { title: "Tournament home" };

type Dash = { tournament_id: string; to_decide: number; unpaid: number; petitions_open: number; no_umpire: number; late: number };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const daysTo = (ts: string) => Math.ceil((Date.parse(ts) - Date.now()) / 86400_000);

async function Home({ params, searchParams }: PageProps<"/staff/tournaments/[id]">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "");
  if (!d.manage) return <NotManager />;
  const { t, categories, counts } = d;
  const base = `/staff/tournaments/${id}`;
  const db = await asa();
  const [{ data: dash }, { data: ms }] = await Promise.all([
    db.rpc("staff_dashboard"),
    db.from("matches").select("status, court, scheduled_at, kind, category_id").in("category_id", categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null),
  ]);
  const w = ((dash ?? []) as Dash[]).find((r) => r.tournament_id === id) ?? { to_decide: 0, unpaid: 0, petitions_open: 0, no_umpire: 0, late: 0 };
  const published = new Set(categories.filter((c) => c.draw_status === "published").map((c) => c.id));
  const matches = (ms ?? []).filter((m) => m.kind === "extra" || published.has(m.category_id));
  const open = matches.filter((m) => m.status === "pending" || m.status === "ready");
  const rows = categories.map((c) => ({ c, n: counts(c.id) }));
  const withEntries = rows.filter((x) => x.n.approved + x.n.pending + x.n.waitlisted > 0);
  const empty = rows.length - withEntries.length;
  const short = withEntries.filter((x) => x.c.min_entries != null && x.n.approved < x.c.min_entries);
  const drafts = categories.filter((c) => c.draw_status === "draft").length;
  const checks = drawChecks(t, rows);
  const unlocked = checks.every((c) => c.ok);
  const steps = stages(t, {
    categories: categories.length, drawn: categories.filter((c) => c.draw_status === "published").length, withEntries: withEntries.length,
    scheduled: open.filter((m) => m.court && m.scheduled_at).length, open: open.length,
    finished: matches.filter((m) => m.status === "finished").length, matches: matches.length,
  });

  // what to do next, most urgent first, each with the place it is done
  const todo: { title: string; why: string; href: string; act: string; urgent?: boolean }[] = [];
  if (w.late) todo.push({ title: `${plural(w.late, "match is", "matches are")} running late`, why: "Called more than 10 minutes ago", href: `${base}/control`, act: "Open Match Control", urgent: true });
  if (w.no_umpire) todo.push({ title: `${plural(w.no_umpire, "match has", "matches have")} a court but no umpire`, why: "Assign umpires by court in Match Control", href: `${base}/control#umpires`, act: "Assign umpires", urgent: true });
  if (w.to_decide) todo.push({ title: `Decide ${plural(w.to_decide, "entry", "entries")}`, why: "Approve, ask for a fix, or reject", href: `${base}/entries`, act: "Review entries" });
  if (w.unpaid) todo.push({ title: `Collect ${plural(w.unpaid, "unpaid fee", "unpaid fees")}`, why: t.payment_info.trim() ? "Mark each one paid when the proof checks out" : "The How to pay box is still empty", href: t.payment_info.trim() ? `${base}/entries?tab=unpaid` : `${base}/settings#payment`, act: t.payment_info.trim() ? "See unpaid entries" : "Add payment details" });
  if (w.petitions_open) todo.push({ title: `Decide ${plural(w.petitions_open, "petition", "petitions")}`, why: "Review each with due process", href: `${base}/petitions`, act: "Open petitions" });
  if (short.length && !unlocked) todo.push({ title: "Plan for small categories", why: `${short.length} of ${withEntries.length} categories with entries are below their minimum`, href: "#health", act: "See categories" });
  if (unlocked && withEntries.some((x) => x.c.draw_status === "none")) todo.push({ title: "Make the draws", why: "Every condition is met", href: "#draws", act: "Make draft draws" });
  if (drafts) todo.push({ title: `Check and publish ${plural(drafts, "draft draw", "draft draws")}`, why: "Only staff see drafts", href: `${base}/categories`, act: "Check drafts" });

  const sp = await searchParams;
  const showEmpty = sp.show === "empty";
  const health = showEmpty ? rows.filter((x) => !withEntries.includes(x)) : withEntries;
  const regLine = t.status === "registration_open" && t.reg_closes_at
    ? ` Registration closes ${moment(t.reg_closes_at)}, in ${plural(Math.max(0, daysTo(t.reg_closes_at)), "day", "days")}.` : "";

  return (
    <div className="space-y-8">
      <StaffHead title={t.name} practice={isPractice(t.name)} sub={<>{dateRange(t.starts_on, t.ends_on)}.{regLine}{!t.is_public && " Hidden from the public."}</>}>
        {t.is_public && t.status !== "draft" && <Link href={`/tournaments/${t.slug}`} className={BIG_OUTLINE}>Public page</Link>}
        {w.to_decide > 0 && <Link href={`${base}/entries`} className={BIG_PRIMARY}>Review {plural(w.to_decide, "entry", "entries")}</Link>}
      </StaffHead>

      <ol aria-label="Tournament stages" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((s) => (
          <li key={s.label} aria-current={s.state === "now" ? "step" : undefined}
            className={`border-t-[6px] pt-2 ${s.state === "done" ? "border-asa-ok" : s.state === "now" ? "border-asa-navy" : "border-muted"}`}>
            <span className="block font-bold">{s.label}</span>
            <span className={`text-sm ${s.state === "now" ? "font-semibold" : "text-muted-foreground"}`}>{s.note}</span>
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="todo-h">
          <h2 id="todo-h" className="mb-3 text-xl font-bold">Do these next</h2>
          {todo.length ? (
            <ol className="divide-y rounded-xl border bg-card">
              {todo.map((x) => (
                <li key={x.title} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="flex items-center gap-2 font-semibold">{x.urgent && <span aria-hidden className="size-2.5 rounded-full bg-red-600" />}{x.title}</p>
                    <p className="text-sm text-muted-foreground">{x.why}</p>
                  </div>
                  <Link href={x.href} className="inline-flex min-h-11 items-center font-semibold text-asa-link underline underline-offset-2">{x.act}</Link>
                </li>
              ))}
            </ol>
          ) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">Nothing needs you right now.</p>}
        </section>

        <section id="draws" aria-labelledby="draws-h" className="scroll-mt-4">
          <h2 id="draws-h" className="mb-3 text-xl font-bold">{unlocked ? "Draws can be made" : "Draws are locked"}</h2>
          <div className="space-y-3 rounded-xl border bg-card p-4">
            <p>{unlocked ? "Every condition is met:" : "You can make draws when all of these are done:"}</p>
            <ul className="space-y-1.5">
              {checks.map((c) => (
                <li key={c.text} className="flex gap-2"><span className={`w-14 shrink-0 text-sm font-bold ${c.ok ? "text-asa-ok" : "text-asa-warn"}`}>{c.ok ? "Done" : "Not yet"}</span><span>{c.text}</span></li>
              ))}
            </ul>
            <ActionForm action={drawAll} confirm="Make a draft draw for every ready category? Only staff see drafts until you publish them." className="grid gap-2">
              <input type="hidden" name="id" value={id} />
              <Button type="submit" disabled={!unlocked} className="min-h-11 w-full">Make draft draws</Button>
            </ActionForm>
            {drafts > 0 && (
              <ActionForm action={publishAll} confirm={`Publish ${plural(drafts, "draft draw", "draft draws")}? Players see them right away.`} className="grid gap-2">
                <input type="hidden" name="id" value={id} />
                <Button type="submit" variant="outline" className="min-h-11 w-full">Publish {plural(drafts, "checked draft", "checked drafts")}</Button>
              </ActionForm>
            )}
            <p className="text-xs text-muted-foreground">Drafts are seen only by staff. Check each on its category page, swap places if needed, then publish.</p>
          </div>
        </section>
      </div>

      <section id="health" aria-labelledby="health-h" className="scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="health-h" className="text-xl font-bold">Category health</h2>
          <div role="group" aria-label="Show categories" className="flex gap-1.5">
            <Link href={`${base}#health`} aria-current={!showEmpty ? "true" : undefined} className={!showEmpty ? BIG_PRIMARY : BIG_OUTLINE}>Has entries ({withEntries.length})</Link>
            <Link href={`${base}?show=empty#health`} aria-current={showEmpty ? "true" : undefined} className={showEmpty ? BIG_PRIMARY : BIG_OUTLINE}>No entries ({empty})</Link>
          </div>
        </div>
        {showEmpty && empty > 0 && <p className="mb-3 rounded-lg border border-asa-warn/40 bg-asa-warn/10 p-3 text-sm">{plural(empty, "category has", "categories have")} no entries yet. Merge, lower the minimum or close them before players pay.</p>}
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[36rem] text-sm">
            <caption className="sr-only">Entries per category against the minimum</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr><th scope="col" className="p-3">Category</th><th scope="col" className="p-3">Entries</th><th scope="col" className="p-3">To reach the minimum</th><th scope="col" className="p-3">Draw</th></tr>
            </thead>
            <tbody>
              {health.map(({ c, n }) => {
                const goal = c.min_entries ?? c.capacity, pct = Math.min(100, Math.round((100 * n.approved) / Math.max(1, goal)));
                return (
                  <tr key={c.id} className="border-b last:border-0">
                    <th scope="row" className="p-3 text-left font-semibold"><Link href={`${base}/categories/${c.id}`} className="hover:underline">{c.name}</Link></th>
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div aria-hidden className="h-2 flex-1 rounded-full bg-muted"><div className={`h-2 rounded-full ${c.min_entries != null && n.approved >= c.min_entries ? "bg-asa-ok" : "bg-asa-link"}`} style={{ width: `${pct}%` }} /></div>
                        <span className="w-32 tabular-nums">{n.approved} of {goal}{n.pending ? `, ${n.pending} to decide` : ""}</span>
                      </div>
                    </td>
                    <td className="p-3">{c.min_entries == null ? "No minimum" : n.approved >= c.min_entries ? "Met" : `${c.min_entries - n.approved} more`}</td>
                    <td className="p-3">{c.draw_status === "none" ? "Not made" : c.draw_status === "draft" ? "Draft" : "Published"}</td>
                  </tr>
                );
              })}
              {!health.length && <tr><td colSpan={4} className="p-4 text-muted-foreground">{showEmpty ? "Every category has entries." : "No entries yet."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function TournamentHome(props: PageProps<"/staff/tournaments/[id]">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Home {...props} /></Suspense>;
}
