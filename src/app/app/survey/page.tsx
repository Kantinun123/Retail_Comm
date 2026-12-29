import { Suspense } from "react";
import { SurveyLinksScreen } from "@/components/survey/survey-links-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const instant = false;
export default function SurveyPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <SurveyLinksScreen />
    </Suspense>
  );
}