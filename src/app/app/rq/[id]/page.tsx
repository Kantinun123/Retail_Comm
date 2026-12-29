import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { RqDetailScreen } from "@/components/commission/rq/rq-detail-screen";

export const instant = false;
async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RqDetailScreen id={Number(id)} />;
}
export default function RqDetailPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Body params={props.params} />
    </Suspense>
  );
}
