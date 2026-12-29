import type { Metadata } from "next";
import { Suspense } from "react";
import { decideStaff } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice } from "@/components/field";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { isBoss, requireStaff } from "@/lib/staff";
import { STACK_CELL } from "@/lib/utils";

export const metadata: Metadata = { title: "Team" };

type Person = { user_id: string; email: string; role: string; status: string; asked_role: string; created_at: string };
const ROLES: [string, string][] = [["umpire", "Umpire"], ["organizer", "Organizer"], ["coach", "Coach"], ["admin", "Administrator"]];

async function Team() {
  const me = await requireStaff("/staff/team");
  if (!isBoss(me)) return <p className="text-muted-foreground">Only the administrator and coaches manage staff accounts.</p>;
  const { data, error } = await (await createClient()).rpc("list_staff");
  if (error) return <p role="alert" className="text-destructive">{error.message}</p>;
  const people = (data ?? []) as Person[];
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm max-md:block">
        <thead className="border-b text-left text-xs text-muted-foreground max-md:hidden"><tr><th className="p-3">Account</th><th className="p-3">Asked to be</th><th className="p-3">Now</th><th className="p-3">Decide</th></tr></thead>
        <tbody className="max-md:block">
          {people.map((p) => (
            <tr key={p.user_id} className="border-b align-top last:border-0 max-md:block max-md:px-4 max-md:py-2">
              <td className={`${STACK_CELL} font-medium`}>{p.email}<span className="block text-xs font-normal text-muted-foreground">since {p.created_at.slice(0, 10)}</span></td>
              <td data-label="Asked to be" className={STACK_CELL}>{p.asked_role}</td>
              <td data-label="Now" className={`${STACK_CELL} ${p.status === "approved" ? "text-asa-ok" : p.status === "pending" ? "text-asa-warn" : "text-destructive"}`}>{p.status === "approved" ? p.role : p.status}</td>
              <td data-label="Decide" className={STACK_CELL}>
                {p.user_id === me.id ? <span className="text-muted-foreground">You</span> : (
                  <ActionForm action={decideStaff} keep className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="user" value={p.user_id} />
                    <Choice label="Role" name="role" defaultValue={p.status === "approved" ? p.role : p.asked_role}
                      options={me.role === "admin" ? ROLES : ROLES.filter(([r]) => r === "umpire" || r === "organizer")} />
                    {p.status === "approved" ? (<>
                      <Button size="sm" type="submit" name="status" value="approved">Save role</Button>
                      <Button size="sm" variant="outline" type="submit" name="status" value="rejected">Remove</Button>
                    </>) : (<>
                      <Button size="sm" type="submit" name="status" value="approved">Approve</Button>
                      {p.status === "pending" && <Button size="sm" variant="outline" type="submit" name="status" value="rejected">Turn down</Button>}
                    </>)}
                  </ActionForm>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TeamPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-extrabold [font-stretch:85%]">Team</h1>
      <p className="mb-6 text-muted-foreground">New staff ask for an account on the sign-up page. Approve them here and choose what they do. Only the administrator can make coaches or administrators.</p>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Team /></Suspense>
    </>
  );
}
