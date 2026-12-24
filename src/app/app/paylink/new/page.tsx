import { Suspense } from "react";
import { PaylinkFormScreen } from "@/components/commission/paylink/paylink-form-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function PaylinkNewPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <PaylinkFormScreen />
    </Suspense>
  );
}