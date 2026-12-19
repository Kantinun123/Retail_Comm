import { Suspense } from "react";
import { AccountsScreen } from "@/components/commission/accounts/accounts-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const metadata = { title: "บัญชีแอปของพนักงาน" };
export const instant = false;
export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <AccountsScreen />
    </Suspense>
  );
}
