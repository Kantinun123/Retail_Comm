import { Suspense } from "react";
import { LeadTrackingScreen } from "@/components/commission/lead-tracking-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;
export default function LeadsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <LeadTrackingScreen />
    </Suspense>
  );
}