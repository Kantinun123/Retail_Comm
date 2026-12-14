import { Suspense } from "react";
import { RoadmapScreen } from "@/components/commission/roadmap/roadmap-screen";
export const metadata = { title: "Project Timeline" };
export default function Page() {
  return (
    <Suspense>
      <RoadmapScreen />
    </Suspense>
  );
}
