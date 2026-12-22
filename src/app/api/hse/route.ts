import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, type AuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { computeRound, finalOf, hseAccess, type HseMetrics, type HseOverride, type HseRound } from "@/lib/server/hse";
import { pushToUser } from "@/lib/server/push";

/**
 * HSE Rewarding
 * - GET  ?round=CODE  : admin = ทุกร้าน + การปรับ + ประวัติ ; Area / Coach / หัวหน้า Area = ร้านที่ดูแล (ไม่รวมขั้นร่าง)
 *                       ร้านค้า = ร้านตัวเองหลังเผยแพร่เท่านั้น (ก่อนนั้นตอบ visible:false ไม่มีข้อมูล)
 *                       (Admin เปิด dealer_progress = ร้านค้าเห็นค่าระบบของร้านตัวเองระหว่างขั้นตรวจสอบ / ล็อกผล ; dealer_money = พร้อมประมาณการเงิน)
 * - POST (admin)      : recompute / stage / override / notify / dealer_view
 */
const STAGE_NEXT: Record<HseRound["stage"], HseRound["stage"][]> = { draft: ["review"], review: ["draft", "locked"], locked: ["review", "published"], published: ["locked"] };
const STAGE_LABEL: Record<HseRound["stage"], string> = { draft: "ร่าง", review: "ตรวจสอบ", locked: "ล็อกผล", published: "เผยแพร่" };

