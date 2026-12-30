import type { Metadata } from "next";
import { Suspense } from "react";
import { decideStaff } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { CopySignUp, RoleSelect } from "@/components/staff/team-bits";
import { createClient } from "@/lib/supabase/server";
import { isBoss, requireStaff } from "@/lib/staff";

export const metadata: Metadata = { title: "Team and roles" };

// Team and roles (design board 11): people waiting for approval, the staff with their role, and what each role can do.
type Person = { user_id: string; email: string; role: string; status: string; asked_role: string; created_at: string };
const ROLES: [string, string][] = [["admin", "Admin"], ["coach", "Coach"], ["organizer", "Organizer"], ["umpire", "Umpire"]];
const NAME = Object.fromEntries(ROLES);
const BTN = "min-h-11 rounded-lg px-4.5 font-bold";

// What the database lets each role do (asa.can_manage: admin and coach everywhere, organizers on their own tournaments).
const CAN: [string, boolean, boolean, boolean, boolean][] = [
  ["Entries and payments", true, true, true, false],
  ["Player ID photos", true, true, true, false],
  ["Draws and schedule", true, true, true, false],
  ["Courts and check-in", true, true, true, false],
  ["Score assigned matches", true, true, true, true],
  ["Approve staff", true, true, false, false],
  ["Make coaches and admins", true, false, false, false],
];

async function Team() {
  const me = await requireStaff("/staff/team");
  if (!isBoss(me)) return <p className="text-muted-foreground">Only the administrator and coaches manage staff accounts.</p>;
  const { data, error } = await (await createClient()).rpc("list_staff");
  if (error) return <p role="alert" className="text-destructive">{error.message}</p>;
  const people = (data ?? []) as Person[];
  const options = me.role === "admin" ? ROLES : ROLES.filter(([r]) => r === "umpire" || r === "organizer");
  const allowed = (r: string) => (options.some(([x]) => x === r) ? r : "umpire");
  const waiting = people.filter((p) => p.status === "pending");
  const staff = people.filter((p) => p.status === "approved");
  const removed = people.filter((p) => p.status === "rejected");
  const id = (p: Person) => <input type="hidden" name="user" value={p.user_id} />;

  return (
    <div className="flex flex-col gap-5.5">
      {waiting.map((p) => (
        <section key={p.user_id} className="flex flex-wrap items-center justify-between gap-3.5 rounded-xl border bg-card px-5 py-4.5">
          <div className="min-w-0 flex-[1_1_300px]">
            <h2 className="text-lg font-bold break-all">{p.email} wants to join as {(NAME[p.asked_role] ?? p.asked_role).toLowerCase()}</h2>
            <p className="mt-0.5 text-muted-foreground">Asked {p.created_at.slice(0, 10)}.</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <ActionForm action={decideStaff}>{id(p)}<input type="hidden" name="status" value="approved" /><input type="hidden" name="role" value={allowed(p.asked_role)} />
              <button type="submit" className={`${BTN} bg-asa-navy text-white`}>Approve as {NAME[allowed(p.asked_role)].toLowerCase()}</button>
            </ActionForm>
            <ActionForm action={decideStaff} confirm={`Decline the request from ${p.email}?`}>{id(p)}<input type="hidden" name="status" value="rejected" /><input type="hidden" name="role" value={p.asked_role} />
              <button type="submit" className={`${BTN} border border-asa-navy bg-white text-asa-navy`}>Decline</button>
            </ActionForm>
          </div>
        </section>
      ))}

      <section>
        <h2 className="mb-3 text-xl font-bold">Staff ({staff.length})</h2>
        <ul className="overflow-hidden rounded-xl border bg-card">
          {staff.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b px-4.5 py-3.5 last:border-0">
              <div className="min-w-0 flex-[1_1_220px]"><strong className="break-all">{p.email}</strong><br /><span className="text-sm text-muted-foreground">Since {p.created_at.slice(0, 10)}</span></div>
              {p.user_id === me.id ? <div className="flex-[0_1_330px] font-semibold">{NAME[p.role]}. This is you.</div>
                : me.role !== "admin" && (p.role === "admin" || p.role === "coach") ? <div className="flex-[0_1_330px] font-semibold">{NAME[p.role]}</div> : (
                <div className="flex flex-[0_1_330px] flex-wrap gap-2.5">
                  <ActionForm action={decideStaff} keep className="flex flex-1 flex-wrap gap-2">{id(p)}<input type="hidden" name="status" value="approved" />
                    <RoleSelect label={`Role for ${p.email}`} defaultValue={p.role} options={options} />
                  </ActionForm>
                  <ActionForm action={decideStaff} confirm={`Remove ${p.email} from staff?`}>{id(p)}<input type="hidden" name="status" value="rejected" /><input type="hidden" name="role" value={p.role} />
                    <button type="submit" aria-label={`Remove ${p.email}`} className={`${BTN} px-3.5 text-[#a3271f]`}>Remove</button>
                  </ActionForm>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {removed.length > 0 && (
        <details className="rounded-xl border bg-card">
          <summary className="flex min-h-11 cursor-pointer items-center px-4.5 font-semibold">Removed and declined ({removed.length})</summary>
          <ul className="border-t">
            {removed.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3 border-b px-4.5 py-3 last:border-0">
                <span className="break-all">{p.email}</span>
                <ActionForm action={decideStaff}>{id(p)}<input type="hidden" name="status" value="approved" /><input type="hidden" name="role" value="umpire" />
                  <button type="submit" className={`${BTN} border border-asa-navy bg-white text-asa-navy`}>Bring back as umpire</button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </details>
      )}

      <section>
        <h2 className="mb-3 text-xl font-bold">What each role can do</h2>
        <div className="overflow-x-auto rounded-xl border bg-card px-4 py-1">
          <table className="w-full min-w-[600px] text-left">
            <thead><tr className="border-b text-sm"><th scope="col" className="w-[36%] p-2.5 text-muted-foreground">Can use</th>{ROLES.map(([, l]) => <th key={l} scope="col" className="p-2.5">{l}</th>)}</tr></thead>
            <tbody>
              {CAN.map(([what, ...yes]) => (
                <tr key={what} className="border-b last:border-0">
                  <th scope="row" className="p-2.5 font-semibold">{what}</th>
                  {yes.map((y, i) => <td key={i} className={`p-2.5 ${y ? "font-bold text-asa-ok" : "text-muted-foreground"}`}>{y ? "Yes" : "No"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">Organizers work only on the tournaments they made or were added to. Coaches can approve umpires and organizers.</p>
      </section>
    </div>
  );
}

export default function TeamPage() {
  return (
    <div className="flex flex-col gap-5.5">
      <header className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-3xl font-extrabold [font-stretch:85%]">Team and roles</h1>
          <p className="mt-1.5 text-muted-foreground">New staff ask for an account on the sign-up page. Roles apply to every tournament.</p>
        </div>
        <CopySignUp />
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Team /></Suspense>
    </div>
  );
}
