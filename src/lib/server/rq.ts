/* เบิกอุปกรณ์ + เสื้อ — server (เฟส 1: สต็อก + ใบเบิกทั่วไป/ส่วนกลาง)
   สิทธิ์: Admin (คุมสต็อก/จัดส่ง/คีย์ส่วนกลาง) · โค้ช (เบิก/ยืนยันรับ) · Area (อนุมัติร้านที่ดูแล) */
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { storeUsers } from "@/lib/server/store-users";

type Sb = ReturnType<typeof createServiceClient>;
export const RQ_BUCKET = "rq-files";
export const rqEnabled = () => process.env.RQ_ENABLED === "1";

export type RqRole = "admin" | "coach" | "area" | "dealer" | "billing" | "none";
export type RqStatus = "pending_area" | "pending_admin" | "shipped" | "backorder" | "received" | "closed_short" | "rejected" | "unavailable" | "cancelled" | "buy_stock" | "buy_draft" | "buy_sent" | "buy_paid";
export type RqKind = "equip" | "shirt" | "support" | "buy" | "central";
/** สถานะที่ยังกันสต็อกไว้ (ส่วนที่ยังไม่ส่ง) */
export const RESERVE_STATUS: RqStatus[] = ["pending_admin", "shipped", "backorder", "buy_paid", "buy_sent"];
/** ใบซื้อที่ร้านยังไม่จ่าย กันสต็อกไว้ถึง hold_until (7 วันหลังส่งใบเสนอราคา) */
export const HOLD_DAYS = 7;
const BUY_PRE: RqStatus[] = ["buy_stock", "buy_draft"];
/** ประเภทที่เปิดใช้แล้วในเฟสนี้ */
export const KINDS_LIVE: RqKind[] = ["equip", "central", "shirt", "support", "buy"];
const AREA_ROLES = ["area", "area_head", "re"];

export function rqRoleOf(ctx: AuthContext): RqRole {
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "coach") return "coach";
  if (AREA_ROLES.includes(ctx.role)) return "area";
  if (ctx.role === "gt_billing") return "billing";
  if (ctx.role === "dealer" && ctx.dealerCode) return "dealer";
  return "none";
}
export const rqAllowed = (ctx: AuthContext, role: RqRole) => role !== "none" && (rqEnabled() || ctx.isTest || role === "admin");

export interface RqRow {
  id: number; req_no: string; kind: RqKind; status: RqStatus; is_test: boolean; requester_id: string; requester_name: string | null;
  dealer_code: string | null; store_label: string | null; purpose: string; ship_method: string; central_name: string | null; central_unit: string | null;
  tracking: string | null; price: number | null; reject_note: string | null; created_at: string; updated_at: string;
  buyer_name?: string | null; buyer_rep?: string | null; hold_until?: string | null; bank?: Record<string, string> | null;
  tax_name?: string | null; tax_id?: string | null; tax_branch?: string | null; tax_addr?: string | null; tax_phone?: string | null;
  slip_note?: string | null; paid_at?: string | null; verified_at?: string | null; verified_by?: string | null; receipt_done?: boolean;
}
const inScope = (ctx: AuthContext, dealer: string | null) => ctx.allowedDealerCodes === "all" || (!!dealer && ctx.allowedDealerCodes.includes(dealer));

