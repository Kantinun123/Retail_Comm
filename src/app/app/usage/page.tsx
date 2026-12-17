import { Suspense } from "react";
import { UsageScreen } from "@/components/commission/usage-screen";
export const metadata = { title: "สรุปการใช้งานแอป" };
export default function Page() {
  return (
    <Suspense>
      <UsageScreen />
    </Suspense>
  );
}