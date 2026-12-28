"use client";

import { useEffect, useState } from "react";

const UNITS = [["Days", 86400], ["Hours", 3600], ["Mins", 60], ["Secs", 1]] as const;

/** Days, hours, minutes and seconds until `to`. Shows dashes until it runs in the browser (no server/browser clock mismatch). */
export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  const left = now == null ? null : Math.max(0, Math.floor((Date.parse(to) - now) / 1000));
  if (left === 0) return <p className="text-lg font-semibold">Play has started.</p>;
  return (
    <div className="grid grid-cols-4 gap-2" role="timer" aria-label="Time until play starts">
      {UNITS.map(([label, s], i) => {
        const v = left == null ? null : Math.floor(i === 0 ? left / s : (left % UNITS[i - 1][1]) / s);
        return (
          <div key={label} className="rounded-lg bg-white/10 px-1 py-3 text-center ring-1 ring-white/15">
            <span className="block text-3xl font-extrabold tabular-nums [font-stretch:85%]">{v == null ? "--" : String(v).padStart(2, "0")}</span>
            <span className="text-xs text-white/70">{label}</span>
          </div>
        );
      })}
    </div>
  );
}
