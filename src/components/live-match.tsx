"use client";

import { useEffect, useState } from "react";

/** A small shuttlecock: marks the server (solid) and the receiver (outline) beside their names. */
export function ShuttleMark({ receiver = false, className = "" }: { receiver?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`inline-block shrink-0 ${className}`}>
      <g fill={receiver ? "none" : "currentColor"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M6 3 L18 3 L14.5 14 L9.5 14 Z" />
        <circle cx="12" cy="18" r="3.4" />
      </g>
    </svg>
  );
}

/** Time since play started, mm:ss (h:mm:ss after an hour), in red, ticking every second. */
export function MatchTimer({ since, className = "" }: { since: string | null; className?: string }) {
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
  return <span role="timer" aria-label={`Playing for ${text}`} className={`font-bold tabular-nums text-asa-red ${className}`}>{now == null ? "--:--" : text}</span>;
}
