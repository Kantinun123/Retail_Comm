import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { actorName } from "@/lib/server/boq";
import {
  GT_BUCKET, PLAN_KINDS, addGtEvent, gtAllowed, gtCaps, gtEnabled, gtItem, gtLookups, gtRoleOf, missingPlanKinds, notifyGt, pickTmpFiles, validateCodeFor, validateGtForm,
  type GtFileIn, type GtFormIn, type GtRow,
} from "@/lib/server/gt";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** รายการงานตามบทบาท ; ?mode=card = ข้อมูลสำหรับการ์ดหน้าร้าน/เครื่องมือ */
export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  const mode = new URL(req.url).searchParams.get("mode");
  if (role === "none") return NextResponse.json({ ok: true, role, enabled: false, show: false, items: [] });
  const enabled = gtAllowed(ctx, role);
  if (mode === "card" && !enabled) return NextResponse.json({ ok: true, role, enabled, show: false, items: [] });
  let q = sb.from("gt_requests").select("*").order("created_at", { ascending: false }).limit(500);
  if (role !== "admin") q = q.eq("is_test", ctx.isTest);
  if (role === "shop") q = q.eq("dealer_code", ctx.dealerCode ?? "-");
  else if (role === "staff") q = q.eq("dealer_code", ctx.dealerCode ?? "-").eq("requester_id", ctx.userId);
  else if (role === "sa") q = q.in("status", ["sa_wait", "sa_doing", "closed", "billed"]);
  else if (role === "bill") q = q.in("status", ["closed", "billed"]);
  const { data, error } = enabled ? await q : { data: [], error: null };
  if (error) return bad(error.message, 500);
  const rows = (data ?? []) as Record<string, unknown>[];
  const { dealerName, codeOf } = await gtLookups(sb, rows);
  // จำนวนครั้งที่ตีกลับต่อคำขอ (ใช้โชว์ป้ายในรายการ)
  const ids = rows.map((r) => r.id as number);
  const { data: rets } = ids.length ? await sb.from("gt_returns").select("request_id, by_role").in("request_id", ids) : { data: [] };
  const retCount = new Map<number, number>();
  for (const x of rets ?? []) retCount.set(x.request_id as number, (retCount.get(x.request_id as number) ?? 0) + 1);
  let dealerNameOfMe: string | null = null;
  const shopSide = role === "shop" || role === "staff";
  const { data: me } = shopSide ? await sb.from("profiles").select("full_name, phone").eq("id", ctx.userId).maybeSingle() : { data: null };
  if (shopSide) dealerNameOfMe = dealerName.get(ctx.dealerCode ?? "") ?? null;
  return NextResponse.json({
    ok: true, role, me: ctx.userId, enabled, show: true, dealerName: dealerNameOfMe,
    user: shopSide ? { name: (me?.full_name as string | null) ?? "", phone: (me?.phone as string | null) ?? "", email: ctx.email ?? "" } : null,
    items: rows.map((r) => ({
      ...gtItem(r, role, dealerName.get(r.dealer_code as string) ?? null, r.code_id ? codeOf.get(r.code_id as number) ?? null : null),
      retCount: retCount.get(r.id as number) ?? 0,
      caps: gtCaps(ctx, role, r as unknown as GtRow),
    })),
  });
}

type CreateBody = GtFormIn & { files?: GtFileIn[] };

