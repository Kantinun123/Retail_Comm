import { Suspense } from "react";
import { StoreAuditAdminScreen } from "@/components/commission/store-audit/store-audit-admin-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ตั้งค่า · ตรวจมาตรฐานร้าน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StoreAuditAdminScreen />
    </Suspense>
  );
}