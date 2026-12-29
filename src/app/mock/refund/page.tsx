import { Suspense } from "react";
import { RefundMockScreen } from "@/components/refund-mock/refund-mock-screen";
export const metadata = { title: "ตัวอย่าง: แจ้งขอคืนเงินลูกค้า" };
export default function Page() {
  return (
    <Suspense>
      <RefundMockScreen />
    </Suspense>
  );
}