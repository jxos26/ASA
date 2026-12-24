import { createClient } from "@/lib/supabase/server";

/** The tournament database (schema "asa"), as the signed-in visitor. Row-level security decides what they see. */
export async function asa() {
  return (await createClient()).schema("asa");
}

/** What a form shows after a Server Action: an error to fix, or a short confirmation. */
export type ActionState = { error?: string; ok?: string };

/** Calls a database function and turns its error into words for the form. */
export async function call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<{ data?: T; error?: string }> {
  const { data, error } = await (await asa()).rpc(fn, args);
  if (!error) return { data: data as T };
  if (error.code === "PT409" && error.hint === "stale") return { error: "Someone else changed this a moment ago. Reload the page to see the latest, then try again." };
  return { error: error.message };
}

/** Reads a form field as trimmed text ("" when missing). */
export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
/** Reads a form field as a whole number, or null when empty. */
export const int = (form: FormData, name: string) => {
  const v = text(form, name);
  return v === "" || Number.isNaN(Number(v)) ? null : Math.trunc(Number(v));
};
