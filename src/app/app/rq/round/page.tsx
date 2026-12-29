import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqRoundScreen } from "@/components/commission/rq/rq-round-screen";
export const instant = false;
export default function RqRoundPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RqRoundScreen />
    </Suspense>
  );
}