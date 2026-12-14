import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { actorName, loadQuotePlan, qpView, quotePlanCard, sentMap } from "@/lib/server/quote-plan";
import { counted, currentRound, todoQuotes, type Ans } from "@/lib/commission/quote-plan";
/**
 * สรุปความต้องการสินค้าจากใบเสนอราคา (/app/quote-plan)
 * GET            -> ข้อมูลทั้งหน้า ตามสิทธิ์ ; ?mode=card -> ตัวเลขสั้นสำหรับการ์ด
 * POST action:
 *   answer  { items: [{ id, month?, result?, reason? }] }  พนักงานขาย / Coach / Admin — ใบหลัก + ใบทางเลือกในกลุ่มเดียวกันส่งพร้อมกัน
 *   deposit { id, paid }                                    ใบที่ยังไม่ Win และระบบไม่รู้ (ไฟล์มัดจำไม่มี)
 *   reopen  { id }                                          ใบที่แจ้งผลิตแล้ว -> กลับมาให้ตอบใหม่ (แจ้งซ้ำ)
 *   confirm { month }  /  undo { month }                    Admin ยืนยันยอดสรุปรอบ / ยกเลิกรอบล่าสุด
 *   nudge   { reps: [rep_code] }                            Admin / Area / หัวหน้า Area / Coach แจ้งเตือนคนที่ยังค้าง
 */
