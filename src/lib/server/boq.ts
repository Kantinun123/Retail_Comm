/* BOQ สินค้า DECAAR — กติกากลางฝั่ง server (สิทธิ์, SLA วันทำการ, ชื่อผู้กระทำ, แจ้งเตือน) */
import type { AuthContext } from "@/lib/supabase/auth-context";
import { canAccessDealer } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";

type Sb = ReturnType<typeof createServiceClient>;

export const BOQ_BUCKET = "boq-files";
export const BOQ_STATUSES = ["waiting", "working", "submitted", "revise", "need_info", "boq_ok", "quoted", "win", "loss", "cancelled"] as const;

/** ข้อมูลที่ห้องแบบขอเพิ่ม (ร่าง) — ต้องตรงกับ NEED_INFO_ITEMS ฝั่งหน้าจอ */
export const NEED_INFO_ITEMS: Record<string, string> = {
  photo: "รูปจุดที่ใช้สินค้าไม่ชัด / ไม่ครบ",
  plan: "ไม่มีแบบแปลน / ขนาด",
  size_mismatch: "ขนาดพื้นที่ไม่ตรงกับรูป",
  spec: "ไม่ได้ระบุสี / รุ่นสินค้า",
  site_photo: "ไม่มีรูปหน้างานจริง",
};
export type BoqStatus = (typeof BOQ_STATUSES)[number];
export const FILE_KINDS = ["photo", "plan", "old_design", "boq", "d3", "revise"] as const;
export type BoqFileKind = (typeof FILE_KINDS)[number];

/** SLA ห้องแบบ (วันทำการ) นับจากเวลาที่พนักงานส่งคำขอ */
export const slaDays = (need: string) => (need === "boq_3d" ? 5 : 3);

/** บทบาทที่เปิดหน้า BOQ ได้ */
export function boqRoleOf(ctx: AuthContext): "sales" | "designer" | "marketing" | "admin" | "viewer" {
  if (ctx.role === "sales") return "sales";
  if (ctx.role === "designer") return "designer";
  if (ctx.role === "marketing") return "marketing";
  if (ctx.role === "admin") return "admin";
  return "viewer"; // ร้าน / Area / Coach / หัวหน้า Area = ดูตามขอบเขตร้าน
}

/** ผู้ใช้เห็นคำขอนี้ได้ไหม */
/** คำขอจากบัญชีทดสอบ เห็นเฉพาะบัญชีทดสอบ (และ admin) — กันห้องแบบทดสอบไปรับงานจริง / งานทดสอบปนในรายงาน */
export function canViewRequest(ctx: AuthContext, req: { rep_code: string; dealer_code: string; is_test?: boolean | null }): boolean {
  const r = boqRoleOf(ctx);
  if (r !== "admin" && !!req.is_test !== ctx.isTest) return false;
  if (r === "designer" || r === "marketing" || r === "admin") return true;
  if (r === "sales") return req.rep_code === ctx.repCode;
  return canAccessDealer(ctx, req.dealer_code);
}

/* ---------- วันทำการ (เวลาไทย) ---------- */
const bkkDate = (d: Date) => new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const addDay = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const isWeekend = (ymd: string) => {
  const w = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return w === 0 || w === 6;
};

export async function loadHolidays(sb: Sb): Promise<Set<string>> {
  const from = addDay(bkkDate(new Date()), -60);
  const { data } = await sb.from("business_holidays").select("day").gte("day", from);
  return new Set((data ?? []).map((r) => String(r.day)));
}

/** ครบกำหนด = 17:00 ของวันทำการที่ n หลังวันที่ส่ง (ข้ามเสาร์-อาทิตย์ + วันหยุด) */
export function dueAfterBusinessDays(from: Date, n: number, holidays: Set<string>): Date {
  let d = bkkDate(from);
  let left = n;
  while (left > 0) {
    d = addDay(d, 1);
    if (!isWeekend(d) && !holidays.has(d)) left--;
  }
  return new Date(`${d}T17:00:00+07:00`);
}

