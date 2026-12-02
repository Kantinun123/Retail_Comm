import { Suspense } from "react";
import { WorklistMockScreen } from "@/components/worklist-mock/worklist-mock-screen";
export const metadata = { title: "Mock: ติดตามงาน" };
export default function Page() {
  return (
    <Suspense>
      <WorklistMockScreen />
    </Suspense>
  );
}
