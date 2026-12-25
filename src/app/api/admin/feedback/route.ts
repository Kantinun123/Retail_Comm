import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { FEEDBACK_STATUS, feedbackGroup, type FeedbackGroup } from "@/lib/commission/feedback-shared";

/**
 * Admin: จัดการรอบขอความเห็น + ดูสรุปคำตอบ (ระบุชื่อ — เห็นเฉพาะ Admin)
 * GET ?roundId= -> { rounds, round, responses, eligible, prompts }
 * POST { action: create | setStatus | updateResponse, ... }
 */
async function adminCtx() {
  const ctx = await getAuthContext();
  if (!ctx) return { err: NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 }) };
  if (ctx.role !== "admin" || ctx.viewAs) return { err: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 }) };
  return { ctx };
}
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export async function GET(req: NextRequest) {
  const a = await adminCtx();
  if (a.err) return a.err;
  const sb = createServiceClient();
  const { data: rounds, error } = await sb.from("feedback_rounds").select("id, title, starts_on, ends_on, status, audience, created_at").order("id", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const want = Number(req.nextUrl.searchParams.get("roundId"));
  const round = (rounds ?? []).find((r) => r.id === want) ?? (rounds ?? []).find((r) => r.status === "open") ?? (rounds ?? [])[0] ?? null;
  if (!round) return NextResponse.json({ ok: true, rounds: [], round: null, responses: [], eligible: {}, prompts: { dismissed: 0, snoozed: 0 } });
  const [{ data: responses }, { data: prompts }] = await Promise.all([
    sb.from("feedback_responses").select("id, user_id, role, name, store_label, rating, topics, message, trigger_key, status, theme, admin_note, created_at").eq("round_id", round.id).order("id", { ascending: false }).limit(2000),
    sb.from("feedback_prompts").select("dismissed, snooze_until").eq("round_id", round.id).limit(5000),
  ]);
  // จำนวนผู้ที่ถูกถามได้ แยกตามกลุ่ม (บัญชีที่อนุมัติแล้ว ไม่นับบัญชีทดสอบ)
  const eligible: Partial<Record<FeedbackGroup, number>> = {};
  for (let from = 0; ; from += 1000) {
    const { data } = await sb.from("profiles").select("role").eq("status", "approved").eq("is_test", round.audience === "test").order("id").range(from, from + 999);
    for (const p of data ?? []) { const g = feedbackGroup(p.role as string | null); eligible[g] = (eligible[g] ?? 0) + 1; }
    if (!data || data.length < 1000) break;
  }
  const now = Date.now();
  return NextResponse.json({
    ok: true, rounds, round,
    responses: (responses ?? []).map((r) => ({ ...r, group: feedbackGroup(r.role as string) })),
    eligible,
    prompts: { dismissed: (prompts ?? []).filter((p) => p.dismissed).length, snoozed: (prompts ?? []).filter((p) => !p.dismissed && p.snooze_until && new Date(p.snooze_until as string).getTime() > now).length },
  });
}

export async function POST(req: NextRequest) {
  const a = await adminCtx();
  if (a.err) return a.err;
  const ctx = a.ctx!;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const sb = createServiceClient();
  const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

  if (b?.action === "create") {
    const title = String(b.title ?? "").trim().slice(0, 120);
    if (title.length < 2) return fail("title");
    if (!isDate(b.startsOn) || !isDate(b.endsOn) || b.endsOn < b.startsOn) return fail("dates");
    const { data, error } = await sb.from("feedback_rounds").insert({ title, starts_on: b.startsOn, ends_on: b.endsOn, status: "draft", audience: b.audience === "test" ? "test" : "all", created_by: ctx.userId }).select("id").single();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (b?.action === "setStatus") {
    const id = Number(b.id);
    const status = String(b.status);
    if (!Number.isInteger(id) || !["draft", "open", "closed"].includes(status)) return fail("bad_args");
    if (status === "open") {
      const { data: other } = await sb.from("feedback_rounds").select("id").eq("status", "open").neq("id", id).limit(1);
      if (other?.length) return fail("another_open", 409);
    }
    const { error } = await sb.from("feedback_rounds").update({ status }).eq("id", id);
    if (error) return fail(error.message, 500);
    return NextResponse.json({ ok: true });
  }

  if (b?.action === "updateResponse") {
    const id = Number(b.id);
    if (!Number.isInteger(id)) return fail("bad_id");
    const { data: cur } = await sb.from("feedback_responses").select("id, user_id, status").eq("id", id).maybeSingle();
    if (!cur) return fail("not_found", 404);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (b.status !== undefined) {
      if (!FEEDBACK_STATUS.some((s) => s.key === b.status)) return fail("bad_status");
      patch.status = b.status;
    }
    if (b.theme !== undefined) patch.theme = String(b.theme ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
    const note = b.note !== undefined ? String(b.note ?? "").trim().slice(0, 300) : null;
    if (b.note !== undefined) patch.admin_note = note || null;
    // ไม่ทำ ต้องมีเหตุผลสั้นๆ ให้ผู้เสนอ
    if (patch.status === "rejected" && (note ?? "").length < 3) return fail("reason_required");
    const { error } = await sb.from("feedback_responses").update(patch).eq("id", id);
    if (error) return fail(error.message, 500);
    // ปิดวงจร: แจ้งผู้เสนอทางกระดิ่ง เมื่อสถานะเปลี่ยนเป็น ทำแล้ว / ไม่ทำ
    if (patch.status && patch.status !== cur.status && (patch.status === "done" || patch.status === "rejected")) {
      const done = patch.status === "done";
      await pushToUser(sb, cur.user_id as string, {
        title: done ? "ข้อเสนอของคุณถูกนำไปทำแล้ว" : "ขอบคุณสำหรับข้อเสนอ",
        body: done ? "ขอบคุณที่ช่วยบอกเรา ทีมงานนำข้อเสนอของคุณไปปรับปรุงแอปแล้ว" : `ขอบคุณที่ช่วยบอกเรา ตอนนี้ยังไม่ได้ทำ: ${note}`,
        url: "/app/notifications",
        tag: `feedback-${id}`,
      });
    }
    return NextResponse.json({ ok: true });
  }

  return fail("bad_action");
}
