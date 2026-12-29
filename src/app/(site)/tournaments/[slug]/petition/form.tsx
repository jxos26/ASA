"use client";

import Script from "next/script";
import { startTransition, useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { filePetition, type PetitionState } from "./actions";

type Group = { category: string; entries: { id: string; label: string }[] };
declare global { interface Window { turnstile?: { reset: () => void } } }

export function PetitionForm({ groups, entry, siteKey }: { groups: Group[]; entry?: string; siteKey?: string }) {
  const [state, action, pending] = useActionState<PetitionState, FormData>(filePetition, {});
  useEffect(() => { if (state.error) window.turnstile?.reset(); }, [state]);   // a token works once

  if (state.done) return <p role="status" className="rounded-lg border border-asa-green bg-asa-green/10 p-5 text-lg">{state.ok}</p>;
  return (
    // sent by hand so the form keeps what was typed after an error (React clears a form after its action)
    <form onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => action(data)); }} className="grid gap-5">
      <div className="grid gap-1.5">
        <Label htmlFor="entry">Registration you are petitioning</Label>
        <NativeSelect id="entry" name="entry" required defaultValue={entry ?? ""} className="w-full [&_select]:h-11">
          <NativeSelectOption value="" disabled>Choose the player or pair</NativeSelectOption>
          {groups.map((g) => (
            <NativeSelectOptGroup key={g.category} label={g.category}>
              {g.entries.map((x) => <NativeSelectOption key={x.id} value={x.id}>{x.label}</NativeSelectOption>)}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="reason">Why do you believe they are above this level?</Label>
        <Textarea id="reason" name="reason" required minLength={10} maxLength={2000} rows={5}
          placeholder="For example: tournaments or leagues where they played a higher level, and when." />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="photo">Picture as proof (optional)</Label>
        <Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void shrinkPhoto(e.currentTarget)} className="h-11 pt-2" />
        <p className="text-xs text-muted-foreground">For example a screenshot of results or a bracket from a higher level. Only the organizers see it.</p>
      </div>
      <fieldset className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <legend className="px-1 font-semibold">About you (seen only by the organizers)</legend>
        <div className="grid content-start gap-1.5"><Label htmlFor="name">Your full name</Label><Input id="name" name="name" required autoComplete="name" className="h-11" /></div>
        <div className="grid content-start gap-1.5"><Label htmlFor="contact">Contact number or Facebook</Label><Input id="contact" name="contact" required className="h-11" /></div>
      </fieldset>
      {siteKey && (<><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer /><div className="cf-turnstile" data-sitekey={siteKey} /></>)}
      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 text-base">{pending ? "Sending…" : "Send the petition"}</Button>
    </form>
  );
}
