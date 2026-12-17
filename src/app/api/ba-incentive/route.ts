import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveScope } from "@/lib/supabase/api-scope";
import { withPayDates } from "@/lib/server/ba-pay-calendar";

/**
 * BA Incentive API (ค่าคอมมิชชั่นงานบริการ Q-CHANG — ฝั่งพนักงานขายบริการ)
 * - GET /api/ba-incentive?dealerCode=XXX                 -> สรุปต่อเดือน
 * - GET /api/ba-incentive?dealerCode=XXX&period=YYYY-MM   -> รายบรรทัดเดือนนั้น (drill-down)
 * dealerCode ว่าง = ทุกร้าน (admin) — แสดงเฉพาะแถวที่ map ร้านเจอ
 * สรุปต่อเดือนเติม pay_date จากปฏิทินวันจ่าย (ba_pay_calendar.incentive_pay)
 */

export async function GET(req: NextRequest) {
  const period = req.nextUrl.searchParams.get("period")?.trim() || null;
  const scope = await resolveScope(
    req.nextUrl.searchParams.get("dealerCode")?.trim() || null,
    req.nextUrl.searchParams.get("repCode")?.trim() || null,
    { perRep: true, benefit: true }
  );
  if (!scope.ok) return scope.res;
  const { dealerCode, repCode } = scope;

  try {
    const sb = createServiceClient();
    if (period) {
      const { data, error } = await sb.rpc("ba_incentive_month_lines", {
        p_period: period,
        p_dealer: dealerCode,
        p_rep: repCode,
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json(data);
    }
    const { data, error } = await sb.rpc("ba_incentive_summary", { p_dealer: dealerCode, p_rep: repCode });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json(await withPayDates(sb, data, "incentive"));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
