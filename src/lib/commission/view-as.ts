"use client";
/* ดูในฐานะผู้ใช้ (Admin view-as, อ่านอย่างเดียว) — ฝั่ง client
   - server เป็นตัวตัดสิน (cookie httpOnly + getAuthContext) ; ฝั่ง client แค่สร้าง session ใหม่จาก /api/me
     แล้วเก็บป้ายชื่อไว้ใน sessionStorage เพื่อแสดงแถบเตือน */
import { useSyncExternalStore } from "react";
import { LOGGED_OUT_KEY } from "./session";
import { VIEW_AS_INFO_KEY as KEY, restoreSession } from "./auth-login";
export interface ViewAsInfo { userId: string; name: string | null; email: string | null; role: string; startedAt: string }
export interface ViewAsUser { id: string; name: string | null; email: string | null; role: string; dealerCode: string | null; dealerName: string | null; repCode: string | null; position?: string | null; isTest: boolean }

const listeners = new Set<() => void>();
let cache: { raw: string | null; v: ViewAsInfo | null } = { raw: null, v: null };
const emit = () => listeners.forEach((l) => l());
function read(): ViewAsInfo | null {
  const raw = sessionStorage.getItem(KEY);
  if (raw !== cache.raw) {
    let v: ViewAsInfo | null = null;
    try {
      v = raw ? (JSON.parse(raw) as ViewAsInfo) : null;
    } catch {
      v = null;
    }
    cache = { raw, v };
  }
  return cache.v;
}
/** ข้อมูลผู้ใช้ที่กำลังดูในฐานะ (null = ไม่ได้อยู่ในโหมดนี้ / ระหว่าง SSR) */
export function useViewAs(): ViewAsInfo | null {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    read,
    () => null,
  );
}
export function clearViewAsLocal() {
  sessionStorage.removeItem(KEY);
  emit();
}

export const VIEW_AS_ROLE_LABEL: Record<string, string> = {
  store_lead: "ผู้ดูแลร้าน", admin: "Admin", area_head: "หัวหน้า Area", area: "Area", coach: "Coach", re: "Coach", dealer: "ร้านค้า", sales: "พนักงานขาย",
  sales_central: "พนักงานขายส่วนกลาง", designer: "ห้องแบบ", marketing: "Marketing", finance: "Finance", accounting: "บัญชี", refund_approver: "ผู้อนุมัติคืนเงิน", sale_admin: "Sale Admin", app_owner: "ผู้ดูแลแอป",
};

export async function fetchViewAsUsers(): Promise<{ ok: true; allowed: boolean; users: ViewAsUser[]; active: ViewAsInfo | null } | { ok: false; error: string }> {
  const res = await fetch("/api/admin/view-as?list=1", { cache: "no-store" });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? `HTTP ${res.status}` };
  return { ok: true, allowed: !!j.allowed, users: j.users ?? [], active: j.active ?? null };
}
export async function fetchViewAsStatus(): Promise<{ allowed: boolean; active: ViewAsInfo | null } | null> {
  const res = await fetch("/api/admin/view-as", { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json().catch(() => null);
  return j?.ok ? { allowed: !!j.allowed, active: j.active ?? null } : null;
}

export interface LeaderStaff { repCode: string; name: string; nickname: string | null; position: string | null }
/** สิทธิ์ดูข้อมูลร้านของผู้ดูแลร้าน (Admin เปิดให้รายคน) ; level 0/null = ไม่มีสิทธิ์ */
export async function fetchLeaderViewAs(): Promise<{ level: 1 | 2; dealerCode: string; staff: LeaderStaff[] } | null> {
  const res = await fetch("/api/admin/view-as?staff=1", { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json().catch(() => null);
  if (!j?.ok || !j.leader?.level || !j.leader.dealerCode) return null;
  return { level: j.leader.level, dealerCode: j.leader.dealerCode, staff: j.staff ?? [] };
}
/** หน้าที่ต้องกลับไปเมื่อออกจากโหมด (ตั้งตอน Area/Coach เริ่มดูในมุมร้านค้า) */
const RETURN_KEY = "viewAsReturn";
/** เริ่มดูในฐานะผู้ใช้ (Admin ส่ง userId ; Area/Coach/หัวหน้า Area ส่ง dealerCode = ดูในมุมร้านค้า) -> คืนหน้าแรกของผู้ใช้คนนั้น (หรือข้อความผิดพลาด) */
export async function startViewAs(userId: string, opts?: { dealerCode?: string; repCode?: string; returnTo?: string }): Promise<{ ok: true; href: string } | { ok: false; error: string; status?: number }> {
  const body = opts?.repCode ? { repCode: opts.repCode } : opts?.dealerCode ? { dealerCode: opts.dealerCode } : { userId };
  const res = await fetch("/api/admin/view-as", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? `HTTP ${res.status}`, status: res.status };
  if (opts?.returnTo) sessionStorage.setItem(RETURN_KEY, opts.returnTo);
  sessionStorage.setItem(KEY, JSON.stringify({ ...j.target, startedAt: new Date().toISOString() }));
  sessionStorage.removeItem(LOGGED_OUT_KEY);
  const href = await restoreSession(null);
  emit();
  if (!href) {
    await exitViewAs();
    return { ok: false, error: "เปิดมุมมองของผู้ใช้นี้ไม่ได้ (บัญชีอาจถูกระงับหรือไม่มีร้าน/รหัสพนักงาน)" };
  }
  return { ok: true, href };
}

/** ออกจากโหมด -> กลับเป็น admin ; คืนหน้าแรกของ admin */
export async function exitViewAs(): Promise<string> {
  await fetch("/api/admin/view-as", { method: "DELETE" }).catch(() => {});
  clearViewAsLocal();
  sessionStorage.removeItem(LOGGED_OUT_KEY);
  const home = (await restoreSession(null)) ?? "/";
  const back = sessionStorage.getItem(RETURN_KEY);
  sessionStorage.removeItem(RETURN_KEY);
  return back && back.startsWith("/app/") ? back : home;
}
