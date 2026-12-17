import { NextRequest, NextResponse } from "next/server";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { dropUsageConfigCache, getUsageConfig } from "@/lib/server/usage-config";

/** สวิตช์เก็บการเปิดหน้า — GET สถานะ / POST { enabled } เปลี่ยน (Admin ตัวตนจริงเท่านั้น) */
const H = { "Cache-Control": "no-store" };
async function guard() {
  const real = await getRealAuthContext();
  if (!real) return { error: NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401, headers: H }) };
  if (real.role !== "admin") return { error: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: H }) };
  return { real };
}
export async function GET() {
  const g = await guard();
  if (g.error) return g.error;
  const c = await getUsageConfig(true);
  const { count } = await createServiceClient().from("usage_events").select("id", { count: "exact", head: true });
  return NextResponse.json({ ok: true, enabled: c.enabled, since: c.since, events: count ?? 0 }, { headers: H });
}
export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  let body: { enabled?: unknown } = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  if (typeof body.enabled !== "boolean") return NextResponse.json({ ok: false, error: "enabled ต้องเป็น true/false" }, { status: 400, headers: H });
  const now = new Date().toISOString();
  const prev = await getUsageConfig(true);
  const { error } = await createServiceClient().from("usage_config").update({ enabled: body.enabled, enabled_since: body.enabled ? (prev.enabled ? prev.since : now) : prev.since, updated_by: g.real!.userId, updated_at: now }).eq("id", 1);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500, headers: H });
  dropUsageConfigCache();
  return NextResponse.json({ ok: true, enabled: body.enabled }, { headers: H });
}