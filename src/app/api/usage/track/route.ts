import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { deviceOf, getUsageConfig, normalizePath } from "@/lib/server/usage-config";

/**
 * บันทึกการเปิดหน้า (สรุปการใช้งานแอป เฟส 2) — POST { path }
 * - ทำงานเมื่อสวิตช์ usage_config.enabled = true เท่านั้น ; ปิดอยู่ = ตอบ { on:false } แล้ว client หยุดส่ง
 * - ไม่บันทึก: ไม่มีล็อกอินจริง / บัญชีทดสอบ / ระหว่าง Admin "ดูในฐานะผู้ใช้" (ctx.viewAs)
 * - เก็บเฉพาะ ผู้ใช้ + บทบาท + รหัสร้านของผู้ใช้ + ชื่อหน้าแบบสรุป + ประเภทอุปกรณ์ + เวลา
 */
const recent = new Map<string, number>();
export async function POST(req: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const cfg = await getUsageConfig();
  if (!cfg.enabled) return NextResponse.json({ ok: true, on: false }, { headers });
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401, headers });
  if (ctx.viewAs || ctx.isTest) return NextResponse.json({ ok: true, on: true, skipped: true }, { headers });
  let body: { path?: unknown } = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const path = normalizePath(body.path);
  if (!path) return NextResponse.json({ ok: false, error: "bad path" }, { status: 400, headers });
  // กันซ้ำ: ผู้ใช้เดียวกันเปิดหน้าเดิมภายใน 15 วินาที นับครั้งเดียว (best-effort ต่อ instance)
  const k = `${ctx.userId}|${path}`, now = Date.now();
  if (now - (recent.get(k) ?? 0) < 15_000) return NextResponse.json({ ok: true, on: true, skipped: true }, { headers });
  recent.set(k, now);
  if (recent.size > 5000) for (const [key, t] of recent) if (now - t > 60_000) recent.delete(key);
  const { error } = await createServiceClient().from("usage_events").insert({ user_id: ctx.userId, role: ctx.role, dealer_code: ctx.dealerCode, path, device: deviceOf(req.headers.get("user-agent")) });
  if (error) return NextResponse.json({ ok: false, error: "save failed" }, { status: 500, headers });
  return NextResponse.json({ ok: true, on: true }, { headers });
}