/** ขอแก้ BOQ: ห้องแบบมีเวลากี่วันทำการ */
export const REVISE_DAYS = 1;
/** จำนวนวันทำการหลังวันของ from ถึงวันของ to (นับวันของ to) ; ข้อมูลไม่ครบ = null */
export function businessDaysBetween(fromIso: string | null, toIso: string | null, holidays: Set<string>): number | null {
  if (!fromIso || !toIso) return null;
  let d = bkkDate(new Date(fromIso));
  const end = bkkDate(new Date(toIso));
  let n = 0;
  for (let i = 0; d < end && i < 60; i++) {
    d = addDay(d, 1);
    if (!isWeekend(d) && !holidays.has(d)) n++;
  }
  return n;
}

/* ---------- เวลาที่อยู่ในขั้นปัจจุบัน (กระดานงาน / ออฟฟิศ BOQ) ---------- */
/** เหตุการณ์ที่เปลี่ยนขั้น (ไม่นับคุยงาน / เชิญเข้าห้อง / แชร์ลิงก์) */
export const BOQ_STAGE_EVENTS = ["created", "claimed", "released", "submitted", "need_info", "info_provided", "revise", "approved", "quoted", "win", "loss", "cancelled"];
/** ช่วงที่ห้องแบบรับผิดชอบ (นับ SLA จาก due_at ที่ระบบตั้งไว้) */
const BOQ_DESIGNER_SLA: string[] = ["waiting", "working", "revise"];
/**
 * อายุงานในขั้นปัจจุบัน (วันทำการ) + เกิน SLA หรือไม่ — ตามกติกาเดิม
 * - รอรับงาน / ห้องแบบทำ / ขอแก้: เกินเมื่อเลย due_at (ตั้งตอนส่งคำขอ ; ขอแก้ = 1 วันทำการ ; เติมข้อมูลแล้วได้วันที่เหลือคืน)
 * - รอพนักงานขายเติมข้อมูล: หยุดนับ SLA (ไม่เกิน)
 * - ตรวจ BOQ / รอใบเสนอราคา / รอผลลูกค้า: ไม่มี SLA (แสดงอายุงานอย่างเดียว)
 */
export function boqStageInfo(
  r: { status: string; due_at: string | null; created_at: string },
  stageAt: string | null,
  holidays: Set<string>,
  now = new Date(),
): { stageAt: string; ageDays: number; overdue: boolean } {
  const at = stageAt ?? r.created_at;
  const ageDays = businessDaysBetween(at, now.toISOString(), holidays) ?? 0;
  const overdue = BOQ_DESIGNER_SLA.includes(r.status) && !!r.due_at && new Date(r.due_at) < now;
  return { stageAt: at, ageDays, overdue };
}

/* ---------- ชื่อผู้ใช้ ---------- */
export async function actorName(sb: Sb, ctx: AuthContext): Promise<string> {
  if (ctx.repCode) {
    const { data } = await sb.from("sale_reps").select("name, nickname").eq("rep_code", ctx.repCode).maybeSingle();
    if (data?.name) return data.nickname ? `${data.name} (${data.nickname})` : (data.name as string);
  }
  const { data } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  return (data?.full_name as string | null) ?? ctx.email ?? "ผู้ใช้";
}

export async function addEvent(sb: Sb, requestId: number, ctx: AuthContext | null, name: string, kind: string, text: string, tone?: "warn" | "ok" | "bad", data?: unknown) {
  await sb.from("boq_events").insert({ request_id: requestId, actor_id: ctx?.userId ?? null, actor_name: name, kind, text, tone: tone ?? null, data: data ?? null });
}

/* ---------- แจ้งเตือน ---------- */
const reqUrl = (id: number) => `/app/boq/${id}`;

/** ส่ง push ไม่ให้ทำ request หลักพัง */
async function safePush(sb: Sb, userIds: string[], title: string, body: string, url: string) {
  await Promise.all(userIds.map((u) => pushToUser(sb, u, { title, body, url, tag: url }).catch(() => 0)));
}

