import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqListScreen } from "@/components/commission/rq/rq-list-screen";

export const instant = false;
export default function RqPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RqListScreen />
    </Suspense>
  );
}
