"use server";

import { refresh, updateTag } from "next/cache";
import { PUBLIC_TAG } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { asa, call, int, text, type ActionState } from "@/lib/asa";
import { sendEmail } from "@/lib/email";
import { dateRange, fromLocalInput, posterUrl } from "@/lib/format";
import { TOURNAMENT_COLUMNS } from "@/lib/public";
import { autoSchedule, personKey, slotAt, slotsOf, type Day, type PlanMatch } from "@/lib/schedule";
import { isJunior, matchDay } from "@/lib/staff-data";
import { splitCategory } from "@/lib/format";
import { adminClient } from "@/lib/supabase/admin";
import { drawBlock } from "@/lib/stage";
import { MATCH_COLUMNS, type Category, type Match, type Tournament } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";

// Every staff change. Each one calls a database function in supabase/migrations, which checks who is asking,
// the rules, and the version (so two people cannot overwrite each other). These actions only pass the form along.

/** After any change: this page re-renders, and the public cache is cleared so players and TVs see it at once. */
const changed = () => { refresh(); updateTag(PUBLIC_TAG); };

const done = (r: { error?: string }, ok: string): ActionState => {
  if (r.error) return { error: r.error };
  changed();
  return { ok };
};
const opt = (v: string) => (v === "" ? null : v);

/** "21-15, 18-21, 21-19" -> [[21,15],[18,21],[21,19]] */
function games(v: string): number[][] | null {
  if (!v.trim()) return [];
  const out = v.split(/[,;]/).map((g) => g.trim().split(/\s*[-:]\s*/).map(Number));
  return out.every((g) => g.length === 2 && g.every(Number.isInteger)) ? out : null;
}

// ---------------------------------------------------------------- tournaments
export async function createTournament(_p: ActionState, f: FormData): Promise<ActionState> {
  const r = await call<string>("create_tournament", { p: {
    name: text(f, "name"), venue: text(f, "venue"), starts_on: opt(text(f, "starts_on")), ends_on: opt(text(f, "ends_on")),
    reg_closes_at: fromLocalInput(text(f, "reg_closes_at")),
  } });
  if (r.error) return { error: r.error };
  // the start time and fee line are set right after (a new tournament is at version 0)
  const extra = { start_time: opt(text(f, "start_time")), fee_note: text(f, "fee_note") };
  if (extra.start_time || extra.fee_note) {
    const u = await call("update_tournament", { p_id: r.data, p_version: 0, p: extra });
    if (u.error) return { error: `The tournament was created, but: ${u.error}` };
  }
  redirect(`/staff/tournaments/${r.data}`);
}

const POSTER_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Saves a new poster in the public "posters" bucket (only for someone who runs this tournament). Returns its path. */
async function savePoster(id: string, file: File): Promise<{ path?: string; error?: string }> {
  const ext = POSTER_TYPES[file.type];
  if (!ext) return { error: "The poster must be a JPG, PNG or WebP picture." };
  if (file.size > 3.5 * 1024 * 1024) return { error: "The poster is too big. Use a picture under 3.5 MB." };
  const { data: mine } = await (await createClient()).schema("asa").rpc("can_manage", { t: id });
  if (!mine) return { error: "Only an organizer of this tournament can change its poster." };
  const path = `${id}/${Date.now()}.${ext}`;
  const { error } = await adminClient().storage.from("posters").upload(path, await file.arrayBuffer(), { contentType: file.type });
  return error ? { error: "The poster could not be saved. Please try again." } : { path };
}

/** A picture field of the details form: a new upload, "remove" ticked (null), or unchanged (undefined). */
async function picture(f: FormData, id: string, field: string): Promise<{ path?: string | null; error?: string }> {
  const file = f.get(field);
  if (file instanceof File && file.size > 0) return savePoster(id, file);
  return f.get(`remove_${field}`) === "on" ? { path: null } : {};
}

