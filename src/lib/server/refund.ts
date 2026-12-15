/* ขอคืนเงินลูกค้า (กรณีลูกค้าจ่ายเงินตรง SCG) — กติกากลางฝั่ง server: บทบาท, สิทธิ์, ผู้อนุมัติ, ตรวจข้อมูล, แจ้งเตือน */
import type { AuthContext } from "@/lib/supabase/auth-context";
import { canAccessDealer } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { emailDisabledReason, emailUsers, type MailContent } from "@/lib/server/email";
import { businessDaysBetween } from "@/lib/server/boq";
type Sb = ReturnType<typeof createServiceClient>;

export const REFUND_BUCKET = "refund-files";
export const REFUND_TYPES = ["wht", "full", "partial"] as const;
export const JOB_GROUPS = ["roof", "metal", "reno", "smart"] as const;
export const DOC_KINDS = ["wht_cert", "company_cert", "id_card", "bookbank", "slip", "receipt", "handover"] as const;
/** สาเหตุการคืนเงินให้เลือก (ผู้ใช้กำหนด 11 ธ.ค. 69) ; ต้องตรงกับ REFUND_REASONS ใน src/lib/commission/refund-store.ts */
export const REFUND_REASONS: Record<"full" | "partial", string[]> = {
  full: ["ลูกค้ายกเลิกงานบริการ / ยกเลิก SO / ยกเลิก Project", "ลูกค้าโอนเงินผิดบัญชี / ไม่มี SO / ไม่มี Project"],
  partial: ["ยกเลิกงานบางส่วน"],
};
const REASON_OTHER_PREFIX = "อื่นๆ: ";
const PARTIAL_CANCEL_REASON = "ยกเลิกงานบางส่วน";
export type RefundType = (typeof REFUND_TYPES)[number];
export type JobGroup = (typeof JOB_GROUPS)[number];
export type DocKind = (typeof DOC_KINDS)[number];
export const TYPE_LABEL: Record<RefundType, string> = { wht: "คืนภาษีหัก ณ ที่จ่าย", full: "คืนเต็มจำนวน", partial: "คืนบางส่วน" };
export const GROUP_LABEL: Record<JobGroup, string> = { roof: "Roof Installation", metal: "Metal Roof", reno: "Roof Reno", smart: "Solar & AAF & AAQ" };
/** อัตราภาษีหัก ณ ที่จ่าย (คงที่) */
export const WHT_RATE = 3;
/** SLA (วันทำการ) : Finance นับจากอนุมัติ ; บัญชีนับจาก Finance ผ่าน ; แจ้งลูกค้านับจากบัญชีโอนเงิน (ผู้ใช้กำหนด 10 ธ.ค. 69) */
export const SLA = { finance: 3, accounting: 7, inform: 2 };

/* ---------- เวลาที่อยู่ในขั้นปัจจุบัน (กระดานงาน / ออฟฟิศ) ---------- */
/** เหตุการณ์ที่ไม่เปลี่ยนขั้น (ใส่เลขพัสดุ / ได้รับเอกสารตัวจริง) — ไม่ใช้เป็นเวลาเริ่มขั้น */
export const NON_STAGE_EVENTS = ["parcel", "docs_received"];
/**
 * อายุงานในขั้นปัจจุบัน (วันทำการ) + เกิน SLA หรือไม่
 * - Finance / บัญชี: ใช้ due_at ที่ระบบคำนวณไว้ตอนเข้าขั้น
 * - รออนุมัติ: SLA 0 วัน = อนุมัติภายในวันที่ส่ง -> ข้ามวันทำการ = เกิน
 * - รอแจ้งลูกค้า: เกิน SLA.inform วันทำการหลังโอนเงิน
 * - รอพนักงานขายแก้ (returned / finance_returned): ไม่นับ SLA (ตามกติกาเดิม)
 */
