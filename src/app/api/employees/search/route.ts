import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
/**
 * ค้นพนักงาน (หน้า ร้านค้าและทีมงาน) — GET /api/employees/search?q=<คำค้น 2 ตัวอักษรขึ้นไป>
 * ผู้ใช้: admin / หัวหน้า Area / Area / Coach เท่านั้น (ร้านค้าและพนักงานขายเห็นร้านตัวเองอยู่แล้ว)
 * ขอบเขต: admin = ทุกร้าน ; ที่เหลือ = ร้านที่ดูแล (allowedDealerCodes)
 * ค้นจาก: ชื่อ-นามสกุล / ชื่อเล่น / รหัสพนักงาน — admin ค้นเบอร์โทร / Line ID / อีเมลได้ด้วย และได้ข้อมูลติดต่อกลับไป
 * รวมพนักงานที่พักงาน (is_active=false) พร้อมป้าย ; Area / Coach (ดูแลหลายร้าน) ส่งรายการร้านที่ดูแลกลับไปด้วย
 */
const ROLES = new Set(["admin", "area_head", "area", "coach", "re"]);
const MAX = 40;
const json = (b: unknown, s = 200) => NextResponse.json(b, { status: s });
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[\s\-().]/g, "");
const PREFIX = /^(นางสาว|นาย|นาง|น\.ส\.|คุณ)/;

interface RepRow { rep_code: string; name: string | null; nickname: string | null; position: string | null; level: string | null; dealer_code: string | null; is_active: boolean | null; photo_url: string | null; phone: string | null; phone2: string | null; line_id: string | null; email: string | null }

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!ROLES.has(ctx.role)) return json({ ok: false, error: "forbidden" }, 403);
  const raw = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  const q = norm(raw).replace(PREFIX, "");
  if (q.length < 2) return json({ ok: true, results: [], total: 0 });
  const isAdmin = ctx.role === "admin";
  const allowed = ctx.allowedDealerCodes === "all" ? null : new Set(ctx.allowedDealerCodes);
  const sb = createServiceClient();

  const cols = "rep_code, name, nickname, position, level, dealer_code, is_active, photo_url, phone, phone2, line_id, email";
  const [{ data: reps, error }, { data: dealers }, { data: asg }] = await Promise.all([
    sb.from("sale_reps").select(cols).limit(2000),
    sb.from("dealers").select("code, name, model, region, is_active").limit(1000),
    sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store").limit(5000),
  ]);
  if (error) return json({ ok: false, error: error.message }, 500);
  const dealer = new Map((dealers ?? []).map((d) => [d.code as string, d]));
  const stores = new Map<string, { code: string; name: string }[]>();
  for (const a of asg ?? []) {
    const d = dealer.get(a.dealer_code as string);
    if (!d || (allowed && !allowed.has(d.code as string))) continue;
    const arr = stores.get(a.rep_code as string) ?? [];
    if (!arr.some((x) => x.code === d.code)) arr.push({ code: d.code as string, name: d.name as string });
    stores.set(a.rep_code as string, arr);
  }

  const hit = (r: RepRow) => {
    const name = norm(r.name).replace(PREFIX, "");
    if (name.includes(q) || norm(r.nickname).includes(q) || norm(r.rep_code).includes(q)) return true;
    return isAdmin && [r.phone, r.phone2, r.line_id, r.email].some((v) => norm(v).includes(q));
  };
  const out = [];
  for (const r of (reps ?? []) as RepRow[]) {
    if (!hit(r)) continue;
    const supervisor = r.position === "area_mng" || r.position === "coach";
    if (supervisor) {
      const mine = stores.get(r.rep_code) ?? [];
      if (!mine.length) continue; // ไม่ได้ดูแลร้านที่ผู้ค้นมีสิทธิ์เห็น
      out.push({ repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, level: null, isActive: r.is_active !== false, photoUrl: r.photo_url, supervisor: true, dealerCode: null, storeName: null, model: null, region: null, stores: mine, ...(isAdmin ? { phone: r.phone, lineId: r.line_id, email: r.email } : {}) });
      continue;
    }
    if (!r.dealer_code) continue;
    if (allowed && !allowed.has(r.dealer_code)) continue;
    const d = dealer.get(r.dealer_code);
    out.push({ repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, level: r.level, isActive: r.is_active !== false, photoUrl: r.photo_url, supervisor: false, dealerCode: r.dealer_code, storeName: (d?.name as string) ?? r.dealer_code, model: (d?.model as string | null) ?? null, region: (d?.region as string | null) ?? null, stores: [], ...(isAdmin ? { phone: r.phone, lineId: r.line_id, email: r.email } : {}) });
  }
  // เรียง: ทำงานก่อนพักงาน -> ชื่อตรงต้นคำก่อน -> ชื่อ
  out.sort((a, b) => Number(b.isActive) - Number(a.isActive) || Number(norm(b.name).replace(PREFIX, "").startsWith(q)) - Number(norm(a.name).replace(PREFIX, "").startsWith(q)) || String(a.name).localeCompare(String(b.name), "th"));
  return json({ ok: true, total: out.length, results: out.slice(0, MAX), full: isAdmin });
}
