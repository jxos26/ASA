import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The picture Messenger, Facebook and others show when a link to the site is shared (tournament pages use their poster instead).
export const alt = "Arimao Sports Academy";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage() {
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/brand/asa-mark.png"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36, background: "#060642", color: "white" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={315} height={120} alt="" />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 64, fontWeight: 800 }}>Arimao Sports Academy</div>
          <div style={{ fontSize: 30, color: "rgba(255,255,255,0.7)" }}>Badminton tournaments, results and live scores · Iligan City</div>
        </div>
      </div>
    ),
    size,
  );
}
