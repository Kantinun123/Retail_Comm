/* แจ้งทำแบบประมาณการ Model GT — กติกากลางฝั่ง server: บทบาท, สิทธิ์, ตรวจข้อมูล, โค้ดส่วนลด, แจ้งเตือน */
import { randomInt } from "node:crypto";
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import {
  FASCIA_OPTS, HBF, HEAT_OPTS, PLAN_KINDS, PLAN_SLOTS, RUDY_RE, SEA_OPTS, SERVICES, SOLAR_OPTS, SVC_LUMP, SVC_LUMP_SUB, SVC_PRODUCT, SVC_SOLUTION, TERRAINS, FEE, normRudy, type Status,
} from "@/lib/commission/gt-shared";
import { tileComplete } from "@/lib/commission/gt-tiles";
import { storeUsers } from "@/lib/server/store-users";
export * from "@/lib/commission/gt-shared";
type Sb = ReturnType<typeof createServiceClient>;

export const GT_BUCKET = "gt-files";
/** เปิดใช้จริง: env GT_ENABLED=1 ; ก่อนเปิด = บัญชีทดสอบ + admin เท่านั้น */
export const gtEnabled = () => process.env.GT_ENABLED === "1";

/* ---------- บทบาท + สิทธิ์ ---------- */
export type GtRole = "shop" | "staff" | "se" | "sa" | "bill" | "admin" | "area" | "none";
const AREA_ROLES = ["area", "coach", "re", "area_head"];
export async function codeApproverEmail(sb: Sb): Promise<string> {
  const { data } = await sb.from("gt_settings").select("value").eq("key", "code_approver_email").maybeSingle();
  return String(data?.value ?? "").toLowerCase();
}
/** ร้านนี้เป็นร้านโมเดล GT หรือไม่ */
export async function isGtDealer(sb: Sb, dealerCode: string | null): Promise<boolean> {
  if (!dealerCode) return false;
  const { data } = await sb.from("dealers").select("model").eq("code", dealerCode).maybeSingle();
  return data?.model === "GT";
}
export async function gtRoleOf(sb: Sb, ctx: AuthContext): Promise<GtRole> {
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "gt_se") return "se";
  if (ctx.role === "sale_admin") return "sa";
  if (ctx.role === "gt_billing") return "bill";
  if (ctx.role === "dealer") return (await isGtDealer(sb, ctx.dealerCode)) ? "shop" : "none";
  if (ctx.role === "sales") return (await isGtDealer(sb, ctx.dealerCode)) ? "staff" : "none";
  if (AREA_ROLES.includes(ctx.role)) {
    if (ctx.isTest) return "area";
    return ctx.email && ctx.email.toLowerCase() === (await codeApproverEmail(sb)) ? "area" : "none";
  }
  return "none";
}
export function gtAllowed(ctx: AuthContext, role: GtRole): boolean {
  return role !== "none" && (gtEnabled() || ctx.isTest || role === "admin");
}
/** ผู้อนุมัติโค้ด: Area ตามที่ตั้งค่า (หรือ Area ทดสอบ) ; Admin ทำแทนได้ */
export const canApproveCodes = (role: GtRole) => role === "area" || role === "admin";