const json = (b: unknown, s = 200) => NextResponse.json(b, { status: s });
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const RESULTS = new Set(["win", "unsure", "loss", "alt"]);

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  const view = qpView(ctx);
  if (!view) return json({ ok: false, error: "forbidden" }, 403);
  try {
    const d = await loadQuotePlan(createServiceClient(), ctx, view);
    if (req.nextUrl.searchParams.get("mode") === "card") return json({ ok: true, view, ...quotePlanCard(d) });
    return json(d);
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500);
  }
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  const view = qpView(ctx);
  if (!view) return json({ ok: false, error: "forbidden" }, 403);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(body?.action ?? "");
  const sb = createServiceClient();
  const d = await loadQuotePlan(sb, ctx, view);
  const byId = new Map(d.quotes.map((q) => [q.id, q]));
  const sent = sentMap(d);
  const who = await actorName(sb, ctx);
  const now = new Date().toISOString();

  if (action === "answer") {
    if (!["se", "coach", "admin"].includes(view)) return json({ ok: false, error: "forbidden" }, 403);
    const items = Array.isArray(body?.items) ? (body!.items as Record<string, unknown>[]).slice(0, 60) : [];
    if (!items.length) return json({ ok: false, error: "no items" }, 400);
    const rows = [];
    for (const it of items) {
      const q = byId.get(String(it.id ?? ""));
      if (!q || q.kind === "A") return json({ ok: false, error: `quote not allowed: ${it.id}` }, 403);
      if (sent.has(q.id)) return json({ ok: false, error: `ใบ ${q.id} แจ้งผลิตแล้ว ต้องกดอัปเดตใบนี้ใหม่ก่อน` }, 409);
      const month = it.month == null ? null : String(it.month);
      if (month && !MONTH.test(month)) return json({ ok: false, error: "bad month" }, 400);
      const result = it.result == null ? null : String(it.result);
      if (q.kind === "B" && !month) return json({ ok: false, error: "ต้องเลือกเดือน" }, 400);
      if (q.kind === "C" && (!result || !RESULTS.has(result))) return json({ ok: false, error: "bad result" }, 400);
      if (result === "win" && !month) return json({ ok: false, error: "ต้องเลือกเดือนที่ใช้ของ" }, 400);
      rows.push({
        quote_id: q.id, month: q.kind === "B" || result === "win" ? month : null, result: q.kind === "C" ? result : null,
        reason: result === "loss" ? String(it.reason ?? "").slice(0, 120) || null : null,
        stale: false, answered_at: now, by_user: ctx.userId, by_rep: ctx.repCode, by_name: who,
      });
    }
    const { error } = await sb.from("qp_answers").upsert(rows, { onConflict: "quote_id" });
    if (error) return json({ ok: false, error: error.message }, 500);
    await sb.from("qp_answer_log").insert(rows.map((r) => ({ quote_id: r.quote_id, action: "answer", month: r.month, result: r.result, reason: r.reason, by_user: ctx.userId, by_name: who })));
    return json({ ok: true, at: now.slice(0, 10), by: ctx.repCode, byName: who });
  }

  if (action === "deposit") {
    if (!["se", "coach", "admin"].includes(view)) return json({ ok: false, error: "forbidden" }, 403);
    const q = byId.get(String(body?.id ?? ""));
    if (!q || q.kind !== "C" || q.depSys) return json({ ok: false, error: "quote not allowed" }, 403);
    const { error } = await sb.from("qp_deposits").upsert({ quote_id: q.id, paid: !!body?.paid, at: now, by_user: ctx.userId, by_name: who }, { onConflict: "quote_id" });
    if (error) return json({ ok: false, error: error.message }, 500);
    await sb.from("qp_answer_log").insert({ quote_id: q.id, action: body?.paid ? "deposit_on" : "deposit_off", by_user: ctx.userId, by_name: who });
    return json({ ok: true });
  }

  if (action === "reopen") {
    if (!["se", "coach", "admin"].includes(view)) return json({ ok: false, error: "forbidden" }, 403);
    const q = byId.get(String(body?.id ?? ""));
    const from = q ? sent.get(q.id) : undefined;
    if (!q || q.kind === "A" || !from) return json({ ok: false, error: "quote not allowed" }, 403);
    const { error } = await sb.from("qp_answers").upsert({ quote_id: q.id, stale: true, reopened_from: from }, { onConflict: "quote_id" });
    if (error) return json({ ok: false, error: error.message }, 500);
    await sb.from("qp_answer_log").insert({ quote_id: q.id, action: "reopen", month: from, by_user: ctx.userId, by_name: who });
    return json({ ok: true, from });
  }

  if (action === "confirm") {
    if (view !== "admin") return json({ ok: false, error: "forbidden" }, 403);
    const month = currentRound(d.rounds.map((r) => r.month));
    if (String(body?.month ?? "") !== month) return json({ ok: false, error: `รอบปัจจุบันคือ ${month}` }, 409);
    const cur = d.today.slice(0, 7);
    // นับทุกใบ (ไม่สนตัวกรองบนหน้าจอ) : Win + วันส่ง / Win ระบุเดือน / คาดว่า Win + เดือน
    const ids = d.quotes.filter((q) => !sent.has(q.id) && counted(q, d.answers[q.id], cur)).map((q) => q.id);
    const { error: e1 } = await sb.from("qp_rounds").insert({ month, confirmed_at: now, confirmed_by: ctx.userId, by_name: who });
    if (e1) return json({ ok: false, error: e1.message }, e1.code === "23505" ? 409 : 500);
    const items = ids.map((id) => {
      const a: Ans | undefined = d.answers[id];
      return { month, quote_id: id, answer: a ? { month: a.month, result: a.result, reason: a.reason, at: a.at, by: a.by, byName: a.byName } : null, reopened_from: d.reopened[id] ?? null };
    });
    for (let i = 0; i < items.length; i += 500) {
      const { error } = await sb.from("qp_round_items").insert(items.slice(i, i + 500));
      if (error) { await sb.from("qp_rounds").delete().eq("month", month); return json({ ok: false, error: error.message }, 500); }
    }
    const reo = ids.filter((id) => d.reopened[id]);
    for (let i = 0; i < reo.length; i += 300) await sb.from("qp_answers").update({ reopened_from: null }).in("quote_id", reo.slice(i, i + 300));
    return json({ ok: true, month, count: ids.length, at: now });
  }

  if (action === "undo") {
    if (view !== "admin") return json({ ok: false, error: "forbidden" }, 403);
    const last = [...d.rounds].sort((a, b) => b.month.localeCompare(a.month))[0];
    if (!last || String(body?.month ?? "") !== last.month) return json({ ok: false, error: "ยกเลิกได้เฉพาะรอบล่าสุด" }, 409);
    // คืนสถานะแจ้งซ้ำให้ใบที่มาจากการแจ้งซ้ำ
    for (const [id, from] of Object.entries(last.reo)) await sb.from("qp_answers").update({ reopened_from: from }).eq("quote_id", id);
    const { error } = await sb.from("qp_rounds").delete().eq("month", last.month);
    if (error) return json({ ok: false, error: error.message }, 500);
    await sb.from("qp_answer_log").insert({ quote_id: "-", action: "undo_round", month: last.month, by_user: ctx.userId, by_name: who });
    return json({ ok: true });
  }

  if (action === "nudge") {
    if (view === "se") return json({ ok: false, error: "forbidden" }, 403);
    const want = new Set((Array.isArray(body?.reps) ? (body!.reps as unknown[]) : []).map(String).slice(0, 300));
    const todo = todoQuotes(d.quotes, d.answers, (id) => sent.has(id));
    const per = new Map<string, number>();
    todo.forEach((q) => { if (q.owner && (!want.size || want.has(q.owner))) per.set(q.owner, (per.get(q.owner) ?? 0) + 1); });
    if (!per.size) return json({ ok: true, people: 0, devices: 0 });
    const { data: profs } = await sb.from("profiles").select("id, rep_code").in("rep_code", [...per.keys()]).eq("status", "approved");
    const round = currentRound(d.rounds.map((r) => r.month));
    let devices = 0;
    const reached = new Set<string>();
    for (const p of profs ?? []) {
      const n = per.get(p.rep_code as string) ?? 0;
      if (!n) continue;
      reached.add(p.rep_code as string);
      devices += await pushToUser(sb, p.id as string, { title: "ใบเสนอราคาแจ้งแผนผลิต", body: `มีใบเสนอราคารออัปเดต ${n} ใบ ก่อนส่งทีมวางแผนผลิต รอบ ${round}`, url: "/app/quote-plan", tag: "quote-plan" });
    }
    return json({ ok: true, people: reached.size, devices, noAccount: per.size - reached.size });
  }

  return json({ ok: false, error: "unknown action" }, 400);
}
