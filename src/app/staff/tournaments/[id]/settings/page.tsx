import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { cancelTournament, saveFees, setStatus, updateTournament } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { SectionTabs } from "@/components/staff/section-tabs";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { localInput, posterUrl, STATUS_LABEL } from "@/lib/format";
import { isPractice, matchDay, tournamentPage } from "@/lib/staff-data";
import type { TournamentStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Tournament settings" };

// the normal steps the database allows (asa.set_tournament_status). Cancelling is in the danger zone.
const NEXT: Record<TournamentStatus, TournamentStatus[]> = {
  draft: ["upcoming", "registration_open"], upcoming: ["draft", "registration_open", "ongoing"],
  registration_open: ["registration_closed"], registration_closed: ["registration_open", "ongoing"],
  ongoing: ["completed"], completed: ["ongoing"], cancelled: ["draft"],
};

const H = ({ children }: { children: ReactNode }) => <h2 className="text-[22px] font-bold">{children}</h2>;

// Settings (design board 8): sections on the left, one at a time on the right. Details, dates, payment, match day and
// website share one form (asa.update_tournament saves them together); stage, fees and cancelling have their own.
async function Settings({ params }: PageProps<"/staff/tournaments/[id]/settings">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/settings");
  if (!d.manage) return <NotManager />;
  const t = d.t;
  const md = await matchDay(id);
  const ids = <><input type="hidden" name="id" value={t.id} /><input type="hidden" name="version" value={t.version} /></>;
  const file = "text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:bg-muted file:px-3";
  const fee1 = md.ready ? md.extras.fee_totals[0] : undefined;
  const sections = [
    { key: "stage", label: "Stage", info: STATUS_LABEL[t.status] },
    { key: "det", label: "Details" },
    { key: "dat", label: "Dates" },
    { key: "pay", label: "Payment", info: t.payment_info.trim() ? undefined : "Needs how to pay" },
    { key: "day", label: "Match day and rules" },
    { key: "prv", label: "Website and privacy" },
    ...(t.status !== "cancelled" ? [{ key: "dan", label: "Danger zone", danger: true }] : []),
  ];

  return (
    <div className="space-y-6">
      <StaffHead title="Settings" practice={isPractice(t.name)} sub={`${t.name}. Now ${STATUS_LABEL[t.status].toLowerCase()}.`} />
      <SectionTabs sections={sections} jump={{ "#fees": "pay", "#payment": "pay" }}>
        <div data-sec="stage" className="flex flex-col gap-4">
          <H>Stage</H>
          <p className="text-muted-foreground">Where the tournament is now. Each step opens the next part of the work.</p>
          <ActionForm action={setStatus} className="flex flex-wrap items-end gap-3">
            {ids}
            <Choice label="Move the tournament to" name="status" options={NEXT[t.status].map((s) => [s, STATUS_LABEL[s]])} className="min-w-56" />
            <Button type="submit" className="min-h-11 px-4.5">Change stage</Button>
          </ActionForm>
        </div>

        <ActionForm action={updateTournament} className="grid gap-4">
          {ids}
          <div data-sec="det" className="grid gap-4">
            <H>Details</H>
            <Field label="Tournament name" name="name" required defaultValue={t.name} />
            <Field label="Venue" name="venue" defaultValue={t.venue} />
            <div className="grid gap-1.5"><label htmlFor="desc" className="text-sm font-medium">Description for players</label>
              <Textarea id="desc" name="description" defaultValue={t.description} rows={5} aria-describedby="desc-h" />
              <span id="desc-h" className="text-sm text-muted-foreground">Fees, dates and rules have their own sections, so you only write them once.</span></div>
            <div className="grid gap-1.5">
              <label htmlFor="poster" className="text-sm font-medium">Poster (JPG, PNG or WebP, under 3.5 MB)</label>
              <input id="poster" name="poster" type="file" accept="image/jpeg,image/png,image/webp" className={file} />
              {t.poster_path && <span className="flex flex-wrap gap-3 text-sm"><a href={posterUrl(t.poster_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current poster</a>
                <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="remove_poster" className="size-5" /> Remove it</label></span>}
            </div>
          </div>

          <div data-sec="dat" className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3"><H>Dates</H></div>
            <Field label="First day" name="starts_on" type="date" defaultValue={t.starts_on ?? ""} />
            <Field label="Last day" name="ends_on" type="date" defaultValue={t.ends_on ?? ""} />
            <Field label="Play starts" name="start_time" type="time" defaultValue={t.start_time?.slice(0, 5) ?? ""} />
            <Field label="Registration opens" name="reg_opens_at" type="datetime-local" defaultValue={localInput(t.reg_opens_at)} />
            <Field label="Registration closes" name="reg_closes_at" type="datetime-local" defaultValue={localInput(t.reg_closes_at)} />
            <Field label="Petitions close" name="petition_closes_at" type="datetime-local" defaultValue={localInput(t.petition_closes_at)} />
            <p className="text-muted-foreground sm:col-span-3">All times are Manila time. Draws open after both deadlines pass.</p>
          </div>

          <div data-sec="pay" className="grid gap-4">
            <H>Payment</H>
            <Field label="Entry fee, short (shown on the cards)" name="fee_note" maxLength={200} defaultValue={t.fee_note} placeholder="₱950 first entry, ₱850 second" />
            <div className="grid gap-1.5">
              <label htmlFor="payinfo" className="text-sm font-medium">How to pay (shown on the registration form and in the approval email)</label>
              <p id="payinfo-help" className="text-sm text-muted-foreground">Write the account name, who it belongs to at ASA, the amount per player, and what to put in the payment note.</p>
              <Textarea id="payinfo" name="payment_info" aria-describedby="payinfo-help" maxLength={1000} defaultValue={t.payment_info} rows={4}
                placeholder={"GCash 0917 000 0000, account name: Juan Dela Cruz (ASA treasurer)\n₱950 per player for the first entry\nIn the note write: player names and category"} />
              {!t.payment_info.trim() && t.payment_qr_path && <p className="text-sm font-semibold text-asa-warn">The QR code is shown with no instructions. Fill in How to pay.</p>}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="payment_qr" className="text-sm font-medium">Payment QR code (GCash or bank QR picture)</label>
              <input id="payment_qr" name="payment_qr" type="file" accept="image/jpeg,image/png,image/webp" className={file} />
              {t.payment_qr_path && <span className="flex flex-wrap gap-3 text-sm"><a href={posterUrl(t.payment_qr_path)!} target="_blank" rel="noreferrer" className="text-asa-link underline">See the current QR</a>
                <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="remove_payment_qr" className="size-5" /> Remove it</label></span>}
            </div>
          </div>

          <div data-sec="day" className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><H>Match day and rules</H></div>
            <Field label="Minutes per match (for scheduling)" name="match_minutes" type="number" min={10} max={180} defaultValue={t.match_minutes} />
            <Field label="Number of courts" name="court_count" type="number" min={1} max={40} defaultValue={t.court_count} />
            <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 sm:col-span-2">
              <dt className="text-muted-foreground">Scoring</dt><dd>{t.rules.bestOf === 1 ? "One game" : `Best of ${t.rules.bestOf}`} to {t.rules.points}</dd>
              <dt className="text-muted-foreground">At {t.rules.points - 1}-all</dt><dd>{t.rules.cap > t.rules.points ? `Win by 2, ${t.rules.cap} caps` : "The next point wins"}</dd>
            </dl>
            <p className="text-sm text-muted-foreground sm:col-span-2">Only the administrator can change the scoring. Each category sets its own format and minimum on its own page.</p>
          </div>

          <div data-sec="prv" className="grid gap-3">
            <H>Website and privacy</H>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="is_public" defaultChecked={t.is_public} className="size-5.5 accent-asa-navy" /> Show this tournament on the public website</label>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="require_id_photo" defaultChecked={t.require_id_photo} className="size-5.5 accent-asa-navy" /> Ask each player for an ID photo</label>
            <Field label="Delete ID photos after (days after the event)" name="photo_keep_days" type="number" min={1} max={30} defaultValue={t.photo_keep_days} className="max-w-xs" />
          </div>

          <div data-sec="det dat pay day prv" className="flex flex-wrap items-center gap-3.5 border-t pt-4.5">
            <Button type="submit" className="min-h-11 px-4.5">Save settings</Button>
            <span className="text-muted-foreground">Saves the details, dates, payment, match day and website sections together.</span>
          </div>
        </ActionForm>

        <div data-sec="pay" className="flex flex-col gap-3 border-t pt-5">
          <h3 id="fees" className="scroll-mt-4 text-lg font-bold">Fee amounts</h3>
          <p className="text-sm text-muted-foreground">What one player pays in total, in pesos, by how many entries they have. Used for the totals on Entries.</p>
          {!md.ready ? <p className="text-sm text-asa-warn">Run the match-day SQL (20261230110000_match_day.sql) to set these.</p> : (
            <ActionForm action={saveFees} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={t.id} />
              {[1, 2, 3].map((n) => <Field key={n} label={`${n} ${n === 1 ? "entry" : "entries"}, total (₱)`} name={`fee_${n}`} type="number" min={0} step={1} defaultValue={md.extras.fee_totals[n - 1] ?? ""} placeholder={["950", "1800", "2500"][n - 1]} className="w-40" />)}
              <Button type="submit" className="min-h-11 px-4.5">Save fees</Button>
            </ActionForm>
          )}
          {fee1 ? (
            <div className="rounded-lg bg-[#f3f5fa] p-4.5 text-asa-navy">
              <h4 className="font-bold">What a doubles pair will see</h4>
              <p className="mt-1.5 text-[22px] font-bold">Total: ₱{(fee1 * 2).toLocaleString("en-PH")}</p>
              <p className="mt-1">2 players × ₱{fee1.toLocaleString("en-PH")}, first entry each.</p>
            </div>
          ) : null}
        </div>

        {t.status !== "cancelled" && (
          <div data-sec="dan" className="flex flex-col gap-4">
            <H>Danger zone</H>
            <p>Cancelling stops registration and hides the draws. Entries and payments are kept. Players are not emailed automatically.</p>
            <ActionForm action={cancelTournament} className="grid gap-3">
              {ids}
              <Field label="Reason (kept in the history)" name="reason" required />
              <Field label={`Type the tournament's name to confirm: ${t.name}`} name="confirm" required autoComplete="off" />
              <div><Button type="submit" variant="destructive" className="min-h-12 px-4.5">Cancel this tournament</Button></div>
            </ActionForm>
          </div>
        )}
      </SectionTabs>
    </div>
  );
}

export default function SettingsPage(props: PageProps<"/staff/tournaments/[id]/settings">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Settings {...props} /></Suspense>;
}