export async function designerIds(sb: Sb, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "designer").eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}

/** บัญชีพนักงานขายเจ้าของคำขอ (บัญชีทดสอบที่ผูกคนเดียวกันแยกกลุ่มด้วย is_test) */
export async function salesUserIds(sb: Sb, repCode: string, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "sales").eq("rep_code", repCode).eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}

export async function marketingIds(sb: Sb, isTest: boolean): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("role", "marketing").eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}

/** Win ยอดใหญ่ -> แจ้ง Marketing (บาท) */
export const BIG_WIN = 300000;
/** Loss ที่เสียให้ยี่ห้ออื่น -> แจ้ง Marketing */
export const LOSS_TO_BRAND = ["price_other_brand", "stock_other_brand"];

export async function notifyBoq(
  sb: Sb,
  req: { id: number; req_no: string; customer_name: string; rep_code: string; designer_id: string | null; is_test: boolean },
  event: "new" | "claimed" | "submitted" | "revise" | "approved" | "released" | "cancelled" | "win_big" | "loss_brand" | "need_info" | "info_provided",
  extra?: string
) {
  const who = `${req.req_no} · ${req.customer_name}`;
  const url = reqUrl(req.id);
  switch (event) {
    case "new":
    case "released":
      return safePush(sb, await designerIds(sb, req.is_test), event === "new" ? "คำขอ BOQ DECAAR ใหม่" : "มีงาน BOQ ถูกปล่อยคืน", `${who} — รอห้องแบบรับงาน`, url);
    case "claimed":
      return safePush(sb, await salesUserIds(sb, req.rep_code, req.is_test), "ห้องแบบรับงานแล้ว", who, url);
    case "submitted":
      return safePush(sb, await salesUserIds(sb, req.rep_code, req.is_test), "ห้องแบบส่ง BOQ แล้ว", `${who} — รอคุณตรวจ`, url);
    case "revise":
      return req.designer_id ? safePush(sb, [req.designer_id], "พนักงานขอแก้ไข BOQ", who, url) : undefined;
    case "need_info":
      return safePush(sb, await salesUserIds(sb, req.rep_code, req.is_test), "ห้องแบบขอข้อมูลเพิ่ม", `${who} — ${extra ?? "กรุณาเติมข้อมูล"}`, url);
    case "info_provided":
      return req.designer_id ? safePush(sb, [req.designer_id], "พนักงานเติมข้อมูลแล้ว", `${who} — ทำ BOQ ต่อได้`, url) : undefined;
    case "approved":
      return req.designer_id ? safePush(sb, [req.designer_id], "BOQ ผ่านแล้ว · ปิดงานห้องแบบ", who, url) : undefined;
    case "cancelled":
      return req.designer_id ? safePush(sb, [req.designer_id], "คำขอ BOQ ถูกยกเลิก", who, url) : undefined;
    case "win_big":
      return safePush(sb, await marketingIds(sb, req.is_test), "Win ยอดใหญ่ · BOQ DECAAR", `${who} — ${extra ?? ""}`, url);
    case "loss_brand":
      return safePush(sb, await marketingIds(sb, req.is_test), "Loss ให้ยี่ห้ออื่น · BOQ DECAAR", `${who} — ${extra ?? ""}`, url);
  }
}

/** ชื่อไฟล์ที่ปลอดภัยสำหรับ path ใน Storage (คงนามสกุลไว้) */
export function safeFileName(name: string): string {
  const ext = (name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? "").toLowerCase();
  // Storage key ใช้ ASCII เท่านั้น (ชื่อไทยเก็บใน boq_files.name แทน)
  const base = name.slice(0, name.length - ext.length).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "file";
  return `${base}${ext}`;
}

/* ---------- จุดที่ทำ BOQ: ตรวจ + เทียบก่อน/หลังแก้ ---------- */
export type PointIn = { productCode?: string; length?: number; width?: number; detail?: string };
export type PointRow = { no: number; product_code: string; length: number; width: number | null; detail: string | null };

