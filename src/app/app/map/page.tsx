import { Suspense } from "react";
import { StoreMapScreen } from "@/components/commission/store-map-screen";
export const metadata = { title: "แผนที่ร้าน" };
export default function Page() {
  return (
    <Suspense>
      <StoreMapScreen />
    </Suspense>
  );
}
