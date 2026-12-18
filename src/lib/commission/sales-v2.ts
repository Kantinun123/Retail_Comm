"use client";
/* หน้าใหม่ของพนักงานขาย (ติดตามงาน / ผลงานของฉัน / เครื่องมือ / ฉัน) — เปิดด้วย flag
   - เปิดให้พนักงานขายทุกคนเป็นค่าเริ่มต้น (18 ธ.ค. 69) ; ปิดกลับ = ตั้ง NEXT_PUBLIC_SALES_V2=0 ใน Vercel แล้ว redeploy
   - เมื่อปิด = เห็นเฉพาะบัญชีทดสอบ (profiles.is_test) ; คนอื่นใช้หน้าเดิม
   สถานะบัญชีทดสอบอ่านจาก /api/me ครั้งเดียวต่อการ login แล้วจำใน sessionStorage (เหมือน TestAccountBanner) */
import { useEffect, useSyncExternalStore } from "react";
import { TEST_ACCOUNT_KEY, useSession } from "./session";

// เปิดเป็นค่าเริ่มต้น (ไม่ต้องพึ่งตัวแปรใน Vercel — เคยหายไปแล้วพนักงานขายกลับไปเห็นหน้าเดิม) ; ปิดกลับ = ตั้ง NEXT_PUBLIC_SALES_V2=0 แล้ว redeploy
const FLAG_ON = process.env.NEXT_PUBLIC_SALES_V2 !== "0";
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const read = (): string | null => { try { return sessionStorage.getItem(TEST_ACCOUNT_KEY); } catch { return null; } };
let checking = false;
function ensureTestFlag() {
  // มีค่าแล้ว (เช่น TestAccountBanner บันทึกไว้ก่อน) -> แจ้งให้ hook อ่านค่าใหม่ ไม่งั้นค้างหน้าเดิม
  if (read() !== null) { listeners.forEach((f) => f()); return; }
  if (checking) return;
  checking = true;
  fetch("/api/me", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { ok?: boolean; me?: { isTest?: boolean } } | null) => {
      if (!j?.ok) return;
      sessionStorage.setItem(TEST_ACCOUNT_KEY, j.me?.isTest ? "1" : "0");
      listeners.forEach((f) => f());
    })
    .catch(() => {})
    .finally(() => { checking = false; });
}

/** true = พนักงานขาย (login เอง) ใช้หน้าใหม่ ; มุมมองพนักงานของ Admin / Area ยังใช้หน้าเดิม */
export function useSalesV2(): boolean {
  const { session } = useSession();
  const test = useSyncExternalStore(subscribe, read, () => null);
  const isSales = !!session?.isSales;
  useEffect(() => { if (isSales && !FLAG_ON) ensureTestFlag(); }, [isSales]);
  if (!isSales) return false;
  return FLAG_ON || test === "1";
}

/* ---------- ร้านค้า: หน้าใหม่ (ผลงานของฉัน / ติดตามงาน / เครื่องมือ / เลขา / ฉัน) ----------
   - เปิดให้ร้านค้าทุกร้านแล้ว (16 ธ.ค. 69) ; ปิดกลับ = ตั้ง NEXT_PUBLIC_DEALER_V2=0 ใน Vercel แล้ว redeploy (เห็นเฉพาะบัญชีทดสอบ)
   - Admin ที่ "ดูมุมมองร้านค้า" เห็นหน้าใหม่เสมอ (ดูก่อนเปิดจริงได้) ; Area ที่ดูข้อมูลร้านยังใช้หน้าเดิม */
const DEALER_FLAG_ON = process.env.NEXT_PUBLIC_DEALER_V2 !== "0";
export function useDealerV2(): boolean {
  const { session } = useSession();
  const test = useSyncExternalStore(subscribe, read, () => null);
  const isDealer = session?.role === "dealer";
  useEffect(() => { if (isDealer && !DEALER_FLAG_ON) ensureTestFlag(); }, [isDealer]);
  if (!session) return false;
  if (session.isAdmin) return session.adminViewMode === "store" && !!session.adminViewDealer;
  if (!isDealer) return false;
  return DEALER_FLAG_ON || test === "1";
}
/* ---------- Area / Coach / หัวหน้า Area: หน้า "ผลงาน" ใหม่ ----------
   - NEXT_PUBLIC_AREA_V2=1 (ตั้งใน Vercel แล้ว redeploy) = เห็นทุกคน ; ยังไม่ตั้ง = เห็นเฉพาะบัญชีทดสอบ (profiles.is_test) */
const AREA_FLAG_ON = process.env.NEXT_PUBLIC_AREA_V2 === "1";
export function useAreaV2(): boolean {
  const { session } = useSession();
  const test = useSyncExternalStore(subscribe, read, () => null);
  const isArea = !!session?.isArea;
  useEffect(() => { if (isArea && !AREA_FLAG_ON) ensureTestFlag(); }, [isArea]);
  if (!isArea) return false;
  return AREA_FLAG_ON || test === "1";
}