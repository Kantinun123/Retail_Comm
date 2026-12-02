import { Suspense } from "react";
import { RoofMockScreen } from "@/components/roof-mock/roof-mock-screen";

export const metadata = { title: "ตัวอย่าง: ถอดปริมาณหลังคา + 3D" };

export default function Page() {
  return (
    <Suspense>
      <RoofMockScreen />
    </Suspense>
  );
}
