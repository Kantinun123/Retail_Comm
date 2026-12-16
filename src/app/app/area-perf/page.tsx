import { Suspense } from "react";
import { AreaPerfScreen } from "@/components/commission/area-perf/area-perf-screen";
export const metadata = { title: "ผลงาน" };
export default function Page() {
  return (
    <Suspense>
      <AreaPerfScreen />
    </Suspense>
  );
}
