import { Suspense } from "react";
import { ThirdPartyAudit } from "@/components/commission/store-audit/third-party-audit";

export const metadata = { title: "ตรวจมาตรฐานร้าน (ทีมส่วนกลาง)", robots: { index: false, follow: false } };
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <ThirdPartyAudit />
    </Suspense>
  );
}