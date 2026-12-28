"use client";

import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { register, type RegisterState } from "./actions";

type Cat = { id: string; name: string; discipline: "singles" | "doubles"; facts: string; requirements: string; full: boolean;
  kind: "age" | "level"; group: string; event: string };
const KIND_LABEL = { age: "Age group", level: "Level category" } as const;
declare global { interface Window { turnstile?: { reset: () => void } } }

/** Shrinks a phone photo to at most 1200 px (JPEG, about 200 KB) before upload, so up to five pictures fit in one request. */
async function shrink(input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file || !file.type.startsWith("image/") || file.size < 300_000) return;
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
  if (!blob) return;
  const dt = new DataTransfer();
  dt.items.add(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
  input.files = dt.files;
}

// Vercel takes at most 4.5 MB per request; stop before that so the player gets a clear message, not an error page
const MAX_TOTAL = 4_000_000;

/** The message to show when the attached files together are too big, or "". */
function tooBig(form: HTMLFormElement) {
  const total = [...form.querySelectorAll<HTMLInputElement>("input[type=file]")].reduce((n, i) => n + (i.files?.[0]?.size ?? 0), 0);
  return total <= MAX_TOTAL ? "" : (`The attached files add up to ${(total / 1e6).toFixed(1)} MB; the limit is 4 MB. Use smaller pictures, or a screenshot instead of a PDF for the receipt.`);
}

// Sent by hand (not <form action>) so that after an error the form keeps what was typed and the chosen files;
// React clears a form after its action runs.

const field = "grid content-start gap-1.5";          // content-start: a field beside a taller one keeps its input right under its label
const box = "grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2";

