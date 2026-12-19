import { Suspense } from "react";
import { OfficeScreen } from "@/components/commission/accounts/office-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ออฟฟิศบัญชีแอป" };
export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <OfficeScreen />
    </Suspense>
  );
}