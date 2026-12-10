"use client";
/* ปุ่มสลับมุมมอง รายการ / กระดาน / ออฟฟิศ (ใช้ร่วมกันระหว่างคืนเงิน + BOQ)
   - จำมุมมองล่าสุดในเครื่อง (localStorage ตาม storageKey) : หน้ารายการพาไปมุมมองที่เลือกล่าสุด
   - มือถือแสดงไอคอนอย่างเดียว (กันหัวข้อหน้าตกบรรทัด) */
import Link from "next/link";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";

export type ViewKey = "list" | "board" | "office";
const VIEWS: { key: ViewKey; label: string; icon: string; path: string }[] = [
  { key: "list", label: "รายการ", icon: "table_rows", path: "" },
  { key: "board", label: "กระดาน", icon: "view_kanban", path: "/board" },
  { key: "office", label: "ออฟฟิศ", icon: "apartment", path: "/office" },
];
export function rememberedViewOf(storageKey: string): ViewKey {
  try { const v = localStorage.getItem(storageKey); return v === "office" || v === "board" ? v : "list"; } catch { return "list"; }
}
const remember = (storageKey: string, v: ViewKey) => { try { localStorage.setItem(storageKey, v); } catch { /* ไม่มี storage ก็ไม่จำ */ } };
export const viewHref = (base: string, v: ViewKey) => `${base}${VIEWS.find((x) => x.key === v)!.path}`;

export function ViewSwitch({ base, current, storageKey }: { base: string; current: ViewKey; storageKey: string }) {
  return (
    <div className="flex rounded-xl bg-white border border-slate-200 p-0.5 shrink-0" role="tablist" aria-label="มุมมอง">
      {VIEWS.map((v) => (
        <Link key={v.key} href={viewHref(base, v.key)} role="tab" aria-selected={current === v.key} aria-label={v.label} title={v.label} onClick={() => remember(storageKey, v.key)}
          className={cn("inline-flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg text-[12px] font-semibold transition", current === v.key ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900")}>
          <Icon name={v.icon} style={{ fontSize: 17 }} /><span className="hidden sm:inline">{v.label}</span>
        </Link>
      ))}
    </div>
  );
}
