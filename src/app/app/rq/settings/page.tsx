import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqSettingsScreen } from "@/components/commission/rq/rq-settings-screen";
export const instant = false;
export default function RqSettingsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RqSettingsScreen />
    </Suspense>
  );
}