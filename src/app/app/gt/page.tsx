import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { GtListScreen } from "@/components/commission/gt/gt-list-screen";

export const instant = false;
export default function GtPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <GtListScreen />
    </Suspense>
  );
}
