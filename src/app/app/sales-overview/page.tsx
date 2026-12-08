import { Suspense } from "react";
import { SalesOverviewScreen } from "@/components/commission/sales-overview/sales-overview-screen";
export const metadata = { title: "ยอดขายและเป้า" };
export default function Page() {
  return (
    <Suspense>
      <SalesOverviewScreen />
    </Suspense>
  );
}
