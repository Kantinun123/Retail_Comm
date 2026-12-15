import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { closesOn } from "@/lib/commission/store-audit-items";
import { getMode, isClosed, periodOf, prevPeriod, resultsVisible, scoresForStores, sideOf, validPeriod } from "@/lib/server/store-audit";

/** รายการร้านพร้อมสถานะการตรวจเดือนนี้ (ร้าน = ร้านตัวเอง · Area/Coach = ร้านที่ดูแล · Admin/หัวหน้า Area = ทุกร้าน) */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const period = req.nextUrl.searchParams.get("period") ?? periodOf();
  if (!validPeriod(period)) return NextResponse.json({ ok: false, error: "bad period" }, { status: 400 });
  const sb = createServiceClient();
  let q = sb.from("dealers").select("code, name, model, region, is_active").eq("is_active", true).order("name");
  if (ctx.allowedDealerCodes !== "all") q = q.in("code", ctx.allowedDealerCodes.length ? ctx.allowedDealerCodes : ["-"]);
  const { data: ds } = await q;
  const stores = (ds ?? []).filter((d) => !!sideOf(ctx, d.code as string));
  if (stores.length === 0) return NextResponse.json({ ok: true, stores: [], period });
  const mode = await getMode(sb);
  const trial = mode === "trial" || ctx.isTest;
  const sc = await scoresForStores(sb, stores.map((s) => s.code as string), period, trial);
  const closed = isClosed(period);
  return NextResponse.json({
    ok: true, mode, trial, period, closesOn: closesOn(period), closed, prevPeriod: !isClosed(prevPeriod(periodOf())) ? prevPeriod(periodOf()) : null,
    stores: stores.map((s) => {
      const x = sc[s.code as string];
      const side = sideOf(ctx, s.code as string)!;
      const show = resultsVisible(side, mode, period, x.dealerStatus === "submitted", x.areaStatus === "submitted");
      return { code: s.code, name: s.name, model: s.model, region: s.region, dealerStatus: x.dealerStatus, areaStatus: x.areaStatus, areaBy: x.areaBy, thirdCount: x.thirdCount, openFindings: x.openFindings, total: show ? x.total : null };
    }),
  }, { headers: { "Cache-Control": "private, no-store" } });
}