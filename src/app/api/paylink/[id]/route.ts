import { NextResponse } from "next/server";
import { getAuthContext, type AuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { actorName } from "@/lib/server/boq";
import {
  LINK_DAYS, PAYLINK_BUCKET, checkExpiry, expiryEndIso, RELINK_NEED_MSG, RELINK_REASONS, SALE_TYPE_LABEL, addPaylinkEvent, canSeeSensitive, canViewPaylink, fmtPhone,
  instAmounts, nextRefId, notifyPaylink, paylinkAllowed, paylinkCaps, paylinkRoleOf, type PaylinkRow, type SaleType,
} from "@/lib/server/paylink";
const H = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: H });
type Sb = ReturnType<typeof createServiceClient>;
type Full = PaylinkRow & Record<string, unknown>;

async function load(sb: Sb, id: number) {
  const { data } = await sb.from("paylink_requests").select("*").eq("id", id).maybeSingle();
  return (data as Full | null) ?? null;
}
async function links(sb: Sb, id: number) {
  const { data } = await sb.from("paylink_links").select("*").eq("request_id", id).order("round_no");
  return (data ?? []) as Record<string, unknown>[];
}
const maskPhone = (p: string) => { const d = p.replace(/\D/g, ""); return d.length >= 9 ? `${d.slice(0, 3)}-xxx-${d.slice(-4)}` : "xxx"; };

/** รายละเอียดคำขอ */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const id = Number((await params).id);
  if (!Number.isFinite(id) || id <= 0) return bad("bad id");
  if (!paylinkAllowed(ctx)) return bad("forbidden", 403);
  const sb = createServiceClient();
  const r = await load(sb, id);
  if (!r) return bad("not found", 404);
  if (!canViewPaylink(ctx, r)) return bad("forbidden", 403);
  const sensitive = canSeeSensitive(ctx, r);
  const ls = await links(sb, id);
  const { data: ev } = await sb.from("paylink_events").select("at, actor_name, kind, text, tone").eq("request_id", id).order("at");
  // ร้าน + Area ของร้าน
  const dc = r.dealer_code;
  const { data: dealer } = dc ? await sb.from("dealers").select("code, name, model, region").eq("code", dc).maybeSingle() : { data: null };
  const { data: asg } = dc ? await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", dc).eq("role_in_store", "manager") : { data: [] };
  const areaReps = (asg ?? []).map((a) => a.rep_code as string);
  const { data: areas } = areaReps.length ? await sb.from("sale_reps").select("name, nickname").in("rep_code", areaReps) : { data: [] };
  const { data: adm } = r.admin_id ? await sb.from("profiles").select("full_name").eq("id", r.admin_id).maybeSingle() : { data: null };
  const amts = instAmounts(Number(r.total), r.wht, r.pcts);
  return NextResponse.json({
    ok: true,
    role: paylinkRoleOf(ctx),
    sensitive,
    caps: paylinkCaps(ctx, r),
    request: {
      id: r.id, reqNo: r.req_no, isTest: !!r.is_test, status: r.status, projectNo: r.project_no, soNo: r.so_no,
      saleType: r.sale_type, saleTypeLabel: SALE_TYPE_LABEL[r.sale_type as SaleType], solution: r.solution,
      custName: r.cust_name, custPhone: sensitive ? fmtPhone(r.cust_phone as string) : maskPhone(String(r.cust_phone ?? "")),
      custType: r.cust_type, taxId: sensitive ? r.tax_id : null, dueDate: r.due_date, method: r.method, wht: r.wht,
      total: Number(r.total), pcts: r.pcts, inst: r.cur_inst, amounts: amts,
      adminId: r.admin_id, adminName: (adm?.full_name as string | null) ?? null,
      createdAt: r.created_at, closedAt: r.closed_at,
    },
    requester: {
      name: r.requester_name, phone: fmtPhone(r.requester_phone as string | null), email: r.requester_email,
      dealerCode: dc, dealerName: (dealer?.name as string | null) ?? dc, model: (dealer?.model as string | null) ?? null, region: (dealer?.region as string | null) ?? null,
      areas: (areas ?? []).map((a) => (a.nickname ? `${a.name} (${a.nickname})` : (a.name as string))),
    },
    links: ls.map((l) => ({
      id: l.id, round: l.round_no, inst: l.inst, kind: l.kind, reason: l.reason, msg: l.msg, ref: l.ref_id, amount: Number(l.amount),
      askedAt: l.asked_at, sentAt: l.sent_at, expiresAt: l.expires_at, paidAt: l.paid_at,
      link: sensitive ? l.link : l.link ? "hidden" : null,
      proof: sensitive && l.proof_path ? { name: l.proof_name, url: `/api/paylink/file?link=${l.id}` } : null,
    })),
    events: (ev ?? []).map((e) => ({ at: e.at, who: e.actor_name, kind: e.kind, text: e.text, tone: e.tone })),
  }, { headers: H });
}

