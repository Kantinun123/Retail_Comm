import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqStockScreen } from "@/components/commission/rq/rq-stock-screen";

export const instant = false;
export default function RqStockPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RqStockScreen />
    </Suspense>
  );
}
