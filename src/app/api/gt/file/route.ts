import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { GT_BUCKET, addGtEvent, canViewGt, gtRoleOf, type GtRow } from "@/lib/server/gt";
/** เปิด/ดาวน์โหลดเอกสารของงาน GT: ตรวจสิทธิ์ตามงาน แล้ว redirect ไป signed URL (อายุ 5 นาที) ; ?log=1 บันทึกการดาวน์โหลดลงไทม์ไลน์ (Sale Admin / วางบิล) */
export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  const download = url.searchParams.get("download") === "1";
  if (!Number.isFinite(id) || id <= 0) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
  const sb = createServiceClient();
  const { data: f } = await sb.from("gt_files").select("path, name, request_id, kind").eq("id", id).maybeSingle();
  if (!f) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const { data: r } = await sb.from("gt_requests").select("*").eq("id", f.request_id).maybeSingle();
  const role = await gtRoleOf(sb, ctx);
  if (!r || !canViewGt(ctx, role, r as unknown as GtRow)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await sb.storage.from(GT_BUCKET).createSignedUrl(f.path as string, 300, download ? { download: f.name as string } : undefined);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "sign failed" }, { status: 500 });
  if (download && (role === "sa" || role === "bill") && !ctx.viewAs) {
    await addGtEvent(sb, f.request_id as number, ctx, role === "sa" ? "Sale Admin" : "วางบิล", "download", `ดาวน์โหลด ${f.name}`).catch(() => undefined);
  }
  return NextResponse.redirect(data.signedUrl, 302);
}
