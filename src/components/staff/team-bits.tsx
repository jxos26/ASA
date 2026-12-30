"use client";

import { useState } from "react";

// Small browser parts of Team and roles: copy the staff sign-up link, and a role picker that saves as soon as it changes.
export function CopySignUp() {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="min-h-11 rounded-lg bg-asa-navy px-4.5 font-bold text-white"
      onClick={async () => { await navigator.clipboard.writeText(`${location.origin}/sign-up`); setDone(true); }}>
      {done ? "Link copied" : "Copy sign-up link"}
    </button>
  );
}

export function RoleSelect({ label, defaultValue, options }: { label: string; defaultValue: string; options: [string, string][] }) {
  return (
    <select name="role" aria-label={label} defaultValue={defaultValue} onChange={(e) => e.currentTarget.form?.requestSubmit()}
      className="min-h-11 flex-1 rounded-lg border border-[#858cab] bg-white px-2.5 font-semibold text-asa-navy">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