export interface GtRow {
  id: number; req_no: string; is_test: boolean; status: Status; dealer_code: string; requester_id: string; code_id: number | null; fee: number;
  [k: string]: unknown;
}
export function canViewGt(ctx: AuthContext, role: GtRole, r: Pick<GtRow, "is_test" | "dealer_code" | "status" | "requester_id">): boolean {
  if (role === "admin") return true;
  if (!!r.is_test !== ctx.isTest) return false;
  if (role === "shop") return r.dealer_code === ctx.dealerCode;
  if (role === "staff") return r.dealer_code === ctx.dealerCode && r.requester_id === ctx.userId;
  if (role === "se" || role === "area") return true;
  if (role === "sa") return ["sa_wait", "sa_doing", "closed", "billed"].includes(r.status);
  if (role === "bill") return ["sa_wait", "sa_doing", "closed", "billed"].includes(r.status);
  return false;
}
export interface GtCaps {
  cancel: boolean; resubmit: boolean; shopApprove: boolean; shopReturn: boolean; staffResubmit: boolean; accept: boolean; reject: boolean; returnShop: boolean; complete: boolean;
  saDownload: boolean; saReturn: boolean; saClose: boolean; bill: boolean; unbill: boolean; docs: boolean; sensitive: boolean;
}
export function gtCaps(ctx: AuthContext, role: GtRole, r: Pick<GtRow, "status" | "dealer_code" | "code_id" | "requester_id">): GtCaps {
  const shopOwn = role === "shop" && r.dealer_code === ctx.dealerCode;
  const staffOwn = role === "staff" && r.dealer_code === ctx.dealerCode && r.requester_id === ctx.userId;
  return {
    cancel: (shopOwn && ["waiting", "returned", "pending_shop", "draft"].includes(r.status)) || (staffOwn && ["returned", "pending_shop", "draft"].includes(r.status)),
    resubmit: (shopOwn || staffOwn) && r.status === "returned",
    shopApprove: shopOwn && r.status === "pending_shop",
    shopReturn: shopOwn && r.status === "pending_shop",
    staffResubmit: staffOwn && r.status === "draft",
    accept: role === "se" && r.status === "waiting",
    reject: role === "se" && r.status === "waiting",
    returnShop: role === "se" && (r.status === "waiting" || r.status === "working"),
    complete: role === "se" && r.status === "working",
    saDownload: role === "sa" && (r.status === "sa_wait" || r.status === "sa_doing"),
    saReturn: role === "sa" && (r.status === "sa_wait" || r.status === "sa_doing"),
    saClose: role === "sa" && r.status === "sa_doing",
    bill: role === "bill" && r.status === "closed" && !r.code_id,
    unbill: role === "bill" && r.status === "billed",
    // ดู/ดาวน์โหลดชุดเอกสารของงาน: ทุกบทบาทที่เกี่ยวข้อง (ร้านเห็นของร้านตัวเอง)
    docs: role !== "none",
    // เห็นลิงก์ Rudy : ไม่ให้ร้านเห็น
    sensitive: role !== "shop" && role !== "staff" && role !== "none",
  };
}