export async function updateTournament(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = text(f, "id");
  const poster = await picture(f, id, "poster"), qr = await picture(f, id, "payment_qr");
  if (poster.error || qr.error) return { error: poster.error ?? qr.error };
  return done(await call("update_tournament", {
    p_id: id, p_version: int(f, "version"),
    p: {
      name: text(f, "name"), description: text(f, "description"), venue: text(f, "venue"),
      starts_on: opt(text(f, "starts_on")), ends_on: opt(text(f, "ends_on")), start_time: opt(text(f, "start_time")),
      fee_note: text(f, "fee_note"), payment_info: text(f, "payment_info"),
      ...(poster.path !== undefined && { poster_path: poster.path }), ...(qr.path !== undefined && { payment_qr_path: qr.path }),
      petition_closes_at: fromLocalInput(text(f, "petition_closes_at")),
      reg_opens_at: fromLocalInput(text(f, "reg_opens_at")), reg_closes_at: fromLocalInput(text(f, "reg_closes_at")),
      match_minutes: int(f, "match_minutes") ?? 30, court_count: int(f, "court_count") ?? 10, is_public: f.get("is_public") === "on",
      require_id_photo: f.get("require_id_photo") === "on", photo_keep_days: int(f, "photo_keep_days") ?? 30,
    },
  }), "Saved.");
}

export async function setStatus(_p: ActionState, f: FormData): Promise<ActionState> {
  if (text(f, "status") === "cancelled") return { error: "Cancel a tournament in the danger zone of its settings." };
  return done(await call("set_tournament_status", { p_id: text(f, "id"), p_status: text(f, "status"), p_version: int(f, "version"), p_reason: text(f, "reason") }), "Status changed.");
}

// ---------------------------------------------------------------- categories
export async function saveCategory(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = opt(text(f, "id"));
  const p: Record<string, unknown> = { name: text(f, "name"), requirements: text(f, "requirements"), benchmark: text(f, "benchmark") };
  if (f.get("locked") !== "1") Object.assign(p, {
    discipline: text(f, "discipline"), gender: text(f, "gender"), level: text(f, "level"),
    min_age: int(f, "min_age"), max_age: int(f, "max_age"), capacity: int(f, "capacity") ?? 16, min_entries: int(f, "min_entries"),
    format: text(f, "format"), group_count: int(f, "group_count") ?? 2, advance: int(f, "advance") ?? 2,
  });
  return done(await call("save_category", { p_tournament: text(f, "tournament"), p_id: id, p, p_version: id ? int(f, "version") : null }),
    id ? "Category saved." : "Category added.");
}

// ---------------------------------------------------------------- registrations
export async function decide(_p: ActionState, f: FormData): Promise<ActionState> {
  const status = text(f, "status"), entry = text(f, "entry");
  const r = await call("decide_entry", { p_entry: entry, p_status: status, p_version: int(f, "version"), p_reason: text(f, "reason") });
  if (r.error) return { error: r.error };
  changed();
  if (status !== "approved" && status !== "rejected") return { ok: `Registration ${status}.` };
  // who to email and what to say come from the database, not the form, so the form can't send mail to anyone else
  const db = await asa();
  const { data: row } = await db.from("entries").select("category_id, category:categories(tournament:tournaments(name))").eq("id", entry).maybeSingle();
  const { data: list } = row ? await db.rpc("list_entries", { p_category: row.category_id }) : { data: null };
  const e = ((list ?? []) as { id: string; label: string; reason: string; players: { email: string | null }[] }[]).find((x) => x.id === entry);
  const email = e?.players[0]?.email ?? "";
  if (!e || !email) return { ok: `Registration ${status}. No email was sent: this registration has no email address.` };
  const tname = (row?.category as unknown as { tournament: { name: string } } | null)?.tournament.name ?? "Arimao Sports Academy";
  const sent = await sendEmail(email, `${tname}: registration ${status === "approved" ? "approved" : "not accepted"}`, await decisionEmail(entry, status, e.label, e.reason));
  return { ok: `Registration ${status}. ${sent ? `Email sent to ${email}.` : "No email was sent (email is not set up yet: RESEND_API_KEY and EMAIL_FROM)."}` };
}

