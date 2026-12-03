import { Suspense } from "react";
import { HseScreen } from "@/components/commission/hse/hse-screen";
export const metadata = { title: "HSE Rewarding" };
export default function Page() {
  return (
    <Suspense>
      <HseScreen />
    </Suspense>
  );
}
