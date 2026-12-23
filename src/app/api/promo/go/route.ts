import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { REAL_AUTH } from "@/lib/supabase/api-scope";
import { createServiceClient } from "@/lib/supabase/service";
import { PROMO_ROLES, loadPromotions } from "@/lib/server/promotions";

/** GET ?k=<key> : บันทึกการกด แล้วพาไปลิงก์โปรโมชั่น (key ต้องอยู่ในรายการ — ไม่รับ URL จากผู้ใช้) */
export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("k") ?? "";
  const ctx = await getAuthContext();
  if (!ctx && REAL_AUTH) return NextResponse.redirect(new URL("/", req.url));
  if (ctx && !PROMO_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const promo = (await loadPromotions()).find((p) => p.key === key);
  if (!promo) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (ctx) {
    try {
      await createServiceClient().from("promo_clicks").insert({
        promo_key: promo.key, user_id: ctx.userId, role: ctx.role, dealer_code: ctx.dealerCode, rep_code: ctx.repCode,
        is_test: ctx.isTest, view_as: !!ctx.viewAs,
      });
    } catch {
      // บันทึกไม่สำเร็จก็ยังพาไปลิงก์ได้
    }
  }
  return NextResponse.redirect(promo.url, 302);
}
