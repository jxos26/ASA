"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Marks each [data-reveal] wrapper inside with data-in once it scrolls into view (the wrapper itself is never
 * hidden, so the browser can see it arrive), so its wipe and line drawing play once,
 * as a timed animation that always finishes (globals.css .reveal). Without JavaScript the scenes simply show.
 */
export function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !("IntersectionObserver" in window)) return;
    root.classList.add("reveal");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).dataset.in = ""; io.unobserve(e.target); }
    }, { threshold: 0.25 });
    root.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
