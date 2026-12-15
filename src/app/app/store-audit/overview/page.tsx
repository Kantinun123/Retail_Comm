import { Suspense } from "react";
import { StoreAuditOverviewScreen } from "@/components/commission/store-audit/store-audit-overview-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ภาพรวม · ตรวจมาตรฐานร้าน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StoreAuditOverviewScreen />
    </Suspense>
  );
}