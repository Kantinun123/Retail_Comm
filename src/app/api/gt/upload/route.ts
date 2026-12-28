import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { safeFileName } from "@/lib/server/boq";
import { GT_BUCKET, PLAN_KINDS, gtAllowed, gtRoleOf } from "@/lib/server/gt";
const MAX = 10 * 1024 * 1024;
const MIME_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
/**
 * ขอ URL อัปโหลดไฟล์ตรงเข้า Storage (ไม่ผ่าน Vercel)
 * POST { kind, name, size, mime }
 * - ร้าน: kind = plan_* (แบบแปลน) ; SE: kind = quote_se (ใบเสนอราคา/ประมาณการ)
 * ไฟล์พักที่ tmp/<userId>/ แล้วย้ายตอนบันทึกคำขอ
 */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  if (!gtAllowed(ctx, role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { kind?: string; name?: string; size?: number; mime?: string } | null;
  const kind = b?.kind ?? "";
  const name = String(b?.name ?? "").slice(0, 200);
  const size = Number(b?.size ?? 0);
  const mime = b?.mime || "application/octet-stream";
  const okKind = role === "shop" || role === "staff" ? PLAN_KINDS.includes(kind) : role === "se" ? kind === "quote_se" : false;
  if (!okKind) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!name || !(size > 0)) return NextResponse.json({ ok: false, error: "ไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX) return NextResponse.json({ ok: false, error: "ไฟล์ใหญ่เกิน 10MB" }, { status: 400 });
  if (!MIME_OK.test(mime)) return NextResponse.json({ ok: false, error: "แนบได้เฉพาะรูปภาพหรือ PDF" }, { status: 400 });
  const path = `tmp/${ctx.userId}/${randomUUID()}-${safeFileName(name)}`;
  const { data, error } = await sb.storage.from(GT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "upload url failed" }, { status: 500 });
  return NextResponse.json({ ok: true, path: data.path, token: data.token });
}
