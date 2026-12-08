import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { getSalesJobs, getSalesOverview, SO_JOB_COLS, SO_KINDS, SO_ROLES, type SoKind } from "@/lib/server/sales-overview";
/**
 * ยอดขายและเป้า — Admin / หัวหน้า Area / Area / Coach / RE (ร้านที่ดูแล)
 * GET /api/sales-overview                                   -> ภาพรวมรายร้าน × เดือน (ACT / TG ปีก่อน + ปีนี้)
 * GET /api/sales-overview?jobs=<kind>&dealer=&from=&to=     -> รายงานของร้าน (มีชื่อลูกค้า) ; ร้านต้องอยู่ในขอบเขต
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!SO_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const jobs = sp.get("jobs");
    if (jobs) {
      const dealer = sp.get("dealer") ?? "", from = sp.get("from") ?? "", to = sp.get("to") ?? "";
      if (!(SO_KINDS as readonly string[]).includes(jobs) || !/^\d{4,10}$/.test(dealer) || !/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to)
        return NextResponse.json({ ok: false, error: "bad params" }, { status: 400 });
      if (ctx.allowedDealerCodes !== "all" && !ctx.allowedDealerCodes.includes(dealer)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      const rows = await getSalesJobs(jobs as SoKind, dealer, from, to);
      return NextResponse.json({ ok: true, cols: SO_JOB_COLS[jobs as SoKind], rows }, { headers });
    }
    const data = await getSalesOverview(ctx.allowedDealerCodes);
    return NextResponse.json({ ok: true, role: ctx.role, ...data }, { headers });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500 });
  }
}