/** The approval email (with how to pay, unless already paid) or the rejection email (with the reason). */
async function decisionEmail(entry: string, status: "approved" | "rejected", label: string, reason: string) {
  const { data } = await (await asa()).from("entries")
    .select("payment_status, payment_proof_path, category:categories(name, tournament:tournaments(name, slug, venue, starts_on, ends_on, fee_note, payment_info, payment_qr_path))").eq("id", entry).maybeSingle();
  const c = data?.category as unknown as { name: string; tournament: { name: string; slug: string; venue: string; starts_on: string | null; ends_on: string | null; fee_note: string; payment_info: string; payment_qr_path: string | null } } | undefined;
  const t = c?.tournament;
  const where = t ? `${t.name} (${dateRange(t.starts_on, t.ends_on)}${t.venue ? `, ${t.venue}` : ""})` : "the tournament";
  const page = t && process.env.NEXT_PUBLIC_SITE_URL ? `\n\nTournament page: ${process.env.NEXT_PUBLIC_SITE_URL}/tournaments/${t.slug}` : "";
  const sign = "\n\nArimao Sports Academy";
  if (status === "rejected") {
    return `Hello,\n\nWe are sorry: the registration of ${label} in ${c?.name ?? "this category"} at ${where} was not accepted.` +
      (reason ? `\nReason: ${reason}` : "") +
      `\n\nIf you think this is a mistake, or you would like to enter another category, message the Arimao Sports Academy Facebook page.${sign}`;
  }
  const pay = data?.payment_status === "paid" || data?.payment_status === "waived"
    ? "Your payment is confirmed. Thank you!"
    : data?.payment_proof_path ? "We received your proof of payment. We will confirm it once it is checked."
    : `Next step: payment\n${t?.fee_note ? `Registration fee: ${t.fee_note}.\n` : ""}${t?.payment_info ? `${t.payment_info}\n` : ""}${t?.payment_qr_path ? `Scan to pay (QR code): ${posterUrl(t.payment_qr_path)}\n` : ""}After paying, send a screenshot of the receipt to the Arimao Sports Academy Facebook page with the player names and category. Your place is confirmed once the payment is checked.`;
  return `Hello,\n\nGood news: ${label} is approved for ${c?.name ?? "the category"} at ${where}.\n\n${pay}${page}\n\nSee you on court!${sign}`;
}

export async function setSeed(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("set_seed", { p_entry: text(f, "entry"), p_seed: int(f, "seed"), p_version: int(f, "version") }), "Seed saved.");
}

export async function decidePetition(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("decide_petition", { p_petition: text(f, "petition"), p_status: text(f, "status"), p_note: text(f, "note") }), "Petition saved.");
}

/** Administrator only: removes a test registration completely, then its private files (asa.delete_entry checks who asks). */
export async function deleteEntry(_p: ActionState, f: FormData): Promise<ActionState> {
  const r = await call<string[]>("delete_entry", { p_entry: text(f, "entry") });
  if (r.error) return { error: r.error };
  if (r.data?.length) await adminClient().storage.from("id-photos").remove(r.data);
  changed();
  return { ok: "Deleted." };
}

export async function setPayment(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("set_payment", { p_entry: text(f, "entry"), p_status: text(f, "payment") }), "Payment saved.");
}

export async function checkIn(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("check_in", { p_entry: text(f, "entry"), p_arrived: text(f, "arrived") === "1" }), "Updated.");
}

/** A registration typed in by staff (walk-ins, Facebook sign-ups): the same details as the public form, plus what was paid. */
export async function addEntry(_p: ActionState, f: FormData): Promise<ActionState> {
  if (f.has("asks_consent") && (f.get("consent") !== "on" || f.get("media") !== "on")) return { error: "Tick both consent boxes: the player or guardian must agree first." };
  const player = (n: number) => (text(f, `p${n}_name`) ? {
    full_name: text(f, `p${n}_name`), birth_date: opt(text(f, `p${n}_birth`)), gender: opt(text(f, `p${n}_gender`)),
    club: text(f, `p${n}_club`), address: text(f, `p${n}_address`), phone: text(f, `p${n}_phone`), email: text(f, `p${n}_email`),
  } : null);
  const how = text(f, "pay_how"), amount = int(f, "amount") ?? 0;
  const note = [how === "cash" ? "Paid in cash" : how === "online" ? "Paid by QR or bank" : "", text(f, "note")].filter(Boolean).join(". ");
  const r = await call<{ entry_id: string; entry_status: string }[]>("add_entry", {
    p_category: text(f, "category"), p_player1: player(1), p_player2: player(2), p_entry: note ? { payment_note: note } : null,
  });
  if (r.error) return { error: r.error };
  const entry = r.data?.[0];
  if (entry && (how || amount)) {
    const p = await call("record_payment", { p_entry: entry.entry_id, p_status: how ? "paid" : "unpaid", p_amount: amount });
    if (p.error) { changed(); return { error: `The registration was added, but the payment was not saved: ${p.error}` }; }
  }
  changed();
  return { ok: entry?.entry_status === "waitlisted" ? "Added to the waiting list (the category is full)." : "Registration added." };
}

