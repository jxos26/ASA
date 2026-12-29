import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { CategoryForm } from "@/components/staff/category-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { asa } from "@/lib/asa";
import { categoryFacts, FORMAT_LABEL, localInput, moment, posterUrl, STATUS_LABEL } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { requireStaff } from "@/lib/staff";
import type { Category, Tournament, TournamentStatus } from "@/lib/types";
import { decidePetition, drawAll, setStatus, updateTournament } from "../../actions";

export const metadata: Metadata = { title: "Tournament" };

// the same steps the database allows (asa.set_tournament_status); the database has the final say
const NEXT: Record<TournamentStatus, TournamentStatus[]> = {
  draft: ["upcoming", "registration_open", "cancelled"], upcoming: ["draft", "registration_open", "ongoing", "cancelled"],
  registration_open: ["registration_closed", "cancelled"], registration_closed: ["registration_open", "ongoing", "cancelled"],
  ongoing: ["completed", "cancelled"], completed: ["ongoing"], cancelled: ["draft"],
};

type Petition = { has_photo: boolean; id: string; entry_label: string; category_name: string; petitioner_name: string; petitioner_contact: string; reason: string;
  status: "open" | "upheld" | "dismissed"; decision_note: string; created_at: string };
const PETITION_TONE = { open: "text-asa-warn", upheld: "text-destructive", dismissed: "text-asa-ok" } as const;
const PETITION_LABEL = { open: "Open", upheld: "Upheld: above the level", dismissed: "Dismissed" } as const;

