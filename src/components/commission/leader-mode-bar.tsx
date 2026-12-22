"use client";
/* แถบสลับมุมมองของผู้บริหารร้าน / ผู้จัดการร้าน : หน้าร้าน (ในนามร้าน) <-> มุมมองส่วนตัว (พนักงาน)
   แสดงเฉพาะบัญชีที่ /api/me ตอบว่าเป็น leader (ข้อมูลจำใน sessionStorage "leaderInfo") */
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icon";
import { LEADER_INFO_KEY, switchLeaderMode, type LeaderInfo } from "@/lib/commission/auth-login";

const POS_TH: Record<string, string> = { store_exec: "ผู้บริหารร้าน", store_mgr: "ผู้จัดการร้าน" };
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("leaderinfo", cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener("leaderinfo", cb); };
};
const snapshot = () => { try { return sessionStorage.getItem(LEADER_INFO_KEY) ?? ""; } catch { return ""; } };

export function LeaderModeBar() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!raw) return null;
  let info: LeaderInfo | null = null;
  try { info = JSON.parse(raw) as LeaderInfo; } catch { /* ข้อมูลเสีย = ไม่แสดง */ }
  if (!info) return null;
  const store = info.mode === "store";
  const go = async () => {
    setBusy(true);
    const path = await switchLeaderMode(store ? "mine" : "store");
    window.dispatchEvent(new Event("leaderinfo"));
    setBusy(false);
    if (path) router.replace(path);
  };
  return (
    <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 text-[11.5px] text-white" role="status">
      <Icon name={store ? "storefront" : "person"} style={{ fontSize: 16 }} />
      <span className="min-w-0 flex-1 truncate">{store ? `ใช้งานในนามร้าน · ${POS_TH[info.position] ?? "ผู้ดูแลร้าน"}${info.name ? ` ${info.name}` : ""}` : "มุมมองส่วนตัวของฉัน (พนักงาน)"}</span>
      <button onClick={go} disabled={busy} className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 font-bold disabled:opacity-50">{busy ? "…" : store ? "ดูมุมมองของฉัน" : "กลับไปหน้าร้าน"}</button>
    </div>
  );
}