import { Suspense } from "react";
import { CustomerTimelineScreen } from "@/components/commission/customer-timeline-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;
export default function TimelinePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <CustomerTimelineScreen />
    </Suspense>
  );
}