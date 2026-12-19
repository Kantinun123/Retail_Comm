import { Suspense } from "react";
import { QueueScreen } from "@/components/commission/accounts/queue-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const metadata = { title: "คิวบัญชีแอป" };
export const instant = false;
export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <QueueScreen />
    </Suspense>
  );
}