async function Manage({ params }: { params: PageProps<"/staff/tournaments/[id]">["params"] }) {
  const { id } = await params;
  await requireStaff(`/staff/tournaments/${id}`);
  const db = await asa();
  const { data } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const t = data as Tournament;
  const [{ data: manage }, { data: cats }] = await Promise.all([
    db.rpc("can_manage", { t: id }),
    db.from("categories").select("*").eq("tournament_id", id).order("sort").order("name"),
  ]);
  const categories = (cats ?? []) as Category[];
  const { data: ents } = await db.from("entries").select("category_id, status").in("category_id", categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000"));
  const count = (c: string, s: string) => (ents ?? []).filter((e) => e.category_id === c && e.status === s).length;
  const shown = t.is_public && t.status !== "draft";
  const { data: pets } = manage ? await db.rpc("list_petitions", { p_tournament: id }) : { data: null };
  const petitions = (pets ?? []) as Petition[];

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground"><Link href="/staff" className="underline">Tournaments</Link></p>
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">{t.name}</h1>
          <p className="text-muted-foreground">{STATUS_LABEL[t.status]}{shown ? "" : ". Not shown to the public"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/staff/tournaments/${id}/control`} className={buttonVariants()}>Match Control</Link>
          {manage && <a href="#petitions" className={buttonVariants({ variant: petitions.some((p) => p.status === "open") ? "destructive" : "outline" })}>
            Petitions{petitions.some((p) => p.status === "open") ? ` (${petitions.filter((p) => p.status === "open").length} open)` : ""}</a>}
          {shown && <Link href={`/tournaments/${t.slug}`} className={buttonVariants({ variant: "outline" })}>Public page</Link>}
          {shown && <Link href={`/tv/${t.slug}`} className={buttonVariants({ variant: "outline" })}>TV board</Link>}
        </div>
      </div>

      {manage && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 text-xl font-bold">Status</h2>
          <ActionForm action={setStatus} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={t.id} /><input type="hidden" name="version" value={t.version} />
            <Choice label="Change to" name="status" options={NEXT[t.status].map((s) => [s, STATUS_LABEL[s]])} />
            <Field label="Reason (needed for cancelling)" name="reason" className="min-w-64 flex-1" />
            <Button type="submit">Change status</Button>
          </ActionForm>
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Categories</h2>
          {manage && categories.some((c) => c.draw_status === "none" && count(c.id, "approved") > 1) && (
            <ActionForm action={drawAll} confirm="Make and publish the draw of every category that has players and no draw yet? Players see the draws right away." className="flex items-center gap-2">
              <input type="hidden" name="id" value={t.id} />
              <span className="text-sm text-muted-foreground">{categories.filter((c) => c.draw_status === "none" && count(c.id, "approved") > 1).length} categories ready for a draw</span>
              <Button type="submit" size="sm">Make and publish all draws</Button>
            </ActionForm>
          )}
        </div>
        {categories.length ? (
          <ul className="divide-y rounded-lg border bg-card">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/staff/tournaments/${id}/categories/${c.id}`} className="flex flex-wrap items-baseline justify-between gap-2 p-4 hover:bg-accent">
                  <span><span className="font-semibold">{c.name}</span> <span className="text-sm text-muted-foreground">{categoryFacts(c)}, {FORMAT_LABEL[c.format]}</span></span>
                  <span className="text-sm text-muted-foreground">
                    {count(c.id, "approved")} approved, {count(c.id, "pending")} to decide{count(c.id, "waitlisted") ? `, ${count(c.id, "waitlisted")} waiting` : ""}. Draw: {c.draw_status === "none" ? "not made" : c.draw_status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">No categories yet.</p>}
        {manage && (
          <details className="mt-4 rounded-lg border bg-card p-5">
            <summary className="cursor-pointer font-semibold">Add a category</summary>
            <div className="mt-4"><CategoryForm tournament={id} /></div>
          </details>
        )}
      </section>

      {manage && (
        <section id="petitions" className="scroll-mt-4">
          <h2 className="mb-1 text-xl font-bold">Petitions{petitions.some((p) => p.status === "open") ? ` (${petitions.filter((p) => p.status === "open").length} open)` : ""}</h2>
          <p className="mb-3 text-sm text-muted-foreground">Players file these from the public tournament page{t.petition_closes_at ? ` until ${moment(t.petition_closes_at)}` : " (set a petition deadline below)"}. Only organizers see them.</p>
          {petitions.length ? (
            <ul className="space-y-3">
              {petitions.map((p) => (
                <li key={p.id} className="rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">{p.entry_label} <span className="font-normal text-muted-foreground">in {p.category_name}</span></span>
                    <span className={`text-sm font-semibold ${PETITION_TONE[p.status]}`}>{PETITION_LABEL[p.status]}</span>
                  </div>
                  <p className="mt-2 text-sm whitespace-pre-line">{p.reason}</p>
                  {p.has_photo && <a href={`/staff/petition-photo/${p.id}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-medium underline">See the picture</a>}
                  <p className="mt-1 text-xs text-muted-foreground">Filed by {p.petitioner_name} ({p.petitioner_contact}), {moment(p.created_at)}</p>
                  {p.decision_note && <p className="mt-2 text-sm"><span className="font-medium">Decision note:</span> {p.decision_note}</p>}
                  <ActionForm action={decidePetition} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="petition" value={p.id} />
                    <select name="status" defaultValue={p.status} aria-label={`Decision on the petition against ${p.entry_label}`} className="h-9 rounded-md border bg-background px-2 text-sm">
                      <option value="open">Open</option><option value="upheld">Upheld (above the level)</option><option value="dismissed">Dismissed</option>
                    </select>
                    <Field label="Note (after due process)" name="note" defaultValue={p.decision_note} className="min-w-56 flex-1" />
                    <Button type="submit" variant="outline">Save</Button>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : <p className="rounded-lg border bg-card p-4 text-muted-foreground">No petitions yet.</p>}
        </section>
      )}

      {manage && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 text-xl font-bold">Details and registration</h2>
          <ActionForm action={updateTournament} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={t.id} /><input type="hidden" name="version" value={t.version} />
            <Field label="Name" name="name" required defaultValue={t.name} className="sm:col-span-2" />
            <div className="grid gap-1.5 sm:col-span-2"><label htmlFor="desc" className="text-sm font-medium">Description for players</label>
              <Textarea id="desc" name="description" defaultValue={t.description} rows={4} /></div>
            <Field label="Venue" name="venue" defaultValue={t.venue} className="sm:col-span-2" />
            <Field label="Entry fee, short (shown on the cards)" name="fee_note" maxLength={200} defaultValue={t.fee_note} placeholder="₱950 first entry, ₱850 second" className="sm:col-span-2" />
            <div className="grid gap-1.5 sm:col-span-2"><label htmlFor="payinfo" className="text-sm font-medium">How to pay (shown on the registration form and in the approval email)</label>
              <Textarea id="payinfo" name="payment_info" maxLength={1000} defaultValue={t.payment_info} rows={3} placeholder={"GCash: 0917 000 0000 (Juan Dela Cruz)\nBDO: 0000 0000 0000 (Arimao Sports Academy)"} /></div>
            <div className="grid gap-1.5 sm:col-span-2">
              <label htmlFor="payment_qr" className="text-sm font-medium">Payment QR code (GCash or bank QR picture, shown with How to pay)</label>
              <input id="payment_qr" name="payment_qr" type="file" accept="image/jpeg,image/png,image/webp" className="text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5" />
              {t.payment_qr_path && (
                <span className="flex flex-wrap gap-3 text-sm">
                  <a href={posterUrl(t.payment_qr_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current QR</a>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="remove_payment_qr" className="size-4" /> Remove it</label>
                </span>
              )}
            </div>
            <Field label="First day" name="starts_on" type="date" defaultValue={t.starts_on ?? ""} />
            <Field label="Last day" name="ends_on" type="date" defaultValue={t.ends_on ?? ""} />
            <Field label="Play starts at (Manila time)" name="start_time" type="time" defaultValue={t.start_time?.slice(0, 5) ?? ""} />
            <div className="grid gap-1.5">
              <label htmlFor="poster" className="text-sm font-medium">Poster (JPG, PNG or WebP, under 3.5 MB)</label>
              <input id="poster" name="poster" type="file" accept="image/jpeg,image/png,image/webp" className="text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5" />
              {t.poster_path && (
                <span className="flex flex-wrap gap-3 text-sm">
                  <a href={posterUrl(t.poster_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current poster</a>
                  <label className="flex items-center gap-1.5"><input type="checkbox" name="remove_poster" className="size-4" /> Remove it</label>
                </span>
              )}
            </div>
            <Field label="Registration opens (Manila time)" name="reg_opens_at" type="datetime-local" defaultValue={localInput(t.reg_opens_at)} />
            <Field label="Registration closes (Manila time)" name="reg_closes_at" type="datetime-local" defaultValue={localInput(t.reg_closes_at)} />
            <Field label="Petitions close (Manila time)" name="petition_closes_at" type="datetime-local" defaultValue={localInput(t.petition_closes_at)} />
            <span aria-hidden className="hidden sm:block" />
            <Field label="Minutes per match (for scheduling)" name="match_minutes" type="number" min={10} max={180} defaultValue={t.match_minutes} />
            <Field label="Number of courts (for the TV boards and Match Control)" name="court_count" type="number" min={1} max={40} defaultValue={t.court_count} />
            <Field label="Keep ID photos for (days after the event)" name="photo_keep_days" type="number" min={1} max={30} defaultValue={t.photo_keep_days} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={t.is_public} className="size-4" /> Show on the public website</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="require_id_photo" defaultChecked={t.require_id_photo} className="size-4" /> Ask each player for an ID photo</label>
            <p className="text-sm text-muted-foreground sm:col-span-2">Scoring: best of {t.rules.bestOf}, games to {t.rules.points}{t.rules.cap > t.rules.points ? `, win by 2, ${t.rules.cap} caps` : ""}. Only the administrator can change it.</p>
            <div className="sm:col-span-2"><Button type="submit">Save details</Button></div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}

export default function TournamentAdmin({ params }: PageProps<"/staff/tournaments/[id]">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Manage params={params} /></Suspense>;
}
