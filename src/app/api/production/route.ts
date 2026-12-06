import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * GET /api/production            -> ตาราง/สรุปวางแผนการผลิต (snapshot ล่าสุด)
 * GET /api/production?part=detail -> รายใบ (มีชื่อลูกค้า)
 * ตอนนี้เปิดเฉพาะ admin (ทีมวางแผนการผลิตจะเพิ่มภายหลัง)
 */
const ROLES = new Set(["admin"]);

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const detail = req.nextUrl.searchParams.get("part") === "detail";
  const { data, error } = await createServiceClient()
    .from("production_plan_snapshots")
    .select(detail ? "id, created_at, detail" : "id, created_at, source_file, data")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "ยังไม่มีข้อมูล — รัน scripts/sync-production-plan.mjs --apply" }, { status: 404 });
  const row = data as unknown as { id: number; created_at: string; source_file?: string; data?: unknown; detail?: unknown };
  return NextResponse.json(
    { ok: true, id: row.id, createdAt: row.created_at, ...(detail ? { detail: row.detail } : { sourceFile: row.source_file, data: row.data }) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
