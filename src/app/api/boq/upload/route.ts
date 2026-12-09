import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { BOQ_BUCKET, boqRoleOf, safeFileName } from "@/lib/server/boq";
import { chatAccess, chatMembers, loadChatReq } from "@/lib/server/boq-chat";

const MAX = 50 * 1024 * 1024;
const MIME_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/(pdf|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.ms-excel|zip|x-zip-compressed|octet-stream|vnd\.sketchup\.skp))$/;

/**
 * ขอ URL อัปโหลดไฟล์ตรงเข้า Storage (ไฟล์ไม่ผ่าน Vercel -> ไม่ติดลิมิต 4.5MB)
 * POST { kind, name, size, mime, requestId? }
 * - ไม่มี requestId: ไฟล์แนบตอนสร้างคำขอ (photo/plan/old_design) ของพนักงานขาย -> tmp/<userId>/...
 * - มี requestId + kind boq/d3: ห้องแบบที่รับงานนั้น (สถานะกำลังทำ/ขอแก้ไข) -> req/<id>/<kind>/...
 */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { kind?: string; name?: string; size?: number; mime?: string; requestId?: number } | null;
  const kind = body?.kind ?? "";
  const name = String(body?.name ?? "").slice(0, 200);
  const size = Number(body?.size ?? 0);
  const mime = body?.mime || "application/octet-stream";
  if (!name || !(size > 0)) return NextResponse.json({ ok: false, error: "ไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX) return NextResponse.json({ ok: false, error: "ไฟล์ใหญ่เกิน 50MB" }, { status: 400 });
  if (!MIME_OK.test(mime)) return NextResponse.json({ ok: false, error: "ชนิดไฟล์นี้อัปโหลดไม่ได้ (รูป, PDF, Excel, ZIP, SketchUp)" }, { status: 400 });

  const sb = createServiceClient();
  const role = boqRoleOf(ctx);
  let path: string;
  if (body?.requestId) {
    const { data: r } = await sb.from("boq_requests").select("id, status, designer_id, rep_code").eq("id", body.requestId).maybeSingle();
    if (!r) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    if (kind === "boq" || kind === "d3") {
      // ห้องแบบที่รับงาน ส่งไฟล์ BOQ / 3D
      if (role !== "designer" || r.designer_id !== ctx.userId || !["working", "revise"].includes(r.status as string)) {
        return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      }
    } else if (kind === "chat") {
      // รูป/ไฟล์ในห้องคุยงาน: สมาชิกที่เขียนได้
      const cr = await loadChatReq(sb, r.id as number);
      if (!cr || !chatAccess(ctx, cr, await chatMembers(sb, cr)).write) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    } else if (kind === "revise") {
      // พนักงานเจ้าของคำขอ แนบไฟล์ตอนแจ้งแก้ (ส่ง BOQ แล้ว) หรือแก้คำขอก่อนห้องแบบรับงาน
      if (role !== "sales" || r.rep_code !== ctx.repCode || !["submitted", "waiting", "need_info"].includes(r.status as string)) {
        return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
      }
    } else {
      return NextResponse.json({ ok: false, error: "bad kind" }, { status: 400 });
    }
    path = `req/${r.id}/${kind}/${randomUUID()}-${safeFileName(name)}`;
  } else {
    if (!["photo", "plan", "old_design"].includes(kind)) return NextResponse.json({ ok: false, error: "bad kind" }, { status: 400 });
    if (role !== "sales") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    path = `tmp/${ctx.userId}/${randomUUID()}-${safeFileName(name)}`;
  }
  const { data, error } = await sb.storage.from(BOQ_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "upload url failed" }, { status: 500 });
  return NextResponse.json({ ok: true, path: data.path, token: data.token });
}
