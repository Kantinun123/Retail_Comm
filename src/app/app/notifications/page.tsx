import { Suspense } from "react";
import { NotificationsScreen } from "@/components/commission/notifications-screen";

export const metadata = { title: "แจ้งเตือน" };
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <NotificationsScreen />
    </Suspense>
  );
}