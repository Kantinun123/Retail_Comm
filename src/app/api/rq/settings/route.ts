import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { rqActorName, rqAllowed, rqBank, rqPrice, rqRoleOf, txt } from "@/lib/server/rq";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** ตั้งค่าซื้อเสื้อ : ราคา/ตัว (รวม VAT) + บัญชีรับเงิน ; ดูได้ Admin / โค้ช (ราคา) ; แก้ได้ Admin ; เก็บประวัติทุกครั้ง */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const role = rqRoleOf(ctx);
  if (role === "none" || !rqAllowed(ctx, role)) return bad("forbidden", 403);
  const sb = createServiceClient();
  const [price, bank] = await Promise.all([rqPrice(sb), rqBank(sb)]);
  if (role !== "admin") return NextResponse.json({ ok: true, price });
  const { data: log } = await sb.from("rq_settings_log").select("id, key, value, by_name, at").order("at", { ascending: false }).limit(50);
  return NextResponse.json({ ok: true, price, bank, log: log ?? [] });
}

export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  if (rqRoleOf(ctx) !== "admin") return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as { price?: number; bank?: { bank?: string; branch?: string; accNo?: string; accName?: string } } | null;
  if (!b) return bad("ข้อมูลไม่ถูกต้อง");
  const sb = createServiceClient();
  const name = await rqActorName(sb, ctx);
  const save = async (key: string, value: unknown) => {
    const { error } = await sb.from("rq_settings").upsert({ key, value, updated_at: new Date().toISOString(), updated_by: name });
    if (error) return error.message;
    await sb.from("rq_settings_log").insert({ key, value, by_name: name });
    return null;
  };
  if (b.price !== undefined) {
    const p = Math.round(Number(b.price) * 100) / 100;
    if (!(p > 0 && p < 100000)) return bad("ราคาไม่ถูกต้อง");
    const e = await save("shirt_price", { price: p }); if (e) return bad(e, 500);
  }
  if (b.bank) {
    const v = { bank: txt(b.bank.bank, 80), branch: txt(b.bank.branch, 80), accNo: txt(b.bank.accNo, 30), accName: txt(b.bank.accName, 150) };
    if (!v.bank || !v.accNo || !v.accName) return bad("กรุณากรอกธนาคาร เลขบัญชี และชื่อบัญชี");
    if (!/^[0-9-]{8,20}$/.test(v.accNo)) return bad("เลขบัญชีไม่ถูกต้อง");
    const e = await save("bank", v); if (e) return bad(e, 500);
  }
  return NextResponse.json({ ok: true });
}