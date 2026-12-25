import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { FEEDBACK_MAX_TEXT, FEEDBACK_MAX_TOPICS, FEEDBACK_TOPICS } from "@/lib/commission/feedback-shared";
import { feedbackEligible, getOpenRound, groupOf, roundAudienceOk, whoIs } from "@/lib/server/feedback";

/** POST { roundId, rating 1-4, topics?, message?, trigger? } -> บันทึกความเห็น (1 คนต่อ 1 รอบ) */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!feedbackEligible(ctx)) return NextResponse.json({ ok: true, skipped: true });
  const b = (await req.json().catch(() => null)) as { roundId?: unknown; rating?: unknown; topics?: unknown; message?: unknown; trigger?: unknown } | null;
  const rating = Number(b?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 4) return NextResponse.json({ ok: false, error: "bad_rating" }, { status: 400 });
  const sb = createServiceClient();
  const round = await getOpenRound(sb);
  if (!round || round.id !== Number(b?.roundId) || !roundAudienceOk(ctx, round)) return NextResponse.json({ ok: false, error: "round_closed" }, { status: 409 });
  const group = groupOf(ctx);
  const allowed = new Set(FEEDBACK_TOPICS[group]);
  const topics = Array.isArray(b?.topics) ? [...new Set((b!.topics as unknown[]).map(String).filter((t) => allowed.has(t)))].slice(0, FEEDBACK_MAX_TOPICS) : [];
  const message = String(b?.message ?? "").replace(/\s+/g, " ").trim().slice(0, FEEDBACK_MAX_TEXT) || null;
  const trigger = String(b?.trigger ?? "").replace(/[^a-z_]/g, "").slice(0, 20) || null;
  const who = await whoIs(sb, ctx);
  const { error } = await sb.from("feedback_responses").insert({
    round_id: round.id, user_id: ctx.userId, role: ctx.role, name: who.name, store_label: who.store,
    rating, topics, message, trigger_key: trigger,
  });
  if (error && error.code !== "23505") return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
