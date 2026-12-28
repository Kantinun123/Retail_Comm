/* แจ้งทำแบบประมาณการ Model GT — ชนิดข้อมูล + เรียก API ฝั่งหน้าจอ */
import { createClient } from "@/lib/supabase/client";
import { fileToResizedBlob } from "./image";
import type { Status } from "./gt-shared";
export * from "./gt-shared";

export type GtRole = "shop" | "staff" | "se" | "sa" | "bill" | "admin" | "area" | "none";
export interface GtCaps {
  cancel: boolean; resubmit: boolean; shopApprove: boolean; shopReturn: boolean; staffResubmit: boolean; accept: boolean; reject: boolean; returnShop: boolean; complete: boolean;
  saDownload: boolean; saReturn: boolean; saClose: boolean; bill: boolean; unbill: boolean; docs: boolean; sensitive: boolean;
}
export interface GtItem {
  id: number; reqNo: string; isTest: boolean; status: Status; dealerCode: string; dealerName: string | null;
  requesterId: string; requesterName: string | null; requesterPhone: string | null; requesterEmail: string | null;
  customerName: string | null; customerPhone: string | null; custType: string | null; hbfName: string | null; projectName: string | null;
  subdistrict: string | null; district: string | null; province: string | null; mapLink: string | null; seaDist: string | null; terrain: string | null;
  tilePath: string[]; services: string[]; svcProduct: string | null; svcLump: string | null; svcLumpSub: string | null; svcSolution: string | null;
  solar: string | null; heat: string | null; fascia: string | null; note: string | null;
  fee: number; useCode: boolean; codeInput: string | null; code: string | null; approvedBy: string | null; approvedAt: string | null; slaFrom: string | null;
  createdAt: string; updatedAt: string; rudyNo: string | null; rudyLink: string | null; seNote: string | null; uploadedAt: string | null; rejectReason: string | null;
  dlAt: string | null; dlByName: string | null; closeDate: string | null; billedAt: string | null; billNo: string | null; billedByName: string | null;
  rudy: { found: boolean; closed: boolean; closedDate: string | null; syncedAt: string } | null;
}
export interface GtListItem extends GtItem { retCount: number; caps: GtCaps }
export interface GtFile { id: number; kind: string; name: string; size: number | null; round: number; created_at: string }
export interface GtEvent { at: string; actor_name: string | null; kind: string; text: string | null; tone: "ok" | "warn" | "bad" | null }
export interface GtReturn { id: number; by_role: "se" | "sa" | "shop"; by_name: string | null; items: string[]; note: string; created_at: string; fixed_at: string | null; fix_note: string | null }
export interface GtDetail {
  role: GtRole; me: string; item: GtItem; caps: GtCaps; files: GtFile[]; events: GtEvent[]; returns: GtReturn[];
  codeInfo: { org: string; system: boolean; decidedBy: string | null } | null;
}
export interface GtCode {
  id: number; dealerCode: string; dealerName: string; org: string; reason: string; uses: number; days: number; status: "pending" | "active" | "rejected" | "cancelled";
  code: string | null; expiresAt: string | null; system: boolean; requestedByName: string | null; requestedAt: string; decidedByName: string | null; decidedAt: string | null; note: string | null;
  isTest: boolean; used: number;
}
async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const j = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & T) | null;
  if (!res.ok || !j?.ok) throw new Error(j?.error ?? `เกิดข้อผิดพลาด (${res.status})`);
  return j;
}
const post = <T>(url: string, body: unknown) => getJson<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const fetchGtList = (card = false) => getJson<{ role: GtRole; me: string; enabled: boolean; show: boolean; dealerName: string | null; user: { name: string; phone: string; email: string } | null; items: GtListItem[] }>(`/api/gt${card ? "?mode=card" : ""}`, { cache: "no-store" });
export const fetchGt = (id: number) => getJson<GtDetail>(`/api/gt/${id}`, { cache: "no-store" });
export const gtAction = (id: number, action: string, body: Record<string, unknown> = {}) => post<{ id?: number }>(`/api/gt/${id}`, { action, ...body });
export const createGt = (body: Record<string, unknown>) => post<{ id: number; reqNo: string }>("/api/gt", body);
export const fetchGtCodes = () => getJson<{ role: GtRole; canApprove: boolean; items: GtCode[]; shops: { code: string; name: string }[] }>("/api/gt/codes", { cache: "no-store" });
export const gtCodeAction = (action: string, body: Record<string, unknown> = {}) => post<{ id?: number; code?: string; code2?: { code: string; left: number; expiresAt: string | null; system: boolean; org: string; decidedBy: string | null } }>("/api/gt/codes", { action, ...body });
export const validateGtCode = (code: string) => post<{ code: { code: string; left: number; expiresAt: string | null; system: boolean; org: string; decidedBy: string | null } }>("/api/gt/codes", { action: "validate", code });
export const gtFileUrl = (id: number, download = false) => `/api/gt/file?id=${id}${download ? "&download=1" : ""}`;

export interface UploadedGtFile { kind: string; path: string; name: string; size: number; mime: string }
export async function uploadGtFile(file: File, kind: string): Promise<UploadedGtFile> {
  let blob: Blob = file;
  let name = file.name;
  let mime = file.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp)$/.test(mime)) {
    blob = await fileToResizedBlob(file, 2000, 0.85);
    mime = "image/jpeg";
    name = name.replace(/\.[^.]+$/, "") + ".jpg";
  }
  if (blob.size > 10 * 1024 * 1024) throw new Error(`${file.name}: ไฟล์ใหญ่เกิน 10MB`);
  const sign = await post<{ path: string; token: string }>("/api/gt/upload", { kind, name, size: blob.size, mime });
  const { error } = await createClient().storage.from("gt-files").uploadToSignedUrl(sign.path, sign.token, blob, { contentType: mime });
  if (error) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ (${error.message})`);
  return { kind, path: sign.path, name, size: blob.size, mime };
}
export const sourceLine = (it: GtItem) => `${it.subdistrict ? `ต./แขวง ${it.subdistrict} ` : ""}${it.district ? `อ./เขต ${it.district} ` : ""}${it.province ? `จ.${it.province}` : ""}`.trim();
