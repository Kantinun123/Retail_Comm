"use client";
/* คำขอแก้ไขข้อมูลพนักงาน — ฝั่ง client (API /api/employee-edits + /api/admin/employee-edits) */
import { useEffect, useState } from "react";
import type { EditField, EditValues } from "./employee-edit-shared";

type Res<T> = ({ ok: true } & T) | { ok: false; error: string };
async function call<T>(url: string, init?: RequestInit): Promise<Res<T>> {
  try {
    const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) return { ok: false, error: j?.error ?? `HTTP ${r.status}` };
    return j as { ok: true } & T;
  } catch {
    return { ok: false, error: "เชื่อมต่อไม่ได้" };
  }
}

export interface EditTarget { repCode: string; current: EditValues; pending: { id: number; by: string | null; at: string } | null; canMove: boolean; stores: { code: string; name: string }[] }
export interface EditRequest {
  id: number; status: "pending" | "approved" | "rejected" | "cancelled"; dealerCode: string; dealerName: string | null;
  repCode: string; repName: string | null; repNickname: string | null; repPhoto: string | null;
  changes: EditValues; base: EditValues; current: EditValues; reason: string; approvedFields: EditField[] | null;
  requesterName: string | null; requesterRole: string | null; mine: boolean; createdAt: string; reviewedAt: string | null; rejectReason: string | null;
}

export const fetchEditTarget = (repCode: string) => call<EditTarget>(`/api/employee-edits?rep=${encodeURIComponent(repCode)}`);
export const fetchEditRequests = (status?: string) => call<{ requests: EditRequest[]; dealerNames: Record<string, string> }>(`/api/employee-edits${status ? `?status=${status}` : ""}`);
export const createEditRequest = (repCode: string, changes: EditValues, reason: string) => call<{ id: number }>("/api/employee-edits", { method: "POST", body: JSON.stringify({ repCode, changes, reason }) });
export const cancelEditRequest = (id: number) => call<object>("/api/employee-edits", { method: "PATCH", body: JSON.stringify({ id, action: "cancel" }) });
export const approveEditRequest = (id: number, fields: EditField[]) => call<{ fields: EditField[]; skipped: EditField[]; closeTasks: number }>("/api/admin/employee-edits", { method: "POST", body: JSON.stringify({ id, action: "approve", fields }) });
export const rejectEditRequest = (id: number, reason: string) => call<object>("/api/admin/employee-edits", { method: "POST", body: JSON.stringify({ id, action: "reject", reason }) });

/** รหัสพนักงานในร้านที่มีคำขอแก้ไขรออยู่ (ป้ายบนการ์ด) ; bump = โหลดใหม่ */
export function usePendingEdits(dealer: string | null, bump = 0): Set<string> {
  const [s, setS] = useState<{ key: string; reps: Set<string> }>({ key: "", reps: new Set() });
  const key = `${dealer}|${bump}`;
  useEffect(() => {
    if (!dealer) return;
    let stop = false;
    call<{ pendingReps: string[] }>(`/api/employee-edits?dealer=${encodeURIComponent(dealer)}`).then((r) => { if (!stop && r.ok) setS({ key, reps: new Set(r.pendingReps) }); });
    return () => { stop = true; };
  }, [dealer, key]);
  return s.key === key ? s.reps : new Set();
}
