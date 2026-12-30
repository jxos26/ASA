"use server";

import { headers } from "next/headers";
import { z } from "zod";
import type { ActionState } from "@/lib/asa";
import { adminClient } from "@/lib/supabase/admin";
import { isHuman } from "@/lib/turnstile";

const Petition = z.object({
  entry: z.uuid("Choose the registration you are petitioning."),
  name: z.string().trim().min(2, "Enter your full name.").max(80),
  contact: z.string().trim().min(3, "Enter a contact number or Facebook account, so the organizers can reach you.").max(200),
  reason: z.string().trim().min(10, "Explain why you believe this player is above the level (at least a sentence).").max(2000),
});

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type PetitionState = ActionState & { done?: boolean };

/** A player files a petition: anti-bot check, then asa.file_petition (which checks the deadline again). */
export async function filePetition(_prev: PetitionState, form: FormData): Promise<PetitionState> {
  try {
    const f = Petition.safeParse(Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
    if (!f.success) return { error: f.error.issues[0].message };
    const h = await headers();
    if (!(await isHuman(String(form.get("cf-turnstile-response") ?? ""), h.get("x-forwarded-for")?.split(",")[0] ?? null))) {
      return { error: "We could not confirm you are not a robot. Wait for the check box to finish, then try again." };
    }
    const db = adminClient();
    const { data: cat } = await db.schema("asa").from("entries").select("categories(min_age, max_age)").eq("id", f.data.entry).maybeSingle();
    const c = (cat as { categories: { min_age: number | null; max_age: number | null } | null } | null)?.categories;
    if (c && (c.min_age != null || c.max_age != null)) return { error: "Age groups have no petitions: the organizers check every player's birth certificate." };
    const photo = form.get("photo");
    let photoPath: string | null = null;
    if (photo instanceof File && photo.size > 0) {
      if (!PHOTO_TYPES.includes(photo.type) || photo.size > 3_000_000) return { error: "The picture must be a JPG, PNG or WebP under 3 MB." };
      photoPath = `petitions/${crypto.randomUUID()}.${photo.type.split("/")[1]}`;
      const { error: up } = await db.storage.from("id-photos").upload(photoPath, Buffer.from(await photo.arrayBuffer()), { contentType: photo.type });
      if (up) return { error: "The picture could not be saved. Please try again, or send the petition without it." };
    }
    const { error } = await db.schema("asa").rpc("file_petition", {
      p_entry: f.data.entry, p: { name: f.data.name, contact: f.data.contact, reason: f.data.reason, photo_path: photoPath },
    });
    if (error) {
      if (photoPath) await db.storage.from("id-photos").remove([photoPath]);
      return { error: error.message };
    }
    return { done: true, ok: "Your petition was sent to the organizers. They will review it with due process and may contact you." };
  } catch (e) {
    console.error("Petition failed", e);
    return { error: "Something went wrong on our side and nothing was saved. Please try again in a minute, or message the ASA Facebook page." };
  }
}
