import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
/**
 * กล่องแจ้งเตือนในแอป (กระดิ่ง) ของผู้ใช้ที่ login
 * GET                     -> 50 รายการล่าสุด + จำนวนที่ยังไม่อ่าน (ลบของเกิน 60 วัน)
 * POST { id } | { all }   -> ทำเป็นอ่านแล้ว (โหมดดูในฐานะผู้ใช้ = ไม่บันทึก)
 */
const KEEP_DAYS = 60;
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const sb = createServiceClient();
  const since = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
  const [{ data, error }, { count }] = await Promise.all([
    sb.from("user_notifications").select("id, title, body, url, tag, n, created_at, read_at").eq("user_id", ctx.userId).gte("created_at", since).order("created_at", { ascending: false }).limit(50),
    sb.from("user_notifications").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId).gte("created_at", since).is("read_at", null),
  ]);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (Math.random() < 0.05) await sb.from("user_notifications").delete().eq("user_id", ctx.userId).lt("created_at", since);
  return NextResponse.json({ ok: true, items: data ?? [], unread: count ?? 0 }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const real = await getRealAuthContext();
  if (real?.userId !== ctx.userId) return NextResponse.json({ ok: true, skipped: "view_as" });
  const b = (await req.json().catch(() => ({}))) as { id?: number; all?: boolean };
  const sb = createServiceClient();
  let q = sb.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.userId).is("read_at", null);
  if (!b.all) {
    if (!Number.isFinite(Number(b.id))) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
    q = q.eq("id", Number(b.id));
  }
  const { error } = await q;
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
