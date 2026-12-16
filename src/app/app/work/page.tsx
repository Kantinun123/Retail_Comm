import { Suspense } from "react";
import { DealerWorkRouter } from "@/components/commission/dealer-home/routers";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ติดตามงาน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <DealerWorkRouter />
    </Suspense>
  );
}