// ---------------------------------------------------------------- draws
/** The draw lock (src/lib/stage.ts) for one category, read fresh. The database checks the same (asa._draw_lock). */
async function drawLockFor(categoryId: string): Promise<string | null> {
  const db = await asa();
  const { data: c } = await db.from("categories").select("*").eq("id", categoryId).maybeSingle();
  if (!c) return "That category was not found.";
  const { data: t } = await db.from("tournaments").select("status, reg_closes_at, petition_closes_at").eq("id", (c as Category).tournament_id).maybeSingle();
  const { data: ents } = await db.from("entries").select("status").eq("category_id", categoryId);
  const n = (s: string) => (ents ?? []).filter((e) => e.status === s).length;
  return t ? drawBlock(t as Tournament, c as Category, { approved: n("approved"), pending: n("pending"), waitlisted: n("waitlisted") }) : "That tournament was not found.";
}

export async function drawStep(_p: ActionState, f: FormData): Promise<ActionState> {
  const fn = { generate: "generate_draw", clear: "clear_draft_draw", publish: "publish_draw", advance: "advance_to_knockout" }[text(f, "op")];
  if (!fn) return { error: "Unknown step." };
  if (text(f, "op") === "generate") {
    const block = await drawLockFor(text(f, "category"));
    if (block) return { error: block };
  }
  return done(await call(fn, { p_category: text(f, "category") }), { generate: "Draft draw made. Check it, then publish.", clear: "Draft cleared.", publish: "Draw published.", advance: "Knockout made." }[text(f, "op")]!);
}

export async function swap(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("swap_entries", { p_category: text(f, "category"), p_a: text(f, "a"), p_b: text(f, "b") }), "Swapped.");
}

// ---------------------------------------------------------------- match day
// ---------------------------------------------------------------- the schedule
/** The playing days and hours, minutes per match and number of courts (Match Control, Schedule). */
export async function saveScheduleSetup(_p: ActionState, f: FormData): Promise<ActionState> {
  const days: Day[] = [];
  for (let i = 0; f.has(`day_${i}_date`); i++) {
    const date = text(f, `day_${i}_date`), start = text(f, `day_${i}_start`), end = text(f, `day_${i}_end`);
    if (f.get(`day_${i}_on`) !== "on" || !date) continue;
    // "00:00" as the end means midnight (play until the end of the day)
    if (!/^\d\d:\d\d$/.test(start) || !/^\d\d:\d\d$/.test(end) || (end <= start && end !== "00:00")) return { error: `Check the hours of ${date}: the end must be after the start (00:00 means midnight).` };
    days.push({ date, start, end });
  }
  if (!days.length) return { error: "Choose at least one playing day." };
  return done(await call("update_tournament", {
    p_id: text(f, "id"), p_version: int(f, "version"),
    p: { schedule_days: days, match_minutes: int(f, "match_minutes") ?? 30, court_count: int(f, "court_count") ?? 10 },
  }), "Playing days saved.");
}

