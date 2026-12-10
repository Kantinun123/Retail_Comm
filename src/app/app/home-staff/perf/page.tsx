import { Suspense } from "react";
import { SalesPerfRouter } from "@/components/commission/sales-home/routers";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export const metadata = { title: "ผลงานของฉัน" };
export default function SalesPerfPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SalesPerfRouter />
    </Suspense>
  );
}