/* ---------- ตรวจข้อมูลฟอร์ม ---------- */
export interface GtFileIn { kind?: string; path?: string; name?: string; size?: number; mime?: string }
export interface GtFormIn {
  customerName?: string; customerPhone?: string; custType?: string; hbfName?: string; projectName?: string;
  subdistrict?: string; district?: string; province?: string; mapLink?: string; seaDist?: string; terrain?: string;
  tilePath?: string[]; services?: string[]; svcProduct?: string; svcLump?: string; svcLumpSub?: string; svcSolution?: string;
  solar?: string; heat?: string; fascia?: string; note?: string; approve?: boolean; code?: string;
}
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const MAP_RE = /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i;
export function validateGtForm(b: GtFormIn): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const customerName = txt(b.customerName, 200);
  if (!customerName) return { ok: false, error: "กรุณาใส่ชื่อลูกค้า" };
  const phone = txt(b.customerPhone, 20).replace(/[^\d-]/g, "");
  if (!/^0\d{8,9}$/.test(phone.replace(/\D/g, ""))) return { ok: false, error: "เบอร์ลูกค้าไม่ถูกต้อง" };
  const custType = b.custType === "hbf" ? "hbf" : "general";
  const hbfName = custType === "hbf" ? txt(b.hbfName, 200) : "";
  if (custType === "hbf" && !HBF.includes(hbfName)) return { ok: false, error: "กรุณาเลือกชื่อ Home Builder Focus" };
  const projectName = txt(b.projectName, 200);
  if (!projectName) return { ok: false, error: "กรุณาใส่ชื่อโครงการ / บ้านลูกค้า" };
  const subdistrict = txt(b.subdistrict, 100), district = txt(b.district, 100), province = txt(b.province, 100);
  if (!subdistrict || !district || !province) return { ok: false, error: "กรุณาใส่ตำบล/แขวง อำเภอ/เขต และจังหวัด" };
  const mapLink = txt(b.mapLink, 500);
  if (!MAP_RE.test(mapLink)) return { ok: false, error: "ลิงค์โลโคชั่นต้องเป็นลิงก์ Google Map" };
  const seaDist = SEA_OPTS.find((x) => x === b.seaDist);
  if (!seaDist) return { ok: false, error: "กรุณาเลือกระยะห่างจากทะเล" };
  const terrain = TERRAINS.find((x) => x === b.terrain) ?? TERRAINS[0];
  const services = (Array.isArray(b.services) ? b.services : []).filter((s): s is string => (SERVICES as readonly string[]).includes(s));
  if (!services.length) return { ok: false, error: "กรุณาเลือกบริการที่ต้องการ" };
  const has = (s: string) => services.includes(s);
  const svcProduct = has(SERVICES[0]) ? SVC_PRODUCT.find((x) => x === b.svcProduct) : undefined;
  if (has(SERVICES[0]) && !svcProduct) return { ok: false, error: "กรุณาเลือกบริการที่ใช้ (ประมาณการเฉพาะสินค้า)" };
  const svcLump = has(SERVICES[1]) ? SVC_LUMP.find((x) => x === b.svcLump) : undefined;
  const svcLumpSub = has(SERVICES[1]) ? SVC_LUMP_SUB.find((x) => x === b.svcLumpSub) : undefined;
  if (has(SERVICES[1]) && (!svcLump || !svcLumpSub)) return { ok: false, error: "กรุณาเลือกบริการเหมามุง และบริการ Standard" };
  const svcSolution = has(SERVICES[2]) ? SVC_SOLUTION.find((x) => x === b.svcSolution) : undefined;
  if (has(SERVICES[2]) && !svcSolution) return { ok: false, error: "กรุณาเลือกบริการที่ใช้ (Solution)" };
  const needSolar = has(SERVICES[2]) || has(SERVICES[3]);
  const solar = needSolar ? SOLAR_OPTS.find((x) => x === b.solar) : undefined;
  if (needSolar && !solar) return { ok: false, error: "กรุณาเลือกว่ามีงานติดตั้ง Solar Cell หรือไม่" };
  const heat = HEAT_OPTS.find((x) => x === b.heat);
  const fascia = FASCIA_OPTS.find((x) => x === b.fascia);
  if (!heat) return { ok: false, error: "กรุณาเลือกวัสดุกันความร้อน" };
  if (!fascia) return { ok: false, error: "กรุณาเลือกชนิดไม้เชิงชาย" };
  const tilePath = Array.isArray(b.tilePath) ? b.tilePath.map((x) => String(x)).slice(0, 8) : [];
  if (tilePath.length && !tileComplete(tilePath)) return { ok: false, error: "เลือกกระเบื้องให้ครบถึงสี" };
  return {
    ok: true,
    row: {
      customer_name: customerName, customer_phone: phone, cust_type: custType, hbf_name: hbfName || null, project_name: projectName,
      subdistrict, district, province, map_link: mapLink, sea_dist: seaDist, terrain, tile_path: tilePath, services,
      svc_product: svcProduct ?? null, svc_lump: svcLump ?? null, svc_lump_sub: svcLumpSub ?? null, svc_solution: svcSolution ?? null,
      solar: solar ?? null, heat, fascia, note: txt(b.note, 1000) || null,
    },
  };
}
/** ไฟล์แนบตอนสร้าง/แก้ไข: ต้องอยู่ใน tmp/<userId>/ ที่ผู้ใช้อัปโหลดเอง และ kind ถูกต้อง */
export function pickTmpFiles(ctx: AuthContext, files: GtFileIn[] | undefined, kinds: string[]): GtFileIn[] {
  return (files ?? []).slice(0, 40).filter((f) => kinds.includes(f.kind ?? "") && typeof f.path === "string" && f.path.startsWith(`tmp/${ctx.userId}/`) && !f.path.includes(".."));
}
export const missingPlanKinds = (kinds: string[]) => PLAN_SLOTS.filter((p) => p.req && !kinds.includes(p.kind)).map((p) => p.label);
export { PLAN_KINDS, RUDY_RE, normRudy, FEE };

