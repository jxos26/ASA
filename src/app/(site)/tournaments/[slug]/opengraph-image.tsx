import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { dateRange, longDay, posterUrl } from "@/lib/format";
import { publicTournament } from "@/lib/public";

// The shared-link picture for a tournament (Messenger, Facebook): a small wide card with the poster, name, dates and venue.
// The poster itself is too big and too tall for link previews (Messenger drops it, Facebook crops it).
export const alt = "Tournament";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const t = await publicTournament((await params).slug);
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/brand/asa-mark.png"))).toString("base64")}`;
  const poster = t ? posterUrl(t.poster_path) : null;
  const date = t ? (t.ends_on && t.ends_on !== t.starts_on ? dateRange(t.starts_on, t.ends_on) : longDay(t.starts_on)) : "";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#060642", color: "white" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {poster && <img src={poster} width={504} height={630} alt="" style={{ objectFit: "cover" }} />}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 24, padding: "0 56px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} width={158} height={60} alt="" />
          <div style={{ fontSize: 56, fontWeight: 800, lineHeight: 1.1 }}>{t?.name ?? "Arimao Sports Academy"}</div>
          {date && <div style={{ fontSize: 32, color: "#E5E32B" }}>{date}</div>}
          {t?.venue && <div style={{ fontSize: 28, color: "rgba(255,255,255,0.75)" }}>{t.venue}</div>}
        </div>
      </div>
    ),
    size,
  );
}
