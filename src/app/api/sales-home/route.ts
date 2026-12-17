import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { benefitsHiddenForRep } from "@/lib/server/store-access";
import { buildPerf, buildWorklist } from "@/lib/server/sales-home";
/**
 * หน้าใหม่ของพนักงานขาย — เฉพาะพนักงานขาย (role sales) ข้อมูลของตัวเองเท่านั้น
 * GET /api/sales-home?part=work  -> งานสำหรับกระดาน / รายการ + ยอดเดือนนี้
 * GET /api/sales-home?part=perf  -> ยอดรายเดือน ปีนี้ + ปีก่อน (ของฉัน / ของร้าน / เป้าร้าน)
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "sales" || !ctx.repCode) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const part = req.nextUrl.searchParams.get("part");
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const sb = createServiceClient();
    if (part === "work") return NextResponse.json({ ok: true, ...(await buildWorklist(sb, ctx)) }, { headers });
    if (part === "perf") return NextResponse.json({ ok: true, ...(await buildPerf(sb, ctx)), benefitsHidden: await benefitsHiddenForRep(ctx.repCode) }, { headers });
    return NextResponse.json({ ok: false, error: "bad part" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500 });
  }
}
