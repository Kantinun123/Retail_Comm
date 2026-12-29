import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqNewScreen } from "@/components/commission/rq/rq-new-screen";

export const instant = false;
export default function RqNewPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RqNewScreen />
    </Suspense>
  );
}
