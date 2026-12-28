import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { actorName } from "@/lib/server/boq";
import {
  GT_BUCKET, PLAN_KINDS, RET_DATA, RET_DOCS, RUDY_RE, addGtEvent, canViewGt, gtAllowed, gtCaps, gtItem, gtLookups, gtRoleOf, missingPlanKinds, validateCodeFor, normRudy, notifyGt, pickTmpFiles, validateGtForm,
  type GtFileIn, type GtFormIn, type GtRow,
} from "@/lib/server/gt";

type Sb = ReturnType<typeof createServiceClient>;
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const bkkToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** รายละเอียดงาน + ไฟล์ + ไทม์ไลน์ + ประวัติตีกลับ + สิทธิ์ที่ทำได้ */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const id = Number((await params).id);
  if (!Number.isFinite(id)) return bad("bad id");
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  const { data: r } = await sb.from("gt_requests").select("*").eq("id", id).maybeSingle();
  if (!r || !gtAllowed(ctx, role) || !canViewGt(ctx, role, r as unknown as GtRow)) return bad("not found", 404);
  const row = r as Record<string, unknown>;
  const [{ data: files }, { data: events }, { data: returns }, { dealerName, codeOf }] = await Promise.all([
    sb.from("gt_files").select("id, kind, name, size, round, created_at").eq("request_id", id).order("id"),
    sb.from("gt_events").select("at, actor_name, kind, text, tone").eq("request_id", id).order("at"),
    sb.from("gt_returns").select("id, by_role, by_name, items, note, created_at, fixed_at, fix_note").eq("request_id", id).order("created_at"),
    gtLookups(sb, [row]),
  ]);
  const code = row.code_id ? await sb.from("gt_codes").select("code, org, system, decided_by_name").eq("id", row.code_id as number).maybeSingle() : { data: null };
  return NextResponse.json({
    ok: true, role, me: ctx.userId,
    item: gtItem(row, role, dealerName.get(row.dealer_code as string) ?? null, row.code_id ? codeOf.get(row.code_id as number) ?? null : null),
    codeInfo: code.data ? { org: code.data.org, system: code.data.system, decidedBy: code.data.decided_by_name } : null,
    files: files ?? [], events: events ?? [], returns: returns ?? [],
    caps: gtCaps(ctx, role, row as unknown as GtRow),
  });
}

type Body = {
  action?: string; reason?: string; note?: string; items?: string[]; fixNote?: string; approve?: boolean; removeFileIds?: number[]; files?: GtFileIn[];
  rudyNo?: string; rudyLink?: string; seNote?: string; file?: GtFileIn; closeDate?: string; confirm?: boolean; billedDate?: string; billNo?: string;
} & GtFormIn;

