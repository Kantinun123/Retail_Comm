import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { GtNewClient } from "./client";

export const instant = false;
export default function GtNewPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <GtNewClient />
    </Suspense>
  );
}
