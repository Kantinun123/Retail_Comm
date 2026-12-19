import { Suspense } from "react";
import { RepAccountsScreen } from "@/components/commission/accounts/rep-accounts-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "สร้างบัญชีเข้าแอปให้พนักงาน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RepAccountsScreen />
    </Suspense>
  );
}