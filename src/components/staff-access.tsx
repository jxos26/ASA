"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { signIn, signUp, type SignInState } from "@/app/(site)/sign-in/actions";

// Staff sign in and "request access" (design: "ASA staff sign-in redesign", v2): one card on faint court lines that
// turns over between the two forms. The switch above it shows which side you are on.
type Mode = "signin" | "request";
const INK = "#55577A";

const CSS = `
.sa-flip{transition:transform .75s cubic-bezier(.45,.05,.2,1)}
.sa-face{backface-visibility:hidden;-webkit-backface-visibility:hidden}
.sa-thumb{transition:transform .45s cubic-bezier(.45,.05,.2,1)}
.sa :focus-visible{outline:2px solid #3D5BB8;outline-offset:2px}
@media (max-width:799px){.sa-lines{display:none}}
@media (prefers-reduced-motion:reduce){.sa-flip,.sa-thumb,.sa-face{transition:none!important}}
`;

/** The ASA shuttle (public/brand/shuttle.svg), cork down to the right like the design's mark. */
const Mark = () => (
  <div aria-hidden className="mb-5 w-[52px]">
    <svg viewBox="36 26 478 362" className="block w-full rotate-[35deg]">
      <path d="M440 215.5Q360.4 81.2 324.2 33.1A21 21 0 0 0 291.1 59Q329 105.8 440 215.5Z" fill="#8FB962" />
      <path d="M440 230.5Q249.9 97.2 171.5 53.8A30 30 0 0 0 143.4 106.8Q223.2 147.5 440 230.5Z" fill="#E35852" />
      <path d="M440 245.5Q176.4 195.6 73.2 186.8A33 33 0 0 0 68.6 252.6Q172.1 258.2 440 245.5Z" fill="#3AA3E8" />
      <path d="M440 260.5Q239.1 308.4 163.6 334.5A25 25 0 0 0 180.7 381.5Q255.3 353 440 260.5Z" fill="#8C409A" />
      <path d="M436 196h14v84h-14zM456 192h10a46 46 0 0 1 0 92h-10z" fill="#E5E32B" />
    </svg>
  </div>
);

const field = "box-border h-12 w-full rounded-md border border-[#8A8CA8] bg-white px-3.5 text-asa-navy";
const label = "text-[15px] font-semibold";
const submit = "h-12 rounded-md bg-asa-navy font-semibold text-white disabled:opacity-70";
const face = "sa-face col-start-1 row-start-1 box-border flex min-w-0 flex-col rounded-xl border border-[#DDDFEB] bg-white p-[clamp(24px,6vw,40px)]";
const title = "mb-2 text-4xl leading-[1.1] font-bold [font-stretch:85%]";