export function refundStageInfo(
  r: { status: string; due_at: string | null; created_at: string },
  stageAt: string | null,
  holidays: Set<string>,
  now = new Date(),
): { stageAt: string; ageDays: number; overdue: boolean } {
  const at = stageAt ?? r.created_at;
  const ageDays = businessDaysBetween(at, now.toISOString(), holidays) ?? 0;
  let overdue = false;
  if (r.status === "pending_finance" || r.status === "finance_working" || r.status === "pending_transfer") overdue = !!r.due_at && new Date(r.due_at) < now;
  else if (r.status === "pending_approval") overdue = ageDays >= 1;
  else if (r.status === "transferred") overdue = ageDays > SLA.inform;
  return { stageAt: at, ageDays, overdue };
}

/** เอกสารที่ต้องแนบตามประเภทคำขอ (ผู้ใช้กำหนด 20-23 พ.ย. 69) */
export function requiredDocs(type: RefundType, cust: "company" | "person"): DocKind[] {
  if (type === "wht") return ["wht_cert", "company_cert", "bookbank", "slip", "receipt"];
  const base: DocKind[] = cust === "company" ? ["company_cert", "bookbank", "slip", "receipt"] : ["id_card", "bookbank", "slip", "receipt"];
  // คืนบางส่วนต้องคืนหลังส่งมอบงานแล้ว -> แนบใบส่งมอบงานด้วย (ผู้ใช้กำหนด 11 ธ.ค. 69)
  return type === "partial" ? [...base, "handover"] : base;
}

/* ---------- บทบาท ---------- */
export type RefundRole = "sales" | "approver" | "finance" | "accounting" | "admin" | "viewer";
const AREA_ROLES = ["area", "coach", "re", "area_head"];
export function refundRoleOf(ctx: AuthContext): RefundRole {
  if (ctx.role === "sales" || ctx.role === "sales_central") return "sales";
  if (ctx.role === "finance") return "finance";
  if (ctx.role === "accounting") return "accounting";
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "refund_approver" || AREA_ROLES.includes(ctx.role)) return "approver";
  return "viewer";
}

export interface RefundRow {
  id: number; req_no: string; is_test: boolean; status: string; round: number;
  refund_type: RefundType; job_group: JobGroup;
  requester_id: string; rep_code: string | null; dealer_code: string | null;
  approver_id: string | null; finance_id: string | null;
  docs_received_at: string | null; parcel_tracking: string | null;
  cust_name: string; refund_amount: number;
  requester_name?: string | null; requester_nickname?: string | null;
}
/** พนักงานขายส่วนกลาง: บัญชีใช้ร่วมกัน ไม่ผูกร้าน — ผู้ขอกรอกข้อมูลตัวเองทุกคำขอ */
export const isCentralSales = (ctx: AuthContext) => ctx.role === "sales_central";
export interface RequesterInput { name?: string; nickname?: string; email?: string; phone?: string; unit?: string }
/** ตรวจข้อมูลผู้ขอที่กรอกเอง -> คอลัมน์ของ refund_requests */
export function validateRequester(v: RequesterInput | undefined): { ok: true; row: Record<string, string | null> } | { ok: false; error: string } {
  const t = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
  const name = t(v?.name, 120), nickname = t(v?.nickname, 40), email = t(v?.email, 120).toLowerCase(), unit = t(v?.unit, 120);
  const phone = t(v?.phone, 20).replace(/\D/g, "");
  if (!name) return { ok: false, error: "กรุณากรอกชื่อ-นามสกุลผู้ขอ" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "อีเมลผู้ขอไม่ถูกต้อง" };
  if (phone.length < 9 || phone.length > 10) return { ok: false, error: "เบอร์โทรผู้ขอไม่ถูกต้อง" };
  if (!unit) return { ok: false, error: "กรุณากรอกหน่วยงานของผู้ขอ" };
  const phoneFmt = phone.length === 10 ? `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}` : `${phone.slice(0, 2)}-${phone.slice(2, 5)}-${phone.slice(5)}`;
  return { ok: true, row: { requester_name: name, requester_nickname: nickname || null, requester_email: email, requester_phone: phoneFmt, requester_unit: unit } };
}
/** ชื่อผู้ขอที่กรอกเอง "ชื่อ (เล่น)" หรือ null ถ้าไม่ใช่คำขอจากบัญชีส่วนกลาง */
export const typedRequesterName = (r: { requester_name?: string | null; requester_nickname?: string | null }) =>
  r.requester_name ? (r.requester_nickname ? `${r.requester_name} (${r.requester_nickname})` : r.requester_name) : null;
