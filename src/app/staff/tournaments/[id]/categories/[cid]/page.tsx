import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { decide, addEntry, checkIn, deleteTestEntry, drawStep, setPayment, setSeed, swap } from "@/app/staff/actions";
import { drawBlock, groupsDone } from "@/lib/stage";
import { ActionForm } from "@/components/action-form";
import { CategoryDraw } from "@/components/category-draw";
import { Choice, Field } from "@/components/field";
import { CategoryForm } from "@/components/staff/category-form";
import { SectionTabs } from "@/components/staff/section-tabs";
import { Button } from "@/components/ui/button";
import { asa } from "@/lib/asa";
import { rulebookGroups } from "@/lib/schedule";
import { STACK_CELL } from "@/lib/utils";
import { categoryFacts, FORMAT_LABEL } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { requireStaff } from "@/lib/staff";
import type { Tournament } from "@/lib/types";
import { tournamentView } from "@/lib/view";

export const metadata: Metadata = { title: "Category" };

type Player = { id: string; full_name: string; birth_date: string | null; gender: string | null; email: string; phone: string; club: string;
  address?: string; facebook?: string; photo_path?: string | null;
  id_photo_path: string | null; id_check: { birth_date: string | null; readable: boolean; matches: boolean | null; note: string } | null };
type Row = { id: string; label: string; status: string; reason: string; seed: number | null; version: number; players: Player[]; checked_in_at?: string | null;
  payment_status?: string; reference_names?: string; payment_note?: string; has_payment_proof?: boolean };

const PAID_TONE: Record<string, string> = { paid: "text-asa-ok", waived: "text-asa-link", unpaid: "text-asa-warn" };

/** One player's contact details and links to their private photos (opened through /staff/id-photo, organizers only). */
function PlayerDetails({ p }: { p: Player }) {
  const bits = [p.address, p.phone, p.club && p.club.toLowerCase() !== "none" ? p.club : ""].filter(Boolean);
  return (
    <span className="block text-xs text-muted-foreground">
      {bits.join(" · ")}
      {p.facebook && <span className="block">Facebook: {/^https?:\/\//.test(p.facebook)
        ? <a href={p.facebook} target="_blank" rel="noreferrer" className="text-asa-link underline">{p.facebook.replace(/^https?:\/\/(www\.)?/, "")}</a> : p.facebook}</span>}
    </span>
  );
}

const TONE: Record<string, string> = { approved: "text-asa-ok", pending: "text-asa-warn", waitlisted: "text-asa-link", rejected: "text-destructive", withdrawn: "text-muted-foreground" };

/** Links to the player's photo and ID photo on one line, with what the automatic check read from the ID (when it ran). */
function IdCheck({ p }: { p: Player }) {
  if (!p.id_photo_path && !p.photo_path) return null;
  const c = p.id_check;
  const link = "text-asa-link underline underline-offset-2 hover:no-underline";
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
      {p.photo_path && <Link href={`/staff/id-photo/${p.id}?kind=photo`} target="_blank" className={link}>Player photo</Link>}
      {p.photo_path && p.id_photo_path && <span aria-hidden className="text-muted-foreground">·</span>}
      {p.id_photo_path && <Link href={`/staff/id-photo/${p.id}`} target="_blank" className={link}>ID photo</Link>}
      {!c || !p.id_photo_path ? null
        : c.matches ? <span className="text-asa-ok">birth date matches</span>
        : c.birth_date ? <span className="text-destructive">ID says {c.birth_date}</span>
        : <span className="text-asa-warn">could not read the date{c.note ? `: ${c.note}` : ""}</span>}
    </span>
  );
}

function DecideFields({ e, t, c }: { e: Row; t: string; c: string }) {
  return (<>
    <input type="hidden" name="entry" value={e.id} /><input type="hidden" name="version" value={e.version} />
    <input type="hidden" name="tournament" value={t} /><input type="hidden" name="category_name" value={c} />
  </>);
}

