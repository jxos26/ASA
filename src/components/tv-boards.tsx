"use client";

import type { CSSProperties, ReactNode } from "react";
import type { CourtMatch } from "@/components/court-board";
import { MatchTimer } from "@/components/live-match";
import { clock, localInput, roundName } from "@/lib/format";
import { currentServe, playersOf } from "@/lib/serve";
import type { Match } from "@/lib/types";

// The TV screens (design: "ASA live score TVs"). Drawn on a 1920 × 1080 canvas that scales to fit any screen
// (--u = one design pixel). The serving side is yellow; a shuttle marks the server, a racket the receiver.
const Y = "#e5e32b", NAVY = "#060642", PANEL = "#1d1d63", OFF = "#2a2a78", MUTED = "#b9b9e2", BLUE = "#5cb8f2", FREE = "#10104e";
const u = (n: number) => `calc(var(--u) * ${n})`;
const time = (ts: string | null) => (ts ? clock(localInput(ts).slice(11)) : "");
const short = (ts: string | null) => time(ts).replace(/ [AP]M$/, "");
const plainLabel = (l: string) => l.replace(/\s*\([^)]*\)/g, "");

/** The scaled 1920 × 1080 screen, centred on a navy background. */
export function TvFrame({ children }: { children: ReactNode }) {
  return (
    <div style={{ "--u": "min(calc(100vw / 1920), calc(100dvh / 1080))", background: NAVY } as CSSProperties} className="fixed inset-0 flex items-center justify-center overflow-hidden">
      <div style={{ width: u(1920), height: u(1080), background: NAVY, color: "#fff", fontVariantNumeric: "tabular-nums" }} className="flex flex-col overflow-hidden">
        {children}
      </div>
    </div>
  );
}

function Logo({ w }: { w: number }) {
  return (
    <svg role="img" aria-label="ASA" viewBox="60 60 865 340" style={{ width: u(w), height: u(w * 0.39), flex: "none" }}>
      <g fill="#fff"><path d="M65 393 180 70h30l110 323h-65L195 215 130 393z" /><path d="M662 393 777 70h30l112 323h-65L792 215 727 393z" /></g>
      <path d="M563 165A70 63 0 1 0 493 231A70 65 0 0 1 493 361" fill="none" stroke="#fff" strokeWidth="64" />
      <path d="M462 358 335 310a18 18 0 0 0 0 34z" fill="#3aa3e8" /><path d="M462 350 378 265a16 16 0 0 0-14 26z" fill="#e35852" />
      <path d="M468 340 428 260a11 11 0 0 0-16 12z" fill="#8fb962" /><path d="M460 368 358 363a11 11 0 0 0 0 22z" fill="#8c409a" />
      <path d="M478 334h10l-16 56h-12z M492 340v52h-22z" fill={Y} />
    </svg>
  );
}

/** The server's mark: the ASA shuttle with a navy cork (it sits on the yellow side). */
function Shuttle({ w, flip }: { w: number; flip?: boolean }) {
  return (
    <svg role="img" aria-label="Serving" viewBox="55 65 615 465" style={{ width: u(w), height: u(w * 0.76), flex: "none", transform: flip ? "scaleX(-1)" : undefined }}>
      <path d="M565 345 105 277A43 43 0 0 0 102 362z" fill="#1c7fc4" /><path d="M565 328 229 107A37 37 0 0 0 195 173z" fill="#e0443d" />
      <path d="M565 300 420 81A26 26 0 0 0 380 113z" fill="#4f8a2a" /><path d="M560 375 220 461A34 34 0 0 0 244 525z" fill="#8c409a" />
      <path d="M567 288h17v110h-17z M592 282a60 60 0 0 1 0 120z" fill={NAVY} />
    </svg>
  );
}

/** The receiver's mark: a racket. */
function Racket({ w, flip }: { w: number; flip?: boolean }) {
  return (
    <svg role="img" aria-label="Receiving" viewBox="0 0 100 60" fill="none" stroke="currentColor" style={{ width: u(w), height: u(w * 0.6), flex: "none", transform: flip ? "scaleX(-1)" : undefined }}>
      <ellipse cx="70" cy="30" rx="26" ry="20" strokeWidth="6" /><path d="M44 30H22" strokeWidth="5" /><path d="M24 30H4" strokeWidth="10" strokeLinecap="round" />
      <path d="M58 14v32M70 11v38M82 14v32M47 23h46M47 37h46" strokeWidth="2" />
    </svg>
  );
}

