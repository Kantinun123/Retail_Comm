import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { actorName } from "@/lib/server/quote-plan";
/**
 * ร้านที่ขอ BOQ DECAAR ได้ (Admin จัดการ)
 * GET  -> รายการร้านทั้งหมด (เฉพาะร้านที่ is_active) + สถานะเปิด/ปิด + ระดับ Focus + จำนวนพนักงานขาย + จำนวนคำขอ BOQ
 * POST { codes: string[], enabled: boolean, focus?: "L"|"M"|"" , focusYear?: string }  เปิด/ปิดหลายร้านพร้อมกัน (บันทึกประวัติ)
 */
const json = (b: unknown, s = 200) => NextResponse.json(b, { status: s });
const CODE = /^\d{6,10}$/;

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  if (ctx.role !== "admin") return json({ ok: false, error: "forbidden" }, 403);
  const sb = createServiceClient();
  const [{ data: ds, error }, { data: reps }, { data: boq }, { data: log }] = await Promise.all([
    sb.from("dealers").select("code, name, model, region, is_active, boq_enabled, boq_focus, boq_focus_year, boq_enabled_at, boq_enabled_by").eq("is_active", true).order("code").limit(1000),
    sb.from("sale_reps").select("dealer_code").eq("position", "se").eq("is_active", true).limit(2000),
    sb.from("boq_requests").select("dealer_code").eq("is_test", false).limit(5000),
    sb.from("boq_store_log").select("dealer_code, enabled, at, by_name").order("at", { ascending: false }).limit(15),
  ]);
  if (error) return json({ ok: false, error: error.message }, 500);
  const se = new Map<string, number>(), rq = new Map<string, number>();
  (reps ?? []).forEach((r) => se.set(r.dealer_code as string, (se.get(r.dealer_code as string) ?? 0) + 1));
  (boq ?? []).forEach((r) => rq.set(r.dealer_code as string, (rq.get(r.dealer_code as string) ?? 0) + 1));
  return json({
    ok: true, globalOn: process.env.BOQ_ENABLED === "1",
    stores: (ds ?? []).map((d) => ({ code: d.code, name: d.name, model: d.model, region: d.region, enabled: !!d.boq_enabled, focus: d.boq_focus, focusYear: d.boq_focus_year, at: d.boq_enabled_at, by: d.boq_enabled_by, se: se.get(d.code as string) ?? 0, requests: rq.get(d.code as string) ?? 0 })),
    log: (log ?? []).map((l) => ({ code: l.dealer_code, enabled: l.enabled, at: l.at, by: l.by_name })),
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  if (ctx.role !== "admin") return json({ ok: false, error: "forbidden" }, 403);
  const b = (await req.json().catch(() => null)) as { codes?: unknown; enabled?: unknown; focus?: unknown; focusYear?: unknown } | null;
  const codes = Array.isArray(b?.codes) ? [...new Set((b!.codes as unknown[]).map(String).filter((c) => CODE.test(c)))].slice(0, 300) : [];
  if (!codes.length || typeof b?.enabled !== "boolean") return json({ ok: false, error: "bad request" }, 400);
  const focusIn = b.focus == null ? undefined : String(b.focus);
  if (focusIn !== undefined && !["", "L", "M"].includes(focusIn)) return json({ ok: false, error: "bad focus" }, 400);
  const focusYear = b.focusYear == null ? undefined : String(b.focusYear).slice(0, 8);
  const sb = createServiceClient();
  const who = await actorName(sb, ctx);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { boq_enabled: b.enabled, boq_enabled_at: now, boq_enabled_by: who };
  if (focusIn !== undefined) patch.boq_focus = focusIn || null;
  if (focusYear !== undefined) patch.boq_focus_year = focusYear || null;
  const { data, error } = await sb.from("dealers").update(patch).in("code", codes).select("code");
  if (error) return json({ ok: false, error: error.message }, 500);
  const done = (data ?? []).map((d) => d.code as string);
  if (done.length) await sb.from("boq_store_log").insert(done.map((c) => ({ dealer_code: c, enabled: b.enabled as boolean, focus: focusIn || null, source: "admin", by_user: ctx.userId, by_name: who })));
  return json({ ok: true, updated: done.length, requested: codes.length });
}
