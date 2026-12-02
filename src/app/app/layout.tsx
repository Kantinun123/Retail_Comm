import { AppGuard } from "@/components/commission/app-guard";
import { AppMain } from "@/components/commission/app-main";
import { ViewAsBanner } from "@/components/commission/view-as-banner";
export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppGuard>
      <ViewAsBanner />
      <AppMain>{children}</AppMain>
    </AppGuard>
  );
}
