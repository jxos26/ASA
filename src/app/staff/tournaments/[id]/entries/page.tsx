import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { askFix, decide, deleteTestEntry, recordPayment, showPrivate } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { BIG_OUTLINE, BIG_PRIMARY, NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { asa } from "@/lib/asa";
import { moment } from "@/lib/format";
import { feeFor, isPractice, matchDay, tournamentPage } from "@/lib/staff-data";
import type { Category } from "@/lib/types";

export const metadata: Metadata = { title: "Entries" };

// One list of every registration of the tournament, and the chosen one beside it: its checks, the decision buttons,
// payment, and the private details (hidden until opened; opening them is recorded).
type Player = { id: string; full_name: string; birth_date: string | null; gender: string | null; email: string; phone: string; club: string;
  address?: string; facebook?: string; photo_path?: string | null; id_photo_path: string | null;
  id_check: { birth_date: string | null; readable: boolean; matches: boolean | null; note: string } | null };
type Row = { id: string; label: string; status: string; reason: string; payment_status: "unpaid" | "paid" | "waived"; created_at: string; version: number;
  reference_names: string; payment_note: string; has_payment_proof: boolean; players: Player[]; c: Category };

const TABS = [
  ["decide", "To decide", (r: Row) => r.status === "pending"],
  ["unpaid", "Unpaid", (r: Row) => (r.status === "pending" || r.status === "approved") && r.payment_status === "unpaid"],
  ["approved", "Approved", (r: Row) => r.status === "approved"],
  ["waiting", "Waiting list", (r: Row) => r.status === "waitlisted"],
  ["all", "All", () => true],
] as const;
const STATUS: Record<string, string> = { pending: "To decide", approved: "Approved", waitlisted: "Waiting list", rejected: "Rejected", withdrawn: "Withdrawn" };
const PAY: Record<string, string> = { unpaid: "Unpaid", paid: "Paid", waived: "Waived" };

type Check = { state: "Pass" | "Check" | "Missing"; text: string };
const TONE = { Pass: "text-asa-ok", Check: "text-asa-link", Missing: "text-destructive" } as const;

/** What staff should look at before deciding, from the registration itself. */
function checksOf(r: Row, year: number, needId: boolean): Check[] {
  const c = r.c, out: Check[] = [];
  const ages = r.players.map((p) => (p.birth_date ? year - Number(p.birth_date.slice(0, 4)) : null));
  if (c.min_age != null || c.max_age != null) {
    const bad = ages.some((a) => a == null || (c.min_age != null && a < c.min_age) || (c.max_age != null && a > c.max_age));
    out.push(bad ? { state: "Missing", text: `Age: ${ages.map((a) => (a == null ? "no birth date" : `turns ${a} in ${year}`)).join(", ")}; the category is ${c.min_age != null ? `${c.min_age} and up` : `${c.max_age} and under`}` }
      : { state: "Pass", text: "Ages fit the category (check birth certificates at the venue)" });
  }
  const g = r.players.map((p) => p.gender);
  const gOk = c.gender === "open" || (c.gender === "men" && g.every((x) => x === "male")) || (c.gender === "women" && g.every((x) => x === "female"))
    || (c.gender === "mixed" && g.includes("male") && g.includes("female"));
  out.push(gOk ? { state: "Pass", text: "Gender fits the category" } : { state: "Missing", text: `Gender does not fit a ${c.gender} category` });
  if (needId) {
    const missing = r.players.map((p, i) => (p.id_photo_path ? null : `player ${i + 1}`)).filter(Boolean);
    const unsure = r.players.some((p) => p.id_check && p.id_photo_path && !p.id_check.matches);
    out.push(missing.length ? { state: "Missing", text: `ID photo for ${missing.join(" and ")}` }
      : unsure ? { state: "Check", text: "ID photos attached; the birth date on one could not be confirmed. Open it" } : { state: "Pass", text: "Photos and IDs are attached" });
  }
  if (c.min_age == null && c.max_age == null) {
    out.push(r.reference_names ? { state: "Check", text: `Ask a reference about the playing level: ${r.reference_names}` } : { state: "Check", text: "No references given. Check the playing level another way" });
  }
  out.push(r.payment_status !== "unpaid" ? { state: "Pass", text: `Payment ${r.payment_status}` }
    : r.has_payment_proof ? { state: "Check", text: "Match the proof of payment to your account" } : { state: "Missing", text: "Proof of payment" });
  return out;
}

async function Entries({ params, searchParams }: PageProps<"/staff/tournaments/[id]/entries">) {
  const { id } = await params;
  const { me, d } = await tournamentPage(id, "/entries");
  if (!d.manage) return <NotManager />;
  const db = await asa();
  const [lists, md] = await Promise.all([
    Promise.all(d.categories.map(async (c) => (((await db.rpc("list_entries", { p_category: c.id })).data ?? []) as Omit<Row, "c">[]).map((r) => ({ ...r, c })))),
    matchDay(id),
  ]);
  const rows = lists.flat().sort((a, b) => a.created_at.localeCompare(b.created_at));
  // fees: a player pays fee_totals[k-1] for k entries (pending or approved), shared over their entries
  const fees = md.extras.fee_totals;
  const counted = new Set(rows.filter((r) => r.status === "pending" || r.status === "approved").map((r) => r.id));
  const k = new Map<string, number>();
  for (const p of md.people) if (counted.has(p.entry_id)) k.set(p.person_key, (k.get(p.person_key) ?? 0) + 1);
  const due = (entryId: string) => counted.has(entryId) ? Math.round((md.byEntry.get(entryId) ?? []).reduce((s, p) => s + feeFor(k.get(p.person_key) ?? 1, fees) / (k.get(p.person_key) ?? 1), 0)) : 0;
  const expected = [...k.values()].reduce((s, n) => s + feeFor(n, fees), 0);
  const received = [...counted].reduce((s, e) => s + (md.paid.get(e) ?? 0), 0);
  const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;
  const sp = await searchParams;
  const tabKey = (TABS.find(([k]) => k === sp.tab) ?? TABS[0])[0];
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const fits = TABS.find(([k]) => k === tabKey)![2];
  const list = rows.filter((r) => fits(r) && (!q || `${r.label} ${r.c.name}`.toLowerCase().includes(q)));
  const cur = rows.find((r) => r.id === sp.e) ?? list[0];
  const base = `/staff/tournaments/${id}/entries`;
  const href = (o: Record<string, string>) => `${base}?${new URLSearchParams({ tab: tabKey, ...(q ? { q } : {}), ...o })}`;
  const year = Number((d.t.starts_on ?? new Date().toISOString()).slice(0, 4));
  const shown = cur && sp.show === cur.id;
  const nextUp = rows.find((r) => r.status === "pending" && r.id !== cur?.id);
  const ids = (status: string) => cur && <><input type="hidden" name="entry" value={cur.id} /><input type="hidden" name="version" value={cur.version} /><input type="hidden" name="status" value={status} /></>;

  return (
    <div className="space-y-5">
      <StaffHead title="Entries" practice={isPractice(d.t.name)} sub={`${d.t.name}. ${rows.length} registrations.`} />
      {md.ready && (fees.length ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Fees">
          {[["Players", String(k.size)], ["Fees expected", peso(expected)], ["Recorded as received", peso(received)], ["Still to collect", peso(Math.max(0, expected - received))]].map(([l, v]) => (
            <div key={l} className="rounded-xl border bg-card p-3"><dt className="text-sm text-muted-foreground">{l}</dt><dd className="text-2xl font-extrabold tabular-nums">{v}</dd></div>
          ))}
        </dl>
      ) : <p className="rounded-lg border bg-card p-3 text-sm">Set the fee amounts in <Link href={`/staff/tournaments/${id}/settings#fees`} className="underline">Settings</Link> to see the totals to collect.</p>)}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Filter entries" className="flex flex-wrap gap-1.5">
          {TABS.map(([k, label, f]) => (
            <Link key={k} href={`${base}?tab=${k}`} aria-current={k === tabKey ? "page" : undefined} className={k === tabKey ? BIG_PRIMARY : BIG_OUTLINE}>
              {label} ({rows.filter(f).length})
            </Link>
          ))}
        </nav>
        <form role="search" className="flex gap-2">
          <input type="hidden" name="tab" value={tabKey} />
          <label htmlFor="eq" className="sr-only">Find a player or category</label>
          <input id="eq" name="q" defaultValue={q} placeholder="Name or category" className="min-h-11 w-52 rounded-lg border bg-background px-3" />
          <Button type="submit" variant="outline" className="min-h-11">Find</Button>
        </form>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section aria-label="Entry list" className="overflow-hidden rounded-xl border bg-card">
          {list.length ? (
            <ul className="divide-y">
              {list.map((r) => (
                <li key={r.id}>
                  <Link href={`${href({ e: r.id })}#entry`} aria-current={r.id === cur?.id ? "true" : undefined}
                    className={`flex min-h-16 items-center justify-between gap-3 px-4 py-3 ${r.id === cur?.id ? "bg-asa-blue/15" : "hover:bg-accent"}`}>
                    <span className="min-w-0"><span className="block font-semibold">{r.label}</span><span className="block text-sm text-muted-foreground">{r.c.name}</span></span>
                    <span className="shrink-0 text-right text-sm"><span className="block font-semibold">{STATUS[r.status] ?? r.status}</span>
                      <span className="block text-muted-foreground">{r.payment_status === "unpaid" && r.has_payment_proof ? "Proof sent" : PAY[r.payment_status]}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="p-6">Nothing here. Choose another filter to see more entries.</p>}
        </section>

        {cur ? (
          <section id="entry" aria-labelledby="entry-h" className="scroll-mt-4 space-y-5 rounded-xl border bg-card p-5">
            <div>
              <h2 id="entry-h" className="text-2xl leading-tight font-bold">{cur.label}</h2>
              <p className="mt-1 text-muted-foreground">{cur.c.name}. Registered {moment(cur.created_at)}. <span className="font-semibold text-foreground">{STATUS[cur.status]}</span>{cur.reason ? `: ${cur.reason}` : ""}</p>
            </div>

            <div>
              <h3 className="mb-2 font-bold">Checks</h3>
              <ul className="space-y-2">
                {checksOf(cur, year, d.t.require_id_photo).map((c) => (
                  <li key={c.text} className="flex gap-3"><strong className={`w-16 shrink-0 ${TONE[c.state]}`}>{c.state}</strong><span>{c.text}</span></li>
                ))}
              </ul>
            </div>

            <div className="border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">Private details</h3>
                {shown ? <Link href={href({ e: cur.id })} className={BIG_OUTLINE}>Hide details</Link> : (
                  <form action={showPrivate}><input type="hidden" name="entry" value={cur.id} /><input type="hidden" name="back" value={href({ e: cur.id })} />
                    <Button type="submit" variant="outline" className="min-h-11">Show details</Button></form>
                )}
              </div>
              {!shown ? <p className="mt-1 text-sm text-muted-foreground">Birth dates, phone, address and ID stay hidden. Opening them is recorded.</p> : (
                <div className="mt-3 space-y-3 text-sm">
                  {cur.players.map((p) => (
                    <dl key={p.id} className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 rounded-lg bg-muted/50 p-3">
                      <dt className="text-muted-foreground">Name</dt><dd className="font-semibold">{p.full_name}</dd>
                      <dt className="text-muted-foreground">Born</dt><dd>{p.birth_date ?? "Not given"}{p.gender ? `, ${p.gender}` : ""}</dd>
                      {p.phone && <><dt className="text-muted-foreground">Phone</dt><dd>{p.phone}</dd></>}
                      {p.email && <><dt className="text-muted-foreground">Email</dt><dd className="[overflow-wrap:anywhere]">{p.email}</dd></>}
                      {p.address && <><dt className="text-muted-foreground">Address</dt><dd>{p.address}</dd></>}
                      {p.club && p.club.toLowerCase() !== "none" && <><dt className="text-muted-foreground">Club</dt><dd>{p.club}</dd></>}
                      {p.facebook && <><dt className="text-muted-foreground">Facebook</dt><dd className="[overflow-wrap:anywhere]">{p.facebook}</dd></>}
                      <dt className="text-muted-foreground">Photos</dt>
                      <dd className="flex flex-wrap gap-x-3">
                        {p.photo_path && <Link href={`/staff/id-photo/${p.id}?kind=photo`} target="_blank" className="text-asa-link underline">Player photo</Link>}
                        {p.id_photo_path ? <Link href={`/staff/id-photo/${p.id}`} target="_blank" className="text-asa-link underline">ID photo</Link> : <span>No ID photo</span>}
                        {p.id_check?.matches && <span className="text-asa-ok">birth date matches</span>}
                        {p.id_check && !p.id_check.matches && p.id_check.birth_date && <span className="text-destructive">ID says {p.id_check.birth_date}</span>}
                      </dd>
                    </dl>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t pt-4">
              <h3 className="mb-2 font-bold">Payment</h3>
              {md.ready && fees.length > 0 && due(cur.id) > 0 && (
                <p className="mb-2 text-sm">Due for this entry: <b>{peso(due(cur.id))}</b>{(md.byEntry.get(cur.id) ?? []).some((p) => (k.get(p.person_key) ?? 1) > 1) ? " (a player with several entries pays the bundle price, shared over their entries)" : ""}.</p>
              )}
              <ActionForm action={recordPayment} keep className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="entry" value={cur.id} />
                <div className="grid gap-1.5">
                  <label htmlFor="pay" className="text-sm font-medium">Status</label>
                  <select id="pay" name="payment" defaultValue={cur.payment_status} className="min-h-11 rounded-lg border bg-background px-2 font-semibold">
                    <option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="waived">Waived</option>
                  </select>
                </div>
                {md.ready && <Field label="Amount received (₱)" name="amount" type="number" min={0} step={1} defaultValue={md.paid.get(cur.id) ?? 0} className="w-40" />}
                <Button type="submit" variant="outline" className="min-h-11" aria-label={`Save payment for ${cur.label}`}>Save payment</Button>
                {cur.has_payment_proof && <Link href={`/staff/id-photo/${cur.players[0]?.id}?kind=proof`} target="_blank" className="text-asa-link underline">See the proof of payment</Link>}
              </ActionForm>
              {cur.payment_note && <p className="mt-1 text-sm text-muted-foreground">{cur.payment_note}</p>}
            </div>

            <div className="space-y-3 border-t pt-4">
              {(cur.status === "pending" || cur.status === "waitlisted") && cur.c.draw_status === "none" && (
                <ActionForm action={decide}>{ids("approved")}<Button type="submit" className="min-h-12 w-full sm:w-auto sm:px-8">Approve entry</Button></ActionForm>
              )}
              {(cur.status === "pending" || cur.status === "waitlisted") && (
                <details>
                  <summary className={`${BIG_OUTLINE} cursor-pointer list-none`}>Ask for a fix</summary>
                  <ActionForm action={askFix} className="mt-2 grid gap-2">
                    <input type="hidden" name="entry" value={cur.id} />
                    <label htmlFor="fixmsg" className="text-sm font-medium">What should the player fix? (emailed to them; the entry stays to decide)</label>
                    <Textarea id="fixmsg" name="message" required rows={3} placeholder="Please send a clear photo of player 2's ID." />
                    <Button type="submit" variant="outline" className="min-h-11 w-fit">Send the request</Button>
                  </ActionForm>
                </details>
              )}
              {cur.status !== "rejected" && cur.status !== "withdrawn" && cur.c.draw_status === "none" && (
                <details>
                  <summary className="inline-flex min-h-11 cursor-pointer list-none items-center font-semibold text-destructive">Reject</summary>
                  <ActionForm action={decide} className="mt-2 flex flex-wrap items-end gap-2">
                    {ids("rejected")}
                    <Field label="Reason (sent to the player)" name="reason" required className="min-w-56 flex-1" />
                    <Button type="submit" variant="destructive" className="min-h-11">Reject entry</Button>
                  </ActionForm>
                </details>
              )}
              {cur.status === "approved" && (
                <ActionForm action={decide} confirm={`Withdraw ${cur.label}?`}>{ids("withdrawn")}<Button type="submit" variant="outline" className="min-h-11">Withdraw entry</Button></ActionForm>
              )}
              {(cur.status === "rejected" || cur.status === "withdrawn") && cur.c.draw_status === "none" && (
                <div className="flex flex-wrap items-center gap-3">
                  <ActionForm action={decide}>{ids("pending")}<Button type="submit" variant="outline" className="min-h-11">Back to to-decide</Button></ActionForm>
                  {me.role === "admin" && (
                    <ActionForm action={deleteTestEntry} confirm={`Delete ${cur.label} completely? Only for test registrations: the entry, its player details and files are removed for good.`}>
                      <input type="hidden" name="entry" value={cur.id} />
                      <button type="submit" className="min-h-11 text-sm text-destructive underline">Delete test entry</button>
                    </ActionForm>
                  )}
                </div>
              )}
              {nextUp && <Link href={`${base}?tab=decide&e=${nextUp.id}#entry`} className="inline-flex min-h-11 items-center font-semibold text-asa-link underline">Next to decide: {nextUp.label}</Link>}
            </div>
          </section>
        ) : <p className="rounded-xl border bg-card p-6 text-muted-foreground">Choose an entry to see its checks and decide.</p>}
      </div>
    </div>
  );
}

export default function EntriesPage(props: PageProps<"/staff/tournaments/[id]/entries">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Entries {...props} /></Suspense>;
}
