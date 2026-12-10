import { Suspense } from "react";
import { ToolsRouter } from "@/components/commission/sales-home/routers";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
export default function SalesToolsPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ToolsRouter />
    </Suspense>
  );
}
