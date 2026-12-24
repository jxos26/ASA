"use client";

import Link from "next/link";
import Script from "next/script";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { register, type RegisterState } from "./actions";

type Cat = { id: string; name: string; discipline: "singles" | "doubles"; facts: string; full: boolean };
declare global { interface Window { turnstile?: { reset: () => void } } }

/** Shrinks a phone photo to at most 1600 px (JPEG) before upload, so two photos fit in one request. */
async function shrink(input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file || !file.type.startsWith("image/") || file.size < 900_000) return;
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return;
  const dt = new DataTransfer();
  dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
  input.files = dt.files;
}

function PlayerFields({ n, title, photo }: { n: 1 | 2; title: string; photo: boolean }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
      <legend className="px-1 font-semibold">{title}</legend>
      <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor={`p${n}_name`}>Full name</Label><Input id={`p${n}_name`} name={`p${n}_name`} required autoComplete={n === 1 ? "name" : "off"} className="h-11" /></div>
      <div className="grid gap-1.5"><Label htmlFor={`p${n}_birth`}>Date of birth</Label><Input id={`p${n}_birth`} name={`p${n}_birth`} type="date" required className="h-11" /></div>
      <div className="grid gap-1.5"><Label htmlFor={`p${n}_gender`}>Gender</Label>
        <NativeSelect id={`p${n}_gender`} name={`p${n}_gender`} required defaultValue="" className="w-full [&_select]:h-11">
          <NativeSelectOption value="" disabled>Choose</NativeSelectOption><NativeSelectOption value="male">Male</NativeSelectOption><NativeSelectOption value="female">Female</NativeSelectOption>
        </NativeSelect></div>
      {photo && (
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`p${n}_photo`}>Photo of an ID showing the date of birth</Label>
          <Input id={`p${n}_photo`} name={`p${n}_photo`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required
            onChange={(e) => void shrink(e.currentTarget)} className="h-11 pt-2" />
        </div>
      )}
    </fieldset>
  );
}

export function RegisterForm({ categories, photo, siteKey }: { categories: Cat[]; photo: boolean; siteKey?: string }) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(register, {});
  const [catId, setCatId] = useState(categories.length === 1 ? categories[0].id : "");
  const cat = categories.find((c) => c.id === catId);
  useEffect(() => { if (state.error) window.turnstile?.reset(); }, [state]);   // a token works once

  if (state.done) return <p role="status" className="rounded-lg border border-asa-green bg-asa-green/10 p-5 text-lg">{state.ok}</p>;
  return (
    <form action={action} className="grid gap-5">
      <div className="grid gap-1.5">
        <Label htmlFor="category">Category</Label>
        <NativeSelect id="category" name="category" required value={catId} onChange={(e) => setCatId(e.target.value)} className="w-full [&_select]:h-11">
          <NativeSelectOption value="" disabled>Choose a category</NativeSelectOption>
          {categories.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}: {c.facts}{c.full ? " (full: waiting list)" : ""}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      {cat && (
        <>
          <PlayerFields n={1} title={cat.discipline === "doubles" ? "Player 1" : "Player"} photo={photo} />
          {cat.discipline === "doubles" && <PlayerFields n={2} title="Partner" photo={photo} />}
          <fieldset className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
            <legend className="px-1 font-semibold">How to reach you</legend>
            <div className="grid gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" className="h-11" /></div>
            <div className="grid gap-1.5"><Label htmlFor="phone">Mobile number (optional)</Label><Input id="phone" name="phone" type="tel" autoComplete="tel" className="h-11" /></div>
            <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="club">Club or school (optional)</Label><Input id="club" name="club" className="h-11" /></div>
          </fieldset>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="consent" required className="mt-1 size-4" />
            <span>I agree that ASA keeps these details to run the tournament, as described in the <Link href="/privacy" className="text-asa-link underline">privacy notice</Link>{photo ? ", and deletes the ID photos after the event" : ""}.</span>
          </label>
          {siteKey && (<><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer /><div className="cf-turnstile" data-sitekey={siteKey} /></>)}
          {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="h-12 text-base">{pending ? "Sending…" : "Register"}</Button>
        </>
      )}
    </form>
  );
}
