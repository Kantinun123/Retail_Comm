import { Suspense } from "react";
import { BoqOfficeScreen } from "@/components/commission/boq/boq-office-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function BoqOfficePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BoqOfficeScreen />
    </Suspense>
  );
}
