"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { signUp } from "../sign-in/actions";

// Staff ask for an account here. Players never need one.
export default function SignUpPage() {
  const [state, action, pending] = useActionState(signUp, {});
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div>
        <h1 className="text-3xl font-bold [font-stretch:85%]">Ask for a staff account</h1>
        <p className="mt-1 text-muted-foreground">For coaches, organizers and umpires. The administrator approves each account before it can be used.</p>
      </div>
      {state.done ? (
        <p role="status" className="rounded-lg border border-asa-green bg-asa-green/10 p-4">
          Check {state.email} for a link to confirm your email. After that, an administrator will approve your account. Then <Link href="/sign-in" className="text-asa-link underline">sign in</Link>.
        </p>
      ) : (
        <form action={action} className="grid gap-4">
          <div className="grid gap-1.5"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" defaultValue={state.email} className="h-11" /></div>
          <div className="grid gap-1.5"><Label htmlFor="password">Password (at least 10 characters)</Label><Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" className="h-11" /></div>
          <div className="grid gap-1.5"><Label htmlFor="role">I am</Label>
            <NativeSelect id="role" name="role" defaultValue="umpire" className="w-full [&_select]:h-11">
              <NativeSelectOption value="umpire">An umpire</NativeSelectOption>
              <NativeSelectOption value="organizer">A tournament organizer</NativeSelectOption>
              <NativeSelectOption value="coach">A coach</NativeSelectOption>
            </NativeSelect></div>
          {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="h-11">{pending ? "Sending…" : "Ask for an account"}</Button>
        </form>
      )}
    </main>
  );
}