async function loadRound(code: string | null): Promise<HseRound | null> {
  const sb = createServiceClient();
  let q = sb.from("hse_rounds").select("*");
  q = code ? q.eq("code", code) : q.order("period_from", { ascending: false }).limit(1);
  const { data } = await q.maybeSingle();
  return (data as HseRound | null) ?? null;
}
const inScope = (ctx: AuthContext, code: string) => ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(code);

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const round = await loadRound(req.nextUrl.searchParams.get("round"));
  if (!round) return NextResponse.json({ ok: true, visible: false });
  const access = hseAccess(ctx.role, round.stage, !!round.dealer_progress);
  if (!access) return NextResponse.json({ ok: true, visible: false });
  // ร้านค้าระหว่างรอบ (ก่อนเผยแพร่) = ค่าระบบล้วน ไม่รวมการปรับของทีม ; ซ่อนเงินถ้า Admin ไม่เปิด dealer_money
  const prelim = access === "dealer" && round.stage !== "published";
  const showMoney = !prelim || !!round.dealer_money;
  const sb = createServiceClient();
  const [{ data: res, error }, { data: ovs }] = await Promise.all([
    sb.from("hse_results").select("dealer_code, dealer_name, region, metrics, computed_at").eq("round_id", round.id).order("dealer_code"),
    sb.from("hse_overrides").select("*").eq("round_id", round.id),
  ]);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const ov = new Map((ovs ?? []).map((o) => [o.dealer_code as string, o as HseOverride & { dealer_code: string }]));
  const stores = (res ?? [])
    .filter((r) => access === "admin" || inScope(ctx, r.dealer_code as string))
    .map((r) => {
      const m = r.metrics as HseMetrics;
      const o = ov.get(r.dealer_code as string) ?? null;
      const f = finalOf(m, round.rules, o);
      // ร้านค้าเห็นเฉพาะผลสุดท้าย ไม่เห็นค่าระบบ/การปรับ
      if (prelim) {
        const p = finalOf(m, round.rules, null);
        const mm = showMoney ? m : { ...m, r1: 0, r2: 0, r3: 0, total: 0 };
        const pf = showMoney ? { ...p, status: "pay" as const, total: p.r1 + p.r2 + p.r3, sysTotal: p.r1 + p.r2 + p.r3 } : { ...p, r1: 0, r2: 0, r3: 0, total: 0, sysTotal: 0, status: "pay" as const };
        return { code: r.dealer_code, name: r.dealer_name, region: r.region, metrics: mm, final: { ...pf, adjusted: false } };
      }
      if (access === "dealer") return { code: r.dealer_code, name: r.dealer_name, region: r.region, metrics: m, final: { ...f, sysTotal: f.total, adjusted: false } };
      return { code: r.dealer_code, name: r.dealer_name, region: r.region, metrics: m, override: access === "admin" ? o : null, final: f };
    });
  let log: unknown[] = [];
  if (access === "admin") {
    const { data } = await sb.from("hse_override_log").select("*").eq("round_id", round.id).order("at", { ascending: false }).limit(300);
    log = data ?? [];
  }
  const { rules, ...rest } = round;
  const roundOut = access === "dealer"
    ? { id: rest.id, code: rest.code, name: rest.name, period_from: rest.period_from, period_to: rest.period_to, stage: rest.stage, computed_at: rest.computed_at, data_through: rest.data_through, published_at: rest.published_at, locked_at: null, locked_by: null, published_by: null, notify_on_publish: false, dealer_progress: true, dealer_money: showMoney }
    : rest;
  return NextResponse.json({
    ok: true, visible: true, access, prelim, showMoney,
    round: { ...roundOut, rules: access === "dealer" ? { intake: rules.intake, quality: rules.quality, sales: rules.sales } : rules },
    canEdit: access === "admin" && (round.stage === "draft" || round.stage === "review"),
    stores, log,
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 }); }
  const round = await loadRound(typeof body.round === "string" ? body.round : null);
  if (!round) return NextResponse.json({ ok: false, error: "ไม่พบรอบ" }, { status: 404 });
  const sb = createServiceClient();
  const by = ctx.email ?? ctx.userId;
  const log = (action: string, change: string, reason: string | null = null, dealer: string | null = null) =>
    sb.from("hse_override_log").insert({ round_id: round.id, dealer_code: dealer, action, change, reason, by_email: by });
  const editable = round.stage === "draft" || round.stage === "review";

  if (body.action === "recompute") {
    if (!editable) return NextResponse.json({ ok: false, error: "ล็อกผลแล้ว คำนวณใหม่ไม่ได้ (ย้อนกลับไปขั้นตรวจสอบก่อน)" }, { status: 409 });
    const { rows, productSyncedAt } = await computeRound(sb, round);
    const now = new Date().toISOString();
    for (let i = 0; i < rows.length; i += 10) {
      const { error } = await sb.from("hse_results").upsert(rows.slice(i, i + 10).map((r) => ({ round_id: round.id, ...r, computed_at: now })), { onConflict: "round_id,dealer_code" });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    // ร้านที่ไม่อยู่ในรอบแล้ว (เช่น ปิดร้าน) -> ลบผลเก่า
    await sb.from("hse_results").delete().eq("round_id", round.id).lt("computed_at", now);
    await sb.from("hse_rounds").update({ computed_at: now, data_through: productSyncedAt ? productSyncedAt.slice(0, 10) : null }).eq("id", round.id);
    await log("recompute", `คำนวณใหม่ ${rows.length} ร้าน`);
    return NextResponse.json({ ok: true, stores: rows.length });
  }

  if (body.action === "stage") {
    const next = body.stage as HseRound["stage"];
    if (!STAGE_NEXT[round.stage]?.includes(next)) return NextResponse.json({ ok: false, error: `เปลี่ยนจาก ${STAGE_LABEL[round.stage]} เป็น ${STAGE_LABEL[next] ?? next} ไม่ได้` }, { status: 400 });
    if (next === "locked" && !round.computed_at) return NextResponse.json({ ok: false, error: "ต้องคำนวณก่อนล็อกผล" }, { status: 400 });
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { stage: next };
    if (next === "locked" && round.stage === "review") Object.assign(patch, { locked_at: now, locked_by: by });
    if (next === "published") Object.assign(patch, { published_at: now, published_by: by });
    if (round.stage === "published" && next === "locked") Object.assign(patch, { published_at: null, published_by: null });
    const { error } = await sb.from("hse_rounds").update(patch).eq("id", round.id).eq("stage", round.stage);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    await log(next === "published" ? "publish" : round.stage === "published" ? "unpublish" : "stage", `${STAGE_LABEL[round.stage]} -> ${STAGE_LABEL[next]}`, typeof body.reason === "string" ? body.reason : null);
    let pushed = 0;
    if (next === "published" && round.notify_on_publish) {
      const { data: res } = await sb.from("hse_results").select("dealer_code").eq("round_id", round.id);
      const codes = (res ?? []).map((r) => r.dealer_code as string);
      const { data: users } = codes.length ? await sb.from("profiles").select("id").eq("role", "dealer").eq("status", "approved").in("dealer_code", codes) : { data: [] };
      const { leaderUsers } = await import("@/lib/server/store-users");
      const ids = [...new Set([...(users ?? []).map((u) => u.id as string), ...(await leaderUsers(sb, codes)).map((l) => l.id)])];
      for (const id of ids) pushed += await pushToUser(sb, id, { title: "ผล HSE Rewarding ออกแล้ว", body: `${round.name} · ดูผลประโยชน์ของร้าน`, url: "/app/hse", tag: `hse-${round.code}` });
    }
    return NextResponse.json({ ok: true, stage: next, pushed });
  }

  if (body.action === "notify") {
    await sb.from("hse_rounds").update({ notify_on_publish: !!body.value }).eq("id", round.id);
    return NextResponse.json({ ok: true });
  }

  // ให้ร้านค้าเห็นความคืบหน้าระหว่างรอบ (+ ประมาณการเงิน) — แยก 2 สวิตช์
  if (body.action === "dealer_view") {
    const patch: { dealer_progress?: boolean; dealer_money?: boolean } = {};
    if (typeof body.progress === "boolean") patch.dealer_progress = body.progress;
    if (typeof body.money === "boolean") patch.dealer_money = body.money;
    if (!Object.keys(patch).length) return NextResponse.json({ ok: false, error: "ไม่มีค่าที่ต้องเปลี่ยน" }, { status: 400 });
    const { error: e } = await sb.from("hse_rounds").update(patch).eq("id", round.id);
    if (e) return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
    const parts = [patch.dealer_progress !== undefined ? `ร้านค้าเห็นความคืบหน้า: ${patch.dealer_progress ? "เปิด" : "ปิด"}` : null, patch.dealer_money !== undefined ? `แสดงประมาณการเงิน: ${patch.dealer_money ? "เปิด" : "ปิด"}` : null].filter(Boolean);
    await log("dealer_view", parts.join(" · "));
    return NextResponse.json({ ok: true });
  }

  if (body.action === "override") {
    if (!editable) return NextResponse.json({ ok: false, error: "ล็อกผลแล้ว ปรับไม่ได้" }, { status: 409 });
    const dealer = String(body.dealer ?? "");
    const reason = String(body.reason ?? "").trim();
    if (!dealer) return NextResponse.json({ ok: false, error: "missing dealer" }, { status: 400 });
    if (reason.length < 3) return NextResponse.json({ ok: false, error: "ต้องใส่เหตุผลการปรับ" }, { status: 400 });
    const step = (v: unknown) => (v === null || v === undefined || v === "" ? null : [0, 1, 2].includes(Number(v)) ? Number(v) : NaN);
    const o = {
      k1: step(body.k1), k3: step(body.k3),
      k2: body.k2 === null || body.k2 === undefined || body.k2 === "" ? null : !!body.k2,
      r3_amount: body.r3Amount === null || body.r3Amount === undefined || body.r3Amount === "" ? null : Number(body.r3Amount),
      status: body.status === null || body.status === undefined || body.status === "" ? null : String(body.status),
    };
    if (Number.isNaN(o.k1) || Number.isNaN(o.k3) || (o.r3_amount !== null && (!Number.isFinite(o.r3_amount) || o.r3_amount < 0)) || (o.status !== null && !["pay", "nopay", "hold"].includes(o.status)))
      return NextResponse.json({ ok: false, error: "ค่าที่ปรับไม่ถูกต้อง" }, { status: 400 });
    const { data: res } = await sb.from("hse_results").select("metrics").eq("round_id", round.id).eq("dealer_code", dealer).maybeSingle();
    if (!res) return NextResponse.json({ ok: false, error: "ไม่พบร้านในรอบนี้" }, { status: 404 });
    const { data: prev } = await sb.from("hse_overrides").select("*").eq("round_id", round.id).eq("dealer_code", dealer).maybeSingle();
    const m = res.metrics as HseMetrics;
    const before = finalOf(m, round.rules, prev as HseOverride | null), after = finalOf(m, round.rules, o as HseOverride);
    const empty = o.k1 === null && o.k2 === null && o.k3 === null && o.r3_amount === null && o.status === null;
    const q = empty
      ? sb.from("hse_overrides").delete().eq("round_id", round.id).eq("dealer_code", dealer)
      : sb.from("hse_overrides").upsert({ round_id: round.id, dealer_code: dealer, ...o, updated_by: by, updated_at: new Date().toISOString() }, { onConflict: "round_id,dealer_code" });
    const { error } = await q;
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    const parts: string[] = [];
    if (before.k1 !== after.k1) parts.push(`KPI1 Step ${before.k1} -> ${after.k1}`);
    if (before.k2 !== after.k2) parts.push(`KPI2 ${before.k2 ? "ผ่าน" : "ไม่ผ่าน"} -> ${after.k2 ? "ผ่าน" : "ไม่ผ่าน"}`);
    if (before.k3 !== after.k3) parts.push(`KPI3 Step ${before.k3} -> ${after.k3}`);
    if (before.r3 !== after.r3) parts.push(`เงิน KPI3 ${before.r3} -> ${after.r3}`);
    if (before.status !== after.status) parts.push(`สถานะ ${before.status} -> ${after.status}`);
    parts.push(`ที่จ่าย ${before.total} -> ${after.total}`);
    await log("override", empty ? `ยกเลิกการปรับ · ${parts.join(" · ")}` : parts.join(" · "), reason, dealer);
    return NextResponse.json({ ok: true, final: after });
  }
  return NextResponse.json({ ok: false, error: "unknown action" }, { status: 400 });
}
