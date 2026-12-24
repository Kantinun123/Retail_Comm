import { Suspense } from "react";
import { PaylinkListScreen } from "@/components/commission/paylink/paylink-list-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function PaylinkPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <PaylinkListScreen />
    </Suspense>
  );
}