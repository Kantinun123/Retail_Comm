import { Suspense } from "react";
import { ViewAsScreen } from "@/components/commission/view-as-screen";
export const metadata = { title: "ดูในฐานะผู้ใช้" };
export default function Page() {
  return (
    <Suspense>
      <ViewAsScreen />
    </Suspense>
  );
}