async function moveFile(sb: Sb, ctx: { userId: string }, id: number, round: number, f: GtFileIn) {
  const dest = `req/${id}/r${round}/${f.kind}/${f.path!.split("/").pop()}`;
  const { error } = await sb.storage.from(GT_BUCKET).move(f.path!, dest);
  if (error) return null;
  return { request_id: id, kind: f.kind, round, path: dest, name: String(f.name ?? "file").slice(0, 200), size: Number(f.size) || null, mime: String(f.mime ?? "").slice(0, 100) || null, uploaded_by: ctx.userId };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  const id = Number((await params).id);
  if (!Number.isFinite(id)) return bad("bad id");
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.action) return bad("ข้อมูลไม่ถูกต้อง");
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  const { data: r0 } = await sb.from("gt_requests").select("*").eq("id", id).maybeSingle();
  if (!r0 || !gtAllowed(ctx, role) || !canViewGt(ctx, role, r0 as unknown as GtRow)) return bad("not found", 404);
  const r = r0 as Record<string, unknown>;
  const caps = gtCaps(ctx, role, r as unknown as GtRow);
  const name = await actorName(sb, ctx);
  const status = r.status as string;
  const base = r as { id: number; req_no: string; is_test: boolean; requester_id: string; customer_name: string; dealer_code: string };
  /** เปลี่ยนสถานะแบบ atomic (กันสองคนกดพร้อมกัน) */
  const move = async (patch: Record<string, unknown>) => {
    const { data, error } = await sb.from("gt_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("status", status).select("id");
    if (error) return { ok: false as const, res: bad(error.message, 500) };
    if (!data?.length) return { ok: false as const, res: bad("สถานะงานเปลี่ยนไปแล้ว กรุณารีเฟรช", 409) };
    return { ok: true as const };
  };
  const done = () => NextResponse.json({ ok: true });
  /** แก้ไฟล์แนบของคำขอ (ใช้กับ shop_approve / staff_resubmit) */
  const editFiles = async (bb: Body) => {
    const { data: cur } = await sb.from("gt_files").select("id, kind, path, round").eq("request_id", id);
    const removeIds = new Set((bb.removeFileIds ?? []).map(Number));
    const keep = (cur ?? []).filter((f) => !removeIds.has(f.id as number) || !PLAN_KINDS.includes(f.kind as string));
    const add = pickTmpFiles(ctx, bb.files, PLAN_KINDS);
    const kinds = [...keep.filter((f) => PLAN_KINDS.includes(f.kind as string)).map((f) => f.kind as string), ...add.map((f) => f.kind ?? "")];
    const miss = missingPlanKinds(kinds);
    if (miss.length) return { ok: false as const, res: bad(`กรุณาแนบ: ${miss.join(", ")}`) };
    const round = Math.max(1, ...(cur ?? []).map((f) => Number(f.round) || 1)) + 1;
    const rows = [];
    for (const f of add) { const m1 = await moveFile(sb, ctx, id, round, f); if (!m1) return { ok: false as const, res: bad(`ไฟล์ ${f.name ?? ""} อัปโหลดไม่สำเร็จ ลองแนบใหม่`, 500) }; rows.push(m1); }
    const del = (cur ?? []).filter((f) => removeIds.has(f.id as number) && PLAN_KINDS.includes(f.kind as string));
    return { ok: true as const, rows, del };
  };
  const finishFiles = async (e: { rows: Record<string, unknown>[]; del: Record<string, unknown>[] }) => {
    if (e.rows.length) await sb.from("gt_files").insert(e.rows);
    if (e.del.length) {
      await sb.storage.from(GT_BUCKET).remove(e.del.map((f) => f.path as string)).catch(() => undefined);
      await sb.from("gt_files").delete().in("id", e.del.map((f) => f.id as number));
    }
  };

  switch (b.action) {
    case "cancel": {
      if (!caps.cancel) return bad("forbidden", 403);
      const m = await move({ status: "cancelled" }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "cancelled", `ยกเลิกคำขอ${r.code_id ? " · คืนสิทธิ์ใช้โค้ด" : ""}`, "bad");
      if (!["pending_shop", "draft"].includes(status)) await notifyGt(sb, base, "cancelled");
      return done();
    }
    case "shop_approve": {
      if (!caps.shopApprove) return bad("forbidden", 403);
      const v = validateGtForm(b);
      if (!v.ok) return bad(v.error);
      if (b.approve !== true) return bad("กรุณากดอนุมัติใบเสนอราคาก่อนส่ง");
      const e = await editFiles(b); if (!e.ok) return e.res;
      const codeIn = txt(b.code, 40);
      let codeId: number | null = (r.code_id as number | null) ?? null;
      if (codeIn && !codeId) {
        const c = await validateCodeFor(sb, ctx, r.dealer_code as string, codeIn, id);
        if (!c.ok) return bad(c.error);
        codeId = c.code.id;
      }
      const now = new Date().toISOString();
      const m = await move({ ...v.row, status: "waiting", code_id: codeId, fee: codeId ? 0 : 2500, code_input: codeIn || null, approved_by: name, approved_at: now, sla_from: now }); if (!m.ok) return m.res;
      if (codeId) {
        const { data: c } = await sb.from("gt_codes").select("uses").eq("id", codeId).maybeSingle();
        const { data: used } = await sb.from("gt_requests").select("id, status").eq("code_id", codeId);
        if (c && (used ?? []).filter((x) => x.status !== "rejected" && x.status !== "cancelled").length > (c.uses as number)) {
          await sb.from("gt_requests").update({ status: "pending_shop", code_id: null, fee: 2500, approved_by: null, approved_at: null, sla_from: null }).eq("id", id);
          return bad("โค้ดนี้ถูกใช้ครบแล้ว", 409);
        }
      }
      await finishFiles(e);
      await addGtEvent(sb, id, ctx, name, "approved", `ร้านอนุมัติใบเสนอราคา (PO) · ${codeId ? "ใช้โค้ดส่วนลดฟรี" : "ค่าทำแบบ ฿2,500 (วางบิลภายหลัง)"} · ส่งให้ SE`, "ok");
      await notifyGt(sb, { ...base, ...v.row } as typeof base, "shop_approved");
      return done();
    }
    case "shop_return": {
      if (!caps.shopReturn) return bad("forbidden", 403);
      const note = txt(b.note, 1000);
      if (!note) return bad("กรุณาระบุสิ่งที่ต้องแก้ไข");
      const m = await move({ status: "draft" }); if (!m.ok) return m.res;
      await sb.from("gt_returns").insert({ request_id: id, by_role: "shop", by_name: name, items: [], note });
      await addGtEvent(sb, id, ctx, name, "shop_returned", `ผู้บริหารร้านตีกลับให้พนักงานแก้ไข · ${note}`, "warn");
      await notifyGt(sb, base, "shop_returned", note);
      return done();
    }
    case "staff_resubmit": {
      if (!caps.staffResubmit) return bad("forbidden", 403);
      const v = validateGtForm(b);
      if (!v.ok) return bad(v.error);
      const fixNote = txt(b.fixNote, 1000);
      if (!fixNote) return bad("กรุณาระบุว่าแก้ไข / เพิ่มเติมอะไรไปบ้าง");
      const e = await editFiles(b); if (!e.ok) return e.res;
      const m = await move({ ...v.row, status: "pending_shop", code_input: txt(b.code, 40) || null }); if (!m.ok) return m.res;
      await finishFiles(e);
      const { data: last } = await sb.from("gt_returns").select("id").eq("request_id", id).eq("by_role", "shop").is("fixed_at", null).order("created_at", { ascending: false }).limit(1);
      if (last?.[0]) await sb.from("gt_returns").update({ fixed_at: new Date().toISOString(), fix_note: fixNote }).eq("id", last[0].id as number);
      await addGtEvent(sb, id, ctx, name, "submitted", `แก้ไขตามที่ผู้บริหารร้านตีกลับแล้วส่งอนุมัติใหม่ · ${fixNote}`, "ok");
      await notifyGt(sb, base, "submitted");
      return done();
    }
    case "accept": {
      if (!caps.accept) return bad("forbidden", 403);
      const m = await move({ status: "working" }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "accepted", "รับงาน", "ok");
      await notifyGt(sb, base, "accepted");
      return done();
    }
    case "reject": {
      if (!caps.reject) return bad("forbidden", 403);
      const reason = txt(b.reason, 500);
      if (!reason) return bad("กรุณาระบุเหตุผลที่ปฏิเสธ");
      const m = await move({ status: "rejected", reject_reason: reason }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "rejected", `ปฏิเสธงาน · ${reason}${r.code_id ? " · คืนสิทธิ์ใช้โค้ดให้ร้าน" : ""}`, "bad");
      await notifyGt(sb, base, "rejected", reason);
      return done();
    }
    case "return": {
      if (!caps.returnShop) return bad("forbidden", 403);
      const items = (Array.isArray(b.items) ? b.items : []).filter((x) => RET_DATA.includes(x) || RET_DOCS.includes(x));
      const note = txt(b.note, 1000);
      if (!items.length || !note) return bad("กรุณาเลือกรายการที่ต้องแก้ไข และระบุข้อความ");
      const m = await move({ status: "returned" }); if (!m.ok) return m.res;
      await sb.from("gt_returns").insert({ request_id: id, by_role: "se", by_name: name, items, note });
      await addGtEvent(sb, id, ctx, name, "returned", `ตีกลับให้ร้านแก้ไข · ${items.join(", ")} · ${note}`, "warn");
      await notifyGt(sb, base, "returned", note);
      return done();
    }
    case "resubmit": {
      if (!caps.resubmit) return bad("forbidden", 403);
      const v = validateGtForm(b);
      if (!v.ok) return bad(v.error);
      const byStaff = role === "staff";
      if (!byStaff && b.approve !== true) return bad("กรุณากดอนุมัติใบเสนอราคาอีกครั้งก่อนส่งกลับ");
      const fixNote = txt(b.fixNote, 1000);
      if (!fixNote) return bad("กรุณาระบุว่าแก้ไข / เพิ่มเติมอะไรไปบ้าง");
      const { data: cur } = await sb.from("gt_files").select("id, kind, path, round").eq("request_id", id);
      const removeIds = new Set((b.removeFileIds ?? []).map(Number));
      const keep = (cur ?? []).filter((f) => !removeIds.has(f.id as number) || !PLAN_KINDS.includes(f.kind as string));
      const add = pickTmpFiles(ctx, b.files, PLAN_KINDS);
      const kinds = [...keep.filter((f) => PLAN_KINDS.includes(f.kind as string)).map((f) => f.kind as string), ...add.map((f) => f.kind ?? "")];
      const miss = missingPlanKinds(kinds);
      if (miss.length) return bad(`กรุณาแนบ: ${miss.join(", ")}`);
      const round = Math.max(1, ...(cur ?? []).map((f) => Number(f.round) || 1)) + 1;
      const rows = [];
      for (const f of add) { const m1 = await moveFile(sb, ctx, id, round, f); if (!m1) return bad(`ไฟล์ ${f.name ?? ""} อัปโหลดไม่สำเร็จ ลองแนบใหม่`, 500); rows.push(m1); }
      const now = new Date().toISOString();
      const m = await move(byStaff ? { ...v.row, status: "pending_shop", approved_by: null, approved_at: null, sla_from: null } : { ...v.row, status: "waiting", approved_by: name, approved_at: now, sla_from: now }); if (!m.ok) return m.res;
      if (rows.length) await sb.from("gt_files").insert(rows);
      const del = (cur ?? []).filter((f) => removeIds.has(f.id as number) && PLAN_KINDS.includes(f.kind as string));
      if (del.length) {
        await sb.storage.from(GT_BUCKET).remove(del.map((f) => f.path as string)).catch(() => undefined);
        await sb.from("gt_files").delete().in("id", del.map((f) => f.id as number));
      }
      const { data: last } = await sb.from("gt_returns").select("id").eq("request_id", id).eq("by_role", "se").is("fixed_at", null).order("created_at", { ascending: false }).limit(1);
      if (last?.[0]) await sb.from("gt_returns").update({ fixed_at: now, fix_note: fixNote }).eq("id", last[0].id as number);
      await addGtEvent(sb, id, ctx, name, "resubmitted", `แก้ไขตามที่ตีกลับแล้วส่งกลับ · ${fixNote} · อนุมัติใบเสนอราคาใหม่`, "ok");
      await notifyGt(sb, base, byStaff ? "submitted" : "resubmitted", fixNote);
      return done();
    }
    case "complete": {
      if (!caps.complete) return bad("forbidden", 403);
      const rudyNo = txt(b.rudyNo, 40).toUpperCase().replace(/\s+/g, "");
      if (!/^RD\d{6,}$/.test(rudyNo)) return bad("เลข Rudy ต้องขึ้นต้นด้วย RD ตามด้วยตัวเลข");
      const link = normRudy(txt(b.rudyLink, 500));
      if (!RUDY_RE.test(link)) return bad("ลิงก์งานใน Rudy ไม่ถูกต้อง (ต้องเป็น roof.merudy.com/#/…/เลขงาน/detail)");
      const { data: oldQ } = await sb.from("gt_files").select("id, path").eq("request_id", id).eq("kind", "quote_se");
      const fl = pickTmpFiles(ctx, b.file ? [{ ...b.file, kind: "quote_se" }] : [], ["quote_se"]);
      if (!fl.length && !(oldQ ?? []).length) return bad("กรุณาแนบใบเสนอราคา / ประมาณการ");
      const { data: cur } = await sb.from("gt_files").select("round").eq("request_id", id);
      const round = Math.max(1, ...(cur ?? []).map((f) => Number(f.round) || 1));
      let newRow: Record<string, unknown> | null = null;
      if (fl.length) { newRow = await moveFile(sb, ctx, id, round, fl[0]); if (!newRow) return bad("อัปโหลดไฟล์ไม่สำเร็จ ลองแนบใหม่", 500); }
      const seNote = txt(b.seNote, 1000) || null;
      const m = await move({ status: "sa_wait", rudy_no: rudyNo, rudy_link: link, se_note: seNote, uploaded_at: new Date().toISOString() }); if (!m.ok) return m.res;
      if (newRow) {
        if ((oldQ ?? []).length) {
          await sb.storage.from(GT_BUCKET).remove((oldQ ?? []).map((f) => f.path as string)).catch(() => undefined);
          await sb.from("gt_files").delete().in("id", (oldQ ?? []).map((f) => f.id as number));
        }
        await sb.from("gt_files").insert(newRow);
      }
      const { data: last } = await sb.from("gt_returns").select("id").eq("request_id", id).eq("by_role", "sa").is("fixed_at", null).order("created_at", { ascending: false }).limit(1);
      if (last?.[0]) await sb.from("gt_returns").update({ fixed_at: new Date().toISOString(), fix_note: seNote ?? "แก้ไขแล้ว" }).eq("id", last[0].id as number);
      await addGtEvent(sb, id, ctx, name, "quote", `ทำแบบเสร็จ · เลข Rudy ${rudyNo} · แนบใบเสนอราคา · ส่งให้ร้านและ Sale Admin${seNote ? ` · หมายเหตุ: ${seNote}` : ""}`, "ok");
      await notifyGt(sb, base, "quote", seNote ?? undefined);
      return done();
    }
    case "sa_download": {
      if (!caps.saDownload) return bad("forbidden", 403);
      if (status === "sa_wait") {
        const m = await move({ status: "sa_doing", dl_at: new Date().toISOString(), dl_by_name: name }); if (!m.ok) return m.res;
        await addGtEvent(sb, id, ctx, name, "sa_download", "ตรวจเอกสาร + ดาวน์โหลดชุดเอกสาร (ใบ PO + ไฟล์ของ SE ณุ) · กำลังแนบ / ปิดขายใน Rudy", "ok");
        await notifyGt(sb, base, "sa_download");
      } else await addGtEvent(sb, id, ctx, name, "sa_download", "ดาวน์โหลดชุดเอกสารซ้ำ");
      return done();
    }
    case "sa_return": {
      if (!caps.saReturn) return bad("forbidden", 403);
      const note = txt(b.note, 1000);
      if (!note) return bad("กรุณาระบุสิ่งที่ SE ณุ ต้องแก้ไข");
      const m = await move({ status: "working", dl_at: null, dl_by_name: null }); if (!m.ok) return m.res;
      await sb.from("gt_returns").insert({ request_id: id, by_role: "sa", by_name: name, items: [], note });
      await addGtEvent(sb, id, ctx, name, "sa_returned", `ตีกลับให้ SE ณุ แก้ไข · ${note}`, "warn");
      await notifyGt(sb, base, "sa_returned", note);
      return done();
    }
    case "sa_close": {
      if (!caps.saClose) return bad("forbidden", 403);
      if (b.confirm !== true) return bad("กรุณาติ๊กยืนยันว่าแนบเอกสารและปิดขายใน Rudy แล้ว");
      if (!isDate(b.closeDate) || b.closeDate > bkkToday()) return bad("วันที่ปิดขายไม่ถูกต้อง");
      const m = await move({ status: "closed", close_date: b.closeDate }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "closed", `ปิดขายใน Rudy วันที่ ${b.closeDate} · จบงาน`, "ok");
      await notifyGt(sb, base, "closed");
      return done();
    }
    case "bill": {
      if (!caps.bill) return bad("forbidden", 403);
      if (!isDate(b.billedDate) || b.billedDate > bkkToday()) return bad("วันที่วางบิลไม่ถูกต้อง");
      const billNo = txt(b.billNo, 60) || null;
      const m = await move({ status: "billed", billed_at: b.billedDate, bill_no: billNo, billed_by_name: name }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "billed", `วางบิลค่าทำแบบแล้ว วันที่ ${b.billedDate}${billNo ? ` · เลขที่เอกสาร ${billNo}` : ""}`, "ok");
      await notifyGt(sb, base, "billed", billNo ?? undefined);
      return done();
    }
    case "unbill": {
      if (!caps.unbill) return bad("forbidden", 403);
      const reason = txt(b.reason, 500);
      if (!reason) return bad("กรุณาระบุเหตุผลที่ยกเลิกการวางบิล");
      const m = await move({ status: "closed", billed_at: null, bill_no: null, billed_by_name: null }); if (!m.ok) return m.res;
      await addGtEvent(sb, id, ctx, name, "unbilled", `ยกเลิกการวางบิล · ${reason}`, "warn");
      return done();
    }
    case "docs_log": {
      if (role !== "bill" && role !== "sa") return bad("forbidden", 403);
      await addGtEvent(sb, id, ctx, name, "download", `ดาวน์โหลด ${txt(b.note, 120) || "ชุดเอกสาร"}`);
      return done();
    }
  }
  return bad("unknown action");
}
