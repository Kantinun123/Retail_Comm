import { createHmac, timingSafeEqual } from "node:crypto";
/**
 * ดูในฐานะผู้ใช้ (Admin view-as) — อ่านอย่างเดียว
 * - cookie httpOnly `rc_view_as` = base64url(JSON payload) + "." + HMAC-SHA256 (กุญแจสร้างจาก SUPABASE_SERVICE_ROLE_KEY)
 * - ผูกกับ admin ที่เริ่ม (a) : admin คนอื่น / ผู้ใช้อื่นใช้ cookie นี้ไม่ได้
 * - หมดอายุ: ไม่ได้ใช้งาน 60 นาที (proxy ต่ออายุ cookie ทุก request) และไม่เกิน 8 ชั่วโมงนับจากเริ่ม
 * - คำสั่งเขียน (/api/* ที่ไม่ใช่ GET) ถูกปฏิเสธที่ src/proxy.ts ระหว่างมี cookie นี้
 */
export const VIEW_AS_COOKIE = "rc_view_as";
export const VIEW_AS_IDLE_SECONDS = 60 * 60;
const MAX_MS = 8 * 60 * 60 * 1000;

export interface ViewAsPayload {
  /** admin user id */
  a: string;
  /** target user id */
  t: string;
  /** เริ่มเมื่อ (ms) */
  s: number;
  /** id ใน admin_view_as_log */
  l: number | null;
}

/** อีเมลที่ใช้ "ดูในฐานะผู้ใช้" ได้ (ค่าเริ่มต้น = ผู้ดูแลหลัก + หัวหน้าผู้ดูแล ; ตั้ง env VIEW_AS_EMAILS คั่นด้วย , จะแทนที่รายการนี้ทั้งหมด) ; ต้องเป็น admin ที่ approved ด้วย */
export function canUseViewAs(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = (process.env.VIEW_AS_EMAILS ?? "kantinkn@scg.com,chompoow@scg.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.toLowerCase());
}

function key(): Buffer {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");
  return createHmac("sha256", "rc-view-as-v1").update(base).digest();
}
const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function encodeViewAs(p: ViewAsPayload): string {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** ถอด + ตรวจลายเซ็น + อายุ ; ผิดอย่างใดอย่างหนึ่ง = null */
export function decodeViewAs(raw: string | undefined | null): ViewAsPayload | null {
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  let expected: string;
  try {
    expected = sign(body);
  } catch {
    return null;
  }
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ViewAsPayload;
    if (!p?.a || !p?.t || typeof p.s !== "number") return null;
    if (Date.now() - p.s > MAX_MS) return null;
    return p;
  } catch {
    return null;
  }
}

export const viewAsCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: VIEW_AS_IDLE_SECONDS,
};

/** บทบาทที่ดูในฐานะ "ร้านค้า" ของร้านที่ตัวเองดูแลได้ (อ่านอย่างเดียว) */
export const AREA_VIEW_AS_ROLES = new Set(["area", "coach", "re", "area_head"]);
/** กติกา: Area/Coach/RE/หัวหน้า Area ดูได้เฉพาะบัญชีร้านค้า (dealer) ของร้านที่อยู่ในสิทธิ์ ; บัญชีทดสอบของร้านดูได้เมื่อผู้ดูเป็นบัญชีทดสอบเท่านั้น */
export function areaMayViewAs(
  real: { role: string; allowedDealerCodes: "all" | string[]; isTest: boolean },
  target: { role: string | null; dealer_code: string | null; is_test: boolean | null },
): boolean {
  if (!AREA_VIEW_AS_ROLES.has(real.role)) return false;
  if (target.role !== "dealer" || !target.dealer_code) return false;
  if (real.allowedDealerCodes !== "all" && !real.allowedDealerCodes.includes(target.dealer_code)) return false;
  if (target.is_test === true && !real.isTest) return false;
  return true;
}