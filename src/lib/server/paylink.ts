/* ขอลิงก์ชำระเงิน Sfinpay — กติกากลางฝั่ง server: บทบาท, สิทธิ์, คำนวณยอด, Reference ID, แจ้งเตือน */
import type { AuthContext } from "@/lib/supabase/auth-context";
import { canAccessDealer } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { emailUsers, type MailContent } from "@/lib/server/email";
type Sb = ReturnType<typeof createServiceClient>;

export const PAYLINK_BUCKET = "paylink-files";
import { MAX_INST, SALE_TYPES, instAmounts, refFor } from "@/lib/commission/paylink-shared";
export * from "@/lib/commission/paylink-shared";
const r2 = (n: number) => Math.round(n * 100) / 100;
/* ---------- บทบาท + สิทธิ์ ---------- */
export type PaylinkRole = "sales" | "sale_admin" | "admin" | "viewer" | "none";
const AREA_ROLES = ["area", "coach", "re", "area_head"];
export function paylinkRoleOf(ctx: AuthContext): PaylinkRole {
  if (ctx.role === "sales") return "sales"; // SE ในร้านตัวแทนเท่านั้น (ไม่รวมพนักงานขายส่วนกลาง)
  if (ctx.role === "sale_admin") return "sale_admin";
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "dealer" || AREA_ROLES.includes(ctx.role)) return "viewer";
  return "none";
}
/** เปิดใช้จริง: env PAYLINK_ENABLED=1 ; ก่อนเปิด = บัญชีทดสอบ + admin เท่านั้น */
export const paylinkEnabled = () => process.env.PAYLINK_ENABLED === "1";
export function paylinkAllowed(ctx: AuthContext): boolean {
  const role = paylinkRoleOf(ctx);
  if (role === "none") return false;
  return paylinkEnabled() || ctx.isTest || role === "admin";
}

export interface PaylinkRow {
  id: number; req_no: string; is_test: boolean; status: string;
  requester_id: string; dealer_code: string | null; admin_id: string | null;
  so_no: string; cust_name: string; total: number; wht: boolean; pcts: number[]; cur_inst: number;
}
export function canViewPaylink(ctx: AuthContext, r: PaylinkRow): boolean {
  const role = paylinkRoleOf(ctx);
  if (role === "admin") return true;
  if (!!r.is_test !== ctx.isTest) return false;
  if (role === "sale_admin") return true;
  if (r.requester_id === ctx.userId) return true;
  return role === "viewer" && !!r.dealer_code && canAccessDealer(ctx, r.dealer_code);
}
/** เห็นลิงก์ชำระเงิน + หลักฐาน + เบอร์ลูกค้าเต็ม : เจ้าของงาน / Sale Admin / admin (ร้านค้า + Area เห็นแค่สถานะ) */
export function canSeeSensitive(ctx: AuthContext, r: PaylinkRow): boolean {
  const role = paylinkRoleOf(ctx);
  return role === "admin" || role === "sale_admin" || r.requester_id === ctx.userId;
}
export interface PaylinkCaps { claim: boolean; release: boolean; sendLink: boolean; fixLink: boolean; paid: boolean; relink: boolean; next: boolean; cancel: boolean }
export function paylinkCaps(ctx: AuthContext, r: PaylinkRow): PaylinkCaps {
  const role = paylinkRoleOf(ctx);
  const mine = r.requester_id === ctx.userId && role === "sales";
  const myAdmin = role === "sale_admin" && r.admin_id === ctx.userId;
  return {
    claim: role === "sale_admin" && r.status === "waiting" && !r.admin_id,
    release: myAdmin && r.status === "working",
    sendLink: myAdmin && r.status === "working",
    // Sale Admin ที่รับงาน แก้ลิงก์ที่ส่งผิด (ลูกค้ายังไม่ชำระ) — ใช้ Reference ID เดิม
    fixLink: myAdmin && r.status === "link_sent",
    paid: mine && r.status === "link_sent",
    relink: mine && r.status === "link_sent",
    next: mine && r.status === "next",
    cancel: mine && (r.status === "waiting" || r.status === "link_sent" || r.status === "next"),
  };
}

