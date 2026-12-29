import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, canAccessDealer } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { accessibleStores, bkkNow, ensureLink, rotateLink, surveyRoleOk } from "@/lib/server/survey";

const H = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: H });

/** ลิงก์/QR ของร้านที่ผู้ใช้เข้าถึงได้ + ลิงก์ของฉัน (พนักงานขาย) + จำนวนคำตอบ */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (!surveyRoleOk(ctx)) return bad("forbidden", 403);
  const sb = createServiceClient();
  const stores = await accessibleStores(sb, ctx);
  if (!stores.length) return NextResponse.json({ ok: true, stores: [], dealer: null }, { headers: H });
  const want = req.nextUrl.searchParams.get("dealer");
  const cur = stores.find((s) => s.code === want) ?? stores.find((s) => s.code === ctx.dealerCode) ?? stores[0];
  const store = await ensureLink(sb, cur.code, null, ctx.userId);
  // ลิงก์ของฉัน: เฉพาะพนักงานขายที่สังกัดร้านนี้
  const mine = ctx.role === "sales" && ctx.repCode && cur.code === ctx.dealerCode ? await ensureLink(sb, cur.code, ctx.repCode, ctx.userId) : null;
  const month = bkkNow().toISOString().slice(0, 7);
  const monthStart = `${month}-01T00:00:00+07:00`;
  const [{ count: monthN }, { count: totalN }] = await Promise.all([
    sb.from("survey_responses").select("id", { count: "exact", head: true }).eq("dealer_code", cur.code).gte("created_at", monthStart),
    sb.from("survey_responses").select("id", { count: "exact", head: true }).eq("dealer_code", cur.code),
  ]);
  return NextResponse.json({
    ok: true, stores, dealer: cur, role: ctx.role, canRotate: ctx.role === "admin",
    store: store ? { token: store.token } : null, mine: mine ? { token: mine.token } : null,
    stats: { month: monthN ?? 0, total: totalN ?? 0 },
  }, { headers: H });
}

/** Admin: หมุนโค้ดลิงก์ (ป้าย/QR เก่าใช้ไม่ได้) */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.role !== "admin") return bad("เฉพาะผู้ดูแลระบบ", 403);
  const b = (await req.json().catch(() => null)) as { action?: string; dealer?: string; rep?: string | null } | null;
  if (b?.action !== "rotate" || !b.dealer) return bad("bad request");
  if (!canAccessDealer(ctx, b.dealer)) return bad("forbidden", 403);
  const sb = createServiceClient();
  const l = await rotateLink(sb, b.dealer, b.rep ? String(b.rep) : null, ctx.userId);
  if (!l) return bad("หมุนโค้ดไม่สำเร็จ", 500);
  return NextResponse.json({ ok: true, token: l.token }, { headers: H });
}
