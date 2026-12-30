"use client";

import { useState } from "react";
import { decidePetition, reopenPetition } from "@/app/staff/actions";
import { ActionForm } from "@/components/action-form";
import type { Petition } from "@/components/staff/petition-list";
import { moment } from "@/lib/format";

// Petitions for one tournament (design board 9): Open / Decided, the list on the left, the chosen petition on the right.
const STATE = { open: "Waiting for a decision", upheld: "Player is above this level", dismissed: "Player can stay" } as const;
const SEG = "min-h-11 rounded-lg border border-asa-navy px-4 text-sm font-semibold";
const BTN = "min-h-11 rounded-lg px-4.5 font-bold";

export function PetitionDesk({ petitions }: { petitions: Petition[] }) {
  const open = petitions.filter((p) => p.status === "open");
  const [tab, setTab] = useState<"open" | "done">(open.length || petitions.length === 0 ? "open" : "done");
  const list = petitions.filter((p) => (p.status === "open") === (tab === "open"));
  const [sel, setSel] = useState<string | null>(null);
  const cur = list.find((p) => p.id === sel) ?? list[0];
  const pick = (t: "open" | "done") => { setTab(t); setSel(null); };

  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label="Filter petitions" className="flex flex-wrap gap-1.5">
        {([["open", `Open (${open.length})`], ["done", `Decided (${petitions.length - open.length})`]] as const).map(([v, l]) => (
          <button key={v} type="button" aria-pressed={tab === v} onClick={() => pick(v)} className={`${SEG} ${tab === v ? "bg-asa-navy text-white" : "bg-white text-asa-navy"}`}>{l}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-5">
        <section aria-label="Petition list" className="min-w-0 flex-[1_1_290px] overflow-hidden rounded-xl border bg-card">
          {list.map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === cur?.id} onClick={() => setSel(p.id)}
              className={`block min-h-21 w-full border-b px-4 py-3 text-left last:border-0 ${p.id === cur?.id ? "bg-[#e2ecf6]" : "bg-card hover:bg-accent"}`}>
              <strong>{p.entry_label}</strong><br />
              <span className="text-sm text-muted-foreground">{p.category_name}</span><br />
              <span className="text-sm font-semibold">{STATE[p.status]}</span>
            </button>
          ))}
          {!list.length && <p className="px-4.5 py-6">No petitions here.</p>}
        </section>

        {cur && (
          <section key={cur.id} aria-label="Petition details" className="flex min-w-0 flex-[2.4_1_460px] flex-col gap-5 rounded-xl border bg-card p-6">
            <div>
              <h2 className="text-[22px] leading-tight font-bold">Is {cur.entry_label} above this level?</h2>
              <p className="mt-1 text-muted-foreground">{cur.category_name}. Filed {moment(cur.created_at)} by {cur.petitioner_name} ({cur.petitioner_contact}).</p>
            </div>
            <div>
              <h3 className="mb-1.5 font-bold">What was reported</h3>
              <p className="whitespace-pre-line">{cur.reason}</p>
              {cur.has_photo && <a href={`/staff/petition-photo/${cur.id}`} target="_blank" rel="noreferrer" className="flex min-h-11 items-center font-bold text-asa-link underline">Open the picture</a>}
            </div>
            {cur.status === "open" ? (
              <ActionForm action={decidePetition} className="flex flex-col gap-2 border-t pt-4.5">
                <input type="hidden" name="petition" value={cur.id} />
                <label htmlFor="why" className="font-bold">Reason for your decision</label>
                <textarea id="why" name="note" rows={3} required minLength={5} aria-describedby="whyh" className="w-full rounded-lg border border-[#858cab] bg-white px-3 py-2.5 text-base text-asa-navy" />
                <span id="whyh" className="text-sm text-muted-foreground">Kept with the petition. Write what you checked.</span>
                <div className="mt-1.5 flex flex-wrap gap-2.5">
                  <button type="submit" name="status" value="dismissed" className={`${BTN} bg-asa-navy text-white`}>Player can stay</button>
                  <button type="submit" name="status" value="upheld" className={`${BTN} border border-[#a3271f] bg-white text-[#a3271f]`}>Player is above this level</button>
                </div>
              </ActionForm>
            ) : (
              <div className="flex flex-col gap-3 border-t pt-4.5">
                <div><h3 className="mb-1 font-bold">{STATE[cur.status]}</h3>{cur.decision_note && <p>{cur.decision_note}</p>}</div>
                <ActionForm action={reopenPetition} className="flex flex-wrap items-end gap-2.5">
                  <input type="hidden" name="petition" value={cur.id} />
                  <label className="grid min-w-56 flex-1 gap-1.5 font-semibold">Reason for reopening (kept in the history)
                    <input name="reason" required minLength={5} className="min-h-11 rounded-lg border border-[#858cab] bg-white px-3 font-normal text-asa-navy" /></label>
                  <button type="submit" className={`${BTN} border border-asa-navy bg-white text-asa-navy`}>Reopen petition</button>
                </ActionForm>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
