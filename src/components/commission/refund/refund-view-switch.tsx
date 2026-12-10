"use client";
/* ปุ่มสลับมุมมองของระบบคืนเงิน: รายการ / ออฟฟิศ (กระดานจะเพิ่มภายหลัง)
   - แสดงให้ทุกบทบาทยกเว้นพนักงานขาย (พนักงานขายเห็นแค่คำขอของตัวเอง ใช้รายการพอ)
   - จำมุมมองล่าสุดไว้ในเครื่อง (localStorage) : เปิด /app/refund ครั้งถัดไปจะพาไปมุมมองที่เลือกล่าสุด */
import Link from "next/link";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import type { RefundRole } from "@/lib/commission/refund-store";

export type RefundView = "list" | "office";
const KEY = "refundView";
const VIEWS: { key: RefundView; label: string; icon: string; href: string }[] = [
  { key: "list", label: "รายการ", icon: "table_rows", href: "/app/refund" },
  { key: "office", label: "ออฟฟิศ", icon: "apartment", href: "/app/refund/office" },
];
export const canSwitchView = (role: RefundRole | undefined) => !!role && role !== "sales";
export function rememberedView(): RefundView {
  try { return localStorage.getItem(KEY) === "office" ? "office" : "list"; } catch { return "list"; }
}
const remember = (v: RefundView) => { try { localStorage.setItem(KEY, v); } catch { /* ไม่มี storage ก็ไม่จำ */ } };

export function RefundViewSwitch({ current }: { current: RefundView }) {
  return (
    <div className="flex rounded-xl bg-white border border-slate-200 p-0.5 shrink-0" role="tablist" aria-label="มุมมอง">
      {VIEWS.map((v) => (
        <Link key={v.key} href={v.href} role="tab" aria-selected={current === v.key} onClick={() => remember(v.key)}
          className={cn("inline-flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg text-[12px] font-semibold transition", current === v.key ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900")}>
          <Icon name={v.icon} style={{ fontSize: 17 }} />{v.label}
        </Link>
      ))}
    </div>
  );
}
