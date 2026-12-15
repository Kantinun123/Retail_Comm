import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEM_BY_ID } from "@/lib/commission/store-audit-items";
import { SA_BUCKET } from "@/lib/server/store-audit";
import { verifyToken } from "@/lib/server/store-audit-third";

const MAX = 2 * 1024 * 1024;
/** รูปของผู้ตรวจภายนอก: multipart { token, id, item, file } ; item = "front" = รูปหน้าร้านยืนยันตำแหน่ง */
export async function POST(req: NextRequest) {
  const f = await req.formData().catch(() => null);
  if (!f) return NextResponse.json({ ok: false, error: "bad form" }, { status: 400 });
  const sb = createServiceClient();
  if (!(await verifyToken(sb, String(f.get("token") ?? "")))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const id = Number(f.get("id")), item = String(f.get("item") ?? ""), file = f.get("file");
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX || !/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ ok: false, error: "รูปไม่ถูกต้องหรือใหญ่เกิน 2MB" }, { status: 400 });
  if (item !== "front" && !ITEM_BY_ID[item]?.third) return NextResponse.json({ ok: false, error: "bad item" }, { status: 400 });
  const { data: sub } = await sb.from("sa_submissions").select("id, status, source").eq("id", id).maybeSingle();
  if (!sub || sub.source !== "third" || sub.status !== "draft") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { count } = await sb.from("sa_photos").select("id", { count: "exact", head: true }).eq("submission_id", id).eq("item_id", item).is("finding_id", null);
  if ((count ?? 0) >= 3) return NextResponse.json({ ok: false, error: "แนบได้ไม่เกิน 3 รูปต่อข้อ" }, { status: 409 });
  const path = `${id}/${randomUUID()}.jpg`;
  const { error: upErr } = await sb.storage.from(SA_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });
  const lat = Number(f.get("lat")), lng = Number(f.get("lng"));
  const { data, error } = await sb.from("sa_photos").insert({ submission_id: id, item_id: item, emp_rep: "", path, lat: f.get("lat") && Number.isFinite(lat) ? lat : null, lng: f.get("lng") && Number.isFinite(lng) ? lng : null }).select("id").single();
  if (error || !data) { await sb.storage.from(SA_BUCKET).remove([path]); return NextResponse.json({ ok: false, error: error?.message ?? "บันทึกไม่ได้" }, { status: 500 }); }
  return NextResponse.json({ ok: true, id: data.id });
}