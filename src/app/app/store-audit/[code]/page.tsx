import { Suspense } from "react";
import { StoreAuditScreen } from "@/components/commission/store-audit/store-audit-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";

export const metadata = { title: "ตรวจมาตรฐานร้าน" };
export const instant = false;

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <StoreAuditScreen key={code} code={code} />
    </Suspense>
  );
}