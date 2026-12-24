import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { safeFileName } from "@/lib/server/boq";
import { PAYLINK_BUCKET, paylinkAllowed } from "@/lib/server/paylink";
const MAX = 10 * 1024 * 1024;
const MIME_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
/** ขอ URL อัปโหลดหลักฐานการชำระตรงเข้า Storage : POST { requestId, name, size, mime } -> tmp/<userId>/... (ย้ายตอนยืนยันชำระ) */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!paylinkAllowed(ctx)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as { requestId?: number; name?: string; size?: number; mime?: string } | null;
  const name = String(b?.name ?? "").slice(0, 200);
  const size = Number(b?.size ?? 0);
  const mime = b?.mime || "application/octet-stream";
  if (!name || !(size > 0)) return NextResponse.json({ ok: false, error: "ไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX) return NextResponse.json({ ok: false, error: "ไฟล์ใหญ่เกิน 10MB" }, { status: 400 });
  if (!MIME_OK.test(mime)) return NextResponse.json({ ok: false, error: "แนบได้เฉพาะรูปภาพหรือ PDF" }, { status: 400 });
  const sb = createServiceClient();
  const { data: r } = b?.requestId ? await sb.from("paylink_requests").select("requester_id, status").eq("id", b.requestId).maybeSingle() : { data: null };
  if (!r || r.requester_id !== ctx.userId || r.status !== "link_sent") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const path = `tmp/${ctx.userId}/${randomUUID()}-${safeFileName(name)}`;
  const { data, error } = await sb.storage.from(PAYLINK_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "upload url failed" }, { status: 500 });
  return NextResponse.json({ ok: true, path: data.path, token: data.token });
}