/** Fills matches into court and time slots (src/lib/schedule.ts). mode "fill": only matches without a time; "replan": every match not started. */
export async function runAutoSchedule(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = text(f, "id"), replan = text(f, "mode") === "replan";
  const db = await asa();
  const { data: tr } = await db.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle();
  if (!tr) return { error: "That tournament was not found." };
  const t = tr as Tournament;
  if (!t.schedule_days.length) return { error: "Save the playing days first." };
  const { data: cats } = await db.from("categories").select("id, name, draw_status, max_age").eq("tournament_id", id);
  const categories = (cats ?? []) as { id: string; name: string; draw_status: string; max_age: number | null }[];
  const { data: ms } = await db.from("matches").select(MATCH_COLUMNS).in("category_id", categories.map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null);
  const matches = ((ms ?? []) as Match[]).filter((m) => m.kind === "extra" || categories.find((c) => c.id === m.category_id)?.draw_status === "published");
  // who plays in each entry, by name and birth date, so a player in two or three categories is one person
  const md = await matchDay(id);
  const people = new Map<string, string[]>([...md.byEntry].map(([e, ps]) => [e, ps.map((p) => p.person_key)]));
  if (!md.ready) for (const c of categories) {                         // before the match-day SQL: one call per category
    const { data: rows } = await db.rpc("list_entries", { p_category: c.id });
    for (const e of (rows ?? []) as { id: string; players: { full_name: string; birth_date: string | null }[] }[]) people.set(e.id, e.players.map((p) => personKey(p.full_name, p.birth_date)));
  }
  const rule = (catId: string) => {
    const c = categories.find((x) => x.id === catId);
    const junior = !!c && isJunior(c);
    return { rest: junior ? md.extras.junior_rest_slots : md.extras.rest_slots, latest: junior && c ? md.extras.latest_start[splitCategory(c.name).group] || undefined : undefined };
  };
  const slots = slotsOf(t.schedule_days, t.match_minutes);
  const courts = Array.from({ length: t.court_count }, (_, i) => String(i + 1));
  // matches on court now hold their court and players (kept as fixed below); played ones hold nothing
  const open = matches.filter((m) => m.status === "pending" || m.status === "ready" || (m.status === "in_progress" && m.scheduled_at && m.court));
  const openIds = new Set(open.map((m) => m.id));
  const plan: PlanMatch[] = open.map((m) => {
    const keep = (!replan || m.status === "in_progress") && m.scheduled_at && m.court ? slotAt(slots, m.scheduled_at) : -1;
    return {
      id: m.id, category: categories.find((c) => c.id === m.category_id)?.name ?? "", round: m.round, position: m.position,
      people: [m.entry1_id, m.entry2_id].flatMap((e) => (e ? people.get(e) ?? [] : [])),
      feeders: matches.filter((x) => x.next_match_id === m.id && openIds.has(x.id)).map((x) => x.id),   // played matches no longer hold anything up
      ...rule(m.category_id),
      ...(keep >= 0 ? { fixed: { slot: keep, court: m.court! } } : {}),
    };
  });
  if (!plan.some((m) => !m.fixed)) return { ok: "Every match already has a court and a time." };
  const { plan: rows, unplaced } = autoSchedule(plan, slots, courts, new Date().toISOString());
  const r = await call<number>("apply_schedule", { p_tournament: id, p_rows: rows });
  if (r.error) return { error: r.error };
  changed();
  return unplaced.length
    ? { error: `Scheduled ${rows.length} matches, but ${unplaced.length} did not fit (rest, latest start times, or not enough slots). Add playing hours or courts, or shorten the rest, then run it again.` }
    : { ok: `Scheduled ${rows.length} matches. Check them below, move any by hand, then publish the schedule.` };
}

/** Makes a DRAFT draw for every category that passes the draw lock. Only staff see drafts: check them, then publish. */
export async function drawAll(_p: ActionState, f: FormData): Promise<ActionState> {
  const id = text(f, "id");
  const db = await asa();
  const { data: tr } = await db.from("tournaments").select("status, reg_closes_at, petition_closes_at").eq("id", id).maybeSingle();
  if (!tr) return { error: "That tournament was not found." };
  const { data: cats } = await db.from("categories").select("*").eq("tournament_id", id).eq("draw_status", "none").order("sort");
  const { data: ents } = await db.from("entries").select("category_id, status").in("category_id", (cats ?? []).map((c) => c.id).concat("00000000-0000-0000-0000-000000000000"));
  let made = 0;
  const skipped: string[] = [];
  for (const c of (cats ?? []) as Category[]) {
    const n = (s: string) => (ents ?? []).filter((e) => e.category_id === c.id && e.status === s).length;
    if (n("approved") === 0) continue;                                                  // nobody to draw
    const block = drawBlock(tr as Tournament, c, { approved: n("approved"), pending: n("pending"), waitlisted: n("waitlisted") });
    if (block) { skipped.push(`${c.name}: ${block}`); continue; }
    const g = await call("generate_draw", { p_category: c.id });
    if (g.error) skipped.push(`${c.name}: ${g.error}`);
    else made++;
  }
  changed();
  if (skipped.length) return { error: `Made ${made} draft draws. Not made: ${skipped.join(" ")}` };
  return { ok: made ? `Made ${made} draft draws. Only staff see them: check each one, then publish.` : "Every category with players already has a draw." };
}