/** ร้าน GT แจ้งทำแบบประมาณการ (พร้อมอนุมัติใบเสนอราคา = PO) */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  if ((role !== "shop" && role !== "staff") || !ctx.dealerCode) return bad("เฉพาะร้าน GT แจ้งงานได้", 403);
  const staff = role === "staff";
  if (!gtAllowed(ctx, role)) return bad("ระบบแจ้งทำแบบประมาณการยังไม่เปิดใช้งาน", 403);
  const b = (await req.json().catch(() => null)) as CreateBody | null;
  if (!b) return bad("ข้อมูลไม่ถูกต้อง");
  const v = validateGtForm(b);
  if (!v.ok) return bad(v.error);
  if (!staff && b.approve !== true) return bad("กรุณากดอนุมัติใบเสนอราคาก่อนส่ง");
  const files = pickTmpFiles(ctx, b.files, PLAN_KINDS);
  const miss = missingPlanKinds(files.map((f) => f.kind ?? ""));
  if (miss.length) return bad(`กรุณาแนบ: ${miss.join(", ")}`);
  // โค้ดส่วนลด (ถ้ามี)
  let codeId: number | null = null;
  const codeInput = staff ? (typeof b.code === "string" ? b.code.trim().slice(0, 40) : "") : "";
  if (!staff && b.code && b.code.trim()) {
    const c = await validateCodeFor(sb, ctx, ctx.dealerCode, b.code);
    if (!c.ok) return bad(c.error);
    codeId = c.code.id;
  }
  const { data: prof } = await sb.from("profiles").select("full_name, phone").eq("id", ctx.userId).maybeSingle();
  const reqName = (prof?.full_name as string | null) || (await actorName(sb, ctx));
  const { data: no, error: noErr } = await sb.rpc("gt_next_no");
  if (noErr || !no) return bad(noErr?.message ?? "ออกเลขที่งานไม่สำเร็จ", 500);
  const now = new Date().toISOString();
  const { data: created, error: cErr } = await sb.from("gt_requests").insert({
    ...v.row, req_no: no as string, is_test: ctx.isTest, status: staff ? "pending_shop" : "waiting", dealer_code: ctx.dealerCode,
    requester_id: ctx.userId, requester_name: reqName, requester_phone: (prof?.phone as string | null) ?? null, requester_email: ctx.email,
    code_id: codeId, fee: codeId ? 0 : 2500, code_input: codeInput || null,
    ...(staff ? {} : { approved_by: reqName, approved_at: now, sla_from: now }),
  }).select("*").single();
  if (cErr || !created) return bad(cErr?.message ?? "บันทึกไม่สำเร็จ", 500);
  const id = created.id as number;
  const rollback = async (msg: string) => { await sb.from("gt_requests").delete().eq("id", id); return bad(msg, 500); };
  // กันใช้โค้ดเกินจำนวนครั้งเมื่อกดพร้อมกัน
  if (codeId) {
    const { data: c } = await sb.from("gt_codes").select("uses").eq("id", codeId).maybeSingle();
    const { data: used } = await sb.from("gt_requests").select("id, status").eq("code_id", codeId);
    const n = (used ?? []).filter((x) => x.status !== "rejected" && x.status !== "cancelled").length;
    if (c && n > (c.uses as number)) return rollback("โค้ดนี้ถูกใช้ครบแล้ว");
  }
  const rows = [];
  for (const f of files) {
    const dest = `req/${id}/r1/${f.kind}/${f.path!.split("/").pop()}`;
    const { error: mErr } = await sb.storage.from(GT_BUCKET).move(f.path!, dest);
    if (mErr) return rollback(`ไฟล์ ${f.name ?? ""} อัปโหลดไม่สำเร็จ ลองแนบใหม่`);
    rows.push({ request_id: id, kind: f.kind, round: 1, path: dest, name: String(f.name ?? "file").slice(0, 200), size: Number(f.size) || null, mime: String(f.mime ?? "").slice(0, 100) || null, uploaded_by: ctx.userId });
  }
  const { error: fErr } = await sb.from("gt_files").insert(rows);
  if (fErr) return rollback(fErr.message);
  if (staff) {
    await addGtEvent(sb, id, ctx, reqName, "submitted", "พนักงานส่งใบแจ้งทำแบบให้ผู้บริหารร้านอนุมัติ", "ok");
    await notifyGt(sb, created as { id: number; req_no: string; is_test: boolean; requester_id: string; customer_name: string; dealer_code: string }, "submitted");
    return NextResponse.json({ ok: true, id, reqNo: no });
  }
  await addGtEvent(sb, id, ctx, reqName, "created", `อนุมัติใบเสนอราคา (PO) · แจ้งทำแบบประมาณการ · ${codeId ? "ใช้โค้ดส่วนลดฟรี" : "ค่าทำแบบ ฿2,500 (วางบิลภายหลัง)"}`);
  await notifyGt(sb, created as { id: number; req_no: string; is_test: boolean; requester_id: string; customer_name: string; dealer_code: string }, "new");
  void gtEnabled;
  return NextResponse.json({ ok: true, id, reqNo: no });
}