async function CategoryAdmin({ params }: { params: PageProps<"/staff/tournaments/[id]/categories/[cid]">["params"] }) {
  const { id, cid } = await params;
  const me = await requireStaff(`/staff/tournaments/${id}/categories/${cid}`);
  const admin = me.status === "approved" && me.role === "admin";
  const db = await asa();
  const { data: tr } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle();
  if (!tr) notFound();
  const t = tr as Tournament;
  const [{ data: manage }, view] = await Promise.all([db.rpc("can_manage", { t: id }), tournamentView(t)]);
  const v = view.categories.find((x) => x.category.id === cid);
  if (!v) notFound();
  const c = v.category;
  const { data: rows } = manage ? await db.rpc("list_entries", { p_category: cid }) : { data: null };
  const { data: arrived } = await db.from("entries").select("id, checked_in_at").eq("category_id", cid);
  const entries: Row[] = ((rows as Row[] | null) ?? v.entries.map((e) => ({ ...e, reason: "", version: 0, players: [] })))
    .map((e) => ({ ...e, checked_in_at: (arrived ?? []).find((a) => a.id === e.id)?.checked_in_at ?? null }));
  const approved = entries.filter((e) => e.status === "approved");
  const hasKnockout = v.matches.some((m) => m.kind === "knockout");
  const block = drawBlock(t, c, { approved: approved.length, pending: entries.filter((e) => e.status === "pending").length, waitlisted: entries.filter((e) => e.status === "waitlisted").length });
  const step = (op: string, label: string, variant: "default" | "outline" = "default", confirm?: string) => (
    <ActionForm action={drawStep} confirm={confirm}><input type="hidden" name="category" value={cid} /><input type="hidden" name="op" value={op} />
      <Button type="submit" variant={variant}>{label}</Button></ActionForm>
  );

  const toDecide = entries.filter((e) => e.status === "pending").length;
  const canAdd = manage && c.draw_status === "none";
  const sections = [
    { key: "list", label: "Entries", info: `${approved.length} approved${toDecide ? `, ${toDecide} to decide` : ""}` },
    { key: "draw", label: "Draw", info: c.draw_status === "published" ? "Published" : c.draw_status === "draft" ? "Draft to check" : block ? "Locked" : "Ready to make" },
    ...(manage ? [{ key: "set", label: "Settings", info: `${FORMAT_LABEL[c.format]}` }] : []),
    ...(canAdd ? [{ key: "add", label: "Add a registration", info: "Walk-ins and Facebook" }] : []),
  ];
  const doubles = c.discipline === "doubles";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">{c.name}</h1>
          <p className="mt-1.5 text-muted-foreground"><Link href={`/staff/tournaments/${id}/categories`} className="font-semibold text-asa-link underline">All categories</Link>.{" "}
            {categoryFacts(c)}. {approved.length} of {c.capacity} places{c.min_entries ? `, at least ${c.min_entries} needed to run` : ""}.</p>
        </div>
        {canAdd && <a href="#add" className="inline-flex min-h-11 items-center rounded-lg bg-asa-navy px-4.5 font-bold text-white">Add a registration</a>}
      </header>

      <SectionTabs sections={sections} across label="Category sections" jump={{ "#add": "add", "#draw": "draw", "#list": "list" }}>
      <section data-sec="list">
        <h2 className="mb-3 text-xl font-bold">Registrations</h2>
        {entries.length === 0 ? <p className="text-muted-foreground">No registrations yet.</p> : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm max-md:block">
              <thead className="border-b text-left text-xs text-muted-foreground max-md:hidden">
                <tr><th className="p-3">Entry</th><th className="p-3">Players</th><th className="p-3">Status</th>{manage && <th className="p-3">Payment</th>}<th className="p-3">Seed</th><th className="p-3">Arrived</th>{manage && <th className="p-3">Decide</th>}</tr>
              </thead>
              <tbody className="max-md:block">
                {entries.map((e) => (
                  <tr key={e.id} data-entry={e.id} className="border-b align-top last:border-0 max-md:block max-md:px-4 max-md:py-2">
                    <td className={`${STACK_CELL} font-medium max-md:text-base`}>{e.label}{e.players[0]?.email && <span className="block text-xs font-normal text-muted-foreground">{e.players[0].email}</span>}{e.reference_names && <span className="mt-1 block text-xs font-normal"><span className="text-muted-foreground">References:</span> {e.reference_names}</span>}</td>
                    <td data-label="Players" className={STACK_CELL}>{e.players.map((p) => (
                      <span key={p.id} className="mb-1 block">{p.full_name}<span className="text-muted-foreground">{p.birth_date ? `, born ${p.birth_date}` : ""}{p.gender ? `, ${p.gender}` : ""}</span><PlayerDetails p={p} /><IdCheck p={p} /></span>
                    ))}</td>
                    <td data-label="Status" className={`${STACK_CELL} font-medium ${TONE[e.status] ?? ""}`}>{e.status}{e.reason && <span className="block text-xs font-normal text-muted-foreground">{e.reason}</span>}</td>
                    {manage && (
                      <td data-label="Payment" className={STACK_CELL}>
                        <ActionForm action={setPayment} className="flex gap-1"><input type="hidden" name="entry" value={e.id} />
                          <select name="payment" defaultValue={e.payment_status ?? "unpaid"} aria-label={`Payment for ${e.label}`} className={`h-8 rounded border bg-background px-1 text-xs font-semibold ${PAID_TONE[e.payment_status ?? "unpaid"] ?? ""}`}>
                            <option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="waived">Waived</option>
                          </select>
                          <Button size="sm" variant="outline" type="submit">Save</Button></ActionForm>
                        {e.has_payment_proof && <Link href={`/staff/id-photo/${e.players[0]?.id}?kind=proof`} target="_blank" className="mt-1 block text-xs text-asa-link underline underline-offset-2">Proof of payment</Link>}
                        {e.payment_note && <span className="mt-0.5 block text-xs text-muted-foreground">{e.payment_note}</span>}
                      </td>
                    )}
                    <td data-label="Seed" className={STACK_CELL}>
                      {manage && c.draw_status === "none" && e.status !== "rejected" && e.status !== "withdrawn" ? (
                        <ActionForm action={setSeed} className="flex gap-1"><input type="hidden" name="entry" value={e.id} /><input type="hidden" name="version" value={e.version} />
                          <input name="seed" type="number" min={1} max={256} defaultValue={e.seed ?? ""} aria-label={`Seed for ${e.label}`} className="h-8 w-16 rounded border px-2" />
                          <Button size="sm" variant="outline" type="submit">Set</Button></ActionForm>
                      ) : e.seed ?? ""}
                    </td>
                    <td data-label="Arrived" className={STACK_CELL}>
                      {e.status === "approved" && (
                        <ActionForm action={checkIn}><input type="hidden" name="entry" value={e.id} /><input type="hidden" name="arrived" value={e.checked_in_at ? "0" : "1"} />
                          <Button size="sm" variant={e.checked_in_at ? "secondary" : "outline"} type="submit">{e.checked_in_at ? "Arrived (undo)" : "Mark arrived"}</Button></ActionForm>
                      )}
                    </td>
                    {manage && (
                      <td data-label="Decide" className={STACK_CELL}>
                        <div className="flex flex-wrap gap-1">
                          {c.draw_status === "none" && e.status !== "approved" && (
                            <ActionForm action={decide}><DecideFields e={e} t={t.name} c={c.name} /><input type="hidden" name="status" value="approved" />
                              <Button size="sm" type="submit">Approve</Button></ActionForm>
                          )}
                          {c.draw_status === "none" && (e.status === "rejected" || e.status === "withdrawn") && (
                            <ActionForm action={decide}><DecideFields e={e} t={t.name} c={c.name} /><input type="hidden" name="status" value="pending" />
                              <Button size="sm" variant="outline" type="submit">Back to pending</Button></ActionForm>
                          )}
                          {["approved", "pending", "waitlisted"].includes(e.status) && (
                            <ActionForm action={decide} confirm={`Withdraw ${e.label}?`}><DecideFields e={e} t={t.name} c={c.name} /><input type="hidden" name="status" value="withdrawn" />
                              <Button size="sm" variant="outline" type="submit">Withdraw</Button></ActionForm>
                          )}
                        </div>
                        {c.draw_status === "none" && e.status !== "rejected" && e.status !== "withdrawn" && (
                          <details className="mt-1"><summary className="cursor-pointer text-xs text-destructive">Reject</summary>
                            <ActionForm action={decide} className="mt-1 flex flex-wrap gap-1">
                              <DecideFields e={e} t={t.name} c={c.name} /><input type="hidden" name="status" value="rejected" />
                              <input name="reason" required placeholder="Reason (sent to the player)" aria-label="Reason" className="h-8 min-w-40 flex-1 rounded border px-2" />
                              <Button size="sm" variant="destructive" type="submit">Reject</Button>
                            </ActionForm></details>
                        )}
                        {admin && c.draw_status === "none" && (e.status === "withdrawn" || e.status === "rejected") && (
                          <ActionForm action={deleteTestEntry} className="mt-1" confirm={`Delete ${e.label} completely? Use this only for test registrations: the entry, its player details and uploaded files are removed for good, and no email is sent.`}>
                            <input type="hidden" name="entry" value={e.id} />
                            <button type="submit" className="text-xs text-destructive underline">Delete test entry</button>
                          </ActionForm>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canAdd && (
        <section data-sec="add" aria-label="Add a registration" className="flex flex-col gap-5">
          <div><h2 className="text-xl font-bold">Add a registration</h2>
            <p className="mt-1 text-muted-foreground">For walk-ins and Facebook sign-ups. It asks for the same details as the public form. A full category puts them on the waiting list.</p></div>
          <ActionForm action={addEntry} className="flex flex-col gap-5">
            <input type="hidden" name="category" value={cid} />
            {(doubles ? [1, 2] : [1]).map((n) => (
              <fieldset key={n} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
                <legend className="px-1 font-bold">{doubles ? `Player ${n}` : "Player"}</legend>
                <Field label="Full name" name={`p${n}_name`} required autoComplete="off" />
                <Field label="Date of birth" name={`p${n}_birth`} type="date" required={c.min_age != null || c.max_age != null} />
                <Choice label="Gender" name={`p${n}_gender`} defaultValue="" options={[["", "Choose"], ["male", "Male"], ["female", "Female"]]} required={c.gender !== "open"} />
                <Field label="Club or organization" name={`p${n}_club`} placeholder="None" />
                <Field label="Address" name={`p${n}_address`} />
                <Field label="Contact number" name={`p${n}_phone`} type="tel" />
              </fieldset>
            ))}
            <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-3">
              <legend className="px-1 font-bold">Payment</legend>
              <Choice label="Status" name="pay_how" defaultValue="" options={[["", "Not paid"], ["cash", "Paid in cash"], ["online", "Paid by QR or bank"]]} />
              <Field label="Amount received (₱)" name="amount" type="number" min={0} step={1} placeholder="0" />
              <Field label="Note (optional)" name="note" placeholder="Paid to Coach Ben" />
            </fieldset>
            <fieldset className="grid gap-1 rounded-lg border p-4">
              <legend className="px-1 font-bold">Consent</legend>
              <input type="hidden" name="asks_consent" value="1" />
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="consent" required className="size-5.5 accent-asa-navy" />The player or guardian agreed to the privacy notice</label>
              <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="media" required className="size-5.5 accent-asa-navy" />They agreed to photos and videos being published</label>
            </fieldset>
            <div><Button type="submit" className="min-h-11 px-4.5">Add registration</Button></div>
          </ActionForm>
        </section>
      )}

      <section data-sec="draw">
        <h2 className="mb-3 text-xl font-bold">Draw</h2>
        {manage && (
          <div className="mb-5 flex flex-wrap items-start gap-3">
            {c.draw_status === "none" && c.discipline === "doubles" && c.format === "groups_knockout" && (() => {
              // the guidelines' table for this many approved pairs, next to what the category is set to
              const rule = rulebookGroups(approved.length), same = rule && rule.groups === c.group_count && rule.advance === c.advance;
              return (
                <p className={`basis-full rounded-lg border p-3 text-sm ${same ? "border-asa-ok/40 bg-asa-ok/5" : "border-asa-warn/50 bg-asa-warn/10"}`}>
                  {rule ? <>Guidelines for {approved.length} approved pairs: <b>{rule.groups} {rule.groups === 1 ? "group" : "groups"}, top {rule.advance} go through</b>.{" "}
                    {same ? "This category is set that way." : <>This category is set to {c.group_count} groups, top {c.advance}: change <b>Groups</b> and <b>Go through per group</b> in Category settings below before making the draw.</>}</>
                    : <>{approved.length} approved pairs is not in the guidelines&apos; table (3, or 7 to 16 pairs): the committee decides the groups (VII-B). Now set to {c.group_count} groups, top {c.advance}.</>}
                </p>
              );
            })()}
            {c.draw_status === "none" && (block
              ? <p className="basis-full rounded-lg border border-asa-warn/50 bg-asa-warn/10 p-3 text-sm"><b>Draw locked.</b> {block}</p>
              : step("generate", "Make a draft draw"))}
            {c.draw_status === "draft" && step("publish", "Publish the draw")}
            {c.draw_status === "draft" && step("clear", "Throw away the draft", "outline", "Throw away this draft draw?")}
            {c.draw_status === "published" && c.format === "groups_knockout" && !hasKnockout && (groupsDone(v.matches)
              ? step("advance", "Make the knockout from the group tables", "default", "Make the knockout now? The group results decide who goes through.")
              : <p className="basis-full text-sm text-muted-foreground">The knockout can be made when every group match has a result ({v.matches.filter((m) => m.kind === "group" && m.status === "finished").length} of {v.matches.filter((m) => m.kind === "group").length} played).</p>)}
            {c.draw_status === "draft" && approved.length > 1 && (
              <ActionForm action={swap} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="category" value={cid} />
                <Choice label="Swap" name="a" options={approved.map((e) => [e.id, e.label])} />
                <Choice label="with" name="b" options={approved.map((e) => [e.id, e.label])} />
                <Button type="submit" variant="outline">Swap places</Button>
              </ActionForm>
            )}
          </div>
        )}
        {c.draw_status === "none" ? <p className="text-muted-foreground">Make the draw after every registration is decided. Seeds go first; the rest are drawn at random.</p>
          : <>{c.draw_status === "draft" && <p className="mb-3 rounded border border-asa-yellow bg-asa-yellow/15 p-3 text-sm">This is a draft: only staff see it. Check it, swap places if needed, then publish.</p>}
            <CategoryDraw v={v} labels={view.labels} /></>}
      </section>

      {manage && (
        <section data-sec="set">
          <h2 className="mb-3 text-xl font-bold">Category settings</h2>
          <CategoryForm tournament={id} c={c} />
        </section>
      )}
      </SectionTabs>
    </div>
  );
}

export default function CategoryPage({ params }: PageProps<"/staff/tournaments/[id]/categories/[cid]">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><CategoryAdmin params={params} /></Suspense>;
}
