/* เบิกอุปกรณ์ + เสื้อ — ชนิดข้อมูล + เรียก API ฝั่งหน้าจอ */
import { createClient } from "@/lib/supabase/client";
import { fileToResizedBlob } from "./image";

export type RqRole = "admin" | "coach" | "area" | "dealer" | "billing" | "none";
export type RqStatus = "pending_area" | "pending_admin" | "shipped" | "backorder" | "received" | "closed_short" | "rejected" | "unavailable" | "cancelled" | "buy_stock" | "buy_draft" | "buy_sent" | "buy_paid";
export type RqKind = "equip" | "shirt" | "support" | "buy" | "central";
export const KIND_LABEL: Record<RqKind, string> = { equip: "ป้าย/อุปกรณ์ให้ร้าน", shirt: "เสื้อให้บุคคล (โควตาฟรี)", support: "เสื้อสนับสนุนผู้บริหาร/ผู้จัดการร้าน (ฟรี)", buy: "ซื้อเสื้อ", central: "เบิกส่วนกลาง (Admin คีย์)" };
export const STATUS_META: Record<RqStatus, { label: string; cls: string }> = {
  pending_area: { label: "รอ Area อนุมัติ", cls: "bg-amber-100 text-amber-800" },
  pending_admin: { label: "รอ Admin จัดส่ง", cls: "bg-sky-100 text-sky-800" },
  shipped: { label: "ส่งมอบแล้ว · รอผู้เบิกยืนยัน", cls: "bg-violet-100 text-violet-800" },
  backorder: { label: "ได้รับบางส่วน · รอส่วนที่ค้าง", cls: "bg-orange-100 text-orange-800" },
  received: { label: "ได้รับครบ · จบงาน", cls: "bg-emerald-100 text-emerald-800" },
  closed_short: { label: "จบงาน (ปิดส่วนที่ค้าง)", cls: "bg-slate-200 text-slate-600" },
  rejected: { label: "Area ไม่อนุมัติ", cls: "bg-rose-100 text-rose-700" },
  unavailable: { label: "สินค้าไม่พอ/ไม่มีสินค้า · จบงาน", cls: "bg-rose-100 text-rose-700" },
  cancelled: { label: "ยกเลิก", cls: "bg-slate-200 text-slate-500" },
  buy_stock: { label: "สต็อกไม่พอ · รอ Admin ยืนยันสต็อก", cls: "bg-rose-100 text-rose-700" },
  buy_draft: { label: "ใบเสนอราคาพร้อม · รอโค้ชส่งให้ร้าน", cls: "bg-amber-100 text-amber-800" },
  buy_sent: { label: "ส่งใบเสนอราคาแล้ว · รอร้านโอนเงิน", cls: "bg-sky-100 text-sky-800" },
  buy_paid: { label: "ร้านแนบสลิปแล้ว · รอบัญชีตรวจ", cls: "bg-violet-100 text-violet-800" },
};
export const EXCHANGE_WHY = "เปลี่ยนไซส์ (ใส่ไม่ได้)";
export const SUPPORT_MAX = 4;
export const REASONS: Record<"equip" | "central" | "shirt" | "support" | "buy", string[]> = {
  buy: ["ซื้อเพิ่ม (เกินโควตาฟรี)", "ร้านซื้อให้พนักงาน", "อื่นๆ (ระบุเอง)"],
  shirt: ["โควตาเสื้อฟรีประจำปี", "พนักงานใหม่ (โควตาปีแรก)", EXCHANGE_WHY, "อื่นๆ (ระบุเอง)"],
  support: ["สนับสนุนผู้บริหารร้าน", "สนับสนุนผู้จัดการร้าน", "อื่นๆ (ระบุเอง)"],
  equip: ["ปรับโฉมหน้าร้าน", "เปิดร้านใหม่/สาขาใหม่", "ป้ายเสียหาย ขอทดแทน", "งานกิจกรรม/สัมมนาลูกค้า", "อื่นๆ (ระบุเอง)"],
  central: ["ใช้ในงานของหน่วยงานส่วนกลาง", "งานกิจกรรม/สัมมนา", "เปลี่ยนทดแทน/สำรองใช้", "อื่นๆ (ระบุเอง)"],
};
export const OTHER_WHY = "อื่นๆ (ระบุเอง)";

