"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { signIn, signUp, type SignInState } from "@/app/(site)/sign-in/actions";

// Staff sign in and "ask for an account" on one badminton court (design: "ASA staff sign-in redesign"). The form you
// are using takes one half; the ASA shuttle flies over the net when you switch. On phones the halves stack.
type Mode = "signin" | "request";
const YELLOW = "#E8F03A", NAVY = "#060642", COURT = "#2430D8", INK = "#45476F";

const CSS = `
.asa-court{display:grid;grid-template-columns:5.67% 29.55% 1fr 29.55% 5.67%;grid-template-rows:7.5fr 85fr 7.5fr;min-height:780px}
.asa-left{grid-column:2;grid-row:2}.asa-right{grid-column:4;grid-row:2}
.asa-court :focus-visible{outline:3px solid #FF7A66;outline-offset:3px}
.asa-shuttle{position:absolute;top:13%;width:190px;margin-left:-95px;transition:left .9s cubic-bezier(.3,.1,.3,1);pointer-events:none}
.asa-arcA{animation:asaA .9s}.asa-arcB{animation:asaB .9s}
@keyframes asaA{from{transform:translateY(60px) rotate(-50deg)}50%{transform:translateY(-90px) rotate(-20deg)}to{transform:none}}
@keyframes asaB{from{transform:translateY(60px) rotate(50deg)}50%{transform:translateY(-90px) rotate(20deg)}to{transform:none}}
@media (max-width:1099px){
.asa-court{display:flex;flex-direction:column;min-height:0;border:3px solid #fff}
.asa-lines{display:none}
.asa-on{order:1}.asa-net{order:2;position:static!important;width:auto!important;height:14px!important;transform:none!important;translate:none!important;left:auto!important}.asa-off{order:3;min-height:250px}
.asa-shuttle{left:auto!important;right:14px;top:auto;bottom:14px;width:96px;margin:0;transition:none}
}
@media (prefers-reduced-motion:reduce){.asa-shuttle{transition:none}.asa-arcA,.asa-arcB{animation:none}}
`;

/** The ASA shuttle (public/brand/shuttle.svg); the cork points right, the way it flies. */
function Shuttle() {
  return (
    <svg viewBox="36 26 478 362" aria-hidden="true" style={{ display: "block", width: "100%" }}>
      <path d="M440 215.5Q360.4 81.2 324.2 33.1A21 21 0 0 0 291.1 59Q329 105.8 440 215.5Z" fill="#8FB962" />
      <path d="M440 230.5Q249.9 97.2 171.5 53.8A30 30 0 0 0 143.4 106.8Q223.2 147.5 440 230.5Z" fill="#E35852" />
      <path d="M440 245.5Q176.4 195.6 73.2 186.8A33 33 0 0 0 68.6 252.6Q172.1 258.2 440 245.5Z" fill="#3AA3E8" />
      <path d="M440 260.5Q239.1 308.4 163.6 334.5A25 25 0 0 0 180.7 381.5Q255.3 353 440 260.5Z" fill="#8C409A" />
      <path d="M436 196h14v84h-14zM456 192h10a46 46 0 0 1 0 92h-10z" fill="#E5E32B" />
    </svg>
  );
}

const field = "box-border h-[50px] w-full border-2 border-[#060642] bg-white px-3.5 text-[#060642] outline-none";
const big = "h-[54px] px-6 text-lg font-bold";

function SignInCard({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="flex flex-1 flex-col justify-between gap-10 bg-white p-8 text-[#060642]">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-3.5">
        <h1 className="text-[clamp(56px,8vw,92px)] leading-[0.88] font-extrabold tracking-[-0.015em] [font-stretch:75%]">Staff<br />sign in</h1>
        <p style={{ color: INK }}>For ASA coaches, organizers and umpires. Players do not need an account.</p>
      </div>
      <div className="flex flex-col gap-[18px]">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="si-email" className="font-semibold">Email</label>
          <input id="si-email" name="email" type="email" required autoComplete="username" defaultValue={state.email} className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="si-pass" className="font-semibold">Password</label>
          <div className="relative">
            <input id="si-pass" name="password" type={show ? "text" : "password"} required autoComplete="current-password" className={`${field} pr-[72px]`} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}
              className="absolute top-[3px] right-[3px] h-11 bg-white px-3 font-semibold" style={{ color: COURT }}>{show ? "Hide" : "Show"}</button>
          </div>
        </div>
        {state.error && <p role="alert" className="font-semibold text-[#B3261E]">{state.error}</p>}
        <button type="submit" disabled={pending} className={`${big} text-white disabled:opacity-70`} style={{ background: NAVY }}>{pending ? "Signing in…" : "Sign in"}</button>
      </div>
    </form>
  );
}

