import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { repInfo, requestApps } from "@/lib/server/app-accounts";
import { buildRepRow, updateRep } from "@/lib/server/employee-update";
import { createClient as createServerAuthClient } from "@/lib/supabase/server";

/**
 * ฐานข้อมูลพนักงาน (admin เขียน)
 * - POST  /api/employees/admin  -> สร้างพนักงานใหม่ (gen SR####)
 * - PATCH /api/employees/admin  -> แก้ไข / ปิด-เปิดใช้งาน (ส่ง repCode + fields)
 *
 * ความปลอดภัย:
 * - เขียนผ่าน service-role เท่านั้น
 * - โหมด real auth: ตรวจ profiles.role = admin ; โหมด demo เชื่อ client (ไม่มี server identity)
 */

/** โหมด real auth: ต้องเป็น admin ที่ approved */
async function verifyAdmin(): Promise<{ ok: boolean; error?: string }> {
  if (process.env.NEXT_PUBLIC_REAL_AUTH !== "1") return { ok: true };
  const sb = await createServerAuthClient();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return { ok: false, error: "unauthenticated" };
  const { data: profile } = await sb
    .from("profiles")
    .select("role, status")
    .eq("id", auth.user.id)
    .single();
  if (!profile || profile.status !== "approved" || profile.role !== "admin") {
    return { ok: false, error: "forbidden" };
  }
  return { ok: true };
}

/** gen rep_code ถัดไป (SR####) จากค่าสูงสุดในตาราง */
async function nextRepCode(
  sb: ReturnType<typeof createServiceClient>
): Promise<string> {
  const { data } = await sb
    .from("sale_reps")
    .select("rep_code")
    .like("rep_code", "SR%")
    .order("rep_code", { ascending: false })
    .limit(1);
  const last = data?.[0]?.rep_code as string | undefined;
  const n = last ? parseInt(last.replace(/\D/g, ""), 10) || 0 : 0;
  return `SR${String(n + 1).padStart(4, "0")}`;
}

export async function POST(req: NextRequest) {
  const adm = await verifyAdmin();
  if (!adm.ok)
    return NextResponse.json({ ok: false, error: adm.error }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid body" },
      { status: 400 }
    );
  }

  const name = String(body.name ?? "").trim();
  if (!name)
    return NextResponse.json(
      { ok: false, error: "กรุณากรอกชื่อพนักงาน" },
      { status: 400 }
    );

  try {
    const sb = createServiceClient();
    const repCode = await nextRepCode(sb);
    const row = { rep_code: repCode, ...buildRepRow(body, false) };
    const { error } = await sb.from("sale_reps").insert(row);
    if (error)
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 500 }
      );
    // ขอเปิด User ในแอปที่ติ๊กไว้ทันที (Admin เพิ่มเอง)
    let appsRequested: string[] = [];
    const keys = Array.isArray(body.appKeys) ? body.appKeys.map(String) : [];
    if (keys.length) {
      const ctx = await getAuthContext();
      const r = await repInfo(sb, repCode);
      if (ctx && r) appsRequested = await requestApps(sb, r, keys, { userId: ctx.userId, name: "Admin (เพิ่มพนักงานใหม่)", isTest: ctx.isTest }).catch(() => []);
    }
    return NextResponse.json({ ok: true, repCode, appsRequested });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const adm = await verifyAdmin();
  if (!adm.ok)
    return NextResponse.json({ ok: false, error: adm.error }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid body" },
      { status: 400 }
    );
  }

  const repCode = String(body.repCode ?? "").trim();
  if (!repCode)
    return NextResponse.json(
      { ok: false, error: "missing repCode" },
      { status: 400 }
    );

  try {
    const sb = createServiceClient();
    const ctx = await getAuthContext();
    const r = await updateRep(sb, repCode, body, { userId: ctx?.userId ?? "", name: "Admin" });
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
    return NextResponse.json({ ok: true, repCode, closeTasks: r.closeTasks });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "server error";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}