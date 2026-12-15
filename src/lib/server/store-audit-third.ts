import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { ITEMS, SIDE_OF, todayTH } from "@/lib/commission/store-audit-items";
import { pushToUser } from "@/lib/server/push";
import { getMode, type Sb } from "@/lib/server/store-audit";

/** ผู้ตรวจภายนอก (ทีมส่วนกลาง SCG) : ไม่ต้อง login ใช้รหัสผ่านทีม (หมุนทุกเดือน) แลกโทเค็นอายุ 12 ชม. */
const TTL = 12 * 3600 * 1000;
const RADIUS_M = 500;
export const THIRD_ITEMS = ITEMS.filter((i) => i.third);
export const FIX_DAYS = 14;
const CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const key = () => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "dev").update("store-audit-third").digest();
const sign = (s: string) => createHmac("sha256", key()).update(s).digest("base64url");
const passTag = (p: string) => createHmac("sha256", key()).update("p:" + p).digest("hex").slice(0, 10);

export async function getPass(sb: Sb) {
  const { data } = await sb.from("sa_config").select("value").eq("key", "third_pass").maybeSingle();
  return (data?.value as string | undefined) ?? "";
}
export function newPass() { return Array.from({ length: 8 }, () => CHARS[randomInt(CHARS.length)]).join(""); }

export function makeToken(pass: string) {
  const body = Buffer.from(JSON.stringify({ e: Date.now() + TTL, p: passTag(pass) })).toString("base64url");
  return `${body}.${sign(body)}`;
}
export async function verifyToken(sb: Sb, token: string | null | undefined) {
  if (!token) return false;
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { e: number; p: string };
    const pass = await getPass(sb);
    return !!pass && p.e > Date.now() && p.p === passTag(pass);
  } catch { return false; }
}
export function checkPass(input: string, pass: string) {
  const a = Buffer.from(input.trim().toUpperCase()), b = Buffer.from(pass.toUpperCase());
  return !!pass && a.length === b.length && timingSafeEqual(a, b);
}

// กันเดารหัส: ผิดเกิน 10 ครั้งใน 15 นาที (ต่อ IP, ในหน่วยความจำของ instance) = ปฏิเสธชั่วคราว
const fails = new Map<string, { n: number; t: number }>();
export function throttled(ip: string) { const f = fails.get(ip); return !!f && Date.now() - f.t < 15 * 60000 && f.n >= 10; }
export function noteFail(ip: string) { const f = fails.get(ip); fails.set(ip, f && Date.now() - f.t < 15 * 60000 ? { n: f.n + 1, t: f.t } : { n: 1, t: Date.now() }); }

export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}
export { RADIUS_M };

export function addDays(day: string, n: number) { const d = new Date(`${day}T00:00:00+07:00`); d.setUTCDate(d.getUTCDate() + n); return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok" }).format(d); }

/** ผู้ใช้ที่ต้องรับแจ้งของร้านนี้ (ร้าน + Area/Coach ที่ดูแล) ; โหมดทดลองส่งเฉพาะบัญชีทดสอบ */
export async function storeAudience(sb: Sb, dealer: string, trial: boolean) {
  const ids = new Set<string>();
  const { data: ds } = await sb.from("profiles").select("id, is_test").eq("dealer_code", dealer).eq("status", "approved");
  for (const p of ds ?? []) if (!trial || p.is_test) ids.add(p.id as string);
  const { data: as } = await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", dealer);
  const reps = [...new Set((as ?? []).map((a) => a.rep_code as string))];
  if (reps.length) {
    const { data: ps } = await sb.from("profiles").select("id, is_test").in("rep_code", reps).eq("status", "approved");
    for (const p of ps ?? []) if (!trial || p.is_test) ids.add(p.id as string);
  }
  return [...ids];
}
export async function notifyStore(sb: Sb, dealer: string, trial: boolean, msg: { title: string; body: string; url: string; tag: string }) {
  const ids = await storeAudience(sb, dealer, trial);
  await Promise.all(ids.map((id) => pushToUser(sb, id, msg).catch(() => 0)));
  return ids.length;
}

/** หลังคนนอกส่งผล: ข้อกายภาพที่ไม่ผ่าน = เปิดรายการแก้ไข (14 วัน) ; ข้อพฤติกรรม = คำแนะนำ ถ้าพบซ้ำใน 90 วันจึงเปิดรายการ */
export async function createFindings(sb: Sb, sub: { id: number; dealer_code: string; period: string; is_trial: boolean }, fails: string[]) {
  const made: string[] = [];
  const today = todayTH();
  for (const itemId of fails) {
    const it = ITEMS.find((i) => i.id === itemId);
    if (!it || SIDE_OF(it.g) === undefined) continue;
    if (it.behavior) {
      const since = addDays(today, -90);
      const { data: prev } = await sb.from("sa_submissions").select("id").eq("dealer_code", sub.dealer_code).eq("source", "third").eq("status", "submitted").eq("is_trial", sub.is_trial).neq("id", sub.id).gte("submitted_at", `${since}T00:00:00+07:00`);
      const ids = (prev ?? []).map((p) => p.id as number);
      let again = false;
      if (ids.length) { const { count } = await sb.from("sa_answers").select("id", { count: "exact", head: true }).in("submission_id", ids).eq("item_id", itemId).eq("ans", "f"); again = (count ?? 0) > 0; }
      if (!again) continue;
    }
    // ข้อเดียวกันในเดือนเดียวกันที่ยังรอแก้ไขอยู่ = ไม่เปิดซ้ำ (คนนอกเข้าร้านหลายรอบ)
    const { count: dup } = await sb.from("sa_findings").select("id", { count: "exact", head: true }).eq("dealer_code", sub.dealer_code).eq("period", sub.period).eq("item_id", itemId).eq("is_trial", sub.is_trial).in("status", ["open", "evidence"]);
    if ((dup ?? 0) > 0) continue;
    const { error } = await sb.from("sa_findings").insert({ period: sub.period, dealer_code: sub.dealer_code, third_submission_id: sub.id, item_id: itemId, due_on: addDays(today, FIX_DAYS), is_trial: sub.is_trial });
    if (!error) made.push(itemId);
  }
  if (made.length) await notifyStore(sb, sub.dealer_code, sub.is_trial, { title: "พบข้อที่ต้องแก้ไขจากการตรวจมาตรฐานร้าน", body: `${made.length} ข้อ · แก้ไขและส่งรูปหลักฐานภายใน ${FIX_DAYS} วัน`, url: `/app/store-audit/${sub.dealer_code}`, tag: `sa-finding-${sub.dealer_code}` });
  return made;
}
export { getMode };