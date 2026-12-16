import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/** ร้านค้าแก้ชื่อผู้ติดต่อ / เบอร์ของบัญชีตัวเอง (ที่อยู่ หมุด รูปร้าน = Admin เท่านั้น) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const { data } = await createServiceClient().from("profiles").select("full_name, phone, email").eq("id", ctx.userId).maybeSingle();
  return NextResponse.json({ ok: true, fullName: data?.full_name ?? "", phone: data?.phone ?? "", email: data?.email ?? null });
}
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const real = await getRealAuthContext();
  if (real?.userId !== ctx.userId) return NextResponse.json({ ok: false, error: "โหมดดูในฐานะผู้ใช้: แก้ไขไม่ได้" }, { status: 403 });
  if (ctx.role !== "dealer") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (ctx.isTest) return NextResponse.json({ ok: false, error: "บัญชีทดสอบแก้ข้อมูลไม่ได้" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { fullName?: string; phone?: string } | null;
  const fullName = String(b?.fullName ?? "").trim().slice(0, 100);
  const phone = String(b?.phone ?? "").replace(/[^\d+\-\s]/g, "").trim().slice(0, 30);
  if (!fullName) return NextResponse.json({ ok: false, error: "กรุณากรอกชื่อผู้ติดต่อ" }, { status: 400 });
  const { error } = await createServiceClient().from("profiles").update({ full_name: fullName, phone: phone || null }).eq("id", ctx.userId);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}