type Player = { name: string; tag: string };
/** A side's players, each with a small tag when the name carries a level ("Juan Cruz (Beg)"). */
function playersFrom(label: string): Player[] {
  const names = playersOf(label).length ? playersOf(label) : [label];
  return names.map((n) => {
    const m = n.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    return { name: m ? m[1] : n, tag: m ? m[2] : "" };
  });
}

/** The club line under a side's names ("ASA", or "Club one / Club two"); nothing when no club was given. */
function Club({ text, size, right, color, top, stretch = "92%" }: { text: string; size: number; right?: boolean; color?: string; top: number; stretch?: string }) {
  return text ? (
    <div style={{ marginTop: u(top), fontSize: u(size), lineHeight: 1.2, fontWeight: 600, fontStretch: stretch, textAlign: right ? "right" : "left", color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{text}</div>
  ) : null;
}

/** Who serves and receives right now (player 0 or 1 of side 1 or 2), when the umpire is scoring with the serve. */
function serveOf(m: Match) {
  const cur = m.games.at(-1) ?? [0, 0];
  const s = currentServe(m.serve, m.games.length);
  const g = m.serve?.games?.[Math.max(m.games.length, 1) - 1];
  return s && g && g.rallies.length === cur[0] + cur[1] ? s : null;
}

type Ctx = { labels: Record<string, string>; clubs: Record<string, string> };
const label = (c: Ctx, id: string | null) => (id ? c.labels[id] ?? "Withdrawn" : "To be decided");
const sides = (c: Ctx, m: Match) => [m.entry1_id, m.entry2_id].map((id) => playersFrom(label(c, id)));
const clubsOf = (c: Ctx, m: Match) => [m.entry1_id, m.entry2_id].map((id) => (id ? c.clubs[id] ?? "" : ""));

/** One player's line, with the serve or receive mark on the inside edge. */
function Name({ p, size, tag, mark, right }: { p: Player; size: number; tag: number; mark?: "srv" | "rcv"; right?: boolean }) {
  const icon = mark === "srv" ? <Shuttle w={size * 1.37} flip={right} /> : mark === "rcv" ? <Racket w={size * 1.37} flip={right} /> : null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: u(size * 0.32), justifyContent: right ? "flex-end" : "flex-start", minWidth: 0 }}>
      {right && icon}
      <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {p.name}{p.tag && <span style={{ fontSize: u(tag), fontWeight: 600, opacity: 0.8 }}> {p.tag}</span>}
      </div>
      {!right && icon}
    </div>
  );
}

const marks = (srv: ReturnType<typeof serveOf>, side: 1 | 2, p: number) =>
  srv?.server.side === side && srv.server.player === p ? "srv" as const : srv?.receiver.side === side && srv.receiver.player === p ? "rcv" as const : undefined;

