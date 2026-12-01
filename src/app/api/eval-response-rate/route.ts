import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { REAL_AUTH } from "@/lib/supabase/api-scope";
import { canAccessDealer, getAuthContext } from "@/lib/supabase/auth-context";

/**
 * สัดส่วนผู้ประเมิน = คนที่ตอบแบบประเมิน / ลูกค้าที่ใช้บริการ (รายเดือน แยกโมเดล)
 * - GET /api/eval-response-rate?dealerCode=XXX -> ร้านเดียว (เฉพาะโมเดลของร้านนั้น)
 * - ไม่มี dealerCode = ทุกร้านที่เปิดรายงาน (admin / หัวหน้า Area เท่านั้น)
 * ข้อมูลเป็นตัวเลขรวม ไม่มีข้อมูลลูกค้า
 */
export async function GET(req: NextRequest) {
  const dealerCode = req.nextUrl.searchParams.get("dealerCode")?.trim() || null;
  try {
    const ctx = await getAuthContext();
    if (!ctx && REAL_AUTH) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
    if (ctx) {
      if (dealerCode && !canAccessDealer(ctx, dealerCode)) {
        return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      }
      if (!dealerCode && ctx.allowedDealerCodes !== "all") {
        return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      }
    }
    const sb = createServiceClient();
    const { data, error } = await sb.rpc("eval_response_rate", { p_dealer: dealerCode });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
