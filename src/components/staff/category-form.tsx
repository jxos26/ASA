import { saveCategory } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { Choice, Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import type { Category } from "@/lib/types";

/** New category, or edit one. Once its draw is made only the name and notes can change (the database enforces it too). */
export function CategoryForm({ tournament, c }: { tournament: string; c?: Category }) {
  const locked = !!c && c.draw_status !== "none";
  return (
    <ActionForm action={saveCategory} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="tournament" value={tournament} />
      {c && <><input type="hidden" name="id" value={c.id} /><input type="hidden" name="version" value={c.version} /></>}
      {locked && <input type="hidden" name="locked" value="1" />}
      <Field label="Name" name="name" required defaultValue={c?.name} placeholder="Men's Doubles Intermediate" className="sm:col-span-2" />
      <Choice label="Singles or doubles" name="discipline" defaultValue={c?.discipline ?? "doubles"} disabled={locked} options={[["singles", "Singles"], ["doubles", "Doubles"]]} />
      <Choice label="Who can enter" name="gender" defaultValue={c?.gender ?? "open"} disabled={locked} options={[["open", "Open (anyone)"], ["men", "Men"], ["women", "Women"], ["mixed", "Mixed pairs"]]} />
      <Choice label="Level" name="level" defaultValue={c?.level ?? "open"} disabled={locked} options={[["open", "Open"], ["novice", "Novice"], ["intermediate", "Intermediate"], ["advanced", "Advanced"]]} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Places (most)" name="capacity" type="number" min={2} max={256} defaultValue={c?.capacity ?? 16} disabled={locked} />
        <Field label="Minimum, or dissolved" name="min_entries" type="number" min={2} max={256} defaultValue={c?.min_entries ?? ""} disabled={locked} />
      </div>
      <Field label="Youngest age (optional)" name="min_age" type="number" min={0} max={120} defaultValue={c?.min_age ?? ""} disabled={locked} />
      <Field label="Oldest age (optional)" name="max_age" type="number" min={0} max={120} defaultValue={c?.max_age ?? ""} disabled={locked} />
      <Choice label="Format" name="format" defaultValue={c?.format ?? "single_elimination"} disabled={locked}
        options={[["single_elimination", "Knockout"], ["round_robin", "Round robin"], ["groups_knockout", "Groups, then knockout"]]} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Groups" name="group_count" type="number" min={1} max={32} defaultValue={c?.group_count ?? 2} disabled={locked} />
        <Field label="Go through per group" name="advance" type="number" min={1} max={8} defaultValue={c?.advance ?? 2} disabled={locked} />
      </div>
      <Field label="Notes for players (optional)" name="requirements" defaultValue={c?.requirements} className="sm:col-span-2" />
      <div className="grid gap-1.5 sm:col-span-2">
        <label htmlFor="benchmark" className="text-sm font-medium">Benchmark players (optional, one per line; shown to players)</label>
        <textarea id="benchmark" name="benchmark" rows={3} defaultValue={c?.benchmark} placeholder={"Juan Dela Cruz, ASA\nMaria Santos, Iligan Smashers"} className="rounded-md border bg-background px-3 py-2 text-sm" />
      </div>
      <div className="sm:col-span-2"><Button type="submit">{c ? "Save category" : "Add category"}</Button>
        {locked && <span className="ml-3 text-sm text-muted-foreground">The draw is made, so only the name, notes and benchmark players can change.</span>}</div>
    </ActionForm>
  );
}