/** คำขอจากบัญชีทดสอบ เห็นเฉพาะบัญชีทดสอบ (และ admin) */
export function canViewRefund(ctx: AuthContext, r: RefundRow): boolean {
  const role = refundRoleOf(ctx);
  if (role !== "admin" && !!r.is_test !== ctx.isTest) return false;
  if (role === "admin" || role === "finance" || role === "accounting") return true;
  if (r.requester_id === ctx.userId || r.approver_id === ctx.userId) return true;
  // Area / Coach / หัวหน้า Area: ดูงานของร้านที่ดูแล (อ่านอย่างเดียว)
  return role === "approver" && AREA_ROLES.includes(ctx.role) && !!r.dealer_code && canAccessDealer(ctx, r.dealer_code);
}
/** เห็นเลขบัญชีเต็มได้ไหม (Area ที่ดูอย่างเดียวเห็นแบบปิดบางหลัก) */
export function canSeeBank(ctx: AuthContext, r: RefundRow): boolean {
  const role = refundRoleOf(ctx);
  return role === "admin" || role === "finance" || role === "accounting" || r.requester_id === ctx.userId || r.approver_id === ctx.userId;
}
/** รายการที่ Finance เลือกได้ตอนแจ้งกลับ (นอกเหนือจากชนิดเอกสาร) */
export const FINANCE_CHECKS: Record<string, string> = {
  amount: "ยอดเงินที่ขอคืนไม่ถูกต้อง / ไม่ตรงกับเอกสาร",
  bank: "บัญชีรับเงินคืน (ชื่อ / เลขบัญชี) ไม่ตรงกับ Book bank",
  customer: "ข้อมูลลูกค้า / เลขผู้เสียภาษีไม่ถูกต้อง",
  project: "เลข Project / SO / ใบเสร็จไม่ถูกต้อง",
  reason: "สาเหตุการคืนเงินไม่ชัดเจน",
};
export interface RefundCaps {
  approve: boolean; edit: boolean; parcel: boolean; cancel: boolean;
  claim: boolean; financeAct: boolean; receiveDocs: boolean; transfer: boolean; inform: boolean;
}
export function refundCaps(ctx: AuthContext, r: RefundRow): RefundCaps {
  const mine = r.requester_id === ctx.userId;
  const closed = ["closed", "rejected", "cancelled"].includes(r.status);
  const role = refundRoleOf(ctx);
  return {
    claim: role === "finance" && r.status === "pending_finance" && !r.finance_id,
    financeAct: role === "finance" && r.status === "finance_working" && r.finance_id === ctx.userId,
    receiveDocs: role === "accounting" && !!r.parcel_tracking && !r.docs_received_at && !closed,
    transfer: role === "accounting" && r.status === "pending_transfer" && !!r.docs_received_at,
    inform: mine && r.status === "transferred",
    approve: r.status === "pending_approval" && r.approver_id === ctx.userId,
    edit: mine && (r.status === "returned" || r.status === "finance_returned"),
    // ใส่ / เปลี่ยนเลขพัสดุได้จนกว่าบัญชีได้รับเอกสาร (ถ้า Finance แจ้งแก้ ส่งพัสดุใหม่ได้)
    parcel: mine && !closed && (!r.docs_received_at || r.status === "finance_returned"),
    cancel: mine && ["pending_approval", "returned", "finance_returned"].includes(r.status),
  };
}