function SignInFace({ next, on }: { next: string; on: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <div className={face} style={{ visibility: on ? "visible" : "hidden", transition: on ? "none" : "visibility 0s linear .75s" }} aria-hidden={!on}>
      <Mark />
      <div className="flex flex-1 flex-col">
        <h1 className={title}>Staff sign in</h1>
        <p className="mb-7" style={{ color: INK }}>For ASA coaches, organizers and umpires.</p>
        <form action={action} className="flex flex-col gap-4.5">
          <input type="hidden" name="next" value={next} />
          <div className="flex flex-col gap-1.5"><label htmlFor="si-email" className={label}>Email</label>
            <input id="si-email" name="email" type="email" required autoComplete="username" defaultValue={state.email} className={field} /></div>
          <div className="flex flex-col gap-1.5"><label htmlFor="si-pass" className={label}>Password</label>
            <input id="si-pass" name="password" type="password" required autoComplete="current-password" className={field} /></div>
          {state.error && <p role="alert" className="font-semibold text-[#B3261E]">{state.error}</p>}
          <button type="submit" disabled={pending} className={`${submit} mt-1.5`}>{pending ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="mt-auto pt-6" style={{ color: INK }}>Players do not need an account.</p>
      </div>
    </div>
  );
}

function RequestFace({ on, back }: { on: boolean; back: () => void }) {
  const [state, action, pending] = useActionState<SignInState & { done?: boolean }, FormData>(signUp, {});
  return (
    <div className={face} style={{ transform: "rotateY(180deg)", visibility: on ? "visible" : "hidden", transition: on ? "none" : "visibility 0s linear .75s" }} aria-hidden={!on}>
      <Mark />
      {state.done ? (
        <div role="status">
          <h2 className={title}>Request sent</h2>
          <p className="mb-7 [overflow-wrap:anywhere]" style={{ color: INK }}>Check {state.email} for a link to confirm your email. Then the administrator or a coach approves your account, and you can sign in.</p>
          <button type="button" onClick={back} className={`${submit} w-full`}>Back to sign in</button>
        </div>
      ) : (
        <div>
          <h2 className={title}>Request access</h2>
          <p className="mb-7" style={{ color: INK }}>For new coaches, organizers and umpires.</p>
          <form action={action} className="flex flex-col gap-4.5">
            <div className="flex flex-col gap-1.5"><label htmlFor="rq-name" className={label}>Full name</label>
              <input id="rq-name" name="name" type="text" required autoComplete="name" className={field} /></div>
            <div className="flex flex-col gap-1.5"><label htmlFor="rq-email" className={label}>Email</label>
              <input id="rq-email" name="email" type="email" required autoComplete="email" defaultValue={state.email} className={field} /></div>
            <div className="flex flex-col gap-1.5"><label htmlFor="rq-pass" className={label}>Password (at least 10 characters)</label>
              <input id="rq-pass" name="password" type="password" required minLength={10} autoComplete="new-password" className={field} /></div>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className={`p-0 ${label}`}>Your role</legend>
              <div className="flex flex-wrap gap-x-5.5">
                {([["coach", "Coach"], ["organizer", "Organizer"], ["umpire", "Umpire"]] as const).map(([v, l]) => (
                  <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2">
                    <input type="radio" name="role" value={v} required className="m-0 size-[18px] accent-asa-navy" />{l}
                  </label>
                ))}
              </div>
            </fieldset>
            {state.error && <p role="alert" className="font-semibold text-[#B3261E]">{state.error}</p>}
            <button type="submit" disabled={pending} className={submit}>{pending ? "Sending…" : "Send request"}</button>
          </form>
        </div>
      )}
    </div>
  );
}

export function StaffAccess({ start, next = "/staff" }: { start: Mode; next?: string }) {
  const [mode, setMode] = useState<Mode>(start);
  const shown = useRef<Mode>(start);                      // the side on screen before this render
  const signin = mode === "signin";

  // keep the address in step and put the cursor in the first field, only after a switch
  useEffect(() => {
    if (shown.current === mode) return;
    shown.current = mode;
    window.history.replaceState(null, "", signin ? `/sign-in${next !== "/staff" ? `?next=${encodeURIComponent(next)}` : ""}` : "/sign-up");
    const t = setTimeout(() => document.getElementById(signin ? "si-email" : "rq-name")?.focus({ preventScroll: true }), 760);
    return () => clearTimeout(t);
  }, [mode, signin, next]);

  const tab = (m: Mode, text: string) => (
    <button type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
      className={`relative h-[46px] flex-1 rounded-lg font-semibold transition-colors duration-300 ${mode === m ? "text-white" : "text-[#45476F]"}`}>{text}</button>
  );

  return (
    <main className="sa relative flex flex-1 items-start justify-center bg-[#F4F5FA] px-4 py-18 text-asa-navy">
      <style>{CSS}</style>
      <svg className="sa-lines absolute inset-0 h-full w-full" aria-hidden viewBox="0 0 1340 700" preserveAspectRatio="none">
        <path d="M80 40H1260V660H80ZM80 88H1260M80 612H1260M150 40V660M1190 40V660M400 88V612M940 88V612M150 350H400M940 350H1190" fill="none" stroke="#E4E6F0" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative flex w-full max-w-[440px] flex-col gap-4">
        <div role="group" aria-label="Choose a form" className="relative z-[1] flex rounded-xl bg-[#E4E6F0] p-1">
          <div aria-hidden className="sa-thumb absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-asa-navy" style={{ transform: signin ? "translateX(0)" : "translateX(100%)" }} />
          {tab("signin", "Sign in")}
          {tab("request", "Request access")}
        </div>
        <div style={{ perspective: 2400 }}>
          <div className="sa-flip grid grid-cols-[minmax(0,1fr)] [transform-style:preserve-3d]" style={{ transform: signin ? "rotateY(0deg)" : "rotateY(180deg)" }}>
            <SignInFace next={next} on={signin} />
            <RequestFace on={!signin} back={() => setMode("signin")} />
          </div>
        </div>
      </div>
    </main>
  );
}
