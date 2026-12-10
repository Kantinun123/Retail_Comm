import { Suspense } from "react";
import { BoqBoardScreen } from "@/components/commission/boq/boq-board-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function BoqBoardPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BoqBoardScreen />
    </Suspense>
  );
}