export function canViewRq(ctx: AuthContext, role: RqRole, r: Pick<RqRow, "is_test" | "requester_id" | "dealer_code" | "kind" | "status">): boolean {
  if (role === "admin") return true;
  if (!!r.is_test !== ctx.isTest) return false;
  if (role === "coach") return r.requester_id === ctx.userId || (r.kind !== "central" && inScope(ctx, r.dealer_code));
  if (role === "area") return r.kind !== "central" && inScope(ctx, r.dealer_code);
  if (role === "dealer") return r.kind === "buy" && r.dealer_code === ctx.dealerCode && !BUY_PRE.includes(r.status);
  if (role === "billing") return r.kind === "buy" && !BUY_PRE.includes(r.status) && r.status !== "buy_sent";
  return false;
}
export interface RqCaps { approve: boolean; cancel: boolean; ship: boolean; none: boolean; receive: boolean; closeShort: boolean; stockOk: boolean; sendQuote: boolean; pay: boolean; verify: boolean; receipt: boolean }
const PAID_STATUS: RqStatus[] = ["pending_admin", "shipped", "backorder", "received", "closed_short"];
export function rqCaps(ctx: AuthContext, role: RqRole, r: Pick<RqRow, "status" | "requester_id" | "dealer_code" | "kind"> & { receipt_done?: boolean }, sentTotal: number): RqCaps {
  const mine = r.requester_id === ctx.userId;
  const buy = r.kind === "buy";
  const owner = mine || role === "admin";
  return {
    approve: r.status === "pending_area" && (role === "admin" || (role === "area" && inScope(ctx, r.dealer_code))),
    cancel: (r.status === "pending_area" && mine) || (buy && owner && ["buy_stock", "buy_draft", "buy_sent"].includes(r.status)),
    stockOk: buy && role === "admin" && r.status === "buy_stock",
    sendQuote: buy && owner && (role === "coach" || role === "admin") && (r.status === "buy_draft" || r.status === "buy_sent"),
    pay: buy && role === "dealer" && r.dealer_code === ctx.dealerCode && r.status === "buy_sent",
    verify: buy && role === "billing" && r.status === "buy_paid",
    receipt: buy && role === "billing" && PAID_STATUS.includes(r.status) && !r.receipt_done,
    ship: role === "admin" && (r.status === "pending_admin" || r.status === "backorder"),
    none: role === "admin" && r.status === "pending_admin" && sentTotal === 0,
    receive: r.status === "shipped" && (mine || (role === "admin" && r.kind === "central")),
    closeShort: role === "admin" && r.status === "backorder",
  };
}

export async function rqAdminIds(sb: Sb, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "admin").eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((x) => x.id as string);
}
/** Area ที่อนุมัติใบของร้านนี้ (ผ่าน rep_store_assignments) ; ใบทดสอบ = Area ทดสอบ */
export async function rqApproverIds(sb: Sb, dealerCode: string | null, isTest: boolean): Promise<string[]> {
  if (isTest) {
    const { data } = await sb.from("profiles").select("id").in("role", AREA_ROLES).eq("status", "approved").eq("is_test", true);
    return (data ?? []).map((x) => x.id as string);
  }
  if (!dealerCode) return [];
  const { data: asg } = await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", dealerCode).eq("role_in_store", "manager");
  const reps = [...new Set((asg ?? []).map((a) => a.rep_code as string))];
  if (!reps.length) return [];
  const { data } = await sb.from("profiles").select("id").in("role", AREA_ROLES).eq("status", "approved").eq("is_test", false).in("rep_code", reps);
  return (data ?? []).map((x) => x.id as string);
}
async function push(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: url }).catch(() => 0)));
}
export async function addRqEvent(sb: Sb, requestId: number, ctx: AuthContext, name: string, kind: string, text: string, tone?: "ok" | "warn" | "bad", tracking?: string): Promise<number | null> {
  const { data } = await sb.from("rq_events").insert({ request_id: requestId, actor_id: ctx.userId, actor_name: name, kind, text, tone: tone ?? null, tracking: tracking ?? null }).select("id").single();
  return (data?.id as number | undefined) ?? null;
}
export type RqNotice = "new" | "new_central" | "approved" | "rejected" | "shipped" | "unavailable" | "received" | "backorder" | "closed_short" | "cancelled"
  | "buy_stock" | "buy_stock_ok" | "buy_sent" | "buy_paid" | "buy_ok" | "buy_bad" | "buy_receipt" | "buy_cancelled";
