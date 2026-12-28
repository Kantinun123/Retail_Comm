import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/commission/screen-skeleton";
import { GtPoScreen } from "@/components/commission/gt/gt-po-screen";

export const instant = false;
async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GtPoScreen id={Number(id)} />;
}
export default function GtPoPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Body params={props.params} />
    </Suspense>
  );
}