function RequestCard({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState<SignInState & { done?: boolean }, FormData>(signUp, {});
  if (state.done) {
    return (
      <div role="status" className="flex flex-1 flex-col justify-between gap-8 bg-white p-8 text-[#060642]">
        <h1 className="text-[clamp(52px,6vw,72px)] leading-[0.92] font-extrabold [font-stretch:75%]">Request sent</h1>
        <div className="flex flex-col gap-[18px]">
          <p className="text-lg [overflow-wrap:anywhere]">Check {state.email} for a link to confirm your email. Then the administrator or a coach approves your account, and you can sign in.</p>
          <button type="button" onClick={onDone} className={`${big} text-white`} style={{ background: NAVY }}>Back to sign in</button>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-1 flex-col justify-between gap-7 bg-white p-8 text-[#060642]">
      <h1 className="text-[clamp(44px,5vw,60px)] leading-[0.92] font-extrabold tracking-[-0.01em] [font-stretch:75%]">Ask for an account</h1>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rq-name" className="font-semibold">Full name</label>
          <input id="rq-name" name="name" type="text" required autoComplete="name" className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rq-email" className="font-semibold">Email</label>
          <input id="rq-email" name="email" type="email" required autoComplete="email" defaultValue={state.email} className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rq-pass" className="font-semibold">Password (at least 10 characters)</label>
          <input id="rq-pass" name="password" type="password" required minLength={10} autoComplete="new-password" className={field} />
        </div>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="p-0 font-semibold">Your role</legend>
          <div className="flex flex-wrap gap-x-[18px]">
            {([["coach", "Coach"], ["organizer", "Organizer"], ["umpire", "Umpire"]] as const).map(([v, l]) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-center gap-1.5">
                <input type="radio" name="role" value={v} required className="m-0 size-5" style={{ accentColor: COURT }} />{l}
              </label>
            ))}
          </div>
        </fieldset>
        {state.error && <p role="alert" className="font-semibold text-[#B3261E]">{state.error}</p>}
        <button type="submit" disabled={pending} className={`${big} text-white disabled:opacity-70`} style={{ background: NAVY }}>{pending ? "Sending…" : "Send request"}</button>
      </div>
    </form>
  );
}

function Invite({ title, text, button, onClick }: { title: string; text: string; button: string; onClick: () => void }) {
  return (
    <div className="mt-auto box-border flex min-h-[50%] flex-col items-start gap-3.5 p-7 text-white">
      <h2 className="text-[44px] leading-[0.98] font-extrabold [font-stretch:75%]">{title}</h2>
      <p className="max-w-[30ch]">{text}</p>
      <button type="button" onClick={onClick} className={big} style={{ background: YELLOW, color: NAVY }}>{button}</button>
    </div>
  );
}

export function StaffAccess({ start, next = "/staff" }: { start: Mode; next?: string }) {
  const [mode, setMode] = useState<Mode>(start);
  const [moved, setMoved] = useState(false);              // the shuttle only flies after a switch, not on arrival
  const shown = useRef<Mode>(start);                      // the half on screen before this render
  const signin = mode === "signin";

  // keep the address in step (Back works) and put the cursor in the first field, only after a switch
  useEffect(() => {
    if (shown.current === mode) return;
    shown.current = mode;
    window.history.replaceState(null, "", signin ? `/sign-in${next !== "/staff" ? `?next=${encodeURIComponent(next)}` : ""}` : "/sign-up");
    document.getElementById(signin ? "si-email" : "rq-name")?.focus();
  }, [mode, signin, next]);
  const go = (m: Mode) => { setMoved(true); setMode(m); };

  return (
    <main className="asa-dark flex-1 px-[clamp(12px,3vw,40px)] pt-5 pb-10">
      <style>{CSS}</style>
      <div className="asa-court relative mx-auto max-w-[1400px]" style={{ background: COURT }}>
        <svg className="asa-lines absolute inset-0 h-full w-full" aria-hidden="true" viewBox="0 0 1340 800" preserveAspectRatio="none">
          <g fill="none" stroke="#fff" strokeWidth="4">
            <rect x="2" y="2" width="1336" height="796" vectorEffect="non-scaling-stroke" />
            <path d="M0 60H1340M0 740H1340M76 0V800M1264 0V800M472 0V800M868 0V800M76 400H472M868 400H1264" vectorEffect="non-scaling-stroke" />
            <path d={signin ? "M486 330C600 70 820 50 975 170" : "M854 330C740 70 520 50 365 170"} stroke={YELLOW} strokeWidth="3" strokeDasharray="2 12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
        <div className="asa-net absolute top-[-10px] left-1/2 h-[calc(100%+20px)] w-3.5 -translate-x-1/2" aria-hidden="true"
          style={{ backgroundColor: NAVY, backgroundImage: "repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 6px),repeating-linear-gradient(-45deg,#fff 0 1px,transparent 1px 6px)", outline: "2px solid #fff" }} />

        <section className={`asa-left relative flex flex-col ${signin ? "asa-on" : "asa-off"}`}>
          {signin ? <SignInCard next={next} />
            : <Invite title="Already have an account?" text="Go back and sign in with your email and password." button="Sign in" onClick={() => go("signin")} />}
        </section>
        <section className={`asa-right relative flex flex-col ${signin ? "asa-off" : "asa-on"}`}>
          {signin ? <Invite title="New to the staff?" text="Tell us your name and your role." button="Ask for an account" onClick={() => go("request")} />
            : <RequestCard onDone={() => go("signin")} />}
        </section>

        <div className="asa-shuttle" aria-hidden="true" style={{ left: signin ? "79.5%" : "20.5%" }}>
          <div key={mode} className={moved ? (signin ? "asa-arcA" : "asa-arcB") : ""}>
            <div style={{ transform: signin ? "rotate(30deg)" : "scaleX(-1) rotate(30deg)" }}><Shuttle /></div>
          </div>
        </div>
      </div>
      <p className="mx-auto mt-4 max-w-[1400px] text-sm text-white/70">Players: see the tournaments and live scores on the <Link href="/tournaments" className="text-white underline">Tournaments</Link> page. No account needed.</p>
    </main>
  );
}
