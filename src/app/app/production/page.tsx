import { Suspense } from "react";
import { ProductionScreen } from "@/components/commission/production/production-screen";
export const metadata = { title: "วางแผนการผลิต" };
export default function Page() {
  return (
    <Suspense>
      <ProductionScreen />
    </Suspense>
  );
}
