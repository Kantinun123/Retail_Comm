"use client";
/* ปุ่มสลับมุมมองของระบบคืนเงิน: รายการ / กระดาน / ออฟฟิศ (ใช้ ViewSwitch กลาง)
   - แสดงให้ทุกบทบาทยกเว้นพนักงานขาย (พนักงานขายเห็นแค่คำขอของตัวเอง ใช้รายการพอ)
   - จำมุมมองล่าสุดไว้ในเครื่อง (localStorage "refundView") */
import { rememberedViewOf, ViewSwitch, type ViewKey } from "../view-switch";
import type { RefundRole } from "@/lib/commission/refund-store";

export type RefundView = ViewKey;
const KEY = "refundView";
export const canSwitchView = (role: RefundRole | undefined) => !!role && role !== "sales";
export const rememberedView = () => rememberedViewOf(KEY);
export function RefundViewSwitch({ current }: { current: RefundView }) {
  return <ViewSwitch base="/app/refund" current={current} storageKey={KEY} />;
}