// ------------------------------------------------------------------ the TV beside one court
export function CourtTv({ court, live, next, ...c }: Ctx & { court: string; live?: CourtMatch; next: CourtMatch[] }) {
  const m = live?.m;
  const first = !m ? next[0] : undefined;
  const queue = (m ? next : next.slice(1)).slice(0, m ? 3 : 2);
  return (
    <TvFrame>
      <header style={{ height: u(128), padding: `0 ${u(48)}`, gap: u(40) }} className="flex flex-none items-center">
        <h1 style={{ fontSize: u(84), lineHeight: 1, fontWeight: 800, fontStretch: "80%", whiteSpace: "nowrap" }}>Court {court}</h1>
        <div className="flex min-w-0 flex-1 flex-col" style={{ gap: u(4) }}>
          <div style={{ fontSize: u(34), lineHeight: 1.15, fontWeight: 700 }} className="truncate">{m ? live!.cat : "Court free"}</div>
          <div style={{ fontSize: u(26), lineHeight: 1.2, color: MUTED }} className="truncate">
            {m ? `${roundName(m, live!.last)}${m.games.length > 1 ? `. Game ${m.games.length} (earlier: ${m.games.slice(0, -1).map((g) => g.join("-")).join(", ")})` : ""}`
              : first?.m.scheduled_at ? `Next match starts at ${time(first.m.scheduled_at)}` : "Nothing else scheduled here yet"}
          </div>
        </div>
        {m && <MatchTimer since={m.started_at} plain className="text-[calc(var(--u)*72)] leading-none [font-stretch:85%]" />}
        <Logo w={168} />
      </header>

      {m ? <CourtLive m={m} c={c} /> : <CourtFree x={first} c={c} />}

      <footer style={{ height: u(196), padding: `0 ${u(48)}`, gap: u(40), gridTemplateColumns: `repeat(${m ? 3 : 2}, minmax(0, 1fr))` }} className="grid flex-none items-center">
        {queue.map((x, i) => (
          <div key={x.m.id} className="flex items-start" style={{ gap: u(24) }}>
            <div style={{ width: u(112), flex: "none" }}>
              <div style={{ fontSize: u(24), lineHeight: 1.2, fontWeight: 700, color: BLUE }}>{m && i === 0 ? "Next" : "Then"}</div>
              <div style={{ fontSize: u(48), lineHeight: 1.15, fontWeight: 700, fontStretch: "82%" }}>{short(x.m.scheduled_at) || "Soon"}</div>
            </div>
            <div style={{ fontSize: u(27), lineHeight: 1.28, fontWeight: 600, fontStretch: "92%" }} className="min-w-0">
              <div className="truncate">{plainLabel(label(c, x.m.entry1_id))}</div>
              <div className="truncate">{plainLabel(label(c, x.m.entry2_id))}</div>
              <div style={{ fontSize: u(23), marginTop: u(4), fontWeight: 500, color: MUTED }} className="truncate">{x.cat}</div>
            </div>
          </div>
        ))}
      </footer>
    </TvFrame>
  );
}

function CourtLive({ m, c }: { m: Match; c: Ctx }) {
  const srv = serveOf(m), cur = m.games.at(-1) ?? [0, 0], [a, b] = sides(c, m), club = clubsOf(c, m);
  const half = (side: 1 | 2) => {
    const serving = srv?.server.side === side, right = side === 2;
    const score = <div style={{ fontSize: u(580), lineHeight: u(420), fontWeight: 800, fontStretch: "78%", letterSpacing: "-0.03em" }}>{cur[side - 1]}</div>;
    const role = <div style={{ width: u(250), alignSelf: "flex-start", fontSize: u(46), lineHeight: 1.1, fontWeight: 700 }}>{srv ? (serving ? "Serving" : "Receiving") : ""}</div>;
    return (
      <section style={{ background: serving ? Y : PANEL, color: serving ? NAVY : "#fff", padding: right ? `${u(52)} ${u(48)} ${u(44)} ${u(56)}` : `${u(52)} ${u(56)} ${u(44)} ${u(48)}`, textAlign: right ? "right" : "left" }}
        className="flex min-w-0 flex-col justify-between">
        <div style={{ height: u(420) }} className="flex items-center justify-between">{right ? <>{score}{role}</> : <>{role}{score}</>}</div>
        <div style={{ fontSize: u(82), lineHeight: 1.12, fontWeight: 700, fontStretch: "92%" }}>
          {(side === 1 ? a : b).map((p, i) => <Name key={i} p={p} size={82} tag={34} right={right} mark={marks(srv, side, i)} />)}
          <Club text={club[side - 1]} size={38} top={6} right={right} />
        </div>
      </section>
    );
  };
  return (
    <main className="grid min-h-0 flex-1" style={{ gridTemplateColumns: `minmax(0, 1fr) ${u(14)} minmax(0, 1fr)` }}>
      {half(1)}
      <div aria-hidden style={{ backgroundColor: NAVY, backgroundImage: `repeating-linear-gradient(0deg, #fff 0 ${u(2)}, transparent ${u(2)} ${u(7)}), repeating-linear-gradient(90deg, #fff 0 ${u(2)}, transparent ${u(2)} ${u(6)})`, borderTop: `${u(14)} solid #fff` }} />
      {half(2)}
    </main>
  );
}

