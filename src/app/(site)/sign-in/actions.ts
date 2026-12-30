"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const SignIn = z.object({
  email: z.email("Enter your email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().regex(/^\/(?![/\\])[^\\]*$/).catch("/staff"),   // only paths on this site: no "//x" and no "/\x" (browsers read \ as /)
});

const SignUp = z.object({
  email: z.email("Enter your email address."),
  password: z.string().min(10, "Use a password of at least 10 characters."),
  role: z.enum(["umpire", "organizer", "coach"], "Choose your role."),
  name: z.string().trim().max(120).optional(),
});

/**
 * A staff account request. The database marks it "waiting for approval" (trigger staff_on_signup);
 * the administrator or a coach approves it on the Staff page.
 */
export async function signUp(_prev: SignInState, form: FormData): Promise<SignInState & { done?: boolean }> {
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  const email = String(form.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email, password: parsed.data.password,
    options: { data: { role: parsed.data.role, ...(parsed.data.name ? { full_name: parsed.data.name } : {}) }, emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/sign-in` },
  });
  if (error) return { error: error.message, email };
  return { done: true, email };
}

export type SignInState = { error?: string; email?: string };

export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const parsed = SignIn.safeParse(Object.fromEntries(form));
  const email = String(form.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) return { error: /invalid/i.test(error.message) ? "That email and password do not match." : error.message, email };
  redirect(parsed.data.next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
