import { Suspense } from "react";
import { QuoteSearchScreen } from "@/components/commission/quote-plan/quote-search-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const metadata = { title: "ค้นหาใบเสนอราคาตามสินค้า" };
// Session-driven, client-only. Opt out of instant-navigation validation.
export const instant = false;
export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <QuoteSearchScreen />
    </Suspense>
  );
}