function CourtFree({ x, c }: { x?: CourtMatch; c: Ctx }) {
  if (!x) return <main className="flex min-h-0 flex-1 items-center justify-center" style={{ background: PANEL, fontSize: u(120), fontWeight: 800, fontStretch: "80%", color: MUTED }}>Court free</main>;
  const [a, b] = sides(c, x.m), club = clubsOf(c, x.m);
  const names = (ps: Player[], right?: boolean) => (
    <div style={{ fontSize: u(104), lineHeight: 1.12, fontWeight: 700, fontStretch: "90%", textAlign: right ? "right" : "left" }} className="min-w-0">
      {ps.map((p, i) => <Name key={i} p={p} size={104} tag={40} right={right} />)}
      <Club text={club[right ? 1 : 0]} size={44} top={8} right={right} color="#dcdcf2" stretch="100%" />
    </div>
  );
  return (
    <main className="flex min-h-0 flex-1 flex-col justify-between" style={{ padding: `${u(52)} ${u(48)} ${u(56)}`, background: PANEL }}>
      <div className="flex items-center justify-between">
        <div style={{ fontSize: u(400), lineHeight: u(300), fontWeight: 800, fontStretch: "78%", letterSpacing: "-0.03em" }}>{short(x.m.scheduled_at) || "Next"}</div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: u(72), lineHeight: 1.1, fontWeight: 800, fontStretch: "84%", color: BLUE }}>Next on this court</div>
          <div style={{ fontSize: u(44), lineHeight: 1.3, fontWeight: 600, marginTop: u(8) }}>{x.cat}</div>
        </div>
      </div>
      <div className="flex items-center justify-between" style={{ gap: u(40) }}>
        {names(a)}<div style={{ fontSize: u(56), fontWeight: 700, color: MUTED, flex: "none" }}>vs</div>{names(b, true)}
      </div>
    </main>
  );
}

