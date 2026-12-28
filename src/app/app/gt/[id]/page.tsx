import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { GtDetailScreen } from "@/components/commission/gt/gt-detail-screen";

export const instant = false;
async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GtDetailScreen id={Number(id)} />;
}
export default function GtDetailPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Body params={props.params} />
    </Suspense>
  );
}