/* ---------- โค้ดส่วนลด ---------- */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function genCode(): string {
  const p = () => Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  return `GT-${p()}-${p()}`;
}
export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const canonCode = (s: string) => { const n = normCode(s); return n.startsWith("GT") && n.length === 10 ? `GT-${n.slice(2, 6)}-${n.slice(6)}` : s.trim().toUpperCase(); };
export interface CodeRow {
  id: number; is_test: boolean; dealer_code: string; org: string; reason: string; uses: number; days: number; status: string; code: string | null;
  expires_at: string | null; system: boolean; requested_by_name: string | null; requested_at: string; decided_by_name: string | null; decided_at: string | null; note: string | null;
}
/** จำนวนครั้งที่ใช้ไปแล้ว (นับงานที่ยังไม่ถูกปฏิเสธ/ยกเลิก) */
export async function codeUsedMap(sb: Sb, ids: number[]): Promise<Map<number, number>> {
  const m = new Map<number, number>();
  if (!ids.length) return m;
  const { data } = await sb.from("gt_requests").select("code_id, status").in("code_id", ids);
  for (const r of data ?? []) if (r.status !== "rejected" && r.status !== "cancelled") m.set(r.code_id as number, (m.get(r.code_id as number) ?? 0) + 1);
  return m;
}
/** ตรวจโค้ดของร้าน (ล็อกเมื่อใส่ผิดเกิน 5 ครั้งใน 15 นาที) */
export async function validateCodeFor(sb: Sb, ctx: AuthContext, dealerCode: string, input: string, excludeRequestId?: number): Promise<{ ok: true; code: CodeRow; left: number } | { ok: false; error: string }> {
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const { count } = await sb.from("gt_code_attempts").select("user_id", { count: "exact", head: true }).eq("user_id", ctx.userId).gte("at", since);
  if ((count ?? 0) >= 5) return { ok: false, error: "กรอกโค้ดผิดหลายครั้ง ถูกล็อกชั่วคราว 15 นาที · ติดต่อ SE ณุ ถ้าต้องการโค้ดใหม่" };
  const n = normCode(input);
  const fail = async (error: string) => { await sb.from("gt_code_attempts").insert({ user_id: ctx.userId }); return { ok: false as const, error }; };
  if (!n) return { ok: false, error: "กรุณากรอกโค้ด" };
  const canon = canonCode(input);
  const { data } = await sb.from("gt_codes").select("*").eq("code", canon).maybeSingle();
  const c = data as unknown as CodeRow | null;
  if (!c || !!c.is_test !== ctx.isTest) return fail("ไม่พบโค้ดนี้ · ตรวจตัวอักษรอีกครั้ง");
  if (c.dealer_code !== dealerCode) return fail("โค้ดนี้ออกให้ร้านอื่น ใช้กับร้านนี้ไม่ได้");
  if (c.status !== "active") return fail("โค้ดนี้ถูกยกเลิกแล้ว");
  if (c.expires_at && new Date(c.expires_at) < new Date()) return fail("โค้ดนี้หมดอายุแล้ว");
  const used = await codeUsedMap(sb, [c.id]);
  let n2 = used.get(c.id) ?? 0;
  if (excludeRequestId) { const { data: r } = await sb.from("gt_requests").select("code_id, status").eq("id", excludeRequestId).maybeSingle(); if (r?.code_id === c.id && r.status !== "rejected" && r.status !== "cancelled") n2 -= 1; }
  if (c.uses - n2 <= 0) return fail("โค้ดนี้ใช้ครบจำนวนครั้งแล้ว");
  return { ok: true, code: c, left: c.uses - n2 };
}

