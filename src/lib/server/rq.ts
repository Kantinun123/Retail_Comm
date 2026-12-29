/* เบิกอุปกรณ์ + เสื้อ — server (เฟส 1: สต็อก + ใบเบิกทั่วไป/ส่วนกลาง)
   สิทธิ์: Admin (คุมสต็อก/จัดส่ง/คีย์ส่วนกลาง) · โค้ช (เบิก/ยืนยันรับ) · Area (อนุมัติร้านที่ดูแล) */
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";

type Sb = ReturnType<typeof createServiceClient>;
export const RQ_BUCKET = "rq-files";
export const rqEnabled = () => process.env.RQ_ENABLED === "1";

export type RqRole = "admin" | "coach" | "area" | "none";
export type RqStatus = "pending_area" | "pending_admin" | "shipped" | "backorder" | "received" | "closed_short" | "rejected" | "unavailable" | "cancelled";
export type RqKind = "equip" | "shirt" | "support" | "buy" | "central";
/** สถานะที่ยังกันสต็อกไว้ (ส่วนที่ยังไม่ส่ง) */
export const RESERVE_STATUS: RqStatus[] = ["pending_admin", "shipped", "backorder"];
/** ประเภทที่เปิดใช้แล้วในเฟสนี้ */
export const KINDS_LIVE: RqKind[] = ["equip", "central"];
const AREA_ROLES = ["area", "area_head", "re"];

export function rqRoleOf(ctx: AuthContext): RqRole {
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "coach") return "coach";
  if (AREA_ROLES.includes(ctx.role)) return "area";
  return "none";
}
export const rqAllowed = (ctx: AuthContext, role: RqRole) => role !== "none" && (rqEnabled() || ctx.isTest || role === "admin");

export interface RqRow {
  id: number; req_no: string; kind: RqKind; status: RqStatus; is_test: boolean; requester_id: string; requester_name: string | null;
  dealer_code: string | null; store_label: string | null; purpose: string; ship_method: string; central_name: string | null; central_unit: string | null;
  tracking: string | null; price: number | null; reject_note: string | null; created_at: string; updated_at: string;
}
const inScope = (ctx: AuthContext, dealer: string | null) => ctx.allowedDealerCodes === "all" || (!!dealer && ctx.allowedDealerCodes.includes(dealer));

export function canViewRq(ctx: AuthContext, role: RqRole, r: Pick<RqRow, "is_test" | "requester_id" | "dealer_code" | "kind">): boolean {
  if (role === "admin") return true;
  if (!!r.is_test !== ctx.isTest) return false;
  if (role === "coach") return r.requester_id === ctx.userId || (r.kind !== "central" && inScope(ctx, r.dealer_code));
  if (role === "area") return r.kind !== "central" && inScope(ctx, r.dealer_code);
  return false;
}
export interface RqCaps { approve: boolean; cancel: boolean; ship: boolean; none: boolean; receive: boolean; closeShort: boolean }
export function rqCaps(ctx: AuthContext, role: RqRole, r: Pick<RqRow, "status" | "requester_id" | "dealer_code" | "kind">, sentTotal: number): RqCaps {
  const mine = r.requester_id === ctx.userId;
  return {
    approve: r.status === "pending_area" && (role === "admin" || (role === "area" && inScope(ctx, r.dealer_code))),
    cancel: r.status === "pending_area" && mine,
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
export type RqNotice = "new" | "new_central" | "approved" | "rejected" | "shipped" | "unavailable" | "received" | "backorder" | "closed_short" | "cancelled";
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
  }
}

/** สินค้า + คงเหลือ + จำนวนที่กันไว้ (เฉพาะใบจริง ; ผู้ใช้ทดสอบเห็นทั้งใบจริง+ทดสอบ) */
export async function rqSkusWithStock(sb: Sb, includeTest: boolean) {
  const [{ data: skus }, { data: reqs }] = await Promise.all([
    sb.from("rq_skus").select("id, grp, name, unit, gender, size, min_stock, on_hand, sort, active").order("sort"),
    sb.from("rq_requests").select("id, is_test").in("status", RESERVE_STATUS),
  ]);
  const ids = (reqs ?? []).filter((r) => includeTest || !r.is_test).map((r) => r.id as number);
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