function FileField({ id, label, hint, accept = "image/jpeg,image/png,image/webp", required = true }: { id: string; label: string; hint?: string; accept?: string; required?: boolean }) {
  return (
    <div className={field}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} type="file" accept={accept} required={required} onChange={(e) => void shrink(e.currentTarget)} className="h-11 pt-2" />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function PlayerFields({ n, title, photo }: { n: 1 | 2; title: string; photo: boolean }) {
  const id = (k: string) => `p${n}_${k}`;
  return (
    <fieldset className={box}>
      <legend className="px-1 font-semibold">{title}</legend>
      <div className={`${field} sm:col-span-2`}><Label htmlFor={id("name")}>Full name</Label><Input id={id("name")} name={id("name")} required autoComplete={n === 1 ? "name" : "off"} className="h-11" /></div>
      <div className={field}><Label htmlFor={id("birth")}>Date of birth</Label><Input id={id("birth")} name={id("birth")} type="date" required className="h-11" /></div>
      <div className={field}><Label htmlFor={id("gender")}>Gender</Label>
        <NativeSelect id={id("gender")} name={id("gender")} required defaultValue="" className="w-full [&_select]:h-11">
          <NativeSelectOption value="" disabled>Choose</NativeSelectOption><NativeSelectOption value="male">Male</NativeSelectOption><NativeSelectOption value="female">Female</NativeSelectOption>
        </NativeSelect></div>
      <div className={`${field} sm:col-span-2`}><Label htmlFor={id("address")}>Address</Label><Input id={id("address")} name={id("address")} required placeholder="Barangay, city or town" autoComplete={n === 1 ? "street-address" : "off"} className="h-11" /></div>
      <div className={field}><Label htmlFor={id("facebook")}>Facebook account</Label><Input id={id("facebook")} name={id("facebook")} required placeholder="Name or link" className="h-11" /></div>
      <div className={field}><Label htmlFor={id("phone")}>Contact number</Label><Input id={id("phone")} name={id("phone")} type="tel" required autoComplete={n === 1 ? "tel" : "off"} className="h-11" /></div>
      <div className={`${field} sm:col-span-2`}><Label htmlFor={id("club")}>Club or organization</Label><Input id={id("club")} name={id("club")} required placeholder="Write None if none" className="h-11" /></div>
      {photo && (
        <>
          <FileField id={id("face")} label="Photo of the player" hint="A clear picture of the face." />
          <FileField id={id("photo")} label="Birth certificate or ID" hint="A picture showing the date of birth." />
        </>
      )}
    </fieldset>
  );
}

export function RegisterForm({ categories, photo, siteKey, fee, payment, qr }: { categories: Cat[]; photo: boolean; siteKey?: string; fee?: string; payment?: string; qr?: string }) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(register, {});
  const [catId, setCatId] = useState(categories.length === 1 ? categories[0].id : "");
  const cat = categories.find((c) => c.id === catId);
  const kinds = (["age", "level"] as const).filter((k) => categories.some((c) => c.kind === k));
  const [kind, setKind] = useState<"age" | "level" | null>(kinds.length === 1 ? kinds[0] : null);
  const shown = categories.filter((c) => c.kind === kind);
  const groups = [...new Set(shown.map((c) => c.group))];
  const [sizeError, setSizeError] = useState("");
  useEffect(() => { if (state.error) window.turnstile?.reset(); }, [state]);   // a token works once

  if (state.done) return <p role="status" className="rounded-lg border border-asa-green bg-asa-green/10 p-5 text-lg">{state.ok}</p>;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      const big = tooBig(e.currentTarget);
      setSizeError(big);
      if (big) return;
      const data = new FormData(e.currentTarget);
      startTransition(() => action(data));
    }} className="grid gap-5">
      {kinds.length > 1 && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">What are you joining?</legend>
          <div className="grid grid-cols-2 gap-2">
            {kinds.map((k) => (
              <label key={k} className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border bg-card p-3 text-center font-semibold has-checked:border-asa-navy has-checked:bg-asa-navy has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-ring">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => { setKind(k); setCatId(""); }} className="sr-only" />
                {KIND_LABEL[k]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {kind && (
        <div className={field}>
          <Label htmlFor="category">Category</Label>
          <NativeSelect id="category" name="category" required value={catId} onChange={(e) => setCatId(e.target.value)} className="w-full [&_select]:h-11">
            <NativeSelectOption value="" disabled>Choose your {kind === "age" ? "age group and event" : "level and event"}</NativeSelectOption>
            {groups.map((g) => (
              <NativeSelectOptGroup key={g} label={g}>
                {shown.filter((c) => c.group === g).map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.event}{c.full ? " (full: waiting list)" : ""}</NativeSelectOption>)}
              </NativeSelectOptGroup>
            ))}
          </NativeSelect>
          {cat ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{cat.name}.</span> {cat.facts}.{cat.requirements ? ` ${cat.requirements}` : ""}</p>
            : <p className="text-xs text-muted-foreground">Playing more than one category? Register once for each.</p>}
        </div>
      )}
      {cat && (
        <>
          <PlayerFields n={1} title={cat.discipline === "doubles" ? "Player 1" : "Player"} photo={photo} />
          {cat.discipline === "doubles" && <PlayerFields n={2} title="Player 2" photo={photo} />}

          <fieldset className={box}>
            <legend className="px-1 font-semibold">Validation and contact</legend>
            <div className={`${field} sm:col-span-2`}>
              <Label htmlFor="reference_names">Reference names for validation</Label>
              <Textarea id="reference_names" name="reference_names" required rows={2} placeholder="Coaches or players who know your level" />
            </div>
            <div className={`${field} sm:col-span-2`}>
              <Label htmlFor="email">Email for the confirmation</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" className="h-11" />
            </div>
          </fieldset>

          <fieldset className={box}>
            <legend className="px-1 font-semibold">Payment</legend>
            {fee && <p className="text-sm sm:col-span-2">Registration fee: {fee}.</p>}
            {(payment || qr) && (
              <div className="flex flex-col gap-4 rounded-md bg-muted p-3 text-sm sm:col-span-2 sm:flex-row sm:items-start">
                {qr && (
                  <a href={qr} target="_blank" rel="noreferrer" className="shrink-0 self-center rounded-md bg-white p-2 sm:self-start" title="Open the QR code full size">
                    <Image src={qr} alt="Payment QR code" width={180} height={180} className="size-44 object-contain" />
                  </a>
                )}
                <p className="whitespace-pre-line"><span className="block font-semibold">How to pay</span>{payment}{qr && <span className="mt-2 block text-xs text-muted-foreground">Scan the QR code with GCash or your bank app, or tap it to open it full size.</span>}</p>
              </div>
            )}
            <FileField id="proof" label="Proof of payment (optional now)" accept="image/jpeg,image/png,image/webp,application/pdf" required={false}
              hint="A screenshot or PDF of the receipt. If you pay later, send it to the ASA Facebook page." />
            <div className={field}>
              <Label htmlFor="payment_note">Payment note (optional)</Label>
              <Input id="payment_note" name="payment_note" maxLength={300} placeholder="e.g. Bundle with my other 2 entries" className="h-11" />
            </div>
          </fieldset>

          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="consent" required className="mt-1 size-4" />
            <span>I agree that ASA keeps these details to run the tournament, as described in the <Link href="/privacy" className="text-asa-link underline">privacy notice</Link>, and deletes the photos and proof of payment after the event.</span>
          </label>
          {siteKey && (<><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer /><div className="cf-turnstile" data-sitekey={siteKey} /></>)}
          {(sizeError || state.error) && <p role="alert" className="text-destructive">{sizeError || state.error}</p>}
          <Button type="submit" disabled={pending} className="h-12 text-base">{pending ? "Sending…" : "Register"}</Button>
        </>
      )}
    </form>
  );
}
