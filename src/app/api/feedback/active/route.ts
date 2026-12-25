import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { FEEDBACK_TOPICS } from "@/lib/commission/feedback-shared";
import { feedbackEligible, getOpenRound, groupOf, roundAudienceOk } from "@/lib/server/feedback";

/** ผู้ใช้คนนี้ต้องเห็น pop up ขอความเห็นตอนนี้หรือไม่ (GET ไม่มีผลข้างเคียง) */
export async function GET() {
  const none = NextResponse.json({ ok: true, show: false });
  const ctx = await getAuthContext();
  if (!feedbackEligible(ctx)) return none;
  const sb = createServiceClient();
  const round = await getOpenRound(sb);
  if (!round || !roundAudienceOk(ctx, round)) return none;
  const [{ data: done }, { data: pr }] = await Promise.all([
    sb.from("feedback_responses").select("id").eq("round_id", round.id).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("feedback_prompts").select("snooze_until, dismissed").eq("round_id", round.id).eq("user_id", ctx.userId).maybeSingle(),
  ]);
  if (done) return none;
  if (pr?.dismissed) return none;
  if (pr?.snooze_until && new Date(pr.snooze_until as string).getTime() > Date.now()) return none;
  const group = groupOf(ctx);
  return NextResponse.json({ ok: true, show: true, round: { id: round.id, title: round.title, endsOn: round.ends_on }, group, topics: FEEDBACK_TOPICS[group] });
}
