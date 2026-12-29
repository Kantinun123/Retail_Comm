/* แบบประเมินความพึงพอใจบริการ (สร้างในแอป) — ฝั่ง server : ลิงก์ต่อร้าน / ตรวจคำตอบ / เขียนลง cust_sat_lines */
import { createHash, randomInt } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import type { AuthContext } from "@/lib/supabase/auth-context";
import {
  PRODUCTS, PURPOSES, RATING_QS, TOKEN_ALPHABET, TOKEN_LEN, TOKEN_RE, to10, type SurveyAnswers, type SurveySource, SURVEY_SOURCES,
} from "@/lib/commission/survey-shared";
export * from "@/lib/commission/survey-shared";
type Sb = ReturnType<typeof createServiceClient>;

export interface SurveyLinkRow { id: number; token: string; dealer_code: string; rep_code: string | null; is_active: boolean; created_at: string }
export const SOURCE_SHEET = "APP_SURVEY";

export function genToken(): string {
  let t = "";
  for (let i = 0; i < TOKEN_LEN; i++) t += TOKEN_ALPHABET[randomInt(TOKEN_ALPHABET.length)];
  return t;
}
/** ลิงก์ที่ใช้งานได้ของร้าน (rep = null) หรือของพนักงาน — ไม่มีก็สร้างให้ */
export async function ensureLink(sb: Sb, dealer: string, rep: string | null, userId: string | null): Promise<SurveyLinkRow | null> {
  const find = async () => {
    let q = sb.from("survey_links").select("id, token, dealer_code, rep_code, is_active, created_at").eq("dealer_code", dealer).eq("is_active", true);
    q = rep ? q.eq("rep_code", rep) : q.is("rep_code", null);
    const { data } = await q.maybeSingle();
    return (data as SurveyLinkRow | null) ?? null;
  };
  const cur = await find();
  if (cur) return cur;
  for (let i = 0; i < 5; i++) {
    const { data, error } = await sb.from("survey_links").insert({ token: genToken(), dealer_code: dealer, rep_code: rep, created_by: userId }).select("id, token, dealer_code, rep_code, is_active, created_at").single();
    if (!error && data) return data as SurveyLinkRow;
    if (error?.code === "23505") { const again = await find(); if (again) return again; continue; } // โค้ดชนหรือมีคนสร้างพร้อมกัน
    break;
  }
  return null;
}
/** หมุนโค้ด: ปิดอันเดิม สร้างอันใหม่ (ป้ายเก่าใช้ไม่ได้) */
export async function rotateLink(sb: Sb, dealer: string, rep: string | null, userId: string): Promise<SurveyLinkRow | null> {
  let q = sb.from("survey_links").update({ is_active: false, deactivated_at: new Date().toISOString() }).eq("dealer_code", dealer).eq("is_active", true);
  q = rep ? q.eq("rep_code", rep) : q.is("rep_code", null);
  const { error } = await q;
  if (error) return null;
  return ensureLink(sb, dealer, rep, userId);
}
export async function linkByToken(sb: Sb, token: string) {
  if (!TOKEN_RE.test(token)) return null;
  const { data: l } = await sb.from("survey_links").select("id, token, dealer_code, rep_code, is_active").eq("token", token).maybeSingle();
  if (!l || !l.is_active) return null;
  const { data: d } = await sb.from("dealers").select("code, name, model, region, is_active").eq("code", l.dealer_code).maybeSingle();
  if (!d || !d.is_active) return null;
  return { link: l as { id: number; token: string; dealer_code: string; rep_code: string | null; is_active: boolean }, dealer: d as { code: string; name: string; model: string | null; region: string | null; is_active: boolean } };
}

/** ร้านที่ผู้ใช้เข้าถึงได้ (admin ทุกร้านที่เปิดอยู่ ; บทบาทอื่นตาม allowedDealerCodes) */
export async function accessibleStores(sb: Sb, ctx: AuthContext) {
  let q = sb.from("dealers").select("code, name, model, region").eq("is_active", true).order("name");
  if (ctx.allowedDealerCodes !== "all") {
    if (!ctx.allowedDealerCodes.length) return [];
    q = q.in("code", ctx.allowedDealerCodes);
  }
  const { data } = await q.limit(500);
  return (data ?? []) as { code: string; name: string; model: string | null; region: string | null }[];
}
/** บทบาทที่เห็นแบบประเมินของร้านได้ */
export const surveyRoleOk = (ctx: AuthContext) => ctx.allowedDealerCodes === "all" || (ctx.allowedDealerCodes.length > 0 && ["dealer", "sales", "area", "coach", "re", "area_head", "admin"].includes(ctx.role));

