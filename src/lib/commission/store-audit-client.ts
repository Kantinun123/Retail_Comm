import type { EvalRole } from "./store-audit-items";

/* ตัวเรียก API ประเมินร้านค้า 2027 ฝั่งเบราว์เซอร์ */
export interface AuditEmpInfo { rep: string; name: string; nickname: string | null; photo: string | null; role: EvalRole | null; startDate: string | null; absent: boolean; snapshotRole: EvalRole | null }
export interface AuditAnsRow { item_id: string; emp_rep: string; ans: "p" | "f" | null; comment: string | null }
export interface AuditPhotoRow { id: number; item_id: string; emp_rep: string }
export interface AuditSubInfo { id: number; status: "draft" | "submitted"; by: string | null; at: string | null; mine: boolean; role?: string | null }
export interface AuditData {
  ok: boolean; error?: string;
  mode: "trial" | "live"; trial: boolean; period: string; closesOn: string; closed: boolean; canPrev: boolean; prevPeriod: string;
  side: "dealer" | "area" | "admin" | "view" | "se";
  dealer: { code: string; name: string; model: string | null; region: string | null };
  emps: AuditEmpInfo[];
  dealerSub: AuditSubInfo | null; areaSub: AuditSubInfo | null;
  dealerData: { answers: AuditAnsRow[]; photos: AuditPhotoRow[] } | null;
  areaData: { answers: AuditAnsRow[]; photos: AuditPhotoRow[] } | null;
  findings: AuditFinding[]; coachNotes: { item: string; comment: string | null }[];
  score: { total: number; storePts: number; staffPts: number; byItem: Record<string, number>; areaMissing: boolean; dealerMissing: boolean } | null;
}
export interface AuditFinding { id: number; item_id: string; status: "open" | "evidence" | "approved" | "rejected" | "expired"; due_on: string; store_note: string | null; evidence_at: string | null; decided_name: string | null; decided_at: string | null; decision_note: string | null; foundPhotos: number[]; evidencePhotos: number[] }
export interface AuditListStore { code: string; name: string; model: string | null; region: string | null; dealerStatus: string | null; areaStatus: string | null; areaBy: string | null; thirdCount: number; openFindings: number; total: number | null }
export interface AuditList { ok: boolean; error?: string; mode: "trial" | "live"; trial: boolean; period: string; closesOn: string; closed: boolean; prevPeriod: string | null; stores: AuditListStore[] }

async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const body = (await r.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
  if (r.status === 401) return { ok: false, error: "กรุณาเข้าสู่ระบบด้วยบัญชีจริง" } as T;
  return body;
}
export const fetchAudit = (dealer: string, period?: string) => j<AuditData>(`/api/store-audit?dealer=${encodeURIComponent(dealer)}${period ? `&period=${period}` : ""}`);
export const fetchAuditList = (period?: string) => j<AuditList>(`/api/store-audit/list${period ? `?period=${period}` : ""}`);

export interface SaveBody {
  dealer: string; period: string; source: "dealer" | "area"; action?: "save" | "submit" | "reopen";
  answers?: { item: string; emp?: string; ans?: "p" | "f" | null; comment?: string | null }[];
  emps?: { rep: string; role: EvalRole; absent?: boolean }[];
}
export const saveAudit = (b: SaveBody) => j<{ ok: boolean; error?: string; errors?: string[]; more?: number; status?: string }>("/api/store-audit", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });

/** ย่อรูป (ด้านยาว 1280px, JPEG) ก่อนอัปโหลด */
export async function resizeForUpload(file: File, maxDim = 1280, q = 0.8): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("อ่านรูปไม่ได้")); i.src = url; });
    const s = Math.min(1, maxDim / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("ย่อรูปไม่ได้"))), "image/jpeg", q));
  } finally { URL.revokeObjectURL(url); }
}
export async function uploadAuditPhoto(p: { dealer: string; period: string; source: "dealer" | "area"; item: string; emp?: string; file: File }) {
  const blob = await resizeForUpload(p.file);
  const f = new FormData();
  f.set("dealer", p.dealer); f.set("period", p.period); f.set("source", p.source); f.set("item", p.item); f.set("emp", p.emp ?? "");
  f.set("file", new File([blob], "photo.jpg", { type: "image/jpeg" }));
  try {
    const pos = await new Promise<GeolocationPosition | null>((res) => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(res, () => res(null), { timeout: 2500, maximumAge: 60000 }); });
    if (pos) { f.set("lat", String(pos.coords.latitude)); f.set("lng", String(pos.coords.longitude)); }
  } catch { /* ไม่มีตำแหน่งก็อัปโหลดได้ */ }
  const r = await fetch("/api/store-audit/photo", { method: "POST", body: f });
  return (await r.json().catch(() => ({ ok: false, error: "อัปโหลดไม่สำเร็จ" }))) as { ok: boolean; id?: number; error?: string };
}
export const deleteAuditPhoto = async (id: number) => (await (await fetch(`/api/store-audit/photo?id=${id}`, { method: "DELETE" })).json().catch(() => ({ ok: false }))) as { ok: boolean };
export const auditPhotoUrl = (id: number) => `/api/store-audit/photo?id=${id}`;

export const fetchAuditAdmin = () => j<{ ok: boolean; error?: string; mode: "trial" | "live"; thirdPass: string; liveFrom: string; trial: { submissions: number; photos: number; findings: number } }>("/api/store-audit/admin");
export const auditAdminAction = (action: "cleanup" | "go-live" | "back-to-trial" | "rotate-pass") => j<{ ok: boolean; error?: string; deleted?: { submissions: number; files: number }; mode?: string; thirdPass?: string }>("/api/store-audit/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
export const monthTH = (period: string) => new Date(`${period}-01T00:00:00`).toLocaleDateString("th-TH", { month: "long", year: "numeric" });

export async function uploadFindingPhoto(findingId: number, file: File) {
  const blob = await resizeForUpload(file);
  const f = new FormData();
  f.set("finding", String(findingId));
  f.set("file", new File([blob], "photo.jpg", { type: "image/jpeg" }));
  const r = await fetch("/api/store-audit/photo", { method: "POST", body: f });
  return (await r.json().catch(() => ({ ok: false, error: "อัปโหลดไม่สำเร็จ" }))) as { ok: boolean; id?: number; error?: string };
}
export const findingAction = (id: number, action: "evidence" | "approve" | "reject", note?: string) =>
  j<{ ok: boolean; error?: string; status?: string }>("/api/store-audit/finding", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action, note }) });