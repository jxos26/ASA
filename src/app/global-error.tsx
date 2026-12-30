"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Shown only if the whole site fails to render. Reports the error (Sentry) and offers a way back.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#060642", color: "#fff", fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <main style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ opacity: 0.8, margin: "0 0 20px" }}>The problem was reported to Arimao Sports Academy. Try again, or come back in a minute.</p>
          <button type="button" onClick={reset} style={{ minHeight: 48, padding: "0 20px", borderRadius: 8, border: 0, background: "#E5E32B", color: "#060642", fontWeight: 700, fontSize: 16 }}>Try again</button>
        </main>
      </body>
    </html>
  );
}
