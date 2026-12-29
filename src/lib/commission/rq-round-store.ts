/* รอบสั่งเสื้อประจำปี — ชนิดข้อมูล + เรียก API */
import type { RqPerson } from "./rq-store";

export type RoundRole = "admin" | "coach" | "area" | "se" | "none";
export type AnswerStatus = "answered" | "approved" | "later" | "skipped" | "ordered" | "distributed";
export interface SizeQty { sku: string; qty: number }
export interface RoundInfo { id: number; title: string; year: number; status: "open" | "closed"; final_cutoff: string | null; created_at: string }
export interface RoundAnswer { id: number; rep_code: string; dealer_code: string | null; sizes: SizeQty[]; status: AnswerStatus; note: string | null; answered_by_coach: boolean; answered_at: string; batch_no: number | null; request_id: number | null }
export interface RoundSku { id: string; grp: string; size: string; gender: string | null }
export interface RoundPerson extends RqPerson { answer: RoundAnswer | null }
export interface RoundStore { code: string; name: string; people: RoundPerson[] }
export interface AdminStore { code: string; name: string; total: number; answered: number; approved: number; later: number; skipped: number; ordered: number }
export interface BatchInfo { no: number; cutAt: string; people: number; qty: number; distributed: number }
export interface RoundData {
  role: RoundRole; enabled: boolean; round: RoundInfo | null; skus?: RoundSku[]; batches?: { no: number; cut_at: string }[];
  me?: RqPerson | null; answer?: RoundAnswer | null;
  stores?: (RoundStore | AdminStore)[];
  counts?: { answered: number; approved: number; later: number; skipped: number; ordered: number; qty: number }; eligible?: number; batchInfo?: BatchInfo[];
}

export const ANSWER_META: Record<AnswerStatus, { label: string; cls: string }> = {
  answered: { label: "ตอบแล้ว · รอโค้ชอนุมัติ", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "โค้ชอนุมัติแล้ว", cls: "bg-emerald-100 text-emerald-800" },
  later: { label: "ตามหลัง", cls: "bg-sky-100 text-sky-800" },
  skipped: { label: "ข้ามรอบนี้", cls: "bg-slate-200 text-slate-600" },
  ordered: { label: "ตัดรอบสั่งแล้ว", cls: "bg-violet-100 text-violet-800" },
  distributed: { label: "สร้างใบจัดส่งแล้ว", cls: "bg-indigo-100 text-indigo-800" },
};

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const j = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & T) | null;
  if (!res.ok || !j?.ok) throw new Error(j?.error ?? `เกิดข้อผิดพลาด (${res.status})`);
  return j;
}
export const fetchRound = () => call<RoundData & { ok: true }>("/api/rq/round", { cache: "no-store" });
export const roundAction = (action: string, body: Record<string, unknown> = {}) =>
  call<{ no?: number; made?: number; n?: number; people?: number }>("/api/rq/round", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...body }) });
export const roundExcelUrl = (no: number) => `/api/rq/round?excel=${no}`;
export const sizesTotal = (s: SizeQty[]) => s.reduce((a, x) => a + x.qty, 0);
