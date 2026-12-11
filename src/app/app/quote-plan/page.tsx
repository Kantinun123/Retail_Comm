import { Suspense } from "react";
import { QuotePlanScreen } from "@/components/commission/quote-plan/quote-plan-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;
export default function QuotePlanPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <QuotePlanScreen />
    </Suspense>
  );
}
