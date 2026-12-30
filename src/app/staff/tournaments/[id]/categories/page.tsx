import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { drawAll, publishAll } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import { CategoryForm } from "@/components/staff/category-form";
import { NotManager, StaffHead } from "@/components/staff/staff-page";
import { Button } from "@/components/ui/button";
import { categoryFacts, FORMAT_LABEL } from "@/lib/format";
import { drawBlock, drawChecks } from "@/lib/stage";
import { isPractice, tournamentPage } from "@/lib/staff-data";

export const metadata: Metadata = { title: "Categories and draws" };

const DRAW = { none: "Not made", draft: "Draft: check, then publish", published: "Published" } as const;

async function Categories({ params }: PageProps<"/staff/tournaments/[id]/categories">) {
  const { id } = await params;
  const { d } = await tournamentPage(id, "/categories");
  if (!d.manage) return <NotManager />;
  const { t, categories, counts } = d;
  const rows = categories.map((c) => ({ c, n: counts(c.id) }));
  const unlocked = drawChecks(t, rows).every((x) => x.ok);
  const drafts = categories.filter((c) => c.draw_status === "draft").length;
  return (
    <div className="space-y-8">
      <StaffHead title="Categories and draws" practice={isPractice(t.name)} sub={`${t.name}. ${categories.length} categories.`}>
        <ActionForm action={drawAll} confirm="Make a draft draw for every ready category? Only staff see drafts until you publish them.">
          <input type="hidden" name="id" value={id} />
          <Button type="submit" disabled={!unlocked} className="min-h-11">Make draft draws</Button>
        </ActionForm>
        {drafts > 0 && (
          <ActionForm action={publishAll} confirm={`Publish ${drafts} draft draws? Players see them right away.`}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="outline" className="min-h-11">Publish {drafts} checked drafts</Button>
          </ActionForm>
        )}
      </StaffHead>
      {!unlocked && <p className="rounded-lg border border-asa-warn/40 bg-asa-warn/10 p-3 text-sm">Draws are locked until registration and petitions close, every entry is decided and each category has its minimum. <Link href={`/staff/tournaments/${id}#draws`} className="underline">See the checklist</Link>.</p>}

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Categories with their entries and draw</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr><th scope="col" className="p-3">Category</th><th scope="col" className="p-3">Entries</th><th scope="col" className="p-3">Draw</th><th scope="col" className="p-3">Ready for a draw?</th></tr>
          </thead>
          <tbody>
            {rows.map(({ c, n }) => {
              const block = c.draw_status === "none" ? drawBlock(t, c, n) : null;
              return (
                <tr key={c.id} className="border-b align-top last:border-0">
                  <th scope="row" className="p-3 text-left">
                    <Link href={`/staff/tournaments/${id}/categories/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>
                    <span className="block text-xs font-normal text-muted-foreground">{categoryFacts(c)}. {FORMAT_LABEL[c.format]}{c.format === "groups_knockout" ? `, ${c.group_count} groups, top ${c.advance}` : ""}</span>
                  </th>
                  <td className="p-3 tabular-nums">{n.approved}{c.min_entries != null ? ` of ${c.min_entries}` : ""} approved{n.pending ? `, ${n.pending} to decide` : ""}{n.waitlisted ? `, ${n.waitlisted} waiting` : ""}</td>
                  <td className={`p-3 ${c.draw_status === "draft" ? "font-semibold text-asa-warn" : ""}`}>{DRAW[c.draw_status]}</td>
                  <td className="p-3">{c.draw_status !== "none" ? "" : block ? <span className="text-muted-foreground">{block}</span> : <span className="font-semibold text-asa-ok">Ready</span>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={4} className="p-4 text-muted-foreground">No categories yet. Add one below.</td></tr>}
          </tbody>
        </table>
      </div>

      <details className="rounded-xl border bg-card p-5">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold">Add a category</summary>
        <div className="mt-4"><CategoryForm tournament={id} /></div>
      </details>
    </div>
  );
}

export default function CategoriesPage(props: PageProps<"/staff/tournaments/[id]/categories">) {
  return <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><Categories {...props} /></Suspense>;
}
