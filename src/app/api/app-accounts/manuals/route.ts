import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * คู่มือ BA Portal (PPTX / PDF) ที่ SE ใช้ในขั้นลงทะเบียนข้อมูลรับค่า Incentive — เก็บใน bucket private `app-manuals`
 * - GET                                  ทุกคนที่ login -> รายการ + ลิงก์ดาวน์โหลดชั่วคราว (1 ชม.)
 * - POST { action: "upload-url", title, name, size }   Admin: ขอ URL อัปโหลดตรงเข้า Storage (ไม่ผ่าน Vercel เพราะไฟล์ > 4.5MB)
 * - POST { action: "register", title, path, size, sort? }  Admin: บันทึกไฟล์ที่อัปโหลดแล้วเข้ารายการ
 * - POST { action: "delete", id }                          Admin: ลบไฟล์
 */
const H = { "Cache-Control": "no-store" };
const BUCKET = "app-manuals";
const MAX = 25 * 1024 * 1024;
const EXT_OK = new Set(["pptx", "ppt", "pdf"]);
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  const sb = createServiceClient();
  const { data, error } = await sb.from("app_manuals").select("id, title, path, size, ext, sort, created_at").order("sort", { ascending: true }).order("id", { ascending: true });
  if (error) return fail(500, error.message);
  const items = await Promise.all(
    (data ?? []).map(async (m) => {
      const { data: s } = await sb.storage.from(BUCKET).createSignedUrl(m.path as string, 3600, { download: `${m.title}.${m.ext}` });
      return { id: m.id, title: m.title, ext: m.ext, size: Number(m.size), sort: m.sort, createdAt: m.created_at, url: s?.signedUrl ?? null };
    })
  );
  return NextResponse.json({ ok: true, items, isAdmin: ctx.role === "admin" && !ctx.viewAs }, { headers: H });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  if (ctx.role !== "admin" || ctx.viewAs) return fail(403, "forbidden");
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const sb = createServiceClient();
  const action = String(body.action ?? "");

  if (action === "upload-url") {
    const name = String(body.name ?? "");
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    const size = Number(body.size ?? 0);
    if (!EXT_OK.has(ext)) return fail(400, "รองรับเฉพาะไฟล์ .pptx / .ppt / .pdf");
    if (!(size > 0) || size > MAX) return fail(400, "ไฟล์ต้องไม่เกิน 25MB");
    const path = `${randomUUID()}.${ext}`; // ชื่อไฟล์ภาษาไทยอาจใช้เป็น key ของ Storage ไม่ได้ -> เก็บชื่อจริงใน app_manuals.title
    const { data, error } = await sb.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return fail(500, error?.message ?? "upload url failed");
    return NextResponse.json({ ok: true, path: data.path, token: data.token }, { headers: H });
  }

  if (action === "register") {
    const title = String(body.title ?? "").trim().slice(0, 150);
    const path = String(body.path ?? "");
    if (!title || !/^[0-9a-f-]{36}\.(pptx|ppt|pdf)$/.test(path)) return fail(400, "ข้อมูลไม่ถูกต้อง");
    const { data: s } = await sb.storage.from(BUCKET).createSignedUrl(path, 60);
    if (!s?.signedUrl) return fail(400, "ไม่พบไฟล์ที่อัปโหลด");
    const { data: last } = await sb.from("app_manuals").select("sort").order("sort", { ascending: false }).limit(1);
    const sort = Number.isFinite(Number(body.sort)) ? Number(body.sort) : ((last?.[0]?.sort as number | undefined) ?? 0) + 1;
    const { error } = await sb.from("app_manuals").insert({ title, path, size: Number(body.size ?? 0), ext: path.split(".").pop(), sort, created_by: ctx.userId });
    if (error) return fail(500, error.message);
    return NextResponse.json({ ok: true }, { headers: H });
  }

  if (action === "delete") {
    const id = Number(body.id);
    const { data: m } = await sb.from("app_manuals").select("path").eq("id", id).maybeSingle();
    if (!m) return fail(404, "ไม่พบไฟล์");
    await sb.storage.from(BUCKET).remove([m.path as string]);
    await sb.from("app_manuals").delete().eq("id", id);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  return fail(400, "invalid action");
}
