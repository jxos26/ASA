import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Me = { id: string; email: string; role: "admin" | "coach" | "organizer" | "umpire"; status: "pending" | "approved" | "rejected" };

/**
 * The signed-in staff member, or a redirect to sign-in. `approved: false` comes back for accounts still waiting,
 * so pages can say so. This only decides what to show: the database checks every action again.
 */
export async function requireStaff(back: string): Promise<Me> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  const { data } = await supabase.rpc("my_staff");
  const row = (data as { role: Me["role"]; status: Me["status"] }[] | null)?.[0];
  return { id: claims.claims.sub, email: String(claims.claims.email ?? ""), role: row?.role ?? "umpire", status: row?.status ?? "pending" };
}

export const canRun = (me: Me) => me.status === "approved" && me.role !== "umpire";
export const isBoss = (me: Me) => me.status === "approved" && (me.role === "admin" || me.role === "coach");