/* ---------- ผู้อนุมัติ ---------- */
export interface Person { id: string; name: string; title: string }
/** Area ที่เลือกได้ (กรณีพนักงานไม่อยู่ใต้ร้าน / หา Area ของร้านไม่เจอ) */
export async function areaApprovers(sb: Sb, isTest: boolean): Promise<Person[]> {
  const { data } = await sb.from("profiles").select("id, full_name, rep_code").eq("role", "area").eq("status", "approved").eq("is_test", isTest).order("full_name");
  return (data ?? []).map((p) => ({ id: p.id as string, name: (p.full_name as string | null) ?? "Area", title: "Area Manager" }));
}
/** ผู้อนุมัติตามกลุ่มงาน: roof = Area ของร้าน (rep_store_assignments role manager) ; metal / reno / smart = refund_approvers
 *  บัญชีทดสอบ: ใช้บัญชี Area ทดสอบทุกกลุ่ม (กันงานทดสอบไปถึงผู้อนุมัติจริง) */
export async function autoApprover(sb: Sb, ctx: AuthContext, group: JobGroup): Promise<Person | null> {
  if (ctx.isTest) return (await areaApprovers(sb, true))[0] ?? null;
  if (group !== "roof") {
    const { data } = await sb.from("refund_approvers").select("profile_id, title, profiles(full_name, status)").eq("job_group", group).maybeSingle();
    const p = data?.profiles as unknown as { full_name: string | null; status: string } | null;
    return data && p?.status === "approved" ? { id: data.profile_id as string, name: p.full_name ?? "-", title: (data.title as string | null) ?? GROUP_LABEL[group] } : null;
  }
  if (!ctx.dealerCode) return null;
  const { data: asg } = await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", ctx.dealerCode).eq("role_in_store", "manager");
  const reps = (asg ?? []).map((a) => a.rep_code as string);
  if (!reps.length) return null;
  const { data: prof } = await sb.from("profiles").select("id, full_name").eq("role", "area").eq("status", "approved").eq("is_test", false).in("rep_code", reps).limit(1);
  const p = prof?.[0];
  return p ? { id: p.id as string, name: (p.full_name as string | null) ?? "Area", title: "Area ของร้าน" } : null;
}

