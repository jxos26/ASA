"use client";

import { useActionState, useState } from "react";
import { callToCourt, undoCourt, type CourtState } from "@/app/staff/actions";

// Match Control's court-first flow: choose a match in "Up next", then press "Put match here" on a free court.
// The last call can be undone. Scores and courts refresh by themselves (LiveRefresh on the page).
export type CourtCard = { court: string; state: "free" | "live" | "called" | "late"; a?: string; b?: string; score?: string; umpire?: string };
export type QueueRow = { id: string; version: number; time: string; a: string; b: string; cat: string; note: string; arrived: boolean; busy?: boolean; court: string; at: string };

const CARD = {
  free: "border-asa-navy bg-card",
  live: "border-asa-navy bg-asa-navy text-white",
  called: "border-asa-link bg-asa-blue/10",
  late: "border-destructive bg-destructive/10",
} as const;
const STATE = { free: "Free", live: "Live", called: "Called", late: "Late" } as const;

export function CourtCall({ courts, queue }: { courts: CourtCard[]; queue: QueueRow[] }) {
  const [sel, setSel] = useState<string | null>(queue.find((q) => q.arrived)?.id ?? queue[0]?.id ?? null);
  const [readyOnly, setReadyOnly] = useState(false);
  const [state, call, calling] = useActionState<CourtState, FormData>(callToCourt, {});
  const [undone, undo, undoing] = useActionState<CourtState, FormData>(undoCourt, {});
  const m = queue.find((q) => q.id === sel);
  const shown = queue.filter((q) => !readyOnly || q.arrived);
  const free = courts.filter((c) => c.state === "free").map((c) => c.court);
  const msg = state.error ? state : undone.error || undone.ok ? undone : state;
  const canUndo = !!state.undo && !undone.ok;

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className={`flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-2 ${msg.error ? "bg-destructive/10 text-destructive" : msg.ok ? "bg-asa-ok/15" : "bg-muted"}`}>
        <span className="font-semibold">{msg.error ?? msg.ok ?? (free.length ? `Free now: Court ${free.join(", ")}.` : "Every court is busy.")}</span>
        {canUndo && (
          <form action={undo}>
            {(["match", "version", "court", "at"] as const).map((k) => <input key={k} type="hidden" name={k} value={String(state.undo![k])} />)}
            <button type="submit" disabled={undoing} className="min-h-11 px-3 font-bold underline">Undo</button>
          </form>
        )}
      </div>

      <section aria-labelledby="courts-h">
        <h2 id="courts-h" className="mb-3 text-xl font-bold">Courts</h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2.5">
          {courts.map((c) => (
            <li key={c.court} className={`flex min-h-40 flex-col justify-between gap-2 rounded-xl border-2 p-3 ${CARD[c.state]}`}>
              <div className="flex items-baseline justify-between gap-2"><h3 className="font-bold">Court {c.court}</h3><span className="text-sm font-semibold">{STATE[c.state]}</span></div>
              {c.state === "free" ? (
                <form action={call}>
                  <input type="hidden" name="match" value={m?.id ?? ""} /><input type="hidden" name="version" value={m?.version ?? 0} />
                  <input type="hidden" name="court" value={c.court} /><input type="hidden" name="label" value={m ? `${m.a} vs ${m.b}` : ""} />
                  <input type="hidden" name="was_court" value={m?.court ?? ""} /><input type="hidden" name="was_at" value={m?.at ?? ""} />
                  <button type="submit" disabled={!m || calling} aria-label={m ? `Put ${m.a} vs ${m.b} on Court ${c.court}` : `Court ${c.court}: choose a match first`}
                    className="min-h-12 w-full rounded-lg bg-asa-navy font-bold text-white disabled:opacity-50">Put match here</button>
                </form>
              ) : (
                <>
                  <p className="text-sm leading-snug"><span className="block">{c.a}</span><span className="block">{c.b}</span></p>
                  <p className="flex items-end justify-between gap-2 text-sm">{c.umpire ?? "No umpire yet"}{c.score && <strong className="text-2xl tabular-nums">{c.score}</strong>}</p>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="next-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="next-h" className="text-xl font-bold">Up next</h2><p className="text-sm text-muted-foreground">Choose a match, then a free court.</p></div>
          <div role="group" aria-label="Filter matches" className="flex gap-1.5">
            {([[false, "All"], [true, "Everyone here"]] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={readyOnly === v} onClick={() => setReadyOnly(v)}
                className={`min-h-11 rounded-lg border border-asa-navy px-3 text-sm font-semibold ${readyOnly === v ? "bg-asa-navy text-white" : "bg-background"}`}>{label}</button>
            ))}
          </div>
        </div>
        {shown.length ? (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {shown.map((q) => (
              <li key={q.id}>
                <button type="button" aria-pressed={q.id === sel} onClick={() => setSel(q.id)}
                  className={`flex min-h-16 w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left ${q.id === sel ? "bg-asa-yellow/40" : "hover:bg-accent"}`}>
                  <strong className="w-20 shrink-0">{q.time}</strong>
                  <span className="min-w-0 flex-1 basis-60"><strong>{q.a}</strong> vs <strong>{q.b}</strong><span className="block text-sm text-muted-foreground">{q.cat}</span></span>
                  <span className={`basis-48 text-sm font-semibold ${q.busy ? "text-destructive" : q.arrived ? "text-asa-ok" : "text-muted-foreground"}`}>{q.note}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl border bg-card p-5 text-muted-foreground">{queue.length ? "No match has everyone checked in yet." : "No match is ready to play. Matches show here when both sides are known."}</p>}
      </section>
    </div>
  );
}
