import { Suspense } from "react";
import { SurveyForm } from "@/components/survey/survey-form";
import { SURVEY_TITLE } from "@/lib/commission/survey-shared";

export const metadata = { title: SURVEY_TITLE, robots: { index: false, follow: false } };
export const instant = false;
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense>
      <SurveyForm token={token.toUpperCase()} />
    </Suspense>
  );
}
