import { Suspense } from "react";
import { PaylinkDetailScreen } from "@/components/commission/paylink/paylink-detail-screen";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
export const instant = false;
async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaylinkDetailScreen key={id} id={Number(id)} />;
}
export default function PaylinkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Body params={params} />
    </Suspense>
  );
}