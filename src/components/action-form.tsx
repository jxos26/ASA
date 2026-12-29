"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { ActionState } from "@/lib/asa";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * A form that runs a Server Action and shows what happened right next to it.
 * `confirm` asks first, for actions that are hard to undo.
 * `keep` leaves the fields as they are after saving (React otherwise resets the form, and selects jump back to their first value).
 */
export function ActionForm({ action, children, className, confirm, keep }: { action: Action; children: ReactNode; className?: string; confirm?: string; keep?: boolean }) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className={className} onSubmit={(e) => {
      if (confirm && !window.confirm(confirm)) return e.preventDefault();
      if (keep) { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => run(fd)); }
    }}>
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {state.error && <p role="alert" className="basis-full text-sm text-destructive">{state.error}</p>}
      {state.ok && !state.error && <p role="status" className="basis-full text-sm text-asa-ok">{state.ok}</p>}
    </form>
  );
}
