import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveScope } from "@/lib/supabase/api-scope";
import { withPayDates } from "@/lib/server/ba-pay-calendar";

/**
 * BA Profit Share API (ผลประโยชน์ร้านค้าจากระบบ BA Q-CHANG)
 * - GET /api/ba-profit-share?dealerCode=XXX                 -> สรุปต่อเดือน
 * - GET /api/ba-profit-share?dealerCode=XXX&period=YYYY-MM   -> รายบรรทัดเดือนนั้น
 * แสดงเฉพาะแถวที่ map ร้านเจอ (dealer_code is not null)
 * สรุปต่อเดือนเติม pay_date จากปฏิทินวันจ่าย (ba_pay_calendar.profit_share_pay)
 *   — paid_date เดิมของ RPC = วันที่ลูกค้าชำระ (payment_date) ไม่ใช่วันที่จ่ายร้าน ใช้เป็นค่าสำรองเท่านั้น
 */

export async function GET(req: NextRequest) {
  const period = req.nextUrl.searchParams.get("period")?.trim() || null;
  const scope = await resolveScope(req.nextUrl.searchParams.get("dealerCode")?.trim() || null, null);
  if (!scope.ok) return scope.res;
  const { dealerCode } = scope;

  try {
    const sb = createServiceClient();
    if (period) {
      const { data, error } = await sb.rpc("ba_profit_share_month_lines", {
        p_period: period,
        p_dealer: dealerCode,
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json(data);
    }
    const { data, error } = await sb.rpc("ba_profit_share_summary", { p_dealer: dealerCode });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json(await withPayDates(sb, data, "profit_share"));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
