import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// An ID photo, for an organizer of the player's tournament only: checked as the signed-in user,
// then a link that works for 60 seconds is made with the server key.
export async function GET(_req: NextRequest, ctx: RouteContext<"/staff/id-photo/[player]">) {
  const { player } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(player)) return new NextResponse("Not found", { status: 404 });
  const me = await createClient();
  const { data: claims } = await me.auth.getClaims();
  if (!claims) return new NextResponse("Sign in first", { status: 401 });

  const admin = adminClient().schema("asa");
  const { data: p } = await admin.from("players").select("id, id_photo_path").eq("id", player).maybeSingle();
  const { data: e } = await admin.from("entries").select("category:categories(tournament_id)").or(`player1_id.eq.${player},player2_id.eq.${player}`).limit(1).maybeSingle();
  const tournament = (e?.category as unknown as { tournament_id: string } | null)?.tournament_id;
  if (!p?.id_photo_path || !tournament) return new NextResponse("No photo", { status: 404 });
  const { data: allowed } = await me.schema("asa").rpc("can_manage", { t: tournament });
  if (!allowed) return new NextResponse("Only organizers of this tournament can see ID photos", { status: 403 });

  const { data: link } = await adminClient().storage.from("id-photos").createSignedUrl(p.id_photo_path, 60);
  if (!link) return new NextResponse("The photo is no longer kept", { status: 410 });
  return NextResponse.redirect(link.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