export interface RqCaps { approve: boolean; cancel: boolean; ship: boolean; none: boolean; receive: boolean; closeShort: boolean; stockOk: boolean; sendQuote: boolean; pay: boolean; verify: boolean; receipt: boolean }
export interface RqLine { id: number; sku: string; qty: number; sent: number; who: string | null }
export interface RqItem {
  id: number; req_no: string; kind: RqKind; status: RqStatus; is_test: boolean; requester_id: string; requester_name: string | null;
  dealer_code: string | null; store_label: string | null; purpose: string; ship_method: string; central_name: string | null; central_unit: string | null;
  tracking: string | null; price: number | null; reject_note: string | null; created_at: string; updated_at: string;
  buyer_name?: string | null; buyer_rep?: string | null; hold_until?: string | null; bank?: RqBank | null;
  tax_name?: string | null; tax_id?: string | null; tax_branch?: string | null; tax_addr?: string | null; tax_phone?: string | null;
  slip_note?: string | null; paid_at?: string | null; verified_at?: string | null; verified_by?: string | null; receipt_done?: boolean;
}
export interface RqBank { bank: string; branch: string; accNo: string; accName: string }
export interface RqSettingsLog { id: number; key: string; value: Record<string, unknown>; by_name: string | null; at: string }
export const fetchRqSettings = () => getJson<{ price: number; bank?: RqBank; log?: RqSettingsLog[] }>("/api/rq/settings", { cache: "no-store" });
export const saveRqSettings = (body: { price?: number; bank?: RqBank }) => post<Record<string, never>>("/api/rq/settings", body);
export interface RqListItem extends RqItem { lines: RqLine[]; qtyTotal: number; sentTotal: number; caps: RqCaps }
export interface RqSku { id: string; grp: string; name: string; unit: string; gender: string | null; size: string | null; minStock: number; onHand: number; reserved: number; available: number; active: boolean }
export interface RqDetailLine { id: number; sku: string; name: string; unit: string; qty: number; sent: number; who: string | null }
export interface RqEvent { id: number; at: string; actor_name: string | null; kind: string; text: string | null; tone: "ok" | "warn" | "bad" | null; tracking: string | null }
export interface RqFile { id: number; event_id: number | null; kind: string; name: string | null; size: number | null; created_at: string }
export interface RqDetail { role: RqRole; me: string; item: RqItem; lines: RqDetailLine[]; events: RqEvent[]; files: RqFile[]; caps: RqCaps }
export interface RqMove { id: number; sku_id: string; delta: number; type: string; ref: string | null; by_name: string | null; is_test: boolean; at: string }

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const j = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & T) | null;
  if (!res.ok || !j?.ok) throw new Error(j?.error ?? `เกิดข้อผิดพลาด (${res.status})`);
  return j;
}
const post = <T>(url: string, body: unknown) => getJson<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const fetchRqList = () => getJson<{ role: RqRole; enabled: boolean; show: boolean; me: string; items: RqListItem[] }>("/api/rq", { cache: "no-store" });
export const fetchRqSkus = () => getJson<{ role: RqRole; enabled: boolean; skus: RqSku[] }>("/api/rq?mode=skus", { cache: "no-store" });
export interface RqPerson { repCode: string; name: string; nickname: string | null; position: string | null; isNew: boolean; quota: number; used: number; remaining: number; canShirt: boolean; canSupport: boolean }
export const fetchRqPeople = (dealer: string) => getJson<{ people: RqPerson[] }>(`/api/rq?mode=people&dealer=${encodeURIComponent(dealer)}`, { cache: "no-store" });
export const fetchRq = (id: number) => getJson<RqDetail>(`/api/rq/${id}`, { cache: "no-store" });
export const createRq = (body: Record<string, unknown>) => post<{ id: number; reqNo: string }>("/api/rq", body);
export const rqAction = (id: number, action: string, body: Record<string, unknown> = {}) => post<Record<string, never>>(`/api/rq/${id}`, { action, ...body });
export const fetchRqStock = () => getJson<{ skus: RqSku[]; moves: RqMove[] }>("/api/rq/stock", { cache: "no-store" });
export const rqStockAction = (body: Record<string, unknown>) => post<{ onHand?: number }>("/api/rq/stock", body);
export const rqFileUrl = (id: number) => `/api/rq/file?id=${id}`;

export interface UploadedRqFile { path: string; name: string; size: number; mime: string }
export async function uploadRqFile(file: File): Promise<UploadedRqFile> {
  let blob: Blob = file;
  let name = file.name;
  let mime = file.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp)$/.test(mime)) {
    blob = await fileToResizedBlob(file, 1600, 0.85);
    mime = "image/jpeg";
    name = name.replace(/\.[^.]+$/, "") + ".jpg";
  }
  if (blob.size > 10 * 1024 * 1024) throw new Error(`${file.name}: ไฟล์ใหญ่เกิน 10MB`);
  const sign = await post<{ path: string; token: string }>("/api/rq/upload", { name, size: blob.size, mime });
  const { error } = await createClient().storage.from("rq-files").uploadToSignedUrl(sign.path, sign.token, blob, { contentType: mime });
  if (error) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ (${error.message})`);
  return { path: sign.path, name, size: blob.size, mime };
}
export const dTh = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
export const dtTh = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** ยอดเงินแยก VAT 7% จากราคารวม VAT */
export function vatSplit(total: number) {
  const pre = Math.round((total / 1.07) * 100) / 100;
  return { pre, vat: Math.round((total - pre) * 100) / 100, net: total };
}
export const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DIG = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
const POS = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
function readInt(n: number): string {
  if (n === 0) return "";
  if (n >= 1000000) return readInt(Math.floor(n / 1000000)) + "ล้าน" + readInt(n % 1000000);
  const s = String(n);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i]), p = s.length - i - 1;
    if (d === 0) continue;
    if (p === 0 && d === 1 && s.length > 1) out += "เอ็ด";
    else if (p === 1 && d === 2) out += "ยี่";
    else if (p === 1 && d === 1) out += "";
    else out += DIG[d];
    out += POS[p];
  }
  return out;
}
/** ตัวเลขเป็นคำอ่านบาทไทย เช่น 798 -> เจ็ดร้อยเก้าสิบแปดบาทถ้วน */
export function bahtText(n: number): string {
  const baht = Math.floor(n), st = Math.round((n - baht) * 100);
  if (baht === 0 && st === 0) return "ศูนย์บาทถ้วน";
  return `${baht ? readInt(baht) + "บาท" : ""}${st ? readInt(st) + "สตางค์" : "ถ้วน"}`;
}