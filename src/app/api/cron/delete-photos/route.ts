import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

// Runs daily (vercel.json "crons"): deletes ID photos whose keep-until date has passed, then forgets them.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Unauthorized", { status: 401 });
  const db = adminClient();
  const { data, error } = await db.schema("asa").rpc("photos_to_delete");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const due = (data ?? []) as { player_id: string; path: string }[];
  if (!due.length) return NextResponse.json({ deleted: 0 });
  const { error: rm } = await db.storage.from("id-photos").remove(due.map((d) => d.path));
  if (rm) return NextResponse.json({ error: rm.message }, { status: 500 });
  const { error: forget } = await db.schema("asa").rpc("forget_photos", { p_players: due.map((d) => d.player_id) });
  if (forget) return NextResponse.json({ error: forget.message }, { status: 500 });
  return NextResponse.json({ deleted: due.length });
}
