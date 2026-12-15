import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { notifCategory } from "@/lib/commission/notification-category";
/**
 * กล่องแจ้งเตือนในแอป (กระดิ่ง) ของผู้ใช้ที่ login
 * GET ?cat&unread=1&q&offset&limit -> รายการ + จำนวนที่ยังไม่อ่าน + จำนวนต่อหมวด (เก็บ 90 วัน)
 * POST { id } | { all }   -> ทำเป็นอ่านแล้ว (โหมดดูในฐานะผู้ใช้ = ไม่บันทึก)
 */
const KEEP_DAYS = 90;
const FETCH_MAX = 600;

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const cat = sp.get("cat") ?? "";
  const unreadOnly = sp.get("unread") === "1";
  const q = (sp.get("q") ?? "").trim().toLowerCase().slice(0, 60);
  const offset = Math.max(0, Number(sp.get("offset")) || 0);
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit")) || 50));
  const sb = createServiceClient();
  const since = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
  const { data, error } = await sb
    .from("user_notifications")
    .select("id, title, body, url, tag, n, created_at, read_at")
    .eq("user_id", ctx.userId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(FETCH_MAX);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (Math.random() < 0.05) await sb.from("user_notifications").delete().eq("user_id", ctx.userId).lt("created_at", since);
  const all = (data ?? []).map((r) => ({ ...r, cat: notifCategory(r.url as string | null, r.tag as string | null) }));
  const unread = all.filter((r) => !r.read_at).length;
  // จำนวนต่อหมวด (ไม่สนตัวกรองอื่น) ให้ป้ายบนแท็บ
  const counts: Record<string, { total: number; unread: number }> = {};
  for (const r of all) {
    const c = (counts[r.cat] ??= { total: 0, unread: 0 });
    c.total++;
    if (!r.read_at) c.unread++;
  }
  let list = all;
  if (cat) list = list.filter((r) => r.cat === cat);
  if (unreadOnly) list = list.filter((r) => !r.read_at);
  if (q) list = list.filter((r) => `${r.title} ${r.body ?? ""}`.toLowerCase().includes(q));
  const items = list.slice(offset, offset + limit);
  return NextResponse.json(
    { ok: true, items, unread, counts, total: list.length, hasMore: offset + limit < list.length, keepDays: KEEP_DAYS },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const real = await getRealAuthContext();
  if (real?.userId !== ctx.userId) return NextResponse.json({ ok: true, skipped: "view_as" });
  const b = (await req.json().catch(() => ({}))) as { id?: number; all?: boolean; cat?: string };
  const sb = createServiceClient();
  if (b.cat) {
    // อ่านทั้งหมวด: หา id ที่ยังไม่อ่านของหมวดนั้นก่อน แล้วอัปเดตทีเดียว
    const { data: rows } = await sb.from("user_notifications").select("id, url, tag").eq("user_id", ctx.userId).is("read_at", null).limit(FETCH_MAX);
    const ids = (rows ?? []).filter((r) => notifCategory(r.url as string | null, r.tag as string | null) === b.cat).map((r) => r.id as number);
    if (ids.length) {
      const { error: e2 } = await sb.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.userId).in("id", ids);
      if (e2) return NextResponse.json({ ok: false, error: e2.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, updated: ids.length });
  }
  let q = sb.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.userId).is("read_at", null);
  if (!b.all) {
    if (!Number.isFinite(Number(b.id))) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
    q = q.eq("id", Number(b.id));
  }
  const { error } = await q;
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
