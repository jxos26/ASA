"use server";

import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { PUBLIC_TAG } from "@/lib/public-cache";
import { z } from "zod";
import type { ActionState } from "@/lib/asa";
import { sendEmail } from "@/lib/email";
import { readIdPhoto } from "@/lib/id-check";
import { adminClient } from "@/lib/supabase/admin";
import { isHuman } from "@/lib/turnstile";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type PhotoType = (typeof PHOTO_TYPES)[number];
const PROOF_TYPES = [...PHOTO_TYPES, "application/pdf"];
const Player = z.object({
  full_name: z.string().trim().min(2, "Enter the full name.").max(80),
  birth_date: z.iso.date("Enter the date of birth."),
  gender: z.enum(["male", "female"], "Choose male or female."),
  address: z.string().trim().min(3, "Enter the address (town or city at least).").max(300),
  facebook: z.string().trim().min(3, "Enter the Facebook account (name or link).").max(200),
  phone: z.string().trim().min(7, "Enter a contact number.").max(40),
  club: z.string().trim().min(2, "Enter the club or organization (write None if none).").max(120),
});
const Form = z.object({
  category: z.uuid("Choose a category."),
  email: z.email("Enter an email address so we can confirm your registration."),
  reference_names: z.string().trim().min(3, "Add reference names for validation (people or coaches who know the players).").max(500),
  payment_note: z.string().trim().max(300),
  consent: z.literal("on", "Please agree to how we use your details."),
  media: z.literal("on", "Please agree to the photo and video consent (tournament guidelines, section XIV)."),
});

export type RegisterState = ActionState & { done?: boolean };

/**
 * Public registration. Runs on the server: checks the anti-bot token, stores the photos and proof of payment privately
 * (the ID photo is also read for the organizer), then registers through asa.register_entry, which checks eligibility,
 * capacity and the registration window again.
 */
export async function register(prev: RegisterState, form: FormData): Promise<RegisterState> {
  try {
    return await attempt(prev, form);
  } catch (e) {
    // never a blank error page for a player: log the cause for the organizers (Vercel -> Logs) and say what to do
    console.error("Registration failed", e);
    return { error: "Something went wrong on our side and nothing was saved. Please try again in a minute, or message the ASA Facebook page." };
  }
}

async function attempt(_prev: RegisterState, form: FormData): Promise<RegisterState> {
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
    const p = Player.safeParse(Object.fromEntries(["name", "birth", "gender", "address", "facebook", "phone", "club"].map((k) =>
      [{ name: "full_name", birth: "birth_date" }[k] ?? k, form.get(`p${i}_${k}`)])));
    if (!p.success) return { error: `${count === 1 ? "Player" : `Player ${i}`}: ${p.error.issues[0].message}` };
    players.push(p.data);
  }

  // files are private and deleted a few days after the event (the daily clean-up)
  const last = t.ends_on ?? t.starts_on ?? new Date().toISOString().slice(0, 10);
  const deleteAfter = new Date(Date.parse(last + "T00:00:00Z") + t.photo_keep_days * 86400000).toISOString().slice(0, 10);
  const uploaded: string[] = [];
  const save = async (file: File) => {
    const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
    const path = `${t.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from("id-photos").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type });
    if (error) throw new Error("A file could not be saved. Please try again.");
    uploaded.push(path);
    return path;
  };
  const picked = (name: string) => { const v = form.get(name); return v instanceof File && v.size > 0 ? v : null; };

  const extra: Record<string, unknown>[] = [{}, {}];
  let proofPath: string | null = null;
  try {
    if (t.require_id_photo) {
      for (let i = 0; i < count; i++) {
        const who = players[i].full_name;
        const id = picked(`p${i + 1}_photo`), face = picked(`p${i + 1}_face`);
        if (!face) return fail(uploaded, `Add a photo of ${who}.`);
        if (!id) return fail(uploaded, `Add a photo of ${who}'s birth certificate or ID.`);
        for (const file of [face, id]) {
          if (!PHOTO_TYPES.includes(file.type as PhotoType) || file.size > 3_000_000) return fail(uploaded, "Photos must be JPG, PNG or WebP pictures under 3 MB.");
        }
        const bytes = Buffer.from(await id.arrayBuffer());
        extra[i] = { photo_path: await save(face), id_photo_path: await save(id), photo_delete_after: deleteAfter,
          id_check: await readIdPhoto(bytes, id.type as PhotoType, players[i].birth_date) };
      }
    }
    const proof = picked("proof");
    if (proof) {
      if (!PROOF_TYPES.includes(proof.type) || proof.size > 3_000_000) return fail(uploaded, "The proof of payment must be a picture or a PDF under 3 MB.");
      proofPath = await save(proof);
      extra[0] = { photo_delete_after: deleteAfter, ...extra[0] };
    }
  } catch (e) {
    return fail(uploaded, (e as Error).message);
  }

  const { data, error } = await db.schema("asa").rpc("register_entry", {
    p_category: f.data.category,
    p_player1: { ...players[0], email: f.data.email, ...extra[0] },
    p_player2: count === 2 ? { ...players[1], ...extra[1] } : null,
    p_entry: { reference_names: f.data.reference_names, payment_note: f.data.payment_note, payment_proof_path: proofPath },
  });
  if (error) return fail(uploaded, error.message);

  const status = (data as { entry_status: string }[])[0]?.entry_status;
  const names = players.map((p) => p.full_name).join(" / ");
  const msg = status === "waitlisted"
    ? `The category is full, so ${names} is on the waiting list. We will email you if a place opens.`
    : `${names} is registered and waiting for the organizer's approval${proofPath ? "" : ". Remember to send your proof of payment"}. We will email you when it is decided.`;
  revalidateTag(PUBLIC_TAG, { expire: 0 });          // the public list of registered names shows the new entry at once
  await sendEmail(f.data.email, `${t.name}: registration received`, `Hello,\n\n${msg}\n\nArimao Sports Academy`);
  return { ok: msg, done: true };
}

/** Removes files saved for a registration that did not go through, and returns the error to show. */
async function fail(paths: string[], error: string): Promise<RegisterState> {
  if (paths.length) await adminClient().storage.from("id-photos").remove(paths);
  return { error };
}
