import { Suspense } from "react";
import { SurveyMockScreen } from "@/components/survey-mock/survey-mock-screen";
export const metadata = { title: "ตัวอย่าง: แบบประเมินความพึงพอใจลูกค้า (ลิงก์ / QR)" };
export default function Page() {
  return (
    <Suspense>
      <SurveyMockScreen />
    </Suspense>
  );
}
