"use client";
/* ปุ่มสลับมุมมองของ BOQ: รายการ / กระดาน / ออฟฟิศ (ใช้ ViewSwitch กลาง)
   - แสดงให้ทุกบทบาทยกเว้นพนักงานขาย (ผู้ใช้กำหนด 10 ธ.ค. 69) : ห้องแบบ / Marketing / admin / ร้าน / Area / Coach
   - จำมุมมองล่าสุดไว้ในเครื่อง (localStorage "boqView") */
import { rememberedViewOf, ViewSwitch, type ViewKey } from "../view-switch";
import type { BoqRole } from "@/lib/commission/boq-store";

const KEY = "boqView";
export const canSwitchBoqView = (role: BoqRole | undefined) => !!role && role !== "sales";
export const rememberedBoqView = () => rememberedViewOf(KEY);
export function BoqViewSwitch({ current }: { current: ViewKey }) {
  return <ViewSwitch base="/app/boq" current={current} storageKey={KEY} />;
}
