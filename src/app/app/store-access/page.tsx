import { Suspense } from "react";
import { StoreAccessScreen } from "@/components/commission/store-access-screen";
export const metadata = { title: "สิทธิ์ดูข้อมูลร้าน" };
export default function Page() {
  return (
    <Suspense>
      <StoreAccessScreen />
    </Suspense>
  );
}
