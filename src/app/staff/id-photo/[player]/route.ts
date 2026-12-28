import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// A player's private file, for an organizer of their tournament only: ?kind=id (default) the ID photo, ?kind=photo the
// player's photo, ?kind=proof the proof of payment of the entry this player registered. Checked as the signed-in user,
// then a link that works for 60 seconds is made with the server key.
export async function GET(req: NextRequest, ctx: RouteContext<"/staff/id-photo/[player]">) {
  const { player } = await ctx.params;
  const kind = req.nextUrl.searchParams.get("kind") ?? "id";
  if (!/^[0-9a-f-]{36}$/.test(player) || !["id", "photo", "proof"].includes(kind)) return new NextResponse("Not found", { status: 404 });
  const me = await createClient();
  const { data: claims } = await me.auth.getClaims();
  if (!claims) return new NextResponse("Sign in first", { status: 401 });

  const admin = adminClient().schema("asa");
  const { data: p } = await admin.from("players").select("id, id_photo_path, photo_path").eq("id", player).maybeSingle();
  const { data: e } = await admin.from("entries").select("payment_proof_path, player1_id, category:categories(tournament_id)")
    .or(`player1_id.eq.${player},player2_id.eq.${player}`).limit(1).maybeSingle();
  const tournament = (e?.category as unknown as { tournament_id: string } | null)?.tournament_id;
  const path = kind === "photo" ? p?.photo_path : kind === "proof" ? (e?.player1_id === player ? e.payment_proof_path : null) : p?.id_photo_path;
  if (!path || !tournament) return new NextResponse("No file", { status: 404 });
  const { data: allowed } = await me.schema("asa").rpc("can_manage", { t: tournament });
  if (!allowed) return new NextResponse("Only organizers of this tournament can see this", { status: 403 });

  const { data: link } = await adminClient().storage.from("id-photos").createSignedUrl(path, 60);
  if (!link) return new NextResponse("The file is no longer kept", { status: 410 });
  return NextResponse.redirect(link.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
