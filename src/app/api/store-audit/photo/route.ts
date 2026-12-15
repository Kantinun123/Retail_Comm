import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEM_BY_ID, SIDE_OF } from "@/lib/commission/store-audit-items";
import { SA_BUCKET, ensureSubmission, sideOf, storeEmps, visibility } from "@/lib/server/store-audit";

const MAX = 2 * 1024 * 1024; // ฝั่งเบราว์เซอร์ย่อรูปก่อนส่ง (ด้านยาว 1280px)

/** อัปโหลดรูปหลักฐาน: multipart { dealer, period, source, item, emp?, file, lat?, lng? } */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const f = await req.formData().catch(() => null);
  if (!f) return NextResponse.json({ ok: false, error: "bad form" }, { status: 400 });
  const findingId = Number(f.get("finding"));
  if (Number.isFinite(findingId) && findingId > 0) return evidenceUpload(ctx, findingId, f.get("file"), f);
  const dealer = String(f.get("dealer") ?? ""), period = String(f.get("period") ?? ""), source = String(f.get("source") ?? "");
  const item = String(f.get("item") ?? ""), emp = String(f.get("emp") ?? "");
  const file = f.get("file");
  const it = ITEM_BY_ID[item];
  if (!it || !it.photo || (source !== "dealer" && source !== "area") || !(file instanceof File)) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  if (file.size <= 0 || file.size > MAX || !/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ ok: false, error: "รูปไม่ถูกต้องหรือใหญ่เกิน 2MB" }, { status: 400 });
  const staff = SIDE_OF(it.g) === "staff";
  if (source === "dealer" && staff) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sb = createServiceClient();
  const side = sideOf(ctx, dealer);
  if (!side) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (staff && !(await storeEmps(sb, dealer)).some((e) => e.rep_code === emp)) return NextResponse.json({ ok: false, error: "ไม่พบพนักงาน" }, { status: 400 });
  const r = await ensureSubmission(sb, ctx, side, dealer, period, source);
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  if (r.sub.status === "submitted") return NextResponse.json({ ok: false, error: "ส่งผลแล้ว กด \"แก้ไขคำตอบ\" ก่อน" }, { status: 409 });
  const empKey = staff ? emp : "";
  const { count } = await sb.from("sa_photos").select("id", { count: "exact", head: true }).eq("submission_id", r.sub.id).eq("item_id", item).eq("emp_rep", empKey).is("finding_id", null);
  if ((count ?? 0) >= 3) return NextResponse.json({ ok: false, error: "แนบได้ไม่เกิน 3 รูปต่อข้อ" }, { status: 409 });
  const path = `${r.sub.id}/${randomUUID()}.jpg`;
  const { error: upErr } = await sb.storage.from(SA_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });
  const lat = Number(f.get("lat")), lng = Number(f.get("lng"));
  const { data, error } = await sb.from("sa_photos").insert({ submission_id: r.sub.id, item_id: item, emp_rep: empKey, path, lat: Number.isFinite(lat) && f.get("lat") ? lat : null, lng: Number.isFinite(lng) && f.get("lng") ? lng : null }).select("id").single();
  if (error || !data) { await sb.storage.from(SA_BUCKET).remove([path]); return NextResponse.json({ ok: false, error: error?.message ?? "บันทึกไม่ได้" }, { status: 500 }); }
  return NextResponse.json({ ok: true, id: data.id });
}