/* ---------- ตรวจข้อมูลคำขอ ---------- */
export interface PaylinkInput {
  projectNo?: string; soNo?: string; saleType?: string; solution?: string; custName?: string; custPhone?: string;
  custType?: string; taxId?: string; dueDate?: string; method?: string; wht?: boolean; total?: number; pcts?: number[];
}
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export function validatePaylink(b: PaylinkInput): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const projectNo = txt(b.projectNo, 40).toUpperCase().replace(/\s+/g, "");
  const soNo = txt(b.soNo, 40).toUpperCase().replace(/\s+/g, "");
  if (!/^RD\d{6,}$/.test(projectNo)) return { ok: false, error: "เลข Rudy Project ต้องขึ้นต้นด้วย RD ตามด้วยตัวเลข" };
  if (!/^RD\d{6,}$/.test(soNo)) return { ok: false, error: "เลข Rudy SO ต้องขึ้นต้นด้วย RD ตามด้วยตัวเลข" };
  const saleType = SALE_TYPES.find((t) => t === b.saleType);
  if (!saleType) return { ok: false, error: "กรุณาเลือกประเภทงาน" };
  const solution = txt(b.solution, 300);
  if (!solution) return { ok: false, error: "กรุณาใส่โซลูชั่น" };
  const custName = txt(b.custName, 200);
  if (!custName) return { ok: false, error: "กรุณาใส่ชื่อลูกค้า" };
  const phone = String(b.custPhone ?? "").replace(/\D/g, "");
  if (phone.length < 9 || phone.length > 10 || phone[0] !== "0") return { ok: false, error: "เบอร์ลูกค้าไม่ถูกต้อง" };
  const due = txt(b.dueDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, error: "กรุณาเลือกวันที่ชำระภายใน" };
  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  if (due < today) return { ok: false, error: "วันที่ชำระภายในต้องไม่ย้อนหลัง" };
  const method = b.method === "qr" || b.method === "card" ? b.method : null;
  if (!method) return { ok: false, error: "กรุณาเลือกรูปแบบการชำระเงิน" };
  const custType = b.custType === "company" ? "company" : "person";
  const wht = !!b.wht;
  const taxId = String(b.taxId ?? "").replace(/\D/g, "");
  if (wht && custType !== "company") return { ok: false, error: "หัก ณ ที่จ่ายได้เฉพาะลูกค้านิติบุคคล" };
  if (wht && taxId.length !== 13) return { ok: false, error: "เลขผู้เสียภาษีต้องมี 13 หลัก" };
  const total = r2(Number(b.total));
  if (!(total > 0) || total > 1e9) return { ok: false, error: "กรุณาใส่ยอดใบเสนอราคา (บาทรวม VAT)" };
  const pcts = Array.isArray(b.pcts) ? b.pcts.map((x) => Math.round(Number(x))) : [];
  if (!pcts.length || pcts.length > MAX_INST || pcts.some((x) => !(x > 0) || x > 100)) return { ok: false, error: `งวดชำระ 1-${MAX_INST} งวด ทุกงวดต้องมากกว่า 0%` };
  if (pcts.reduce((a, x) => a + x, 0) !== 100) return { ok: false, error: "สัดส่วนงวดต้องรวมเป็น 100%" };
  return {
    ok: true,
    row: {
      project_no: projectNo, so_no: soNo, sale_type: saleType, solution, cust_name: custName, cust_phone: phone,
      cust_type: custType, tax_id: wht || taxId.length === 13 ? taxId || null : null, due_date: due, method, wht, total, pcts,
    },
  };
}

