import { Suspense } from "react";
import { FeedbackAdminScreen } from "@/components/commission/feedback-admin-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;
export default function FeedbackAdminPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <FeedbackAdminScreen />
    </Suspense>
  );
}