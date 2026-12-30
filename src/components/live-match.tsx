"use client";

import { useEffect, useState } from "react";

/** The ASA shuttle (public/brand/shuttle.svg) drawn small: same feathers and cork, without the brush texture and
 *  feather lines (invisible at icon size). Marks the server beside their name. Size it by height (h-4, h-[0.85em]). */
export function ShuttleMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="36 26 478 362" aria-hidden="true" className={`inline-block aspect-[478/362] w-auto shrink-0 ${className}`}>
      <path d="M440 215.5Q360.4 81.2 324.2 33.1A21 21 0 0 0 291.1 59Q329 105.8 440 215.5Z" fill="#8FB962" />
      <path d="M440 230.5Q249.9 97.2 171.5 53.8A30 30 0 0 0 143.4 106.8Q223.2 147.5 440 230.5Z" fill="#E35852" />
      <path d="M440 245.5Q176.4 195.6 73.2 186.8A33 33 0 0 0 68.6 252.6Q172.1 258.2 440 245.5Z" fill="#3AA3E8" />
      <path d="M440 260.5Q239.1 308.4 163.6 334.5A25 25 0 0 0 180.7 381.5Q255.3 353 440 260.5Z" fill="#8C409A" />
      <path d="M436 196h14v84h-14zM456 192h10a46 46 0 0 1 0 92h-10z" fill="#E5E32B" />
    </svg>
  );
}

/** The receiver's name gets this highlight (the server gets the shuttle). For dark backgrounds. */
export const RECEIVER = "rounded bg-white/20 px-1.5 text-white";

/** Time since play started, mm:ss (h:mm:ss after an hour), in red, ticking every second. */
export function MatchTimer({ since, className = "", plain = false }: { since: string | null; className?: string; plain?: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!since) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [since]);
  if (!since) return null;
  const s = now == null ? 0 : Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const text = `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(sec).padStart(2, "0")}`;
  return <span role="timer" aria-label={`Playing for ${text}`} className={`font-bold tabular-nums ${plain ? "" : "text-asa-red"} ${className}`}>{now == null ? "--:--" : text}</span>;
}