/* ---------- ตรวจข้อมูลคำขอ ---------- */
export interface RefundInput {
  refundType?: string; jobGroup?: string; projectNo?: string; soNo?: string; receiptNo?: string; projectName?: string;
  custType?: string; custName?: string; custTaxId?: string; custBranch?: string; custPhone?: string;
  paidAmount?: number; whtBase?: number | null; refundAmount?: number; cancelDetail?: string; reason?: string;
  bankName?: string; bankAccountNo?: string; bankAccountName?: string; customerSendsDirect?: boolean; approverId?: string;
  /** เฉพาะบัญชีพนักงานขายส่วนกลาง */
  requester?: RequesterInput;
}
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const money = (v: unknown) => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) ? n : 0; };
/** คืน row (ไม่รวมผู้ขอ / ผู้อนุมัติ / สถานะ) หรือข้อความผิดพลาดภาษาไทย */
export function validateRefund(b: RefundInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const type = REFUND_TYPES.find((t) => t === b.refundType);
  const group = JOB_GROUPS.find((g) => g === b.jobGroup);
  if (!type) return { ok: false, error: "กรุณาเลือกประเภทการคืนเงิน" };
  if (!group) return { ok: false, error: "กรุณาเลือกกลุ่มงาน" };
  const custType = type === "wht" ? "company" : b.custType === "company" || b.custType === "person" ? b.custType : null;
  if (!custType) return { ok: false, error: "กรุณาเลือกประเภทลูกค้า" };
  const projectNo = txt(b.projectNo, 40).toUpperCase();
  if (!/^(E?RD|BA)[A-Z0-9-]{4,}$/.test(projectNo)) return { ok: false, error: "เลข Project ต้องขึ้นต้นด้วย RD หรือ BA" };
  const soNo = txt(b.soNo, 40).toUpperCase();
  if (group === "roof" && !soNo) return { ok: false, error: "กรุณาใส่เลข SO" };
  const custName = txt(b.custName, 200);
  if (!custName) return { ok: false, error: "กรุณาใส่ชื่อลูกค้า" };
  const taxId = String(b.custTaxId ?? "").replace(/\D/g, "");
  if (taxId.length !== 13) return { ok: false, error: custType === "company" ? "เลขผู้เสียภาษีต้องมี 13 หลัก" : "เลขบัตรประชาชนต้องมี 13 หลัก" };
  const paid = money(b.paidAmount);
  if (!(paid > 0) || paid > 1e10) return { ok: false, error: "กรุณาใส่ยอดที่ลูกค้าชำระ" };
  let whtBase: number | null = null;
  let refund = 0;
  if (type === "wht") {
    whtBase = b.whtBase != null && Number(b.whtBase) > 0 ? money(b.whtBase) : Math.round((paid / 1.07) * 100) / 100;
    refund = Math.round(whtBase * WHT_RATE) / 100;
  } else if (type === "full") refund = paid;
  else refund = money(b.refundAmount);
  if (!(refund > 0)) return { ok: false, error: "กรุณาใส่ยอดขอคืน" };
  if (refund > paid) return { ok: false, error: "ยอดขอคืนเกินยอดที่ลูกค้าชำระ" };
  const cancelDetail = txt(b.cancelDetail, 500);
  const reason = txt(b.reason, 1000) || (type === "wht" ? "ลูกค้าชำระเต็มจำนวน แล้วหักภาษี ณ ที่จ่ายภายหลัง" : "");
  if (!reason) return { ok: false, error: "กรุณาเลือกสาเหตุการคืนเงิน" };
  if (type !== "wht") {
    const other = reason.startsWith(REASON_OTHER_PREFIX) ? reason.slice(REASON_OTHER_PREFIX.length).trim() : null;
    if (!REFUND_REASONS[type].includes(reason) && !(other && other.length >= 3)) return { ok: false, error: "กรุณาเลือกสาเหตุการคืนเงิน (ถ้าเลือกอื่นๆ ต้องระบุอย่างน้อย 3 ตัวอักษร)" };
  }
  if (type === "partial" && reason === PARTIAL_CANCEL_REASON && !cancelDetail) return { ok: false, error: "กรุณาระบุส่วนที่ยกเลิก" };
  const bankName = txt(b.bankName, 80), accNo = String(b.bankAccountNo ?? "").replace(/\D/g, "").slice(0, 20), accName = txt(b.bankAccountName, 200);
  if (!bankName || accNo.length < 6 || !accName) return { ok: false, error: "กรุณากรอกบัญชีรับเงินคืนให้ครบ" };
  return {
    ok: true,
    row: {
      refund_type: type, job_group: group, project_no: projectNo, so_no: group === "roof" ? soNo : null,
      receipt_no: txt(b.receiptNo, 60) || null, project_name: txt(b.projectName, 200) || null,
      cust_type: custType, cust_name: custName, cust_tax_id: taxId, cust_branch: custType === "company" ? txt(b.custBranch, 80) || null : null, cust_phone: txt(b.custPhone, 20) || null,
      paid_amount: paid, wht_base: whtBase, wht_rate: type === "wht" ? WHT_RATE : null, refund_amount: refund,
      cancel_detail: type === "partial" ? cancelDetail || null : null, reason,
      bank_name: bankName, bank_account_no: accNo, bank_account_name: accName, customer_sends_direct: type === "wht" && !!b.customerSendsDirect,
    },
  };
}