// ------------------------------------------------------------------ the big TV: every court
export function BigTv({ name, courts, liveOf, nextOf, ...c }: Ctx & {
  name: string; courts: string[]; liveOf: (court: string) => CourtMatch | undefined; nextOf: (court: string) => CourtMatch[];
}) {
  const rows = Math.max(1, Math.ceil(courts.length / 2));
  return (
    <TvFrame>
      <header style={{ height: u(104), padding: `0 ${u(32)}`, gap: u(32) }} className="flex flex-none items-center">
        <Logo w={148} />
        <h1 style={{ fontSize: u(44), lineHeight: 1.1, fontWeight: 800, fontStretch: "84%" }} className="min-w-0 flex-1 truncate">{name}</h1>
        <div style={{ fontSize: u(30), fontWeight: 600, color: MUTED }}>Live scores</div>
        <div style={{ height: u(56), padding: `0 ${u(20)} 0 ${u(14)}`, gap: u(12), background: Y, color: NAVY, fontSize: u(28), fontWeight: 700 }} className="flex items-center"><Shuttle w={50} />Serving</div>
        <div style={{ height: u(56), padding: `0 ${u(20)} 0 ${u(14)}`, gap: u(12), background: OFF, fontSize: u(28), fontWeight: 700, marginLeft: u(-20) }} className="flex items-center"><Racket w={50} />Receiving</div>
      </header>
      <main className="grid min-h-0 flex-1" style={{ padding: `0 ${u(32)} ${u(28)}`, gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`, gridAutoFlow: "column", gap: `${u(14)} ${u(24)}` }}>
        {courts.map((ct) => <BigCard key={ct} court={ct} live={liveOf(ct)} next={nextOf(ct)} c={c} />)}
      </main>
    </TvFrame>
  );
}

function BigCard({ court, live, next, c }: { court: string; live?: CourtMatch; next: CourtMatch[]; c: Ctx }) {
  const m = live?.m, nx = next[0];
  const names = (ps: Player[], side: 1 | 2, srv: ReturnType<typeof serveOf>, club: string, right?: boolean) => (
    <div style={{ fontSize: u(30), lineHeight: 1.24, fontWeight: 700, fontStretch: "77%" }} className="min-w-0 flex-1">
      {ps.map((p, i) => <Name key={i} p={p} size={30} tag={18} right={right} mark={marks(srv, side, i)} />)}
      <Club text={club} size={21} top={2} right={right} stretch="84%" />
    </div>
  );
  let body: ReactNode;
  if (m) {
    const srv = serveOf(m), cur = m.games.at(-1) ?? [0, 0], [a, b] = sides(c, m), [ca, cb] = clubsOf(c, m);
    const half = (side: 1 | 2) => {
      const on = srv?.server.side === side;
      const score = <div style={{ flex: "none", fontSize: u(104), lineHeight: u(84), fontWeight: 800, fontStretch: "72%", letterSpacing: "-0.02em" }}>{cur[side - 1]}</div>;
      return (
        <div style={{ background: on ? Y : OFF, color: on ? NAVY : "#fff", padding: `0 ${u(18)}`, gap: u(12), borderRight: side === 1 ? `${u(6)} solid #fff` : undefined }} className="flex min-w-0 items-center">
          {side === 2 ? <>{score}{names(b, 2, srv, cb, true)}</> : <>{names(a, 1, srv, ca)}{score}</>}
        </div>
      );
    };
    body = (
      <>
        <div style={{ height: u(32), padding: `0 ${u(18)}`, fontSize: u(21), fontWeight: 600, fontStretch: "92%", color: "#dcdcf2" }} className="flex flex-none items-center truncate">{live!.cat}, {roundName(m, live!.last)}</div>
        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>{half(1)}{half(2)}</div>
        <div style={{ height: u(40), padding: `0 ${u(18)}`, gap: u(12), fontSize: u(21), fontWeight: 600, fontStretch: "84%" }} className="flex flex-none items-center overflow-hidden whitespace-nowrap">
          {nx ? <><span style={{ color: BLUE, fontWeight: 700 }}>Next {short(nx.m.scheduled_at)}</span><span className="truncate">{plainLabel(label(c, nx.m.entry1_id))}  vs  {plainLabel(label(c, nx.m.entry2_id))}</span></>
            : <span style={{ color: MUTED }}>Nothing else scheduled here yet</span>}
        </div>
      </>
    );
  } else if (nx) {
    const [a, b] = sides(c, nx.m), [ca, cb] = clubsOf(c, nx.m);
    body = (
      <>
        <div style={{ padding: `0 ${u(18)}`, gap: u(12), color: "#dcdcf2" }} className="flex min-h-0 flex-1 items-center">
          {names(a, 1, null, ca)}
          <div style={{ flex: "none", textAlign: "center" }}>
            <div style={{ fontSize: u(21), fontWeight: 700, color: BLUE }}>Next</div>
            <div style={{ fontSize: u(52), lineHeight: 1, fontWeight: 700, fontStretch: "80%", color: "#fff" }}>{short(nx.m.scheduled_at) || "Soon"}</div>
          </div>
          {names(b, 2, null, cb, true)}
        </div>
        <div style={{ height: u(34), padding: `0 ${u(18)}`, fontSize: u(21), fontWeight: 500, color: MUTED }} className="flex flex-none items-center justify-center truncate">{nx.cat}</div>
      </>
    );
  } else body = <div style={{ fontSize: u(30), fontWeight: 600, color: MUTED, padding: `0 ${u(18)}` }} className="flex flex-1 items-center">Nothing scheduled here yet</div>;

  return (
    <section aria-label={`Court ${court}`} className="flex min-w-0 overflow-hidden" style={{ background: m ? PANEL : FREE, borderRadius: u(6) }}>
      <div style={{ width: u(104), gap: u(8), color: m ? "#fff" : MUTED }} className="flex flex-none flex-col items-center justify-center">
        <div style={{ fontSize: u(88), lineHeight: 0.9, fontWeight: 800, fontStretch: "72%" }}>{court}</div>
        <div style={{ fontSize: u(26), lineHeight: 1, fontWeight: 700 }}>{m ? <MatchTimer since={m.started_at} plain className="text-[calc(var(--u)*26)]" /> : "Free"}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{body}</div>
    </section>
  );
}