/* ---------- ประวัติ + แจ้งเตือน ---------- */
export async function addGtEvent(sb: Sb, requestId: number, ctx: AuthContext | null, name: string, kind: string, text: string, tone?: "ok" | "warn" | "bad") {
  await sb.from("gt_events").insert({ request_id: requestId, actor_id: ctx?.userId ?? null, actor_name: name, kind, text, tone: tone ?? null });
}
export async function idsByRole(sb: Sb, role: string, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", role).eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}
/** ผู้อนุมัติโค้ด (Area ตามอีเมลที่ตั้งค่า ; ข้อมูลทดสอบ = Area ทดสอบ) + admin ไม่แจ้ง */
export async function codeApproverIds(sb: Sb, isTest: boolean): Promise<string[]> {
  if (isTest) return idsByRole(sb, "area", true);
  const { data } = await sb.from("gt_settings").select("value").eq("key", "code_approver_id").maybeSingle();
  const id = typeof data?.value === "string" ? data.value : "";
  return id ? [id] : [];
}
async function push(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: url }).catch(() => 0)));
}
export type GtNotice = "submitted" | "shop_returned" | "shop_approved" | "new" | "accepted" | "rejected" | "returned" | "resubmitted" | "cancelled" | "quote" | "sa_download" | "sa_returned" | "closed" | "billed";
export async function notifyGt(sb: Sb, r: { id: number; req_no: string; is_test: boolean; requester_id: string; customer_name: string; dealer_code: string }, ev: GtNotice, extra?: string) {
  const url = `/app/gt/${r.id}`;
  const who = `${r.req_no} · ${r.customer_name}`;
  const approverArea = async () => (r.is_test ? idsByRole(sb, "area", true) : codeApproverIds(sb, false));
  const se = () => idsByRole(sb, "gt_se", r.is_test);
  const sa = () => idsByRole(sb, "sale_admin", r.is_test);
  const bill = () => idsByRole(sb, "gt_billing", r.is_test);
  switch (ev) {
    case "submitted": {
      const users = (await storeUsers(sb, r.dealer_code)).filter((u) => u.is_test === r.is_test && u.id !== r.requester_id).map((u) => u.id);
      return push(sb, users, "พนักงานส่งใบแจ้งทำแบบ · รอคุณอนุมัติ", who, url);
    }
    case "shop_returned": return push(sb, [r.requester_id], "ผู้บริหารร้านตีกลับ · ต้องแก้ไขก่อนส่งใหม่", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "shop_approved": {
      await push(sb, [r.requester_id], "ร้านอนุมัติใบเสนอราคาแล้ว · ส่งให้ SE ณุ", who, url);
      return notifyGt(sb, r, "new");
    }
    case "new": {
      const { data: d } = await sb.from("dealers").select("name").eq("code", r.dealer_code).maybeSingle();
      await push(sb, await se(), "งานแจ้งทำแบบใหม่ · รอรับงาน", `${d?.name ?? r.dealer_code} · ${who}`, url);
      return push(sb, await approverArea(), "ร้าน GT แจ้งทำแบบประมาณการ (แจ้งเพื่อทราบ)", `${d?.name ?? r.dealer_code} · ${who}`, url);
    }
    case "accepted": await push(sb, [r.requester_id], "SE ณุ รับงานแล้ว · กำลังทำแบบ", who, url); return push(sb, await approverArea(), "SE รับงานแล้ว (แจ้งเพื่อทราบ)", who, url);
    case "rejected": await push(sb, [r.requester_id], "SE ณุ ปฏิเสธงาน", `${who}${extra ? ` — ${extra}` : ""}`, url); return push(sb, await approverArea(), "SE ปฏิเสธงาน (แจ้งเพื่อทราบ)", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "returned": await push(sb, [r.requester_id], "SE ตีกลับ · ต้องแก้ไข / เพิ่มเติม", `${who}${extra ? ` — ${extra}` : ""}`, url); return push(sb, await approverArea(), "SE ตีกลับให้ร้านแก้ไข (แจ้งเพื่อทราบ)", who, url);
    case "resubmitted": await push(sb, await se(), "ร้านแก้ไขตามที่ตีกลับแล้ว · กดรับงานต่อ", `${who}${extra ? ` — ${extra}` : ""}`, url); return push(sb, await approverArea(), "ร้านส่งงานที่ถูกตีกลับกลับมาแล้ว (แจ้งเพื่อทราบ)", who, url);
    case "cancelled": await push(sb, await se(), "ร้านยกเลิกคำขอ", who, url); return push(sb, await approverArea(), "ร้านยกเลิกคำขอ (แจ้งเพื่อทราบ)", who, url);
    case "quote": await push(sb, [r.requester_id], "ได้รับใบเสนอราคา / ประมาณการแล้ว", `${who}${extra ? ` — ${extra}` : ""}`, url); return push(sb, await sa(), "รอตรวจเอกสาร / ปิดขายใน Rudy", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "sa_download": await push(sb, [r.requester_id, ...(await se())], "Sale Admin ตรวจเอกสารแล้ว · กำลังดำเนินการใน Rudy", who, url); return push(sb, await approverArea(), "Sale Admin กำลังดำเนินการใน Rudy (แจ้งเพื่อทราบ)", who, url);
    case "sa_returned": return push(sb, await se(), "Sale Admin ตีกลับให้แก้ไข", `${who}${extra ? ` — ${extra}` : ""}`, url);
    case "closed": await push(sb, await bill(), "งานจบแล้ว · พร้อมวางบิล", who, url); return push(sb, [...(await se()), ...(await approverArea())], "งานจบแล้ว · เอกสารพร้อมดู", who, url);
    case "billed": return push(sb, await approverArea(), "วางบิลค่าทำแบบแล้ว (แจ้งเพื่อทราบ)", `${who}${extra ? ` — ${extra}` : ""}`, url);
  }
}
export async function notifyGtCode(sb: Sb, kind: "requested" | "approved" | "rejected" | "issued", c: CodeRow, shopName: string, extra?: string) {
  const url = "/app/gt/codes";
  if (kind === "requested") return push(sb, await (c.is_test ? idsByRole(sb, "area", true) : codeApproverIds(sb, false)), "SE ขอออกโค้ดส่วนลด · รออนุมัติ", `${shopName} · ${c.uses} ครั้ง · ${c.org} · ${c.reason}`, url);
  const shopUsers = async () => {
    const { data } = await sb.from("profiles").select("id").eq("role", "dealer").eq("dealer_code", c.dealer_code).eq("status", "approved").eq("is_test", c.is_test);
    return (data ?? []).map((x) => x.id as string);
  };
  if (kind === "approved" || kind === "issued") {
    await push(sb, await shopUsers(), "คุณได้รับโค้ดส่วนลดค่าทำแบบ", `${c.code} · ใช้ได้ ${c.uses} ครั้ง · ใช้ได้ในฟอร์มแจ้งทำแบบ`, "/app/gt");
    return kind === "approved" ? push(sb, await idsByRole(sb, "gt_se", c.is_test), "โค้ดที่ขอให้ร้านอนุมัติแล้ว", `${shopName} · ${c.code} (${c.uses} ครั้ง) · ส่งถึงร้านแล้ว`, url) : undefined;
  }
  return push(sb, await idsByRole(sb, "gt_se", c.is_test), "คำขอโค้ดส่วนลดไม่ได้รับอนุมัติ", `${shopName}${extra ? ` — ${extra}` : ""}`, url);
}

/* ---------- แปลงแถวฐานข้อมูล -> JSON ที่ส่งให้หน้าจอ ---------- */
export function gtItem(r: Record<string, unknown>, role: GtRole, dealerName: string | null, code: string | null) {
  const s = (k: string) => (r[k] ?? null) as string | null;
  return {
    id: r.id as number, reqNo: r.req_no as string, isTest: !!r.is_test, status: r.status as Status,
    dealerCode: r.dealer_code as string, dealerName,
    requesterId: r.requester_id as string, requesterName: s("requester_name"), requesterPhone: s("requester_phone"), requesterEmail: s("requester_email"),
    customerName: s("customer_name"), customerPhone: s("customer_phone"), custType: s("cust_type"), hbfName: s("hbf_name"), projectName: s("project_name"),
    subdistrict: s("subdistrict"), district: s("district"), province: s("province"), mapLink: s("map_link"), seaDist: s("sea_dist"), terrain: s("terrain"),
    tilePath: (r.tile_path ?? []) as string[], services: (r.services ?? []) as string[],
    svcProduct: s("svc_product"), svcLump: s("svc_lump"), svcLumpSub: s("svc_lump_sub"), svcSolution: s("svc_solution"), solar: s("solar"), heat: s("heat"), fascia: s("fascia"), note: s("note"),
    fee: Number(r.fee), useCode: !!r.code_id, code, codeInput: s("code_input"), approvedBy: s("approved_by"), approvedAt: s("approved_at"), slaFrom: s("sla_from"),
    createdAt: s("created_at"), updatedAt: s("updated_at"),
    rudyNo: s("rudy_no"), rudyLink: role === "shop" || role === "staff" ? null : s("rudy_link"), seNote: s("se_note"), uploadedAt: s("uploaded_at"), rejectReason: s("reject_reason"),
    dlAt: s("dl_at"), dlByName: s("dl_by_name"), closeDate: s("close_date"), billedAt: s("billed_at"), billNo: s("bill_no"), billedByName: s("billed_by_name"),
    rudy: r.rudy_synced_at ? { found: !!r.rudy_found, closed: !!r.rudy_closed, closedDate: s("rudy_closed_date"), syncedAt: r.rudy_synced_at as string } : null,
  };
}
export type GtItem = ReturnType<typeof gtItem>;
/** ชื่อร้าน + โค้ด ของชุดแถว */
export async function gtLookups(sb: Sb, rows: Record<string, unknown>[]) {
  const dls = [...new Set(rows.map((r) => r.dealer_code as string))];
  const { data: dd } = dls.length ? await sb.from("dealers").select("code, name").in("code", dls) : { data: [] };
  const dealerName = new Map((dd ?? []).map((d) => [d.code as string, d.name as string]));
  const cids = [...new Set(rows.map((r) => r.code_id as number | null).filter((x): x is number => !!x))];
  const { data: cc } = cids.length ? await sb.from("gt_codes").select("id, code").in("id", cids) : { data: [] };
  const codeOf = new Map((cc ?? []).map((c) => [c.id as number, c.code as string]));
  return { dealerName, codeOf };
}
/** เติมสถานะ Rudy จากข้อมูลที่ sync แล้ว (ใช้ตรวจเทียบเท่านั้น ไม่ปิดงานอัตโนมัติ)
 *  found  = มีเลขโครงการนี้ใน rudy_project_all (refund_lookup) หรือ win_contract (service_sales_lines)
 *  closed = มีใน win_contract_all (ปิดขายแล้ว) ; closed_date = close_date ที่เก่าสุดของโครงการ */
export async function refreshGtRudy(sb: Sb): Promise<{ checked: number; updated: number }> {
  const { data: rows } = await sb.from("gt_requests").select("id, rudy_no, rudy_found, rudy_closed, rudy_closed_date").not("rudy_no", "is", null).in("status", ["sa_wait", "sa_doing", "closed", "billed"]);
  const list = rows ?? [];
  const nos = [...new Set(list.map((r) => r.rudy_no as string))];
  if (!nos.length) return { checked: 0, updated: 0 };
  const [lk, win] = await Promise.all([
    sb.from("refund_lookup").select("project_no").in("project_no", nos),
    sb.from("service_sales_lines").select("project_number, close_date").in("project_number", nos),
  ]);
  const inLookup = new Set((lk.data ?? []).map((x) => x.project_no as string));
  const closeOf = new Map<string, string | null>();
  for (const w of win.data ?? []) {
    const k = w.project_number as string, d = (w.close_date as string | null) ?? null;
    const cur = closeOf.get(k);
    if (!closeOf.has(k) || (d && (!cur || d < cur))) closeOf.set(k, d);
  }
  const now = new Date().toISOString();
  let updated = 0;
  for (const r of list) {
    const no = r.rudy_no as string;
    const closed = closeOf.has(no);
    const patch = { rudy_found: closed || inLookup.has(no), rudy_closed: closed, rudy_closed_date: closed ? closeOf.get(no) ?? null : null, rudy_synced_at: now };
    const same = r.rudy_found === patch.rudy_found && r.rudy_closed === patch.rudy_closed && (r.rudy_closed_date ?? null) === patch.rudy_closed_date;
    const { error } = await sb.from("gt_requests").update(same ? { rudy_synced_at: now } : patch).eq("id", r.id as number);
    if (!error && !same) updated++;
  }
  return { checked: list.length, updated };
}