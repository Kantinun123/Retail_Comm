"use client";
/* ส่งชื่อหน้าที่เปิดไป /api/usage/track (สรุปการใช้งานแอป เฟส 2) — ทำงานเฉพาะเมื่อ Admin เปิดสวิตช์
   สวิตช์ปิด / ยังไม่ล็อกอิน -> หยุดส่งชั่วคราว (ไม่ยิงซ้ำทุกหน้า) ; ไม่ส่งรหัสร้าน/คำค้น ฝั่งเซิร์ฟเวอร์ตัดให้อีกชั้น */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const OFF_KEY = "usageTrackOff";
const OFF_MS = 10 * 60 * 1000;
export function UsageTracker() {
  const path = usePathname();
  useEffect(() => {
    if (!path || !path.startsWith("/app")) return;
    try {
      const off = Number(sessionStorage.getItem(OFF_KEY) ?? 0);
      if (off && Date.now() - off < OFF_MS) return;
    } catch { /* ไม่มี sessionStorage */ }
    fetch("/api/usage/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }), keepalive: true })
      .then(async (r) => {
        const j = r.ok ? await r.json().catch(() => null) : null;
        if (!r.ok || j?.on === false) { try { sessionStorage.setItem(OFF_KEY, String(Date.now())); } catch { /* */ } }
      })
      .catch(() => {});
  }, [path]);
  return null;
}