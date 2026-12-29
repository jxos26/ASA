import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// A petition's picture, for an organizer of its tournament only: checked as the signed-in user, then a 60-second link.
export async function GET(_req: Request, ctx: RouteContext<"/staff/petition-photo/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const me = await createClient();
  const { data: claims } = await me.auth.getClaims();
  if (!claims) return new NextResponse("Sign in first", { status: 401 });
  const { data: pt } = await adminClient().schema("asa").from("petitions").select("tournament_id, photo_path").eq("id", id).maybeSingle();
  if (!pt?.photo_path) return new NextResponse("No picture", { status: 404 });
  const { data: allowed } = await me.schema("asa").rpc("can_manage", { t: pt.tournament_id });
  if (!allowed) return new NextResponse("Only organizers of this tournament can see this", { status: 403 });
  const { data: link } = await adminClient().storage.from("id-photos").createSignedUrl(pt.photo_path, 60);
  if (!link) return new NextResponse("The picture is no longer kept", { status: 410 });
  return NextResponse.redirect(link.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
