import { AppGuard } from "@/components/commission/app-guard";
import { AppMain } from "@/components/commission/app-main";
import { ViewAsBanner } from "@/components/commission/view-as-banner";
import { UsageTracker } from "@/components/commission/usage-tracker";
import { FeedbackPopup } from "@/components/commission/feedback-popup";
export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppGuard>
      <ViewAsBanner />
      <UsageTracker />
      <FeedbackPopup />
      <AppMain>{children}</AppMain>
    </AppGuard>
  );
}
