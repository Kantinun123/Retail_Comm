import { Suspense } from "react";
import { LhsStoreFeeScreen } from "@/components/commission/lhs-store-fee-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;

export default function LhsStoreFeePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <LhsStoreFeeScreen />
    </Suspense>
  );
}