/** Publishes every draft draw of the tournament (after staff checked them). */
export async function publishAll(_p: ActionState, f: FormData): Promise<ActionState> {
  const db = await asa();
  const { data: cats } = await db.from("categories").select("id, name").eq("tournament_id", text(f, "id")).eq("draw_status", "draft");
  const failed: string[] = [];
  for (const c of cats ?? []) {
    const r = await call("publish_draw", { p_category: c.id });
    if (r.error) failed.push(`${c.name}: ${r.error}`);
  }
  changed();
  return failed.length ? { error: `Not published: ${failed.join(" ")}` } : { ok: `Published ${(cats ?? []).length} draws. Players can see them now.` };
}

export async function publishSchedule(_p: ActionState, f: FormData): Promise<ActionState> {
  const on = text(f, "public") === "1";
  return done(await call("update_tournament", { p_id: text(f, "id"), p_version: int(f, "version"), p: { schedule_public: on } }),
    on ? "The schedule is now public." : "The schedule is hidden from players.");
}

/** Match Control row: court, start time and umpire in one save (only what changed is sent, each with the match version). */
export async function planMatch(_p: ActionState, f: FormData): Promise<ActionState> {
  const match = text(f, "match");
  let version = int(f, "version");
  const court = opt(text(f, "court")), at = fromLocalInput(text(f, "at")), umpire = opt(text(f, "umpire"));
  if (court !== opt(text(f, "was_court")) || at !== fromLocalInput(text(f, "was_at"))) {
    const r = await call<number>("schedule_match", { p_match: match, p_court: court, p_at: at, p_version: version });
    if (r.error) return { error: r.error };
    version = r.data ?? version;
  }
  if (umpire !== opt(text(f, "was_umpire"))) {
    const r = await call("assign_umpire", { p_match: match, p_user: umpire, p_version: version });
    if (r.error) return { error: r.error };
  }
  changed();
  return { ok: "Saved." };
}


export async function enterResult(_p: ActionState, f: FormData): Promise<ActionState> {
  const g = games(text(f, "games"));
  if (!g) return { error: "Write the games like 21-15, 18-21, 21-19." };
  return done(await call("save_score", { p_match: text(f, "match"), p_games: g, p_version: int(f, "version"), p_finish: true }), "Result saved.");
}

export async function correct(_p: ActionState, f: FormData): Promise<ActionState> {
  const g = games(text(f, "games"));
  if (!g) return { error: "Write the games like 21-15, 18-21, 21-19." };
  return done(await call("correct_result", { p_match: text(f, "match"), p_games: g, p_reason: text(f, "reason"), p_version: int(f, "version"), p_cascade: f.get("cascade") === "on" }), "Corrected.");
}

export async function outcome(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("record_outcome", {
    p_match: text(f, "match"), p_outcome: text(f, "outcome"), p_winner: int(f, "winner"), p_reason: text(f, "reason"),
    p_version: int(f, "version"), p_cascade: f.get("cascade") === "on",
  }), "Result recorded.");
}

export async function extraMatch(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("create_extra_match", { p_category: text(f, "category"), p_entry1: text(f, "a"), p_entry2: text(f, "b") }), "Extra match added.");
}

export async function archiveExtra(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("archive_extra_match", { p_match: text(f, "match"), p_reason: text(f, "reason"), p_version: int(f, "version") }), "Removed.");
}

// ---------------------------------------------------------------- redesign: entries, courts, petitions, settings
/** Ask the player to fix something (a missing photo, the wrong level…) instead of rejecting. The entry stays pending. */
export async function askFix(_p: ActionState, f: FormData): Promise<ActionState> {
  const entry = text(f, "entry"), message = text(f, "message");
  if (message.length < 5) return { error: "Write what the player needs to fix." };
  const db = await asa();
  const { data: row } = await db.from("entries").select("category_id, category:categories(name, tournament:tournaments(name))").eq("id", entry).maybeSingle();
  const { data: list } = row ? await db.rpc("list_entries", { p_category: row.category_id }) : { data: null };   // also checks the asker runs it
  const e = ((list ?? []) as { id: string; label: string; players: { email: string | null }[] }[]).find((x) => x.id === entry);
  const email = e?.players[0]?.email ?? "";
  if (!e) return { error: "Only organizers of this tournament can do this." };
  if (!email) return { error: "This registration has no email address. Contact the player another way." };
  const c = row?.category as unknown as { name: string; tournament: { name: string } } | null;
  const sent = await sendEmail(email, `${c?.tournament.name ?? "Arimao Sports Academy"}: please fix your registration`,
    `Hello,\n\nWe are checking the registration of ${e.label} in ${c?.name ?? "the category"}. Before we can approve it, please fix this:\n\n${message}\n\nReply to the Arimao Sports Academy Facebook page when it is done. Your registration stays open while you fix it.\n\nArimao Sports Academy`);
  return sent ? { ok: `Asked ${email} for a fix. The entry stays to decide.` } : { error: "Email is not set up yet (RESEND_API_KEY and EMAIL_FROM), so nothing was sent." };
}

