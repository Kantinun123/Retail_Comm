import { Suspense } from "react";
import { StoreAuditListScreen } from "@/components/commission/store-audit/store-audit-list-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ตรวจมาตรฐานร้าน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StoreAuditListScreen />
    </Suspense>
  );
}