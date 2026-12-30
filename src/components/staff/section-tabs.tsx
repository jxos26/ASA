"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

// A list of sections on the left; only the chosen one shows on the right (design board 8, Settings).
// Panels are marked data-sec="key [key…]". Hidden panels stay in the page, so a form spread over several sections
// still sends all its fields when saved.
export type Sec = { key: string; label: string; info?: string; danger?: boolean };

/** `jump` opens a section from the address: {"#fees": "pay"} opens Payment for /settings#fees. */
export function SectionTabs({ sections, jump = {}, start, across, label = "Settings sections", children }:
  { sections: Sec[]; jump?: Record<string, string>; start?: string; across?: boolean; label?: string; children: ReactNode }) {
  const [on, setOn] = useState(start ?? sections[0]?.key);
  const scope = useId().replace(/[^a-zA-Z0-9_-]/g, "");   // hide only this set's panels
  useEffect(() => {
    const go = () => { const k = jump[window.location.hash]; if (k) setOn(k); };   // the address is only known in the browser
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);           // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-tabs={scope} className={`flex gap-5 ${across ? "flex-col" : "flex-wrap items-start"}`}>
      <style>{`[data-tabs="${scope}"] [data-sec]:not([data-sec~="${on}"]){display:none}`}</style>
      <nav aria-label={label} className={across ? "grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2" : "flex flex-[1_1_190px] flex-col gap-0.5 rounded-xl border bg-card p-2"}>
        {sections.map((s) => (
          <button key={s.key} type="button" aria-pressed={s.key === on} onClick={() => setOn(s.key)}
            className={`min-h-12 rounded-lg px-3 py-1.5 text-left leading-snug ${across ? "border" : "font-semibold"} ${s.key === on ? "border-asa-navy bg-asa-navy text-white" : s.danger ? "border-[#aeb4cb] bg-card text-[#a3271f] hover:bg-accent" : "border-[#aeb4cb] bg-card hover:bg-accent"}`}>
            {across ? <strong>{s.label}</strong> : s.label}{s.info && <><br /><span className="text-sm font-medium">{s.info}</span></>}
          </button>
        ))}
      </nav>
      <div className={`flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-6 ${across ? "" : "flex-[4_1_480px]"}`}>{children}</div>
    </div>
  );
}