type Body = { action?: string; link?: string; expiresOn?: string; reason?: string; msg?: string; path?: string; name?: string };
/** การกระทำ: claim / release / send_link / paid / relink / next / cancel */
const expiryTh = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Bangkok" });
/** วันหมดอายุที่ Sale Admin คีย์ (YYYY-MM-DD) ; ไม่ส่งมา (client เก่า) = วันนี้ + LINK_DAYS */
function expiryFrom(v: unknown): { iso: string } | { error: string } {
  if (v === undefined || v === null || v === "") return { iso: new Date(Date.now() + LINK_DAYS * 86400000).toISOString() };
  const day = String(v);
  const c = checkExpiry(day, null);
  return c.error ? { error: c.error } : { iso: expiryEndIso(day) };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const id = Number((await params).id);
  if (!Number.isFinite(id) || id <= 0) return bad("bad id");
  if (!paylinkAllowed(ctx)) return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  const sb = createServiceClient();
  const r = await load(sb, id);
  if (!r) return bad("not found", 404);
  if (!canViewPaylink(ctx, r)) return bad("forbidden", 403);
  const caps = paylinkCaps(ctx, r);
  const ls = await links(sb, id);
  const cur = ls[ls.length - 1];
  const now = new Date().toISOString();
  const who = await nameFor(sb, ctx, r);
  const amts = instAmounts(Number(r.total), r.wht, r.pcts);
  const touch = { updated_at: now };

  switch (b?.action) {
    case "claim": {
      if (!caps.claim) return bad("รับงานไม่ได้", 403);
      // atomic: คนแรกที่กดได้งาน
      const { data } = await sb.from("paylink_requests").update({ status: "working", admin_id: ctx.userId, claimed_at: now, ...touch }).eq("id", id).eq("status", "waiting").is("admin_id", null).select("id");
      if (!data?.length) return bad("มี Sale Admin รับงานนี้ไปแล้ว", 409);
      await addPaylinkEvent(sb, id, ctx, who, "claimed", "รับงาน");
      await notifyPaylink(sb, { ...r, admin_id: ctx.userId }, "claimed");
      return ok();
    }
    case "release": {
      if (!caps.release) return bad("ปล่อยงานไม่ได้", 403);
      const { data } = await sb.from("paylink_requests").update({ status: "waiting", admin_id: null, claimed_at: null, ...touch }).eq("id", id).eq("status", "working").eq("admin_id", ctx.userId).select("id");
      if (!data?.length) return bad("สถานะงานเปลี่ยนไปแล้ว", 409);
      await addPaylinkEvent(sb, id, ctx, who, "released", "ปล่อยงานคืนกองรอรับ", "warn");
      await notifyPaylink(sb, r, "released");
      return ok();
    }
    case "send_link": {
      if (!caps.sendLink || !cur || cur.link) return bad("ส่งลิงก์ไม่ได้", 403);
      const link = String(b?.link ?? "").trim();
      if (!/^https:\/\/[^\s"'<>]{6,500}$/.test(link)) return bad("ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง");
      const ex = expiryFrom(b?.expiresOn);
      if ("error" in ex) return bad(ex.error);
      const exp = ex.iso;
      const { error } = await sb.from("paylink_links").update({ link, sent_at: now, sent_by: ctx.userId, expires_at: exp }).eq("id", cur.id as number).is("link", null);
      if (error) return bad(error.message, 500);
      const { data } = await sb.from("paylink_requests").update({ status: "link_sent", ...touch }).eq("id", id).eq("status", "working").select("id");
      if (!data?.length) return bad("สถานะงานเปลี่ยนไปแล้ว", 409);
      await addPaylinkEvent(sb, id, ctx, who, "link", `ส่งลิงก์${r.pcts.length > 1 ? `งวดที่ ${r.cur_inst + 1}/${r.pcts.length}` : ""} ฿${amts[r.cur_inst].toLocaleString("th-TH", { minimumFractionDigits: 2 })} · Reference ${cur.ref_id}${(cur.round_no as number) > 1 ? ` (รอบที่ ${cur.round_no})` : ""} · ลิงก์หมดอายุ ${expiryTh(exp)}`, "ok");
      await notifyPaylink(sb, r, "link");
      return ok();
    }
    case "fix_link": {
      // แก้ลิงก์ที่ส่งผิด: ทับลิงก์ของรอบปัจจุบัน (Reference ID เดิม) เฉพาะเมื่อลูกค้ายังไม่ชำระ
      if (!caps.fixLink || !cur?.link || cur.paid_at) return bad("แก้ลิงก์ไม่ได้", 403);
      const link = String(b?.link ?? "").trim();
      const reason = String(b?.msg ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!/^https:\/\/[^\s"'<>]{6,500}$/.test(link)) return bad("ลิงก์ต้องขึ้นต้นด้วย https:// และไม่มีช่องว่าง");
      if (link === cur.link) return bad("ลิงก์ใหม่เหมือนลิงก์เดิม");
      if (reason.length < 3) return bad("กรุณาพิมพ์เหตุผลที่แก้ลิงก์");
      const ex = expiryFrom(b?.expiresOn);
      if ("error" in ex) return bad(ex.error);
      const exp = ex.iso;
      const { data } = await sb.from("paylink_links").update({ link, sent_at: now, sent_by: ctx.userId, expires_at: exp }).eq("id", cur.id as number).is("paid_at", null).select("id");
      if (!data?.length) return bad("ลูกค้าชำระงวดนี้แล้ว แก้ลิงก์ไม่ได้", 409);
      await sb.from("paylink_requests").update(touch).eq("id", id);
      await addPaylinkEvent(sb, id, ctx, who, "link_fixed", `แก้ลิงก์ชำระเงิน (ส่งผิด) · Reference ${cur.ref_id} · หมดอายุ ${expiryTh(exp)} · ${reason}`, "warn");
      await notifyPaylink(sb, r, "fixed", reason);
      return ok();
    }
    case "paid": {
      if (!caps.paid || !cur?.link) return bad("ยืนยันชำระไม่ได้", 403);
      const path = String(b?.path ?? "");
      if (!path.startsWith(`tmp/${ctx.userId}/`) || path.includes("..")) return bad("กรุณาแนบหลักฐานการชำระ");
      const dest = `req/${id}/r${cur.round_no}/${path.split("/").pop()}`;
      const { error: mErr } = await sb.storage.from(PAYLINK_BUCKET).move(path, dest);
      if (mErr) return bad("แนบหลักฐานไม่สำเร็จ ลองแนบใหม่", 500);
      await sb.from("paylink_links").update({ paid_at: now, proof_path: dest, proof_name: String(b?.name ?? "proof").slice(0, 200) }).eq("id", cur.id as number);
      const last = r.cur_inst >= r.pcts.length - 1;
      const { data } = await sb.from("paylink_requests").update({ status: last ? "closed" : "next", closed_at: last ? now : null, ...touch }).eq("id", id).eq("status", "link_sent").select("id");
      if (!data?.length) return bad("สถานะงานเปลี่ยนไปแล้ว", 409);
      await addPaylinkEvent(sb, id, ctx, who, "paid", `ลูกค้าชำระ${r.pcts.length > 1 ? `งวดที่ ${r.cur_inst + 1}/${r.pcts.length}` : ""}สำเร็จ · แนบหลักฐาน${last ? " · ปิดงาน" : ""}`, "ok");
      await notifyPaylink(sb, r, "paid", last ? "closed" : undefined);
      return ok();
    }
    case "relink": {
      if (!caps.relink || !cur) return bad("ขอลิงก์ใหม่ไม่ได้", 403);
      const reason = RELINK_REASONS.find((x) => x === b?.reason);
      const msg = String(b?.msg ?? "").trim().slice(0, 500);
      if (!reason) return bad("กรุณาเลือกเหตุผล");
      if (RELINK_NEED_MSG.includes(reason) && !msg) return bad("กรุณาพิมพ์รายละเอียดถึง Sale Admin");
      const ref = await nextRefId(sb, r.so_no);
      const { error } = await sb.from("paylink_links").insert({ request_id: id, round_no: (cur.round_no as number) + 1, inst: r.cur_inst, kind: "relink", reason, msg: msg || null, ref_id: ref, amount: amts[r.cur_inst] });
      if (error) return bad(error.code === "23505" ? "กดซ้ำ · ลองรีเฟรชหน้า" : error.message, 409);
      // กลับไปหา Sale Admin คนเดิม ; ถ้าไม่มี (ถูกปล่อยงาน) = กลับกองรอรับ
      await sb.from("paylink_requests").update({ status: r.admin_id ? "working" : "waiting", ...touch }).eq("id", id);
      await addPaylinkEvent(sb, id, ctx, who, "relink", `ขอลิงก์ใหม่ (รอบที่ ${(cur.round_no as number) + 1}) · ${reason}${msg ? ` · “${msg}”` : ""}`, "warn");
      await notifyPaylink(sb, r, r.admin_id ? "relink" : "new", `${reason}${msg ? ` · ${msg}` : ""}`);
      return ok();
    }
    case "next": {
      if (!caps.next || !cur || r.cur_inst >= r.pcts.length - 1) return bad("ขอลิงก์งวดถัดไปไม่ได้", 403);
      const inst = r.cur_inst + 1;
      const ref = await nextRefId(sb, r.so_no);
      const { error } = await sb.from("paylink_links").insert({ request_id: id, round_no: (cur.round_no as number) + 1, inst, kind: "next", ref_id: ref, amount: amts[inst] });
      if (error) return bad(error.code === "23505" ? "กดซ้ำ · ลองรีเฟรชหน้า" : error.message, 409);
      await sb.from("paylink_requests").update({ status: r.admin_id ? "working" : "waiting", cur_inst: inst, ...touch }).eq("id", id);
      await addPaylinkEvent(sb, id, ctx, who, "next", `ขอลิงก์งวดที่ ${inst + 1}/${r.pcts.length} ฿${amts[inst].toLocaleString("th-TH", { minimumFractionDigits: 2 })}`);
      await notifyPaylink(sb, { ...r, cur_inst: inst }, r.admin_id ? "next" : "new");
      return ok();
    }
    case "cancel": {
      if (!caps.cancel) return bad("ยกเลิกไม่ได้", 403);
      const msg = String(b?.msg ?? "").trim().slice(0, 300);
      await sb.from("paylink_requests").update({ status: "cancelled", closed_at: now, ...touch }).eq("id", id);
      await addPaylinkEvent(sb, id, ctx, who, "cancelled", `ยกเลิกคำขอ${msg ? ` · ${msg}` : ""}`, "bad");
      await notifyPaylink(sb, r, "cancelled");
      return ok();
    }
  }
  return bad("unknown action");
}
const ok = () => NextResponse.json({ ok: true }, { headers: H });
async function nameFor(sb: Sb, ctx: AuthContext, r: Full) {
  if (r.requester_id === ctx.userId && r.requester_name) return r.requester_name as string;
  return actorName(sb, ctx);
}