/* ---------- ประวัติ + แจ้งเตือน ---------- */
export async function addRefundEvent(sb: Sb, requestId: number, ctx: AuthContext | null, name: string, kind: string, text: string, tone?: "warn" | "ok" | "bad", data?: unknown) {
  await sb.from("refund_events").insert({ request_id: requestId, actor_id: ctx?.userId ?? null, actor_name: name, kind, text, tone: tone ?? null, data: data ?? null });
}
async function pushIds(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: url }).catch(() => 0)));
}
export async function roleIds(sb: Sb, role: string, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", role).eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}
export type RefundEvent = "new" | "approved" | "returned" | "rejected" | "resubmitted" | "parcel" | "cancelled" | "claimed" | "released" | "finance_pass" | "finance_return" | "docs_received" | "transferred";
/** อีเมลคู่กับ push แต่ละขั้น (ผู้รับชุดเดียวกับ push) ; ไม่ส่งเมื่อ EMAIL_ENABLED != 1 */
type RefundMail = Omit<MailContent, "flow" | "rows" | "cta" | "subject"> & { tag: string; cta: string; rows?: [string, string][] };
const REFUND_MAIL: Partial<Record<RefundEvent, (x: { extra?: string; r: RefundRow; due: string | null; tracking: string | null }) => RefundMail>> = {
  new: () => ({ tag: "รออนุมัติ", badge: "รออนุมัติ", tone: "info", title: "มีคำขอคืนเงินรอคุณอนุมัติ", lead: "กรุณาตรวจและอนุมัติในแอป", cta: "เปิดคำขอเพื่ออนุมัติ" }),
  resubmitted: ({ r }) => ({ tag: "แก้ไขแล้ว รออนุมัติ", badge: `รออนุมัติ (รอบที่ ${r.round})`, tone: "info", title: "คำขอคืนเงินแก้ไขแล้ว รออนุมัติใหม่", lead: "ทีมขายแก้ไขตามที่แจ้งแล้ว กรุณาตรวจอีกครั้ง", cta: "เปิดคำขอเพื่ออนุมัติ" }),
  approved: ({ r, due }) => r.finance_id
    ? { tag: "อนุมัติใหม่แล้ว", badge: "อนุมัติแล้ว", tone: "ok", title: "คำขอคืนเงินอนุมัติใหม่แล้ว", lead: "Finance ผู้รับงานเดิมตรวจต่อได้", cta: "เปิดคำขอ" }
    : { tag: "อนุมัติแล้ว · รอ Finance รับงาน", badge: "อนุมัติแล้ว", tone: "ok", title: "คำขอคืนเงินอนุมัติแล้ว รอ Finance รับงาน", lead: "Finance คนแรกที่กดรับงานในแอปจะเป็นผู้รับผิดชอบ", rows: due ? [["กำหนด Finance", due]] : [], cta: "เปิดคำขอ" },
  returned: ({ extra }) => ({ tag: "ตีกลับให้แก้", badge: "ตีกลับ", tone: "warn", title: "ผู้อนุมัติขอให้แก้ไขคำขอ", lead: "แก้ไขแล้วกดส่งใหม่ในแอปได้เลย", box: { title: "ความเห็นผู้อนุมัติ", items: [extra || "กรุณาแก้ไข"] }, cta: "แก้ไขคำขอ" }),
  rejected: ({ extra }) => ({ tag: "ไม่อนุมัติ", badge: "ไม่อนุมัติ", tone: "bad", title: "คำขอคืนเงินไม่ได้รับการอนุมัติ", lead: "คำขอนี้ถูกปิดแล้ว ถ้าต้องการขอใหม่ให้สร้างคำขอใบใหม่", box: extra ? { title: "เหตุผล", items: [extra] } : undefined, cta: "ดูรายละเอียด" }),
  parcel: ({ extra }) => ({ tag: "มีเอกสารตัวจริงส่งมา", badge: "เอกสารกำลังมา", tone: "info", title: "มีเอกสารตัวจริงส่งมาที่บัญชี", lead: "ได้รับแล้วกด \"ได้รับเอกสารตัวจริง\" ในแอป", rows: extra ? [["พัสดุ", extra]] : [], cta: "เปิดคำขอ" }),
  cancelled: () => ({ tag: "ยกเลิก", badge: "ยกเลิก", tone: "bad", title: "คำขอคืนเงินถูกยกเลิก", lead: "ทีมขายยกเลิกคำขอนี้ ไม่ต้องดำเนินการต่อ", cta: "ดูรายละเอียด" }),
  claimed: () => ({ tag: "Finance รับงานแล้ว", badge: "Finance กำลังตรวจ", tone: "info", title: "Finance รับงานคำขอของคุณแล้ว", lead: "Finance กำลังตรวจข้อมูลและเอกสาร", cta: "ดูสถานะคำขอ" }),
  released: () => ({ tag: "รอ Finance รับงาน", badge: "รอรับงาน", tone: "warn", title: "มีคำขอคืนเงินถูกคืนงาน รอ Finance รับ", lead: "Finance คนเดิมคืนงาน กดรับงานในแอปได้", cta: "เปิดเพื่อรับงาน" }),
  finance_pass: ({ tracking }) => ({ tag: "Finance ตรวจผ่าน · รอโอน", badge: "Finance ผ่าน", tone: "ok", title: "เอกสารครบ ส่งต่อบัญชีเพื่อโอนเงิน", lead: "โอนได้เมื่อได้รับเอกสารตัวจริงแล้ว", rows: [["เอกสารตัวจริง", tracking ? `กำลังส่ง · ${tracking}` : "ยังไม่มีเลขพัสดุ"]], cta: "เปิดคำขอ" }),
  finance_return: ({ extra }) => ({ tag: "Finance แจ้งแก้", badge: "รอทีมขายแก้", tone: "warn", title: "Finance ตรวจแล้ว พบรายการที่ต้องแก้", lead: "ระหว่างนี้ไม่นับเวลาของ Finance แก้แล้วผู้อนุมัติคนเดิมจะอนุมัติอีกครั้ง", box: { title: "รายละเอียดจาก Finance", items: [extra || "กรุณาแก้ไข"] }, cta: "แก้ไขและส่งใหม่" }),
  docs_received: () => ({ tag: "ได้รับเอกสารแล้ว", badge: "ได้รับเอกสาร", tone: "info", title: "บัญชีได้รับเอกสารตัวจริงแล้ว", lead: "ขั้นถัดไป บัญชีโอนเงินคืนลูกค้า", cta: "ดูสถานะคำขอ" }),
  transferred: ({ extra }) => ({ tag: "โอนแล้ว · กรุณาแจ้งลูกค้า", badge: "โอนแล้ว", tone: "ok", title: "โอนเงินคืนลูกค้าเรียบร้อย", lead: "กรุณาแจ้งลูกค้า แล้วกด \"แจ้งลูกค้าแล้ว\" ในแอปเพื่อปิดคำขอ", rows: extra ? [["วันที่โอน", extra]] : [], cta: "เปิดคำขอ", note: "ไม่แสดงเลขบัญชีในอีเมล ดูได้ในแอปเท่านั้น" }),
};
const thDate = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/") : null);
async function emailRefund(sb: Sb, r: RefundRow, event: RefundEvent, ids: (string | null | undefined)[], extra?: string) {
  const make = REFUND_MAIL[event];
  if (!make) return;
  const off = emailDisabledReason();
  if (off) { console.info(`email skipped: ${off}`); return; }
  const { data: d } = await sb.from("refund_requests").select("project_no, so_no, dealer_code, requester_id, requester_email, due_at, parcel_tracking").eq("id", r.id).maybeSingle();
  const m = make({ extra, r, due: thDate(d?.due_at as string | null), tracking: (d?.parcel_tracking as string | null) ?? null });
  const amount = `฿${Number(r.refund_amount).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const proj = d?.so_no ? `${d.project_no} / ${d.so_no}` : ((d?.project_no as string | null) ?? "-");
  const { data: store } = d?.dealer_code ? await sb.from("dealers").select("name").eq("code", d.dealer_code).maybeSingle() : { data: null };
  const rows: [string, string][] = [["เลขคำขอ", r.req_no], ["ประเภท", `${TYPE_LABEL[r.refund_type]} · ${GROUP_LABEL[r.job_group]}`], ["ลูกค้า", r.cust_name], ["ยอดขอคืน", amount], ["Project / SO", proj], ...(store?.name ? [["ร้าน", store.name as string] as [string, string]] : []), ...(m.rows ?? [])];
  // ผู้ขอเป็นบัญชีพนักงานขายส่วนกลาง (ใช้ร่วมกัน) -> ส่งถึงอีเมลที่กรอกในคำขอแทนอีเมลบัญชี
  const central = !!d?.requester_email && ids.includes(r.requester_id);
  await emailUsers(sb, central ? ids.filter((x) => x !== r.requester_id) : ids, {
    flow: "คำขอคืนเงินลูกค้า", subject: `[${m.tag}] ${r.req_no} · ${r.cust_name} · ${amount}`, badge: m.badge, tone: m.tone, title: m.title, lead: m.lead,
    rows, box: m.box, note: m.note, cta: { label: m.cta, url: `/app/refund/${r.id}` },
  }, central ? [d?.requester_email as string] : [], r.is_test);
}
export async function notifyRefund(sb: Sb, r: RefundRow, event: RefundEvent, extra?: string) {
  const who = `${r.req_no} · ${r.cust_name} · ฿${Number(r.refund_amount).toLocaleString("th-TH")}`;
  const url = `/app/refund/${r.id}`;
  // push + อีเมล ไปหาคนกลุ่มเดียวกัน
  const safePush = async (s: Sb, ids: (string | null | undefined)[], title: string, body: string, u: string) => {
    await Promise.all([pushIds(s, ids, title, body, u), emailRefund(s, r, event, ids, extra)]);
  };
  switch (event) {
    case "new":
    case "resubmitted":
      return safePush(sb, [r.approver_id], event === "new" ? "คำขอคืนเงินรออนุมัติ" : `คำขอคืนเงินแก้ไขแล้ว รออนุมัติใหม่ (รอบที่ ${r.round})`, who, url);
    case "approved":
      // กลับมาจาก Finance แจ้งแก้ -> แจ้ง Finance คนเดิม ; ครั้งแรก -> Finance ทุกคน
      return r.finance_id
        ? safePush(sb, [r.finance_id, r.requester_id], "คำขอคืนเงินอนุมัติใหม่แล้ว · ตรวจต่อได้", who, url)
        : safePush(sb, [...(await roleIds(sb, "finance", r.is_test)), r.requester_id], "คำขอคืนเงินอนุมัติแล้ว · รอ Finance รับงาน", who, url);
    case "returned":
      return safePush(sb, [r.requester_id], "ผู้อนุมัติตีกลับคำขอคืนเงิน", `${who} — ${extra ?? "กรุณาแก้ไข"}`, url);
    case "rejected":
      return safePush(sb, [r.requester_id], "คำขอคืนเงินไม่ได้รับอนุมัติ", `${who} — ${extra ?? ""}`, url);
    case "parcel":
      return safePush(sb, await roleIds(sb, "accounting", r.is_test), "มีเอกสารตัวจริงส่งมา (คำขอคืนเงิน)", `${who} — ${extra ?? ""}`, url);
    case "cancelled":
      return safePush(sb, [r.approver_id, r.finance_id], "คำขอคืนเงินถูกยกเลิก", who, url);
    case "claimed":
      return safePush(sb, [r.requester_id], "Finance รับงานคำขอคืนเงินแล้ว", who, url);
    case "released":
      return safePush(sb, (await roleIds(sb, "finance", r.is_test)).filter((x) => x !== r.finance_id), "มีคำขอคืนเงินถูกคืนงาน · รอ Finance รับ", who, url);
    case "finance_pass":
      return safePush(sb, [...(await roleIds(sb, "accounting", r.is_test)), r.requester_id], "Finance ตรวจผ่านแล้ว · รอบัญชีโอนเงิน", who, url);
    case "finance_return":
      return safePush(sb, [r.requester_id], "Finance แจ้งให้แก้ไขคำขอคืนเงิน", `${who} — ${extra ?? "กรุณาแก้ไข"}`, url);
    case "docs_received":
      return safePush(sb, [r.requester_id], "บัญชีได้รับเอกสารตัวจริงแล้ว", who, url);
    case "transferred":
      return safePush(sb, [r.requester_id, r.approver_id, r.finance_id], "โอนเงินคืนลูกค้าแล้ว", `${who} — วันที่โอน ${extra ?? ""} · กรุณาแจ้งลูกค้า`, url);
  }
}
