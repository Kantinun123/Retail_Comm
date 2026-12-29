import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { safeFileName } from "@/lib/server/boq";
import { RQ_BUCKET, rqAllowed, rqRoleOf } from "@/lib/server/rq";

const MAX = 10 * 1024 * 1024;
const MIME_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

/** ขอ URL อัปโหลดรูปหลักฐานการส่งตรงเข้า Storage (เฉพาะ Admin) ; ไฟล์พักที่ tmp/<userId>/ แล้วย้ายตอนกดส่งมอบ */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const role = rqRoleOf(ctx);
  if (!["admin", "dealer", "billing"].includes(role) || !rqAllowed(ctx, role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { name?: string; size?: number; mime?: string } | null;
  const name = String(b?.name ?? "").slice(0, 200);
  const size = Number(b?.size ?? 0);
  const mime = b?.mime || "application/octet-stream";
  if (!name || !(size > 0)) return NextResponse.json({ ok: false, error: "ไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX) return NextResponse.json({ ok: false, error: "ไฟล์ใหญ่เกิน 10MB" }, { status: 400 });
  if (!MIME_OK.test(mime)) return NextResponse.json({ ok: false, error: "แนบได้เฉพาะรูปภาพหรือ PDF" }, { status: 400 });
  const path = `tmp/${ctx.userId}/${randomUUID()}-${safeFileName(name)}`;
  const sb = createServiceClient();
  const { data, error } = await sb.storage.from(RQ_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "upload url failed" }, { status: 500 });
  return NextResponse.json({ ok: true, path: data.path, token: data.token });
}
