import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { GtCodesScreen } from "@/components/commission/gt/gt-codes-screen";

export const instant = false;
export default function GtCodesPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <GtCodesScreen />
    </Suspense>
  );
}
