"use client";
/* Area / Coach / หัวหน้า Area: "ดูข้อมูลร้าน" = เข้าดูในมุมร้านค้า (view-as อ่านอย่างเดียว เห็นเหมือนที่ร้านเห็น + มีบันทึก)
   ร้านที่ยังไม่มีบัญชีร้านค้า (เซิร์ฟเวอร์ตอบ 404) -> ใช้แบบเดิม: เลือกร้านไว้แล้วเปิดหน้าหลักของร้านนั้น */
import { setAreaStore } from "./session";
import { startViewAs } from "./view-as";

export async function openStoreView(code: string, returnTo: string): Promise<{ ok: true; href: string; fallback: boolean } | { ok: false; error: string }> {
  const r = await startViewAs("", { dealerCode: code, returnTo });
  if (r.ok) return { ok: true, href: r.href, fallback: false };
  if (r.status === 404) {
    setAreaStore(code);
    return { ok: true, href: "/app/home", fallback: true };
  }
  return { ok: false, error: r.error };
}
