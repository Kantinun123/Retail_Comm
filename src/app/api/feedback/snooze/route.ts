import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { FEEDBACK_SNOOZE_DAYS } from "@/lib/commission/feedback-shared";
import { feedbackEligible, getOpenRound, roundAudienceOk } from "@/lib/server/feedback";

/** POST { roundId, mode: "later" | "dismiss" } -> later = ถามอีกใน 3 วัน ; dismiss = ไม่ถามอีกจนจบรอบ */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!feedbackEligible(ctx)) return NextResponse.json({ ok: true, skipped: true });
  const b = (await req.json().catch(() => null)) as { roundId?: unknown; mode?: unknown } | null;
  const mode = b?.mode === "dismiss" ? "dismiss" : b?.mode === "later" ? "later" : null;
  if (!mode) return NextResponse.json({ ok: false, error: "bad_mode" }, { status: 400 });
  const sb = createServiceClient();
  const round = await getOpenRound(sb);
  if (!round || round.id !== Number(b?.roundId) || !roundAudienceOk(ctx, round)) return NextResponse.json({ ok: true, skipped: true });
  const row: { round_id: number; user_id: string; updated_at: string; dismissed: boolean; snooze_until: string | null } = {
    round_id: round.id, user_id: ctx.userId, updated_at: new Date().toISOString(),
    dismissed: mode === "dismiss",
    snooze_until: mode === "dismiss" ? null : new Date(Date.now() + FEEDBACK_SNOOZE_DAYS * 864e5).toISOString(),
  };
  const { error } = await sb.from("feedback_prompts").upsert(row, { onConflict: "round_id,user_id" });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
