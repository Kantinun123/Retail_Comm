"use client";
/* เลือกหน้าเดิม / หน้าใหม่ของพนักงานขาย ตาม useSalesV2() (flag NEXT_PUBLIC_SALES_V2 หรือบัญชีทดสอบ) — URL เดิมใช้ได้ต่อ */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { TEST_ACCOUNT_KEY, useSession } from "@/lib/commission/session";
import { useAreaV2, useDealerV2, useSalesV2 } from "@/lib/commission/sales-v2";
import { HomeStaffHubScreen } from "@/components/commission/home-staff-hub-screen";
import { SalesToolsScreen } from "@/components/commission/sales-tools-screen";
import { SalesWorkScreen } from "./sales-work-screen";
import { SalesPerfScreen } from "./sales-perf-screen";
import { SalesToolsHub } from "./sales-tools-hub";

/** /app/home-staff : หน้าใหม่ = ติดตามงาน ; หน้าเดิม = Hub ผลประโยชน์ (รวมมุมมองพนักงานของ Admin / Area) */
export function HomeStaffRouter() {
  return useSalesV2() ? <SalesWorkScreen /> : <HomeStaffHubScreen />;
}
/** /app/home-staff/perf : มีเฉพาะหน้าใหม่ — คนที่ยังใช้หน้าเดิมกลับไป /app/home-staff */
export function SalesPerfRouter() {
  const v2 = useSalesV2();
  const { ready, session } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!ready || !session) return;
    // รู้สถานะบัญชีทดสอบแล้วแต่ไม่ได้เปิดหน้าใหม่ (หรือไม่ใช่พนักงานขาย) -> กลับหน้าเดิม
    const testKnown = sessionStorage.getItem(TEST_ACCOUNT_KEY) !== null;
    if (!session.isSales || (!v2 && testKnown)) router.replace("/app/home-staff");
  }, [ready, session, v2, router]);
  return v2 ? <SalesPerfScreen /> : null;
}
/** /app/tools : พนักงานขายหน้าใหม่ = จุดรวมเครื่องมือ ; บทบาทอื่น = คู่มือช่วยขายเดิม */
export function ToolsRouter() {
  const sales = useSalesV2(), dealer = useDealerV2(), area = useAreaV2();
  if (area) return <SalesToolsHub variant="area" />;
  return sales ? <SalesToolsHub /> : dealer ? <SalesToolsHub variant="dealer" /> : <SalesToolsScreen />;
}
