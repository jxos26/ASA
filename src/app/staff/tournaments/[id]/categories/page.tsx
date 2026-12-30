import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { drawAll, publishAll } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { CategoryForm } from "@/components/staff/category-form";
import { CategoryGrid } from "@/components/staff/category-grid";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { FORMAT_LABEL, splitCategory } from "@/lib/format";
import { drawBlock, drawChecks } from "@/lib/stage";
import { isJunior, isPractice, tournamentPage } from "@/lib/staff-data";

export const metadata: Metadata = { title: "Categories and draws" };

async function Categories({ params }: PageProps<"/staff/tournaments/[id]/categories">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/categories");
  if (!d.manage) return <NotManager />;
  const { t, categories, counts } = d;
  const rows = categories.map((c) => ({ c, n: counts(c.id) }));
  const unlocked = drawChecks(t, rows).every((x) => x.ok);
  const drafts = categories.filter((c) => c.draw_status === "draft").length;
  const checks = drawChecks(t, rows);
  const grid = rows.map(({ c, n }) => ({
    id: c.id, name: c.name, ...splitCategory(c.name), junior: isJunior(c), approved: n.approved, pending: n.pending, waitlisted: n.waitlisted,
    min: c.min_entries, draw: c.draw_status, block: c.draw_status === "none" ? drawBlock(t, c, n) : null,
    format: `${FORMAT_LABEL[c.format]}${c.format === "groups_knockout" ? `, ${c.group_count} groups, top ${c.advance} go through` : ""}`,
  }));
  return (
    <div className="space-y-6">
      <StaffHead title="Categories and draws" practice={isPractice(t.name)}
        sub={`${categories.length} categories. The numbers are approved entries; each category runs once it has its minimum.`}>
        <details className="relative">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-asa-navy bg-white px-4.5 font-bold text-asa-navy">Add a category</summary>
          <div className="absolute right-0 z-20 mt-2 w-[min(90vw,40rem)] rounded-xl border bg-card p-5 shadow-xl"><CategoryForm tournament={id} /></div>
        </details>
      </StaffHead>

      <section aria-label="Draw status" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
        <div className="min-w-0 flex-[1_1_320px]">
          <h2 className="text-lg font-bold">{unlocked ? (drafts ? `${drafts} draft draws to check` : "Draws can be made") : "Draws are locked for now"}</h2>
          {unlocked ? <p className="mt-1 text-muted-foreground">Drafts are seen only by staff. Check each one, then publish so players can see it.</p> : (
            <ul className="mt-1 text-muted-foreground">
              {checks.filter((x) => !x.ok).map((x) => <li key={x.text}>{x.text}</li>)}
              <li><Link href={`/staff/tournaments/${id}#draws`} className="underline">See the checklist</Link></li>
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <ActionForm action={drawAll} confirm="Make a draft draw for every ready category? Only staff see drafts until you publish them.">
            <input type="hidden" name="id" value={id} />
            <Button type="submit" disabled={!unlocked} className="min-h-11 px-4.5">Make draft draws</Button>
          </ActionForm>
          {drafts > 0 && (
            <ActionForm action={publishAll} confirm={`Publish ${drafts} draft draws? Players see them right away.`}>
              <input type="hidden" name="id" value={id} />
              <Button type="submit" variant="outline" className="min-h-11 px-4.5">Publish {drafts} checked drafts</Button>
            </ActionForm>
          )}
        </div>
      </section>

      {grid.length ? <CategoryGrid tournament={id} cats={grid} /> : <p className="rounded-xl border bg-card p-5 text-muted-foreground">No categories yet. Add one with Add a category.</p>}
    </div>
  );
}

export default function CategoriesPage(props: PageProps<"/staff/tournaments/[id]/categories">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Categories {...props} /></Suspense>;
}