/** ตรวจจุดที่ส่งมา (สินค้าต้องมีอยู่ + ขนาดตามหน่วย) ; คืน error เป็นข้อความไทย */
export async function validatePoints(sb: Sb, input: PointIn[] | undefined, keepCodes: string[] = []): Promise<{ ok: true; points: PointRow[] } | { ok: false; error: string }> {
  const pts = (input ?? []).slice(0, 50);
  if (!pts.length) return { ok: false, error: "กรุณาเพิ่มจุดที่ต้องการทำ BOQ อย่างน้อย 1 จุด" };
  const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const codes = [...new Set(pts.map((p) => txt(p.productCode, 30)))];
  // สินค้าที่ถูกซ่อน (is_active = false) ใช้ได้เฉพาะรหัสที่คำขอนี้มีอยู่เดิม (keepCodes)
  const keep = new Set(keepCodes);
  const { data: prods } = await sb.from("boq_products").select("code, unit, is_active").in("code", codes);
  const unitOf = new Map((prods ?? []).filter((p) => p.is_active || keep.has(p.code as string)).map((p) => [p.code as string, p.unit as string]));
  const points: PointRow[] = [];
  for (const [i, p] of pts.entries()) {
    const code = txt(p.productCode, 30);
    const unit = unitOf.get(code);
    if (!unit) return { ok: false, error: `จุดที่ ${i + 1}: กรุณาเลือกสินค้า` };
    const length = Number(p.length);
    const width = Number(p.width);
    if (!(length > 0) || length > 100000) return { ok: false, error: `จุดที่ ${i + 1}: กรุณาใส่ความยาว` };
    if (unit === "area" && (!(width > 0) || width > 100000)) return { ok: false, error: `จุดที่ ${i + 1}: กรุณาใส่ความกว้าง` };
    points.push({ no: i + 1, product_code: code, length, width: unit === "area" ? width : null, detail: txt(p.detail, 300) || null });
  }
  return { ok: true, points };
}

/** สรุปความต่างของจุดเป็นข้อความ เช่น "จุดที่ 2: A → B · ยาว 12 → 14 ม." ; [] = ไม่เปลี่ยน */
export async function diffPoints(sb: Sb, before: PointRow[], after: PointRow[]): Promise<string[]> {
  const codes = [...new Set([...before, ...after].map((p) => p.product_code))];
  const { data } = codes.length ? await sb.from("boq_products").select("code, name").in("code", codes) : { data: [] };
  const name = new Map((data ?? []).map((p) => [p.code as string, p.name as string]));
  const n = (v: number | null) => (v == null ? "-" : Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 }));
  const out: string[] = [];
  const max = Math.max(before.length, after.length);
  for (let i = 1; i <= max; i++) {
    const a = before.find((p) => p.no === i);
    const b = after.find((p) => p.no === i);
    if (a && !b) { out.push(`ลบจุดที่ ${i} (${name.get(a.product_code) ?? a.product_code})`); continue; }
    if (!a && b) { out.push(`เพิ่มจุดที่ ${i}: ${name.get(b.product_code) ?? b.product_code} ${b.width != null ? `${n(b.width)}×${n(b.length)} ม.` : `${n(b.length)} ม.`}`); continue; }
    if (!a || !b) continue;
    const parts: string[] = [];
    if (a.product_code !== b.product_code) parts.push(`${name.get(a.product_code) ?? a.product_code} → ${name.get(b.product_code) ?? b.product_code}`);
    if (Number(a.width ?? 0) !== Number(b.width ?? 0)) parts.push(`กว้าง ${n(a.width)} → ${n(b.width)} ม.`);
    if (Number(a.length) !== Number(b.length)) parts.push(`ยาว ${n(a.length)} → ${n(b.length)} ม.`);
    if ((a.detail ?? "") !== (b.detail ?? "")) parts.push(`รายละเอียด "${a.detail ?? "-"}" → "${b.detail ?? "-"}"`);
    if (parts.length) out.push(`จุดที่ ${i}: ${parts.join(" · ")}`);
  }
  return out;
}