export const ipOf = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "x";
export const hashIp = (ip: string) => createHash("sha256").update(`survey|${process.env.SUPABASE_SERVICE_ROLE_KEY ?? "salt"}|${ip}`).digest("hex").slice(0, 32);
export const bkkNow = (d = new Date()) => new Date(d.getTime() + 7 * 3600000);

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");
const int = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
/** ตรวจ + ทำความสะอาดคำตอบ (ไม่เชื่อค่าจาก client) */
export function validateAnswers(b: Record<string, unknown>): { ok: true; a: SurveyAnswers } | { ok: false; error: string } {
  const pick = (v: unknown, allowed: readonly string[]) => (Array.isArray(v) ? [...new Set(v.map(String))].filter((x) => allowed.includes(x)) : []);
  const purposes = pick(b.purposes, PURPOSES), products = pick(b.products, PRODUCTS);
  if (!purposes.length) return { ok: false, error: "กรุณาเลือกวัตถุประสงค์ในการเข้ามาใช้บริการ" };
  if (!products.length) return { ok: false, error: "กรุณาเลือกสินค้าหรือบริการที่สนใจ" };
  const rIn = (b.r ?? {}) as Record<string, unknown>;
  const r = {} as SurveyAnswers["r"];
  for (const q of RATING_QS) { const n = int(rIn[q.key], 1, 5); if (n == null) return { ok: false, error: "กรุณาให้คะแนนให้ครบทุกข้อ" }; r[q.key] = n; }
  const usedEstimate = b.usedEstimate === true;
  if (b.usedEstimate !== true && b.usedEstimate !== false) return { ok: false, error: "กรุณาเลือกว่าใช้บริการถอดแบบประมาณการหรือไม่" };
  const est = usedEstimate ? int(b.est, 1, 5) : 0;
  if (usedEstimate && est == null) return { ok: false, error: "กรุณาให้คะแนนการถอดแบบ/ประมาณการ" };
  const overall = int(b.overall, 1, 5), refer = int(b.refer, 1, 10);
  if (overall == null || refer == null) return { ok: false, error: "กรุณาให้คะแนนภาพรวมและโอกาสแนะนำต่อ" };
  if (typeof b.contactOk !== "boolean") return { ok: false, error: "กรุณาเลือกว่าสะดวกให้ติดต่อกลับหรือไม่" };
  const contactOk = b.contactOk;
  let name = "", phone = "";
  if (contactOk) {
    name = clean(b.name, 100);
    phone = String(b.phone ?? "").replace(/\D/g, "");
    if (name.length < 2) return { ok: false, error: "กรุณาใส่ชื่อ-นามสกุล" };
    if (!/^0\d{8,9}$/.test(phone)) return { ok: false, error: "เบอร์ติดต่อไม่ถูกต้อง (ตัวเลข 9-10 หลัก ขึ้นต้นด้วย 0)" };
    if (b.consent !== true) return { ok: false, error: "กรุณาติ๊กยินยอมให้ติดต่อกลับ" };
  }
  return { ok: true, a: { purposes, products, r, usedEstimate, est: est ?? 0, overall, refer, impress: clean(b.impress, 1500), improve: clean(b.improve, 1500), contactOk, name, phone, consent: contactOk } };
}
export const cleanSource = (v: unknown): SurveySource => (SURVEY_SOURCES as string[]).includes(String(v)) ? (String(v) as SurveySource) : "other";
export const cleanJob = (v: unknown) => { const s = clean(v, 40).toUpperCase(); return /^[A-Z0-9_-]{4,40}$/.test(s) ? s : null; };

/** แถว cust_sat_lines (สเกล 10 เหมือนข้อมูลเดิม) */
export function custSatRow(a: SurveyAnswers, d: { code: string; name: string; region: string | null }, responseId: string, now = new Date()) {
  const b = bkkNow(now).toISOString();
  const overall = to10(a.overall);
  return {
    source_key: `app:${responseId}`, survey_response_id: responseId,
    period: b.slice(0, 7), eval_date: b.slice(0, 10),
    dealer_code: d.code, dealer_name: d.name, region: d.region,
    purpose: a.purposes.join(", "), product: a.products.join(", "),
    overall, pct: overall / 10,
    q_welcome: to10(a.r.welcome), q_recommend: to10(a.r.recommend), q_inform: to10(a.r.inform), q_ontime: to10(a.r.ontime),
    use_estimate: a.usedEstimate ? "ใช้บริการ" : "ไม่ได้ใช้บริการ",
    q_estimate: a.usedEstimate ? to10(a.est) : null, q_refer: a.refer,
    impress_text: a.impress || null, improve_text: a.improve || null,
    source_sheet: SOURCE_SHEET, source_file: "app:survey",
  };
}