/** Reference ID ถัดไปของ SO นี้ (นับทุกลิงก์ที่เคยขอให้ SO นี้ รวมคำขอที่ยกเลิก ไม่ปนบัญชีทดสอบกับของจริง) */
export async function nextRefId(sb: Sb, so: string): Promise<string> {
  const { data: reqs } = await sb.from("paylink_requests").select("id").eq("so_no", so);
  const ids = (reqs ?? []).map((r) => r.id as number);
  let n = 0;
  if (ids.length) {
    const { data } = await sb.from("paylink_links").select("ref_id").in("request_id", ids);
    n = (data ?? []).length;
    // กันชน: ถ้ามีเลขที่ใช้แล้ว (เช่นลบแถว) ให้ข้ามไปเลขที่ยังไม่ถูกใช้
    const used = new Set((data ?? []).map((x) => x.ref_id as string));
    while (used.has(refFor(so, n))) n++;
  }
  return refFor(so, n);
}

/* ---------- ชั่วโมงทำการ (08:30–17:30 จ.–ศ. เวลาไทย ไม่นับวันหยุด) ---------- */
const BKK = 7 * 3600000;
export const WORK_START = 8.5, WORK_END = 17.5;
/** ชั่วโมงทำการระหว่าง 2 เวลา (ทศนิยม) */
export function businessHoursBetween(fromIso: string, to: Date, holidays: Set<string>): number {
  let t = new Date(fromIso).getTime();
  const end = to.getTime();
  let h = 0;
  for (let guard = 0; t < end && guard < 400; guard++) {
    const local = new Date(t + BKK);
    const day = local.toISOString().slice(0, 10);
    const dow = local.getUTCDay();
    const dayStart = Date.parse(`${day}T00:00:00Z`) - BKK;
    const open = dayStart + WORK_START * 3600000, close = dayStart + WORK_END * 3600000;
    if (dow !== 0 && dow !== 6 && !holidays.has(day)) {
      const a = Math.max(t, open), b = Math.min(end, close);
      if (b > a) h += (b - a) / 3600000;
    }
    t = dayStart + 24 * 3600000;
  }
  return Math.round(h * 100) / 100;
}
/** เกณฑ์เตือนงานค้าง */
export const REMIND = { waitHours: 2, workHours: 4, expireSoonHours: 24, nextDays: 3 };

