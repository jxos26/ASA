"use server";

import { headers } from "next/headers";
import { z } from "zod";
import type { ActionState } from "@/lib/asa";
import { sendEmail } from "@/lib/email";
import { readIdPhoto } from "@/lib/id-check";
import { adminClient } from "@/lib/supabase/admin";
import { isHuman } from "@/lib/turnstile";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const Player = z.object({
  full_name: z.string().trim().min(2, "Enter each player's full name.").max(80),
  birth_date: z.iso.date("Enter each player's date of birth."),
  gender: z.enum(["male", "female"], "Choose male or female for each player."),
});
const Form = z.object({
  category: z.uuid("Choose a category."),
  email: z.email("Enter an email address so we can confirm your registration."),
  phone: z.string().trim().max(40),
  club: z.string().trim().max(120),
  consent: z.literal("on", "Please agree to how we use your details."),
});

export type RegisterState = ActionState & { done?: boolean };

/**
 * Public registration. Runs on the server: checks the anti-bot token, stores ID photos privately and reads them,
 * then registers through asa.register_entry (which checks eligibility, capacity and the registration window again).
 */
export async function register(_prev: RegisterState, form: FormData): Promise<RegisterState> {
  const f = Form.safeParse(Object.fromEntries(form));
  if (!f.success) return { error: f.error.issues[0].message };
  const h = await headers();
  if (!(await isHuman(String(form.get("cf-turnstile-response") ?? ""), h.get("x-forwarded-for")?.split(",")[0] ?? null))) {
    return { error: "We could not confirm you are not a robot. Wait for the check box to finish, then try again." };
  }

  const db = adminClient();
  const { data: cat } = await db.schema("asa").from("categories")
    .select("id, discipline, tournament:tournaments(id, name, starts_on, ends_on, require_id_photo, photo_keep_days)").eq("id", f.data.category).maybeSingle();
  if (!cat) return { error: "That category was not found." };
  const t = cat.tournament as unknown as { id: string; name: string; starts_on: string | null; ends_on: string | null; require_id_photo: boolean; photo_keep_days: number };

  const count = cat.discipline === "doubles" ? 2 : 1;
  const players = [];
  for (let i = 1; i <= count; i++) {
    const p = Player.safeParse({ full_name: form.get(`p${i}_name`), birth_date: form.get(`p${i}_birth`), gender: form.get(`p${i}_gender`) });
    if (!p.success) return { error: `${i === 1 ? "Player" : "Partner"}: ${p.error.issues[0].message}` };
    players.push(p.data);
  }

  // ID photos: stored privately, read by Claude for the organizer, deleted after the event
  const uploaded: string[] = [];
  const extra: Record<string, unknown>[] = [{}, {}];
  if (t.require_id_photo) {
    const last = t.ends_on ?? t.starts_on ?? new Date().toISOString().slice(0, 10);
    const deleteAfter = new Date(Date.parse(last + "T00:00:00Z") + t.photo_keep_days * 86400000).toISOString().slice(0, 10);
    for (let i = 0; i < count; i++) {
      const file = form.get(`p${i + 1}_photo`);
      if (!(file instanceof File) || file.size === 0) return { error: `Add a photo of ${players[i].full_name}'s ID.` };
      if (!PHOTO_TYPES.includes(file.type as (typeof PHOTO_TYPES)[number]) || file.size > 3_000_000) return { error: "ID photos must be JPG, PNG or WebP pictures under 3 MB." };
      const bytes = Buffer.from(await file.arrayBuffer());
      const path = `${t.id}/${crypto.randomUUID()}.${file.type.split("/")[1]}`;
      const { error } = await db.storage.from("id-photos").upload(path, bytes, { contentType: file.type });
      if (error) { await cleanup(uploaded); return { error: "The photo could not be saved. Please try again." }; }
      uploaded.push(path);
      extra[i] = { id_photo_path: path, photo_delete_after: deleteAfter,
        id_check: await readIdPhoto(bytes, file.type as (typeof PHOTO_TYPES)[number], players[i].birth_date) };
    }
  }

  const contact = { email: f.data.email, phone: f.data.phone, club: f.data.club };
  const { data, error } = await db.schema("asa").rpc("register_entry", {
    p_category: f.data.category,
    p_player1: { ...players[0], ...contact, ...extra[0] },
    p_player2: count === 2 ? { ...players[1], club: f.data.club, ...extra[1] } : null,
  });
  if (error) { await cleanup(uploaded); return { error: error.message }; }

  const status = (data as { entry_status: string }[])[0]?.entry_status;
  const names = players.map((p) => p.full_name).join(" / ");
  const msg = status === "waitlisted"
    ? `The category is full, so ${names} is on the waiting list. We will email you if a place opens.`
    : `${names} is registered and waiting for the organizer's approval. We will email you when it is decided.`;
  await sendEmail(f.data.email, `${t.name}: registration received`, `Hello,\n\n${msg}\n\nArimao Sports Academy`);
  return { ok: msg, done: true };
}

async function cleanup(paths: string[]) {
  if (paths.length) await adminClient().storage.from("id-photos").remove(paths);
}
