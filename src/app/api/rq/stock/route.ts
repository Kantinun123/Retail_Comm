import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { rqActorName, rqRoleOf, rqSkusWithStock, txt } from "@/lib/server/rq";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** สต็อกสินค้า + สต็อกการ์ด (Admin เท่านั้น) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (rqRoleOf(ctx) !== "admin") return bad("forbidden", 403);
  const sb = createServiceClient();
  const [skus, { data: moves }] = await Promise.all([
    rqSkusWithStock(sb, false),
    sb.from("rq_moves").select("id, sku_id, delta, type, ref, by_name, is_test, at").order("at", { ascending: false }).limit(300),
  ]);
  return NextResponse.json({ ok: true, skus, moves: moves ?? [] });
}

interface Body { action?: string; sku?: string; qty?: number; target?: number; min?: number; note?: string }

/** รับของเข้า / ตั้งยอดนับจริง / ตั้งจำนวนขั้นต่ำ */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  if (rqRoleOf(ctx) !== "admin") return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  const sku = txt(b?.sku, 30);
  if (!b || !sku) return bad("ข้อมูลไม่ถูกต้อง");
  const sb = createServiceClient();
  const { data: s } = await sb.from("rq_skus").select("id, on_hand").eq("id", sku).maybeSingle();
  if (!s) return bad("ไม่พบสินค้า", 404);
  const name = await rqActorName(sb, ctx);
  const note = txt(b.note, 120);
  if (b.action === "in") {
    const qty = Math.floor(Number(b.qty));
    if (!(qty > 0) || qty > 100000) return bad("จำนวนรับเข้าไม่ถูกต้อง");
    const { data, error } = await sb.rpc("rq_apply_move", { p_sku: sku, p_delta: qty, p_type: "รับเข้า", p_ref: note || "รับของเข้า", p_by: name, p_test: ctx.isTest });
    if (error) return bad(error.message, 500);
    return NextResponse.json({ ok: true, onHand: data });
  }
  if (b.action === "adjust") {
    const target = Math.floor(Number(b.target));
    if (!(target >= 0) || target > 1000000) return bad("ยอดที่นับได้ไม่ถูกต้อง");
    const delta = target - (s.on_hand as number);
    if (delta === 0) return NextResponse.json({ ok: true, onHand: target });
    const { data, error } = await sb.rpc("rq_apply_move", { p_sku: sku, p_delta: delta, p_type: "ปรับยอด", p_ref: note || "นับสต็อกจริง", p_by: name, p_test: ctx.isTest });
    if (error) return bad(error.message, 500);
    return NextResponse.json({ ok: true, onHand: data });
  }
  if (b.action === "min") {
    const min = Math.floor(Number(b.min));
    if (!(min >= 0) || min > 100000) return bad("จำนวนขั้นต่ำไม่ถูกต้อง");
    await sb.from("rq_skus").update({ min_stock: min, updated_at: new Date().toISOString() }).eq("id", sku);
    return NextResponse.json({ ok: true });
  }
  return bad("ไม่รู้จักคำสั่ง");
}
