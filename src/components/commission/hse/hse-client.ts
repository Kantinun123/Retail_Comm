"use client";
/* HSE Rewarding — ฝั่ง client: ชนิดข้อมูลจาก /api/hse + เรียก action + คำนวณตัวอย่างหลังปรับ (สูตรเดียวกับ src/lib/server/hse.ts finalOf) */

export type Stage = "draft" | "review" | "locked" | "published";
export type PayStatus = "pay" | "nopay" | "hold";
export interface Rules {
  intake: { s1: number; s2: number; r1: number; r2: number; requireProduct?: boolean };
  quality: { std: number; top2: number; resp: number; reward: number };
  sales: { s1: number; s2: number; p1: number; p2: number };
  merge?: Record<string, string>;
}
export interface Metrics {
  intake: number; intakeAll: number; intakeMonths: Record<string, number>; k1: number; r1: number;
  std: number | null; stdMonths: number; top2: number | null; csat: number; served: number; resp: number | null; k2: boolean; r2: number;
  product: number; productAll: number; productG5: Record<string, number>; service: number; serviceBy: Record<string, number>;
  sales: number; k3: number; r3: number; total: number;
}
export interface Override { k1: number | null; k2: boolean | null; k3: number | null; r3_amount: number | null; status: PayStatus | null; updated_by?: string | null; updated_at?: string | null }
export interface Final { k1: number; k2: boolean; k3: number; r1: number; r2: number; r3: number; sysTotal: number; total: number; status: PayStatus; adjusted: boolean }
export interface StoreRow { code: string; name: string; region: string | null; metrics: Metrics; override?: Override | null; final: Final }
export interface LogRow { id: number; dealer_code: string | null; action: string; change: string | null; reason: string | null; by_email: string | null; at: string }
export interface Round { id: number; code: string; name: string; period_from: string; period_to: string; stage: Stage; rules: Rules; computed_at: string | null; data_through: string | null; locked_at: string | null; locked_by: string | null; published_at: string | null; published_by: string | null; notify_on_publish: boolean; dealer_progress?: boolean; dealer_money?: boolean }
/** prelim = ร้านค้ากำลังดูระหว่างรอบ (ค่าระบบ ยังไม่ใช่ผลจริง) ; showMoney = แสดงตัวเลขเงินได้ */
export interface HseData { ok: true; visible: boolean; access?: "admin" | "viewer" | "dealer"; prelim?: boolean; showMoney?: boolean; round?: Round; canEdit?: boolean; stores?: StoreRow[]; log?: LogRow[] }
/** วันที่เหลือจนสิ้นเดือน period_to (YYYY-MM) นับวันนี้ด้วย ; เลยแล้ว = 0 */
export function daysLeft(periodTo: string): number {
  const [y, m] = periodTo.split("-").map(Number);
  const end = new Date(y, m, 0, 23, 59, 59);
  return Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86400000));
}
export const thDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "–");

export const STAGES: { k: Stage; label: string; desc: string }[] = [
  { k: "draft", label: "ร่าง", desc: "Admin คำนวณจากข้อมูลล่าสุด · Area / Coach ยังไม่เห็น" },
  { k: "review", label: "ตรวจสอบ", desc: "Admin / Area / Coach เช็ค · Admin ปรับ + ใส่เหตุผล" },
  { k: "locked", label: "ล็อกผล", desc: "หลังข้อมูล ธ.ค. ครบ · ตัวเลขหยุดนิ่ง · ออก Excel" },
  { k: "published", label: "เผยแพร่", desc: "Admin กดเผยแพร่เอง · ร้านค้าเห็นผลและยอดเงิน" },
];

export async function fetchHse(round?: string): Promise<HseData | { ok: false; error: string; status?: number }> {
  const res = await fetch(`/api/hse${round ? `?round=${encodeURIComponent(round)}` : ""}`, { cache: "no-store" });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? `HTTP ${res.status}`, status: res.status };
  return j as HseData;
}
export async function hseAction(body: Record<string, unknown>): Promise<{ ok: true; [k: string]: unknown } | { ok: false; error: string }> {
  const res = await fetch("/api/hse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? `HTTP ${res.status}` };
  return j;
}

const r1Of = (k: number, R: Rules) => (k === 2 ? R.intake.r2 : k === 1 ? R.intake.r1 : 0);
const r3Of = (k: number, sales: number, R: Rules) => Math.round(sales * (k === 2 ? R.sales.p2 : k === 1 ? R.sales.p1 : 0) * 100) / 100;
/** ตัวอย่างผลหลังปรับ (ก่อนกดบันทึก) — server คำนวณซ้ำด้วยสูตรเดียวกัน */
export function previewFinal(m: Metrics, R: Rules, o: Partial<Override>): Final {
  const k1 = o.k1 ?? m.k1, k2 = o.k2 ?? m.k2, k3 = o.k3 ?? m.k3;
  const r1 = r1Of(k1, R), r2 = k2 ? R.quality.reward : 0;
  const r3 = o.r3_amount !== null && o.r3_amount !== undefined ? Number(o.r3_amount) : r3Of(k3, m.sales, R);
  const status = o.status ?? (r1 + r2 + r3 > 0 ? "pay" : "nopay");
  const adjusted = [o.k1, o.k2, o.k3, o.r3_amount, o.status].some((v) => v !== null && v !== undefined);
  return { k1, k2, k3, r1, r2, r3, sysTotal: m.total, total: status === "pay" ? r1 + r2 + r3 : 0, status, adjusted };
}

export const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
export const mb = (n: number) => `${(n / 1e6).toLocaleString("th-TH", { maximumFractionDigits: 2 })} MB`;
export const thDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–");
export const stepLabel = (k: number) => (k === 2 ? "Step 2" : k === 1 ? "Step 1" : "ไม่ผ่าน");

/** ใกล้ถึง Step ถัดไป (ช่วยผลักดัน) */
export function nearNext(m: Metrics, R: Rules): string[] {
  const out: string[] = [];
  if (m.intake < R.intake.s1 && m.intake >= R.intake.s1 * 0.8) out.push(`แบบรับเข้าอีก ${R.intake.s1 - m.intake} แบบถึง Step 1`);
  else if (m.intake >= R.intake.s1 && m.intake < R.intake.s2 && m.intake >= R.intake.s2 * 0.8) out.push(`แบบรับเข้าอีก ${R.intake.s2 - m.intake} แบบถึง Step 2`);
  if (m.sales < R.sales.s1 && m.sales >= R.sales.s1 * 0.8) out.push(`ยอดขายอีก ${mb(R.sales.s1 - m.sales)} ถึง Step 1`);
  else if (m.sales >= R.sales.s1 && m.sales < R.sales.s2 && m.sales >= R.sales.s2 * 0.8) out.push(`ยอดขายอีก ${mb(R.sales.s2 - m.sales)} ถึง Step 2`);
  if (!m.k2 && (m.std ?? 0) >= R.quality.std * 100 && (m.top2 ?? 0) >= R.quality.top2 * 100 && (m.resp ?? 0) < R.quality.resp * 100) out.push(`อัตราตอบแบบประเมิน ${m.resp ?? 0}% (ต้อง ${R.quality.resp * 100}%)`);
  return out;
}
