import { Suspense } from "react";
import { RefundOfficeScreen } from "@/components/commission/refund/refund-office-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function RefundOfficePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RefundOfficeScreen />
    </Suspense>
  );
}
