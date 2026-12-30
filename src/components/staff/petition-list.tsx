import Link from "next/link";
import { decidePetition, reopenPetition } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { moment } from "@/lib/format";

// Petitions. Open ones have the decision form; decided ones are locked and can only be reopened with a reason.
export type Petition = { has_photo: boolean; id: string; entry_label: string; category_name: string; petitioner_name: string; petitioner_contact: string;
  reason: string; status: "open" | "upheld" | "dismissed"; decision_note: string; created_at: string };
const TONE = { open: "text-asa-warn", upheld: "text-destructive", dismissed: "text-asa-ok" } as const;
const LABEL = { open: "Open", upheld: "Upheld: above the level", dismissed: "Dismissed" } as const;

export function PetitionList({ petitions, tournament }: { petitions: Petition[]; tournament?: { id: string; name: string } }) {
  if (!petitions.length) return <p className="rounded-lg border bg-card p-4 text-muted-foreground">No petitions yet.</p>;
  return (
    <ul className="space-y-3">
      {petitions.map((p) => (
        <li key={p.id} className="rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold">{p.entry_label} <span className="font-normal text-muted-foreground">in {p.category_name}
              {tournament && <>, <Link href={`/staff/tournaments/${tournament.id}/petitions`} className="underline">{tournament.name}</Link></>}</span></span>
            <span className={`text-sm font-semibold ${TONE[p.status]}`}>{LABEL[p.status]}</span>
          </div>
          <p className="mt-2 text-sm whitespace-pre-line">{p.reason}</p>
          {p.has_photo && <a href={`/staff/petition-photo/${p.id}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium underline">See the picture</a>}
          <p className="mt-1 text-xs text-muted-foreground">Filed by {p.petitioner_name} ({p.petitioner_contact}), {moment(p.created_at)}</p>
          {p.decision_note && <p className="mt-2 text-sm"><span className="font-medium">Decision note:</span> {p.decision_note}</p>}
          {p.status === "open" ? (
            <ActionForm action={decidePetition} keep className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="petition" value={p.id} />
              <div className="grid gap-1.5">
                <label htmlFor={`dec-${p.id}`} className="text-sm font-medium">Decision</label>
                <select id={`dec-${p.id}`} name="status" required defaultValue="" className="h-11 rounded-md border bg-background px-2 text-sm">
                  <option value="" disabled>Choose</option><option value="upheld">Upheld (above the level)</option><option value="dismissed">Dismissed</option>
                </select>
              </div>
              <Field label="Note (after due process)" name="note" required className="min-w-56 flex-1" />
              <Button type="submit" className="min-h-11" aria-label={`Save the decision on the petition against ${p.entry_label}`}>Save decision</Button>
            </ActionForm>
          ) : (
            <details className="mt-3">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm text-asa-link underline">Reopen this petition</summary>
              <ActionForm action={reopenPetition} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="petition" value={p.id} />
                <Field label="Reason for reopening (kept in the history)" name="reason" required className="min-w-56 flex-1" />
                <Button type="submit" variant="outline" className="min-h-11" aria-label={`Reopen the petition against ${p.entry_label}`}>Reopen</Button>
              </ActionForm>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