/** รูปหลักฐานการแก้ไข (ร้านอัปโหลดต่อรายการที่คนนอกพบ) */
async function evidenceUpload(ctx: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>, findingId: number, file: FormDataEntryValue | null, f: FormData) {
  const sb = createServiceClient();
  const { data: fd } = await sb.from("sa_findings").select("id, dealer_code, status, third_submission_id").eq("id", findingId).maybeSingle();
  if (!fd) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const side = sideOf(ctx, fd.dealer_code as string);
  if (side !== "dealer" && side !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (fd.status !== "open") return NextResponse.json({ ok: false, error: "รายการนี้ปิดรับหลักฐานแล้ว" }, { status: 409 });
  if (!(file instanceof File) || file.size <= 0 || file.size > MAX || !/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ ok: false, error: "รูปไม่ถูกต้องหรือใหญ่เกิน 2MB" }, { status: 400 });
  const { count } = await sb.from("sa_photos").select("id", { count: "exact", head: true }).eq("finding_id", findingId);
  if ((count ?? 0) >= 3) return NextResponse.json({ ok: false, error: "แนบได้ไม่เกิน 3 รูป" }, { status: 409 });
  const path = `${fd.third_submission_id}/${randomUUID()}.jpg`;
  const { error: upErr } = await sb.storage.from(SA_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });
  const lat = Number(f.get("lat")), lng = Number(f.get("lng"));
  const { data, error } = await sb.from("sa_photos").insert({ submission_id: fd.third_submission_id, item_id: "evidence", emp_rep: "", finding_id: findingId, path, lat: f.get("lat") && Number.isFinite(lat) ? lat : null, lng: f.get("lng") && Number.isFinite(lng) ? lng : null }).select("id").single();
  if (error || !data) { await sb.storage.from(SA_BUCKET).remove([path]); return NextResponse.json({ ok: false, error: error?.message ?? "บันทึกไม่ได้" }, { status: 500 }); }
  return NextResponse.json({ ok: true, id: data.id });
}

async function photoAccess(id: number, ctx: NonNullable<Awaited<ReturnType<typeof getAuthContext>>>) {
  const sb = createServiceClient();
  const { data: p } = await sb.from("sa_photos").select("id, path, submission_id, finding_id, item_id").eq("id", id).maybeSingle();
  if (!p) return { sb, status: 404 as const };
  const { data: s } = await sb.from("sa_submissions").select("id, dealer_code, period, source, submitted_by, status").eq("id", p.submission_id).maybeSingle();
  if (!s) return { sb, status: 404 as const };
  const v = await visibility(sb, ctx, s.dealer_code as string, s.period as string);
  if (!v) return { sb, status: 403 as const };
  let ok: boolean;
  if (s.source === "third") {
    if (p.finding_id) ok = v.side === "admin" || v.side === "area" || v.side === "dealer";
    else if (v.side === "admin" || v.side === "area") ok = true;
    else if (v.side === "dealer" && p.item_id !== "front") { const { count } = await sb.from("sa_findings").select("id", { count: "exact", head: true }).eq("third_submission_id", s.id).eq("item_id", p.item_id); ok = (count ?? 0) > 0; }
    else ok = false;
  } else ok = s.source === "dealer" ? v.showD : v.showA;
  return { sb, p, s, v, ok };
}

/** เปิดรูป (redirect ไป signed URL อายุ 5 นาที) */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isFinite(id) || id <= 0) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
  const a = await photoAccess(id, ctx);
  if ("status" in a && a.status) return NextResponse.json({ ok: false, error: "not allowed" }, { status: a.status });
  if (!a.ok || !a.p) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await a.sb.storage.from(SA_BUCKET).createSignedUrl(a.p.path as string, 300);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "sign failed" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl, 302);
}

/** ลบรูป (เจ้าของฉบับร่างเท่านั้น) */
export async function DELETE(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isFinite(id) || id <= 0) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
  const a = await photoAccess(id, ctx);
  if ("status" in a && a.status) return NextResponse.json({ ok: false, error: "not allowed" }, { status: a.status });
  if (!a.p || !a.s) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  if (a.p.finding_id) {
    const { data: fd } = await a.sb.from("sa_findings").select("status").eq("id", a.p.finding_id).maybeSingle();
    if (fd?.status !== "open" || !["dealer", "admin"].includes(a.v?.side ?? "")) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  } else if (a.s.source === "third" || a.s.status === "submitted" || (a.s.submitted_by !== ctx.userId && ctx.role !== "admin")) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  await a.sb.storage.from(SA_BUCKET).remove([a.p.path as string]);
  await a.sb.from("sa_photos").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}