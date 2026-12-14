import { Suspense } from "react";
import { BoqStoresScreen } from "@/components/commission/boq/boq-stores-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function BoqStoresPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <BoqStoresScreen />
    </Suspense>
  );
}
