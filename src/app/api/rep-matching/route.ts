import { NextRequest, NextResponse } from "next/server";
import { canAccessDealer, getAuthContext } from "@/lib/supabase/auth-context";
import { RM_ROLES, applyAction, getStoreDetail, getStoreList, type RmAction } from "@/lib/server/rep-matching";
/**
 * จับคู่ชื่อพนักงานขายในยอดขายสินค้า — Admin (ทุกร้าน) / หัวหน้า Area / Area / Coach / RE (ร้านที่ดูแล)
 * GET  /api/rep-matching               -> รายการร้าน + จำนวนชื่อที่ยังไม่ผูก / คำเสนอ
 * GET  /api/rep-matching?dealer=CODE   -> พนักงานในร้าน + ชื่อที่ยังไม่ผูก (พร้อมคำเสนอ) + คำตัดสินที่บันทึกไว้
 * POST /api/rep-matching { action: confirm | not_staff | reject | undo, dealer, ... }
 */
const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!RM_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  try {
    const dealer = req.nextUrl.searchParams.get("dealer");
    if (dealer) {
      if (!/^\d{4,10}$/.test(dealer)) return NextResponse.json({ ok: false, error: "bad params" }, { status: 400 });
      if (!canAccessDealer(ctx, dealer)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      const d = await getStoreDetail(dealer);
      if (!d) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
      return NextResponse.json({ ok: true, role: ctx.role, ...d }, { headers });
    }
    const stores = await getStoreList(ctx.allowedDealerCodes);
    return NextResponse.json({ ok: true, role: ctx.role, stores }, { headers });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!RM_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  let body: Partial<RmAction> & Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "bad json" }, { status: 400 }); }
  const dealer = String(body.dealer ?? "");
  if (!/^\d{4,10}$/.test(dealer)) return NextResponse.json({ ok: false, error: "bad params" }, { status: 400 });
  if (!canAccessDealer(ctx, dealer)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");
  let a: RmAction;
  switch (body.action) {
    case "confirm": case "reject": a = { action: body.action, dealer, source: str(body.source), salesperson: str(body.salesperson), repCode: str(body.repCode) }; break;
    case "not_staff": a = { action: "not_staff", dealer, source: str(body.source), salesperson: str(body.salesperson) }; break;
    case "undo": a = { action: "undo", dealer, id: Number(body.id) || 0 }; break;
    default: return NextResponse.json({ ok: false, error: "bad action" }, { status: 400 });
  }
  try {
    const r = await applyAction(a, { userId: ctx.userId, email: ctx.email });
    return r.ok ? NextResponse.json(r) : NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500 });
  }
}
