import { Suspense } from "react";
import { RepMatchingScreen } from "@/components/commission/rep-matching-screen";
export const metadata = { title: "จับคู่ชื่อพนักงานขาย" };
export default function Page() {
  return (
    <Suspense>
      <RepMatchingScreen />
    </Suspense>
  );
}
