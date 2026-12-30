"use client";

import Link from "next/link";
import { useState } from "react";

// Categories and draws (design board 6): every category as a number in a group × event grid, coloured by how close it
// is to its minimum; choosing one shows its details beside the grid. Read only; the changes happen on the category page.
export type GridCat = {
  id: string; name: string; group: string; event: string; junior: boolean;
  approved: number; pending: number; waitlisted: number; min: number | null; draw: "none" | "draft" | "published"; block: string | null; format: string;
};

const DRAW = { none: "No draw yet", draft: "Draft draw: check it, then publish", published: "Draw published" } as const;
const tone = (c: GridCat) => {
  const need = c.min ?? 1;
  return c.approved >= need ? "bg-[#a9cc82]" : c.approved >= Math.ceil(need / 2) ? "bg-[#8fc3ea]" : c.approved ? "bg-[#d5e6f5]" : "bg-white";
};

function Grid({ title, cats, sel, pick }: { title: string; cats: GridCat[]; sel?: string; pick: (id: string) => void }) {
  const groups = [...new Set(cats.map((c) => c.group))], events = [...new Set(cats.map((c) => c.event))];
  const at = new Map(cats.map((c) => [`${c.group}|${c.event}`, c]));
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      <div className="overflow-x-auto rounded-xl border bg-card px-3 py-1">
        <table className="w-full text-left">
          <thead><tr className="border-b text-sm text-muted-foreground"><th scope="col" className="p-2.5">Group</th>{events.map((e) => <th key={e} scope="col" className="p-2.5">{e}</th>)}</tr></thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g} className="border-b last:border-0">
                <th scope="row" className="p-2.5 whitespace-nowrap">{g}</th>
                {events.map((e) => {
                  const c = at.get(`${g}|${e}`);
                  return (
                    <td key={e} className="p-1.5">
                      {c ? (
                        <button type="button" onClick={() => pick(c.id)} aria-pressed={c.id === sel}
                          aria-label={`${c.name}, ${c.approved}${c.min ? ` of ${c.min}` : ""} entries`}
                          className={`min-h-11 w-full min-w-14 rounded-lg border-2 font-bold tabular-nums text-asa-navy ${tone(c)} ${c.id === sel ? "border-asa-navy" : c.approved ? "border-transparent" : "border-[#dfe3ee]"}`}>
                          {c.approved}{c.draw === "published" ? " ✓" : ""}
                        </button>
                      ) : <span className="sr-only">Not offered</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function CategoryGrid({ tournament, cats }: { tournament: string; cats: GridCat[] }) {
  const [sel, setSel] = useState(cats[0]?.id);
  const cur = cats.find((c) => c.id === sel);
  const junior = cats.filter((c) => c.junior), levels = cats.filter((c) => !c.junior);
  const pct = cur ? Math.min(100, (cur.approved / (cur.min || cur.approved || 1)) * 100) : 0;
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-5">
        {junior.length > 0 && <Grid title="Age groups" cats={junior} sel={sel} pick={setSel} />}
        {levels.length > 0 && <Grid title="Playing levels" cats={levels} sel={sel} pick={setSel} />}
        <ul aria-label="What the colors mean" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {[["bg-white border border-[#dfe3ee]", "No entries"], ["bg-[#d5e6f5]", "Some entries"], ["bg-[#8fc3ea]", "Half of the minimum"], ["bg-[#a9cc82]", "Has its minimum, can run"]].map(([c, l]) => (
            <li key={l} className="flex items-center gap-2"><span aria-hidden className={`size-4 rounded ${c}`} />{l}</li>
          ))}
          <li className="flex items-center gap-2"><span aria-hidden className="font-bold">✓</span>Draw published</li>
        </ul>
      </div>

      {cur && (
        <section aria-label="Selected category" className="flex min-w-0 flex-[1_1_300px] flex-col gap-5 rounded-xl border bg-card p-6 lg:sticky lg:top-4">
          <div><h2 className="text-[22px] leading-tight font-bold">{cur.name}</h2><p className="mt-1 text-muted-foreground">{cur.format}</p></div>
          <div>
            <strong className="text-3xl tabular-nums">{cur.approved}{cur.min ? ` of ${cur.min}` : ""}</strong> <span className="text-muted-foreground">approved</span>
            <div aria-hidden className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#e8ebf3]"><div className="h-full bg-asa-navy" style={{ width: `${pct}%` }} /></div>
            <p className="mt-2">{cur.min && cur.approved < cur.min ? `${cur.min - cur.approved} more needed to run.` : "Enough entries to run."}
              {cur.pending ? ` ${cur.pending} to decide.` : ""}{cur.waitlisted ? ` ${cur.waitlisted} waiting.` : ""}</p>
          </div>
          <div className="rounded-lg bg-[#f3f5fa] p-4 text-asa-navy">
            <h3 className="font-bold">{DRAW[cur.draw]}</h3>
            {cur.draw === "none" && <p className="mt-1">{cur.block ?? "Ready for a draw."}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Link href={`/staff/tournaments/${tournament}/categories/${cur.id}`} className="flex min-h-11 items-center justify-center rounded-lg bg-asa-navy px-4 font-bold text-white">
              Open this category</Link>
            <Link href={`/staff/tournaments/${tournament}/entries?q=${encodeURIComponent(cur.name)}`} className="flex min-h-11 items-center justify-center rounded-lg border border-asa-navy bg-white px-4 font-bold text-asa-navy">See its entries</Link>
          </div>
        </section>
      )}
    </div>
  );
}
