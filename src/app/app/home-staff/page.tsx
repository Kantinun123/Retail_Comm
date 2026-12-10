import { Suspense } from "react";
import { HomeStaffRouter } from "@/components/commission/sales-home/routers";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function HomeStaffPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <HomeStaffRouter />
    </Suspense>
  );
}
