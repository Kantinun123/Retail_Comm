import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveScope } from "@/lib/supabase/api-scope";
import { getAuthContext } from "@/lib/supabase/auth-context";

/**
 * LHS Commission ฝั่งร้าน (ค่าบริการร้าน SCG Home จาก summaryData_SCGHome)
 * - GET /api/lhs-store-fee?dealerCode=XXX                 -> สรุปต่อเดือน
 * - GET /api/lhs-store-fee?dealerCode=XXX&period=YYYY-MM   -> รายงานเดือนนั้น
 * พนักงานขาย (role sales) ห้ามเห็น เพราะเป็นเงินของร้าน
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (ctx && ctx.role === "sales") {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const period = req.nextUrl.searchParams.get("period")?.trim() || null;
  const scope = await resolveScope(req.nextUrl.searchParams.get("dealerCode")?.trim() || null, null, {
    perRep: false,
  });
  if (!scope.ok) return scope.res;

  try {
    const sb = createServiceClient();
    if (period) {
      const { data, error } = await sb.rpc("lhs_store_fee_month_lines", {
        p_period: period,
        p_dealer: scope.dealerCode,
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json(data);
    }
    const { data, error } = await sb.rpc("lhs_store_fee_summary", { p_dealer: scope.dealerCode });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json(data);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
