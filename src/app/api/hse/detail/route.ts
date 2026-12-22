import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { hseAccess, type HseRound } from "@/lib/server/hse";

/** HSE Rewarding · ที่มาของตัวเลขรายร้าน (มีชื่อลูกค้า) — admin ทุกร้าน ; Area / Coach / หัวหน้า Area เฉพาะร้านที่ดูแล ;
 *  ร้านค้า = ร้านตัวเองเท่านั้น เมื่อร้านเห็น HSE แล้ว (หลังเผยแพร่ หรือระหว่างรอบที่ Admin เปิดความคืบหน้า) */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const dealer = req.nextUrl.searchParams.get("dealer") ?? "";
  const code = req.nextUrl.searchParams.get("round");
  const sb = createServiceClient();
  let q = sb.from("hse_rounds").select("id, stage, dealer_progress");
  q = code ? q.eq("code", code) : q.order("period_from", { ascending: false }).limit(1);
  const { data: round } = await q.maybeSingle();
  if (!round) return NextResponse.json({ ok: false, error: "ไม่พบรอบ" }, { status: 404 });
  const access = hseAccess(ctx.role, round.stage as HseRound["stage"], !!round.dealer_progress);
  if (!access) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const inScope = ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(dealer);
  if (access === "viewer" && !inScope) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (access === "dealer" && (!dealer || ctx.allowedDealerCodes === "all" || !inScope)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await sb.from("hse_results").select("detail").eq("round_id", round.id).eq("dealer_code", dealer).maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "ไม่พบร้าน" }, { status: 404 });
  return NextResponse.json({ ok: true, detail: data.detail });
}