/* ---------- ประวัติ + แจ้งเตือน ---------- */
export async function addPaylinkEvent(sb: Sb, requestId: number, ctx: AuthContext | null, name: string, kind: string, text: string, tone?: "warn" | "ok" | "bad") {
  await sb.from("paylink_events").insert({ request_id: requestId, actor_id: ctx?.userId ?? null, actor_name: name, kind, text, tone: tone ?? null });
}
async function push(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: url }).catch(() => 0)));
}
export async function saleAdminIds(sb: Sb, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "sale_admin").eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}
/** อีเมลแจ้ง SE ว่าได้ลิงก์ชำระเงินแล้ว (ใช้ทั้งตอนส่งจริงและหน้า Mock) — ไม่ใส่ตัวลิงก์ชำระเงิน ให้เปิดดูในแอป */
export function linkIssuedMail(r: Pick<PaylinkRow, "id" | "req_no" | "cust_name" | "so_no" | "pcts" | "cur_inst">, amt: number): MailContent {
  const amtText = `฿${amt.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
  const multi = r.pcts.length > 1;
  return {
    flow: "ลิงก์ชำระเงิน Sfinpay",
    subject: `[ได้ลิงก์ชำระเงินแล้ว] ${r.req_no} · ${r.cust_name}${multi ? ` · งวด ${r.cur_inst + 1}/${r.pcts.length}` : ""} · ${amtText}`,
    badge: "ได้ลิงก์ชำระเงินแล้ว", tone: "ok",
    title: "Sale Admin ออกลิงก์ชำระเงินให้แล้ว",
    lead: "เปิดคำขอในแอปเพื่อคัดลอกลิงก์ แล้วส่งให้ลูกค้าชำระเงิน",
    rows: [["เลขคำขอ", r.req_no], ["ลูกค้า", r.cust_name], ["เลข SO", r.so_no], ...(multi ? [["งวด", `${r.cur_inst + 1}/${r.pcts.length}`] as [string, string]] : []), ["ยอดงวดนี้", amtText]],
    cta: { label: "เปิดคำขอ", url: `/app/paylink/${r.id}` },
    note: "ลิงก์ชำระเงินมีอายุจำกัด ดูวันหมดอายุได้ในแอป",
  };
}
/** อีเมลแจ้ง SE ว่า Sale Admin แก้ลิงก์ที่ส่งผิด (ใช้ทั้งระบบจริงและหน้า Mock) */
export function linkFixedMail(r: Pick<PaylinkRow, "id" | "req_no" | "cust_name" | "so_no" | "pcts" | "cur_inst">, amt: number, reason: string): MailContent {
  const amtText = `฿${amt.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
  const multi = r.pcts.length > 1;
  return {
    flow: "ลิงก์ชำระเงิน Sfinpay",
    subject: `[แก้ลิงก์ชำระเงิน] ${r.req_no} · ${r.cust_name}${multi ? ` · งวด ${r.cur_inst + 1}/${r.pcts.length}` : ""} · ${amtText}`,
    badge: "แก้ลิงก์ชำระเงิน", tone: "warn",
    title: "ลิงก์ที่ได้ก่อนหน้าใช้ไม่ได้ · ใช้ลิงก์ใหม่แทน",
    lead: "Sale Admin แก้ลิงก์ชำระเงินแล้ว เปิดคำขอในแอปเพื่อคัดลอกลิงก์ใหม่ ถ้าส่งลิงก์เดิมให้ลูกค้าไปแล้ว ให้แจ้งลูกค้าใช้ลิงก์ใหม่",
    rows: [["เลขคำขอ", r.req_no], ["ลูกค้า", r.cust_name], ["เลข SO", r.so_no], ...(multi ? [["งวด", `${r.cur_inst + 1}/${r.pcts.length}`] as [string, string]] : []), ["ยอดงวดนี้", amtText], ["เหตุผลที่แก้", reason]],
    cta: { label: "เปิดคำขอ", url: `/app/paylink/${r.id}` },
    note: "ลิงก์ชำระเงินมีอายุจำกัด ดูวันหมดอายุได้ในแอป",
  };
}
/** อีเมลถึง Sale Admin เมื่อมีงานต้องทำ: คำขอใหม่ / SE ขอลิงก์ใหม่ / SE ขอลิงก์งวดถัดไป (ใช้ทั้งระบบจริงและหน้า Mock) */
export type AdminMailKind = "new" | "relink" | "next";
export function adminTaskMail(kind: AdminMailKind, r: Pick<PaylinkRow, "id" | "req_no" | "cust_name" | "so_no" | "pcts" | "cur_inst">, amt: number, store: string, reason?: string): MailContent {
  const amtText = `฿${amt.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
  const multi = r.pcts.length > 1;
  const instText = multi ? ` · งวด ${r.cur_inst + 1}/${r.pcts.length}` : "";
  const M = {
    new: { badge: "คำขอใหม่ · รอรับงาน", tone: "info" as const, title: "มีคำขอลิงก์ชำระเงินใหม่", lead: "กดรับงานในแอป แล้วออกลิงก์ชำระเงินให้ SE (คนแรกที่กดรับได้งาน)", cta: "เปิดคำขอเพื่อรับงาน" },
    relink: { badge: "SE ขอลิงก์ใหม่", tone: "warn" as const, title: "SE ขอลิงก์ชำระเงินใหม่", lead: "ลิงก์เดิมใช้ไม่ได้ ออกลิงก์ใหม่ในแอปให้ SE", cta: "เปิดคำขอ" },
    next: { badge: "ขอลิงก์งวดถัดไป", tone: "info" as const, title: "SE ขอลิงก์ชำระเงินงวดถัดไป", lead: "ออกลิงก์ของงวดถัดไปในแอปให้ SE", cta: "เปิดคำขอ" },
  }[kind];
  return {
    flow: "ลิงก์ชำระเงิน Sfinpay",
    subject: `[${M.badge}] ${r.req_no} · ${r.cust_name}${instText} · ${amtText}`,
    badge: M.badge, tone: M.tone, title: M.title, lead: M.lead,
    rows: [["เลขคำขอ", r.req_no], ...(store ? [["ร้าน / ผู้ขอ", store] as [string, string]] : []), ["ลูกค้า", r.cust_name], ["เลข SO", r.so_no], ...(multi ? [["งวด", `${r.cur_inst + 1}/${r.pcts.length}`] as [string, string]] : []), ["ยอดงวดนี้", amtText], ...(reason ? [["เหตุผลที่ขอใหม่", reason] as [string, string]] : [])],
    cta: { label: M.cta, url: `/app/paylink/${r.id}` },
  };
}
export type PaylinkNotice = "new" | "claimed" | "released" | "link" | "fixed" | "paid" | "relink" | "next" | "cancelled";
export async function notifyPaylink(sb: Sb, r: PaylinkRow & { requester_name?: string | null }, ev: PaylinkNotice, extra?: string) {
  const amt = instAmounts(Number(r.total), r.wht, r.pcts)[r.cur_inst] ?? 0;
  const inst = r.pcts.length > 1 ? ` · งวด ${r.cur_inst + 1}/${r.pcts.length}` : "";
  const who = `${r.req_no} · ${r.cust_name}${inst} · ฿${amt.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
  const url = `/app/paylink/${r.id}`;
  let store = "";
  if (ev === "new" || ev === "relink" || ev === "next") {
    const { data: d } = r.dealer_code ? await sb.from("dealers").select("name").eq("code", r.dealer_code).maybeSingle() : { data: null };
    store = [d?.name, r.requester_name].filter(Boolean).join(" · ");
  }
  switch (ev) {
    case "new": {
      const ids = await saleAdminIds(sb, r.is_test);
      await push(sb, ids, "คำขอลิงก์ชำระเงินใหม่ · รอรับงาน", `${store ? store + " · " : ""}${who}`, url);
      await emailUsers(sb, ids, adminTaskMail("new", r, amt, store), [], r.is_test).catch(() => 0);
      return;
    }
    case "claimed":
      return push(sb, [r.requester_id], "Sale Admin รับงานแล้ว · กำลังออกลิงก์", who, url);
    case "released":
      return push(sb, (await saleAdminIds(sb, r.is_test)).filter((x) => x !== r.admin_id), "มีคำขอลิงก์ชำระเงินถูกปล่อยคืน · รอรับงาน", who, url);
    case "link": {
      await push(sb, [r.requester_id], "ได้ลิงก์ชำระเงินแล้ว · ส่งให้ลูกค้าได้เลย", who, url);
      // อีเมลถึง SE ผู้ขอ (ปิดเองเมื่อไม่ได้ตั้ง EMAIL_ENABLED)
      await emailUsers(sb, [r.requester_id], linkIssuedMail(r, amt), [], r.is_test).catch(() => 0);
      return;
    }
    case "fixed":
      await push(sb, [r.requester_id], "Sale Admin แก้ลิงก์ชำระเงินแล้ว · ใช้ลิงก์ใหม่", `${who}${extra ? ` — ${extra}` : ""}`, url);
      await emailUsers(sb, [r.requester_id], linkFixedMail(r, amt, extra ?? "-"), [], r.is_test).catch(() => 0);
      return;
    case "paid":
      return push(sb, [r.admin_id], extra === "closed" ? "ลูกค้าชำระครบแล้ว · ปิดงาน" : "ลูกค้าชำระงวดนี้แล้ว", who, url);
    case "relink":
      await push(sb, [r.admin_id], "SE ขอลิงก์ชำระเงินใหม่", `${store ? store + " · " : ""}${who}${extra ? ` — ${extra}` : ""}`, url);
      await emailUsers(sb, [r.admin_id], adminTaskMail("relink", r, amt, store, extra), [], r.is_test).catch(() => 0);
      return;
    case "next":
      await push(sb, [r.admin_id], "SE ขอลิงก์งวดถัดไป", `${store ? store + " · " : ""}${who}`, url);
      await emailUsers(sb, [r.admin_id], adminTaskMail("next", r, amt, store), [], r.is_test).catch(() => 0);
      return;
    case "cancelled":
      return push(sb, r.admin_id ? [r.admin_id] : await saleAdminIds(sb, r.is_test), "SE ยกเลิกคำขอลิงก์ชำระเงิน", who, url);
  }
}
