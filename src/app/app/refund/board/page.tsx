import { Suspense } from "react";
import { RefundBoardScreen } from "@/components/commission/refund/refund-board-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function RefundBoardPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RefundBoardScreen />
    </Suspense>
  );
}