/** Opens a registration's private details: recorded in the history first (asa.log_private_view), then shown. */
export async function showPrivate(f: FormData) {
  const entry = text(f, "entry"), back = text(f, "back");
  await call("log_private_view", { p_entry: entry });          // until that migration runs, the details still open
  redirect(`${back}${back.includes("?") ? "&" : "?"}show=${entry}`);
}

/** Administrator: removes a TEST registration. Only after it was withdrawn or rejected (the database checks again). */
export async function deleteTestEntry(_p: ActionState, f: FormData): Promise<ActionState> {
  const { data: e } = await (await asa()).from("entries").select("status").eq("id", text(f, "entry")).maybeSingle();
  if (e && e.status !== "withdrawn" && e.status !== "rejected") return { error: "Withdraw or reject this registration first. Deleting is only for test entries." };
  return deleteEntry(_p, f);
}

export type CourtState = ActionState & { undo?: { match: string; version: number; court: string; at: string } };

/** Match Control: put a match on a court now (court + start time = now). Returns what is needed to undo it. */
export async function callToCourt(_p: CourtState, f: FormData): Promise<CourtState> {
  const match = text(f, "match"), court = text(f, "court");
  if (!match) return { error: "Choose a match first, then a free court." };
  const r = await call<number>("schedule_match", { p_match: match, p_court: court, p_at: new Date().toISOString(), p_version: int(f, "version") });
  if (r.error) return { error: r.error };
  changed();
  return { ok: `${text(f, "label")} called to Court ${court}.`, undo: { match, version: r.data ?? 0, court: text(f, "was_court"), at: text(f, "was_at") } };
}

/** Undo of callToCourt: the court and time the match had before. */
export async function undoCourt(_p: CourtState, f: FormData): Promise<CourtState> {
  const r = await call<number>("schedule_match", { p_match: text(f, "match"), p_court: opt(text(f, "court")), p_at: opt(text(f, "at")), p_version: int(f, "version") });
  if (r.error) return { error: r.error };
  changed();
  return { ok: "Court change undone." };
}

/** One umpire per court: every match on that court that has not started gets that umpire (only those without one, unless "replace"). */
export async function umpiresByCourt(_p: ActionState, f: FormData): Promise<ActionState> {
  const db = await asa();
  const { data: cats } = await db.from("categories").select("id").eq("tournament_id", text(f, "id"));
  const { data: ms } = await db.from("matches").select("id, court, umpire_id, version, status")
    .in("category_id", (cats ?? []).map((c) => c.id).concat("00000000-0000-0000-0000-000000000000")).is("archived_at", null).in("status", ["pending", "ready"]);
  const replace = f.get("replace") === "on";
  let n = 0;
  const failed: string[] = [];
  for (const m of ms ?? []) {
    const who = m.court ? text(f, `court_${m.court}`) : "";
    if (!who || (m.umpire_id && !replace) || m.umpire_id === who) continue;
    const r = await call("assign_umpire", { p_match: m.id, p_user: who, p_version: m.version });
    if (r.error) failed.push(r.error); else n++;
  }
  changed();
  if (failed.length) return { error: `Assigned ${n} matches. ${failed.length} could not be changed: ${failed[0]}` };
  return { ok: n ? `Assigned umpires to ${n} matches.` : "No matches needed an umpire on those courts." };
}

