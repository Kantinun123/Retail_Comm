"use client";
/* ขอลิงก์ชำระเงิน Sfinpay — client: เรียก API + อัปโหลดหลักฐาน */
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fileToResizedBlob } from "./image";
import type { PaylinkStatus, SaleType, Method } from "./paylink-shared";
export * from "./paylink-shared";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const j = (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as T & { ok?: boolean; error?: string };
  if (!res.ok || j.ok === false) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}
const post = <T>(url: string, body: unknown) => getJson<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export type PaylinkRole = "sales" | "sale_admin" | "admin" | "viewer" | "none";
export interface PaylinkListItem {
  id: number; reqNo: string; isTest: boolean; status: PaylinkStatus; soNo: string; projectNo: string; saleType: string;
  custName: string; amount: number; total: number; inst: number; insts: number; dueDate: string;
  requesterId: string; requesterName: string; dealerName: string | null; adminId: string | null; adminName: string | null;
  lastKind: "first" | "relink" | "next" | null; lastRound: number | null; lastReason: string | null; expiresAt: string | null;
  createdAt: string; updatedAt: string;
}
export interface PaylinkCaps { claim: boolean; release: boolean; sendLink: boolean; fixLink: boolean; paid: boolean; relink: boolean; next: boolean; cancel: boolean }
export interface PaylinkLink {
  id: number; round: number; inst: number; kind: "first" | "relink" | "next"; reason: string | null; msg: string | null; ref: string; amount: number;
  askedAt: string; sentAt: string | null; expiresAt: string | null; paidAt: string | null; link: string | null; proof: { name: string; url: string } | null;
}
export interface PaylinkDetail {
  role: PaylinkRole; sensitive: boolean; caps: PaylinkCaps;
  request: {
    id: number; reqNo: string; isTest: boolean; status: PaylinkStatus; projectNo: string; soNo: string; saleType: SaleType; saleTypeLabel: string; solution: string;
    custName: string; custPhone: string; custType: "person" | "company"; taxId: string | null; dueDate: string; method: Method; wht: boolean;
    total: number; pcts: number[]; inst: number; amounts: number[]; adminId: string | null; adminName: string | null; createdAt: string; closedAt: string | null;
  };
  requester: { name: string | null; phone: string; email: string | null; dealerCode: string | null; dealerName: string | null; model: string | null; region: string | null; areas: string[] };
  links: PaylinkLink[];
  events: { at: string; who: string | null; kind: string; text: string | null; tone: string | null }[];
}
export interface LookupOrder {
  so: string; project: string; solution: string | null; rudySaleType: string | null; saleType: SaleType | "survey" | null;
  custName: string | null; custType: "person" | "company"; taxId: string | null; amount: number | null; planInstallment: number; phone: string | null;
}
export interface PaylinkInput {
  projectNo: string; soNo: string; saleType: SaleType | ""; solution: string; custName: string; custPhone: string; custType: "person" | "company";
  taxId: string; dueDate: string; method: Method; wht: boolean; total: number; pcts: number[];
}

export const fetchPaylinkList = () => getJson<{ role: PaylinkRole; me: string; enabled: boolean; items: PaylinkListItem[] }>("/api/paylink");
export const fetchPaylink = (id: number) => getJson<PaylinkDetail>(`/api/paylink/${id}`);
export const lookupPaylink = (q: string) => getJson<{ orders: LookupOrder[] }>(`/api/paylink/lookup?q=${encodeURIComponent(q)}`);
export const createPaylink = (body: PaylinkInput) => post<{ id: number; reqNo: string }>("/api/paylink", body);
export const paylinkAction = (id: number, body: Record<string, unknown>) => post<{ ok: true }>(`/api/paylink/${id}`, body);

/** อัปโหลดหลักฐานการชำระตรงเข้า Storage (รูปย่อ 2000px ; PDF ส่งตามเดิม) */
export async function uploadPaylinkProof(file: File, requestId: number): Promise<{ path: string; name: string }> {
  let blob: Blob = file;
  let name = file.name;
  let mime = file.type || "application/octet-stream";
  if (/^image\/(jpeg|png|webp)$/.test(mime)) {
    blob = await fileToResizedBlob(file, 2000, 0.85);
    mime = "image/jpeg";
    name = name.replace(/\.[^.]+$/, "") + ".jpg";
  }
  if (blob.size > 10 * 1024 * 1024) throw new Error("ไฟล์ใหญ่เกิน 10MB");
  const sign = await post<{ path: string; token: string }>("/api/paylink/upload", { requestId, name, size: blob.size, mime });
  const { error } = await createClient().storage.from("paylink-files").uploadToSignedUrl(sign.path, sign.token, blob, { contentType: mime });
  if (error) throw new Error(`อัปโหลดไม่สำเร็จ (${error.message})`);
  return { path: sign.path, name };
}

/** เปิดใช้สำหรับผู้ใช้นี้ไหม (ซ่อนทางเข้าในหน้าเครื่องมือ / หน้าหลักจนกว่าเปิด) — เรียก API ครั้งเดียวต่อการเปิดแอป */
let accessCache: Promise<boolean> | null = null;
export function usePaylinkEnabled(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let stop = false;
    accessCache ??= fetch("/api/paylink", { cache: "no-store" }).then((r) => r.json()).then((j) => !!(j.ok && j.enabled)).catch(() => false);
    accessCache.then((v) => !stop && setOn(v));
    return () => { stop = true; };
  }, []);
  return on;
}

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export function dateTh(iso: string | null | undefined, time = false): string {
  if (!iso) return "-";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T00:00:00") : new Date(iso);
  const s = `${d.getDate()} ${TH_MONTH[d.getMonth()]} ${String((d.getFullYear() + 543) % 100).padStart(2, "0")}`;
  return time ? `${s} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : s;
}
/** วันที่เหลือ (ปัดลง) — ติดลบ = เลยแล้ว */
export const daysLeft = (iso: string) => Math.floor((new Date(iso).getTime() - Date.now()) / 86400000);