async function dealerIds(sb: Sb, dealer: string | null, isTest: boolean): Promise<string[]> {
  if (!dealer) return [];
  return (await storeUsers(sb, dealer)).filter((u) => u.is_test === isTest).map((u) => u.id);
}
async function billingIds(sb: Sb, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "gt_billing").eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((x) => x.id as string);
}
export async function notifyRq(sb: Sb, r: Pick<RqRow, "id" | "req_no" | "is_test" | "requester_id" | "dealer_code" | "store_label">, ev: RqNotice, extra?: string) {
  const url = `/app/rq/${r.id}`;
  const who = `${r.req_no}${r.store_label ? ` · ${r.store_label}` : ""}`;
  const admins = () => rqAdminIds(sb, r.is_test);
  switch (ev) {
    case "new": return push(sb, await rqApproverIds(sb, r.dealer_code, r.is_test), "ใบเบิกอุปกรณ์รออนุมัติ", who, url);
    case "new_central": return push(sb, await admins(), "ใบเบิกส่วนกลางเข้าคิวจัดส่ง", who, url);
    case "approved": await push(sb, [r.requester_id], "Area อนุมัติใบเบิกแล้ว", who, url); return push(sb, await admins(), "ใบเบิกอนุมัติแล้ว · รอจัดส่ง", who, url);
    case "rejected": return push(sb, [r.requester_id], "ใบเบิกไม่ได้รับอนุมัติ", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "shipped": return push(sb, [r.requester_id], "Admin ส่งมอบสินค้าแล้ว · กดยืนยันเมื่อได้รับ", `${who}${extra ? ` · ${extra}` : ""}`, url);
    case "unavailable": return push(sb, [r.requester_id], "สินค้าไม่พอ/ไม่มีสินค้า · จบงาน", who, url);
    case "received": return push(sb, await admins(), "ผู้เบิกยืนยันรับสินค้าแล้ว", who, url);
    case "backorder": return push(sb, await admins(), "ผู้เบิกรับแล้ว · ยังมีรายการค้างส่ง", who, url);
    case "closed_short": return push(sb, [r.requester_id], "Admin ปิดส่วนที่ค้างส่งแล้ว", who, url);
    case "cancelled": return push(sb, await rqApproverIds(sb, r.dealer_code, r.is_test), "ผู้เบิกยกเลิกใบเบิก", who, url);
    case "buy_stock": return push(sb, await admins(), "ใบซื้อเสื้อ: สต็อกไม่พอ · รอ Admin ยืนยันสต็อกจริง", who, url);
    case "buy_stock_ok": return push(sb, [r.requester_id], "Admin ยืนยันสต็อกแล้ว · ส่งใบเสนอราคาให้ร้านได้", who, url);
    case "buy_sent": return push(sb, await dealerIds(sb, r.dealer_code, r.is_test), "ใบเสนอราคาเสื้อโปโล · กรุณาโอนเงินและแนบสลิป", who, url);
    case "buy_paid": await push(sb, [r.requester_id], "ร้านแนบสลิปแล้ว · รอบัญชีตรวจ", who, url); return push(sb, await billingIds(sb, r.is_test), "สลิปค่าเสื้อรอตรวจ", who, url);
    case "buy_ok": await push(sb, [r.requester_id, ...(await dealerIds(sb, r.dealer_code, r.is_test))], "บัญชีตรวจสลิปแล้ว · รอ Admin จัดส่ง", who, url); return push(sb, await admins(), "ใบซื้อเสื้อชำระแล้ว · รอจัดส่ง", who, url);
    case "buy_bad": return push(sb, [r.requester_id, ...(await dealerIds(sb, r.dealer_code, r.is_test))], "สลิปไม่ผ่าน · กรุณาแนบใหม่", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "buy_receipt": return push(sb, [r.requester_id, ...(await dealerIds(sb, r.dealer_code, r.is_test))], "บัญชีแนบใบเสร็จ/ใบกำกับภาษีแล้ว", who, url);
    case "buy_cancelled": return push(sb, await dealerIds(sb, r.dealer_code, r.is_test), "ใบเสนอราคาเสื้อถูกยกเลิก", who, url);
  }
}

/** สินค้า + คงเหลือ + จำนวนที่กันไว้ (เฉพาะใบจริง ; ผู้ใช้ทดสอบเห็นทั้งใบจริง+ทดสอบ) */
export async function rqSkusWithStock(sb: Sb, includeTest: boolean) {
  const [{ data: skus }, { data: reqs }] = await Promise.all([
    sb.from("rq_skus").select("id, grp, name, unit, gender, size, min_stock, on_hand, sort, active").order("sort"),
    sb.from("rq_requests").select("id, is_test, status, hold_until").in("status", RESERVE_STATUS),
  ]);
  const now = Date.now();
  const ids = (reqs ?? []).filter((r) => (includeTest || !r.is_test) && (r.status !== "buy_sent" || (!!r.hold_until && new Date(r.hold_until as string).getTime() > now))).map((r) => r.id as number);
  const reserved = new Map<string, number>();
  if (ids.length) {
    const { data: lines } = await sb.from("rq_lines").select("sku_id, qty, sent").in("request_id", ids);
    for (const l of lines ?? []) reserved.set(l.sku_id as string, (reserved.get(l.sku_id as string) ?? 0) + Math.max(0, (l.qty as number) - (l.sent as number)));
  }
  return (skus ?? []).map((s) => {
    const res = reserved.get(s.id as string) ?? 0;
    return { id: s.id as string, grp: s.grp as string, name: s.name as string, unit: s.unit as string, gender: (s.gender as string | null) ?? null, size: (s.size as string | null) ?? null, minStock: s.min_stock as number, onHand: s.on_hand as number, reserved: res, available: (s.on_hand as number) - res, active: !!s.active };
  });
}
export async function rqActorName(sb: Sb, ctx: AuthContext): Promise<string> {
  const { data } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  return ((data?.full_name as string | null) || ctx.email || "ผู้ใช้").slice(0, 120);
}
export const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export interface LineIn { sku?: string; qty?: number; who?: string; repCode?: string }
export function cleanLines(lines: unknown, allow: (sku: string) => boolean): { ok: true; lines: { sku: string; qty: number }[] } | { ok: false; error: string } {
  if (!Array.isArray(lines)) return { ok: false, error: "กรุณาเลือกรายการสินค้า" };
  const sum = new Map<string, number>();
  for (const l of lines as LineIn[]) {
    const sku = txt(l?.sku, 30);
    const qty = Math.floor(Number(l?.qty));
    if (!sku || !(qty > 0)) continue;
    if (!allow(sku)) return { ok: false, error: `รายการ ${sku} เบิกในใบนี้ไม่ได้` };
    sum.set(sku, Math.min(9999, (sum.get(sku) ?? 0) + qty));
  }
  if (!sum.size) return { ok: false, error: "กรุณาเลือกรายการสินค้าอย่างน้อย 1 รายการ" };
  return { ok: true, lines: [...sum.entries()].map(([sku, qty]) => ({ sku, qty })) };
}

/* ---------- เสื้อรายบุคคล : โควตา + สิทธิ์ ---------- */
export const EXCHANGE_WHY = "เปลี่ยนไซส์ (ใส่ไม่ได้)";
export const SUPPORT_MAX = 4;
const SHIRT_POSITIONS = ["se", "sale_floor"];
const SUPPORT_POSITIONS = ["store_exec", "store_mgr"];
const FAIL_STATUS: RqStatus[] = ["rejected", "cancelled", "unavailable"];

export interface RqPerson { repCode: string; name: string; nickname: string | null; position: string | null; isNew: boolean; quota: number; used: number; remaining: number; canShirt: boolean; canSupport: boolean }
const yearStart = () => new Date(new Date().getFullYear(), 0, 1).toISOString();

/** จำนวนเสื้อโควตาที่ใช้ไปแล้วในปีนี้ ต่อ rep_code (ไม่นับใบที่ถูกปฏิเสธ/ยกเลิก/ไม่มีสินค้า และไม่นับการเปลี่ยนไซส์) */
async function usedThisYear(sb: Sb, reps: string[], isTest: boolean): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!reps.length) return out;
  const { data: rs } = await sb.from("rq_requests").select("id, status, purpose").eq("kind", "shirt").eq("is_test", isTest).gte("created_at", yearStart());
  const ok = (rs ?? []).filter((r) => !FAIL_STATUS.includes(r.status as RqStatus) && r.purpose !== EXCHANGE_WHY);
  if (ok.length) {
    const st = new Map(ok.map((r) => [r.id as number, r.status as RqStatus]));
    const { data: ls } = await sb.from("rq_lines").select("request_id, rep_code, qty, sent").in("request_id", [...st.keys()]).in("rep_code", reps);
    for (const l of ls ?? []) {
      const n = st.get(l.request_id as number) === "closed_short" ? (l.sent as number) : (l.qty as number);
      out.set(l.rep_code as string, (out.get(l.rep_code as string) ?? 0) + n);
    }
  }
  // คำตอบรอบสั่งประจำปีที่ยังไม่กลายเป็นใบเบิก (รอโค้ชอนุมัติ / อนุมัติแล้ว / ตัดรอบแล้ว) ถือว่าใช้โควตาไปแล้ว
  const { data: rounds } = await sb.from("rq_rounds").select("id").eq("is_test", isTest).gte("created_at", yearStart());
  if (rounds?.length) {
    const { data: as } = await sb.from("rq_round_answers").select("rep_code, sizes").in("round_id", rounds.map((x) => x.id as number)).in("rep_code", reps).in("status", ["answered", "approved", "ordered"]).is("request_id", null);
    for (const a of as ?? []) {
      const n = ((a.sizes as { qty: number }[]) ?? []).reduce((s, x) => s + (x.qty || 0), 0);
      out.set(a.rep_code as string, (out.get(a.rep_code as string) ?? 0) + n);
    }
  }
  return out;
}
/** พนักงานของร้าน + โควตาเสื้อ : ฟรี 2 ตัว/ปี · เข้าทำงานไม่ถึง 1 ปี = 4 ตัว */
export async function rqPeople(sb: Sb, dealer: string, isTest: boolean): Promise<RqPerson[]> {
  const { data } = await sb.from("sale_reps").select("rep_code, name, nickname, position, start_date").eq("dealer_code", dealer).eq("is_active", true).order("name");
  const rows = (data ?? []).filter((r) => !["area_mng", "coach"].includes((r.position as string | null) ?? ""));
  const used = await usedThisYear(sb, rows.map((r) => r.rep_code as string), isTest);
  const cut = Date.now() - 365 * 86400000;
  return rows.map((r) => {
    const pos = (r.position as string | null) ?? null;
    const isNew = !!r.start_date && new Date(r.start_date as string).getTime() > cut;
    const quota = isNew ? 4 : 2;
    const u = used.get(r.rep_code as string) ?? 0;
    return {
      repCode: r.rep_code as string, name: r.name as string, nickname: (r.nickname as string | null) ?? null, position: pos, isNew, quota, used: u, remaining: Math.max(0, quota - u),
      canShirt: pos === null || SHIRT_POSITIONS.includes(pos), canSupport: !!pos && SUPPORT_POSITIONS.includes(pos),
    };
  });
}
export interface PersonLineIn { sku?: string; qty?: number; repCode?: string }
/** ตรวจรายการเสื้อรายบุคคล (shirt / support) : คนต้องอยู่ร้านนี้ + สิทธิ์ + โควตา */
export function cleanPersonLines(kind: "shirt" | "support", exchange: boolean, lines: unknown, people: RqPerson[], skuOk: (s: string) => boolean):
  { ok: true; lines: { sku: string; qty: number; repCode: string; who: string }[] } | { ok: false; error: string } {
  if (!Array.isArray(lines)) return { ok: false, error: "กรุณาเลือกรายการเสื้อ" };
  const byRep = new Map(people.map((p) => [p.repCode, p]));
  const merged = new Map<string, { sku: string; qty: number; repCode: string; who: string }>();
  const perPerson = new Map<string, number>();
  for (const l of lines as PersonLineIn[]) {
    const sku = txt(l?.sku, 30), rep = txt(l?.repCode, 30), qty = Math.floor(Number(l?.qty));
    if (!sku || !rep || !(qty > 0)) continue;
    const p = byRep.get(rep);
    if (!p) return { ok: false, error: "มีรายชื่อที่ไม่ได้อยู่ในร้านนี้หรือพักงานแล้ว" };
    if (!skuOk(sku)) return { ok: false, error: `ไซส์ ${sku} เบิกไม่ได้` };
    if (kind === "shirt" && !p.canShirt) return { ok: false, error: `${p.name} ไม่ได้อยู่ในกลุ่มพนักงานขายที่ได้โควตาเสื้อ` };
    if (kind === "support" && !p.canSupport) return { ok: false, error: `${p.name} ไม่ใช่ผู้บริหาร/ผู้จัดการร้าน` };
    const key = `${rep}|${sku}`;
    const cur = merged.get(key);
    merged.set(key, { sku, repCode: rep, who: p.nickname ? `${p.name} (${p.nickname})` : p.name, qty: Math.min(99, (cur?.qty ?? 0) + qty) });
    perPerson.set(rep, (perPerson.get(rep) ?? 0) + qty);
  }
  if (!merged.size) return { ok: false, error: "กรุณาเลือกเสื้ออย่างน้อย 1 ตัว" };
  for (const [rep, n] of perPerson) {
    const p = byRep.get(rep)!;
    if (kind === "support" && n > SUPPORT_MAX) return { ok: false, error: `${p.name}: เสื้อสนับสนุนได้ไม่เกิน ${SUPPORT_MAX} ตัวต่อใบ` };
    if (kind === "shirt" && exchange && n > 2) return { ok: false, error: `${p.name}: เปลี่ยนไซส์ได้ไม่เกิน 2 ตัวต่อใบ` };
    if (kind === "shirt" && !exchange && n > p.remaining) return { ok: false, error: `${p.name}: เกินโควตาฟรี (เหลือ ${p.remaining} ตัว จาก ${p.quota}) · ส่วนที่เกินต้องซื้อเพิ่ม` };
  }
  return { ok: true, lines: [...merged.values()] };
}
/* ---------- ซื้อเสื้อ : ราคา + บัญชีรับเงิน ---------- */
export interface RqBank { bank: string; branch: string; accNo: string; accName: string }
export async function rqPrice(sb: Sb): Promise<number> {
  const { data } = await sb.from("rq_settings").select("value").eq("key", "shirt_price").maybeSingle();
  const p = Number((data?.value as { price?: unknown } | null)?.price);
  return p > 0 ? p : 399;
}
export async function rqBank(sb: Sb): Promise<RqBank> {
  const { data } = await sb.from("rq_settings").select("value").eq("key", "bank").maybeSingle();
  const v = (data?.value ?? {}) as Partial<RqBank>;
  return { bank: v.bank ?? "", branch: v.branch ?? "", accNo: v.accNo ?? "", accName: v.accName ?? "" };
}
export const bankReady = (b: RqBank) => !!(b.bank && b.accNo && b.accName);
/** คงเหลือพร้อมขาย (ไม่นับใบนี้เอง) ครบทุกบรรทัดไหม */
export async function rqStockEnough(sb: Sb, lines: { sku: string; qty: number }[], includeTest: boolean, selfId?: number): Promise<boolean> {
  const skus = await rqSkusWithStock(sb, includeTest);
  let selfRes = new Map<string, number>();
  if (selfId) {
    const { data } = await sb.from("rq_lines").select("sku_id, qty, sent").eq("request_id", selfId);
    selfRes = new Map((data ?? []).map((l) => [l.sku_id as string, (l.qty as number) - (l.sent as number)]));
  }
  const need = new Map<string, number>();
  for (const l of lines) need.set(l.sku, (need.get(l.sku) ?? 0) + l.qty);
  return [...need].every(([sku, n]) => { const s = skus.find((x) => x.id === sku); return !!s && s.available + (selfRes.get(sku) ?? 0) >= n; });
}