/** Schedule page: rest between a player's matches (everyone, and juniors) and the latest start per age group. */
export async function saveMatchRules(_p: ActionState, f: FormData): Promise<ActionState> {
  const latest: Record<string, string> = {};
  for (const [k, v] of f) if (k.startsWith("latest_") && typeof v === "string" && /^\d\d:\d\d$/.test(v)) latest[k.slice(7)] = v;
  return done(await call("set_tournament_extras", { p_id: text(f, "id"), p: { rest_slots: int(f, "rest_slots") ?? 1, junior_rest_slots: int(f, "junior_rest_slots") ?? 1, latest_start: latest } }),
    "Saved. Run the schedule again to use the new rules.");
}

/** Settings: what one player pays in total for 1, 2 and 3 entries (pesos). */
export async function saveFees(_p: ActionState, f: FormData): Promise<ActionState> {
  const totals = [1, 2, 3].map((k) => int(f, `fee_${k}`)).filter((x): x is number => x != null && x > 0);
  if (totals.some((x, i) => i > 0 && x < totals[i - 1])) return { error: "Each total must be at least the one before (2 entries cost at least as much as 1)." };
  return done(await call("set_tournament_extras", { p_id: text(f, "id"), p: { fee_totals: totals } }), "Fees saved.");
}

/** Entries: payment status and the amount received, in pesos. */
export async function recordPayment(_p: ActionState, f: FormData): Promise<ActionState> {
  const amount = int(f, "amount");
  const r = await call("record_payment", { p_entry: text(f, "entry"), p_status: text(f, "payment"), p_amount: amount ?? 0 });
  if (r.error && /record_payment/.test(r.error)) return setPayment(_p, f);        // before the match-day SQL: status only
  return done(r, "Payment saved.");
}

/** Check-in per player: marks the person, and every entry of theirs whose players have all arrived. */
export async function checkInPerson(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("check_in_person", { p_tournament: text(f, "id"), p_key: text(f, "person"), p_arrived: text(f, "arrived") === "1" }), "Updated.");
}

/** Petitions: a decided petition is locked; reopening needs a reason (kept in the history). */
export async function reopenPetition(_p: ActionState, f: FormData): Promise<ActionState> {
  const why = text(f, "reason");
  if (why.length < 5) return { error: "Give the reason for reopening." };
  return done(await call("decide_petition", { p_petition: text(f, "petition"), p_status: "open", p_note: `Reopened: ${why}` }), "Petition reopened.");
}

/** Danger zone: cancelling needs the tournament's name typed exactly, and a reason. */
export async function cancelTournament(_p: ActionState, f: FormData): Promise<ActionState> {
  const { data: t } = await (await asa()).from("tournaments").select("name").eq("id", text(f, "id")).maybeSingle();
  if (!t || text(f, "confirm") !== t.name) return { error: "Type the tournament's name exactly to cancel it." };
  if (!text(f, "reason")) return { error: "Give the reason for cancelling." };
  return done(await call("set_tournament_status", { p_id: text(f, "id"), p_status: "cancelled", p_version: int(f, "version"), p_reason: text(f, "reason") }), "Tournament cancelled.");
}

// ---------------------------------------------------------------- staff accounts (schema public, from the staff step)
export async function decideStaff(_p: ActionState, f: FormData): Promise<ActionState> {
  const { error } = await (await createClient()).rpc("decide_staff", { p_user: text(f, "user"), p_status: text(f, "status"), p_role: text(f, "role") });
  return done({ error: error?.message }, "Saved.");
}

// ---------------------------------------------------------------- Open Play
export async function opCreate(_p: ActionState, f: FormData): Promise<ActionState> {
  const r = await call<string>("op_create_session", { p_name: text(f, "name"), p_courts: int(f, "courts") ?? 4, p_per_court: int(f, "per_court") ?? 4 });
  if (r.error) return { error: r.error };
  redirect(`/staff/open-play/${r.data}`);
}
export async function opAdd(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("op_add_player", { p_session: text(f, "session"), p_name: text(f, "name") }), `${text(f, "name")} joined.`);
}
export async function opSet(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("op_set_player", { p_player: text(f, "player"), p_status: text(f, "status") }), "Updated.");
}
export async function opStart(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("op_start_game", { p_session: text(f, "session"), p_court: int(f, "court") }), "Game started.");
}
export async function opFinish(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("op_finish_game", { p_game: text(f, "game") }), "Game finished.");
}
export async function opClose(_p: ActionState, f: FormData): Promise<ActionState> {
  return done(await call("op_close_session", { p_session: text(f, "session") }), "Session closed.");
}
