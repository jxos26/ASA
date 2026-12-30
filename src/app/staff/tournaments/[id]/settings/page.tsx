import type { Metadata } from "next";
import { Suspense } from "react";
import { cancelTournament, saveFees, setStatus, updateTournament } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { localInput, posterUrl, STATUS_LABEL } from "@/lib/format";
import { isPractice, matchDay, tournamentPage } from "@/lib/staff-data";
import type { TournamentStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Tournament settings" };

// the normal steps the database allows (asa.set_tournament_status). Cancelling is in the danger zone below.
const NEXT: Record<TournamentStatus, TournamentStatus[]> = {
  draft: ["upcoming", "registration_open"], upcoming: ["draft", "registration_open", "ongoing"],
  registration_open: ["registration_closed"], registration_closed: ["registration_open", "ongoing"],
  ongoing: ["completed"], completed: ["ongoing"], cancelled: ["draft"],
};

async function Settings({ params }: PageProps<"/staff/tournaments/[id]/settings">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/settings");
  if (!d.manage) return <NotManager />;
  const t = d.t;
  const md = await matchDay(id);
  const ids = <><input type="hidden" name="id" value={t.id} /><input type="hidden" name="version" value={t.version} /></>;
  const file = "text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:bg-muted file:px-3";

  return (
    <div className="space-y-8">
      <StaffHead title="Settings" practice={isPractice(t.name)} sub={`${t.name}. Now ${STATUS_LABEL[t.status].toLowerCase()}.`} />

      <section aria-labelledby="status-h" className="rounded-xl border bg-card p-5">
        <h2 id="status-h" className="mb-3 text-xl font-bold">Stage</h2>
        <ActionForm action={setStatus} className="flex flex-wrap items-end gap-3">
          {ids}
          <Choice label="Move the tournament to" name="status" options={NEXT[t.status].map((s) => [s, STATUS_LABEL[s]])} className="min-w-56" />
          <Button type="submit" className="min-h-11">Change stage</Button>
        </ActionForm>
      </section>

      <section aria-labelledby="details-h" className="rounded-xl border bg-card p-5">
        <h2 id="details-h" className="mb-3 text-xl font-bold">Details, dates and payment</h2>
        <ActionForm action={updateTournament} className="grid gap-4 sm:grid-cols-2">
          {ids}
          <Field label="Name" name="name" required defaultValue={t.name} className="sm:col-span-2" />
          <div className="grid gap-1.5 sm:col-span-2"><label htmlFor="desc" className="text-sm font-medium">Description for players</label>
            <Textarea id="desc" name="description" defaultValue={t.description} rows={5} /></div>
          <Field label="Venue" name="venue" defaultValue={t.venue} className="sm:col-span-2" />
          <Field label="First day" name="starts_on" type="date" defaultValue={t.starts_on ?? ""} />
          <Field label="Last day" name="ends_on" type="date" defaultValue={t.ends_on ?? ""} />
          <Field label="Play starts at (Manila time)" name="start_time" type="time" defaultValue={t.start_time?.slice(0, 5) ?? ""} />
          <Field label="Registration opens (Manila time)" name="reg_opens_at" type="datetime-local" defaultValue={localInput(t.reg_opens_at)} />
          <Field label="Registration closes (Manila time)" name="reg_closes_at" type="datetime-local" defaultValue={localInput(t.reg_closes_at)} />
          <Field label="Petitions close (Manila time)" name="petition_closes_at" type="datetime-local" defaultValue={localInput(t.petition_closes_at)} />

          <h3 id="payment" className="scroll-mt-4 pt-2 font-bold sm:col-span-2">Payment</h3>
          <Field label="Entry fee, short (shown on the cards)" name="fee_note" maxLength={200} defaultValue={t.fee_note} placeholder="₱950 first entry, ₱850 second" className="sm:col-span-2" />
          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="payinfo" className="text-sm font-medium">How to pay (shown on the registration form and in the approval email)</label>
            <p id="payinfo-help" className="text-xs text-muted-foreground">Write the account name, the amount per player, and what to put in the payment note (for example the player names and category).</p>
            <Textarea id="payinfo" name="payment_info" aria-describedby="payinfo-help" maxLength={1000} defaultValue={t.payment_info} rows={4}
              placeholder={"GCash 0917 000 0000, account name: Juan Dela Cruz\n₱950 per player for the first entry\nIn the note write: player names and category"} />
            {!t.payment_info.trim() && t.payment_qr_path && <p className="text-sm font-semibold text-asa-warn">The QR code is shown with no instructions. Fill in How to pay.</p>}
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="payment_qr" className="text-sm font-medium">Payment QR code (GCash or bank QR picture)</label>
            <input id="payment_qr" name="payment_qr" type="file" accept="image/jpeg,image/png,image/webp" className={file} />
            {t.payment_qr_path && <span className="flex flex-wrap gap-3 text-sm"><a href={posterUrl(t.payment_qr_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current QR</a>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="remove_payment_qr" className="size-5" /> Remove it</label></span>}
          </div>

          <h3 className="pt-2 font-bold sm:col-span-2">Poster and match day</h3>
          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="poster" className="text-sm font-medium">Poster (JPG, PNG or WebP, under 3.5 MB)</label>
            <input id="poster" name="poster" type="file" accept="image/jpeg,image/png,image/webp" className={file} />
            {t.poster_path && <span className="flex flex-wrap gap-3 text-sm"><a href={posterUrl(t.poster_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current poster</a>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="remove_poster" className="size-5" /> Remove it</label></span>}
          </div>
          <Field label="Minutes per match (for scheduling)" name="match_minutes" type="number" min={10} max={180} defaultValue={t.match_minutes} />
          <Field label="Number of courts" name="court_count" type="number" min={1} max={40} defaultValue={t.court_count} />
          <Field label="Keep ID photos for (days after the event)" name="photo_keep_days" type="number" min={1} max={30} defaultValue={t.photo_keep_days} />
          <span aria-hidden className="hidden sm:block" />
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="is_public" defaultChecked={t.is_public} className="size-5" /> Show on the public website</label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="require_id_photo" defaultChecked={t.require_id_photo} className="size-5" /> Ask each player for an ID photo</label>
          <p className="text-sm text-muted-foreground sm:col-span-2">Scoring: best of {t.rules.bestOf}, games to {t.rules.points}{t.rules.cap > t.rules.points ? `, win by 2, ${t.rules.cap} caps` : ""}. Only the administrator can change it.</p>
          <div className="sm:col-span-2"><Button type="submit" className="min-h-11">Save details</Button></div>
        </ActionForm>
      </section>

      <section id="fees" aria-labelledby="fees-h" className="scroll-mt-4 rounded-xl border bg-card p-5">
        <h2 id="fees-h" className="text-xl font-bold">Fee amounts</h2>
        <p className="mb-3 text-sm text-muted-foreground">What one player pays in total, in pesos, by how many entries they have. Used for the totals on Entries. (The short fee text above is what players read.)</p>
        {!md.ready ? <p className="text-sm text-asa-warn">Run the match-day SQL (20261230110000_match_day.sql) to set these.</p> : (
          <ActionForm action={saveFees} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="id" value={t.id} />
            {[1, 2, 3].map((n) => <Field key={n} label={`${n} ${n === 1 ? "entry" : "entries"}, total`} name={`fee_${n}`} type="number" min={0} step={1} defaultValue={md.extras.fee_totals[n - 1] ?? ""} placeholder={["950", "1800", "2500"][n - 1]} className="w-36" />)}
            <Button type="submit" className="min-h-11">Save fees</Button>
          </ActionForm>
        )}
      </section>

      {t.status !== "cancelled" && (
        <section aria-labelledby="danger-h" className="rounded-xl border-2 border-destructive/50 bg-card p-5">
          <h2 id="danger-h" className="text-xl font-bold text-destructive">Danger zone</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">Cancelling stops registration and hides the draws. Players are not emailed automatically.</p>
          <ActionForm action={cancelTournament} className="grid gap-3 sm:grid-cols-2">
            {ids}
            <Field label={`Type the tournament's name to confirm: ${t.name}`} name="confirm" required autoComplete="off" className="sm:col-span-2" />
            <Field label="Reason for cancelling (kept in the history)" name="reason" required className="sm:col-span-2" />
            <div><Button type="submit" variant="destructive" className="min-h-11">Cancel this tournament</Button></div>
          </ActionForm>
        </section>
      )}
    </div>
  );
}

export default function SettingsPage(props: PageProps<"/staff/tournaments/[id]/settings">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Settings {...props} /></Suspense>;
}
