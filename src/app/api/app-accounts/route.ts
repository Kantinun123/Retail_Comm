import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import {
  REG_ITEMS, addLog, appOf, canRequestFor, canViewRep, decryptSecret, emptyItems, loadChecklist, needsIncentiveReg,
  notifyTeam, notifyUsers, repInfo, templateFor, type RegItem, type RegKey, type TeamKey,
} from "@/lib/server/app-accounts";

/**
 * เช็คลิสต์ User ของพนักงาน (เห็นตัวเอง / Admin / Area-Coach-ร้านที่ดูแล)
 * GET  ?rep=SRxxxx (ไม่ระบุ = ตัวเอง) -> { rep, items[], reg, canRequest, isSelf }
 * POST { action: "request", repCode, keys[] }            ขอเปิด User ในแอป (สถานะ ยังไม่ได้ขอ -> รอทีมเปิด)
 * POST { action: "reveal", key }                          เปิดอ่านข้อความรหัสชั่วคราว (ครั้งเดียว, เฉพาะเจ้าตัว)
 * POST { action: "reg_submit", done: {sign,bank,idaddr,taxaddr}, idCopy, passbook }   SE ส่งขั้นลงทะเบียน Incentive ให้ SSS ตรวจ
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  const sb = createServiceClient();
  const repCode = req.nextUrl.searchParams.get("rep")?.trim() || ctx.repCode;
  if (!repCode) return fail(400, "ไม่ได้ระบุพนักงาน");
  const rep = await repInfo(sb, repCode);
  if (!rep) return fail(404, "ไม่พบพนักงาน");
  if (!canViewRep(ctx, rep)) return fail(403, "forbidden");
  const data = await loadChecklist(sb, rep);
  return NextResponse.json({ ok: true, ...data, isSelf: ctx.repCode === rep.rep_code, canRequest: canRequestFor(ctx, rep) && rep.is_active !== false }, { headers: H });
}

async function actorName(sb: ReturnType<typeof createServiceClient>, ctx: { userId: string; repCode: string | null; email: string | null }) {
  if (ctx.repCode) { const r = await repInfo(sb, ctx.repCode); if (r) return r.nickname ?? r.name; }
  const { data } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  return (data?.full_name as string | undefined) ?? ctx.email ?? "ผู้ใช้";
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const sb = createServiceClient();
  const now = new Date().toISOString();

  if (body.action === "request") {
    const repCode = String(body.repCode ?? "").trim();
    const keys = Array.isArray(body.keys) ? body.keys.map(String) : [];
    const rep = await repInfo(sb, repCode);
    if (!rep) return fail(404, "ไม่พบพนักงาน");
    if (!canRequestFor(ctx, rep) || rep.is_active === false) return fail(403, "forbidden");
    const tpl = templateFor(rep.position);
    const valid = [...new Set(keys)].filter((k) => k !== "rc" && tpl.includes(k) && appOf(k));
    if (!valid.length) return fail(400, "เลือกแอปที่ขอไม่ถูกต้อง");
    const { data: ex } = await sb.from("app_accounts").select("app_key, status").eq("rep_code", repCode).in("app_key", valid);
    const busy = new Set((ex ?? []).filter((r) => ["req", "done", "close"].includes(r.status as string)).map((r) => r.app_key as string));
    const todo = valid.filter((k) => !busy.has(k));
    if (!todo.length) return fail(409, "แอปที่เลือกมีคำขอรออยู่หรือมี User แล้ว");
    const name = await actorName(sb, ctx);
    const rows = todo.map((k) => ({ rep_code: repCode, app_key: k, status: "req", requested_at: now, requested_by: ctx.userId, requested_by_name: name, claimed_by: null, claimed_at: null, username: null, comment: null, done_at: null, done_by: null, closed_at: null, is_test: ctx.isTest, updated_at: now }));
    const { error } = await sb.from("app_accounts").upsert(rows, { onConflict: "rep_code,app_key" });
    if (error) return fail(500, error.message);
    await addLog(sb, repCode, null, ctx, name, "request", `ขอเปิด User: ${todo.map((k) => appOf(k)!.t).join(", ")}`);
    const teams = [...new Set(todo.map((k) => appOf(k)!.team))] as TeamKey[];
    await Promise.all(teams.map((t) => {
      const mine = todo.filter((k) => appOf(k)!.team === t).map((k) => appOf(k)!.t).join(" · ");
      return notifyTeam(sb, t, `ขอเปิด User: ${rep.nickname ?? rep.name}`, `${mine}${t === "sss" ? " · ใครกดรับก่อนได้งาน" : ""}`, "/app/accounts/queue", ctx.isTest);
    }));
    return NextResponse.json({ ok: true, requested: todo }, { headers: H });
  }

  if (body.action === "reveal") {
    if (ctx.viewAs || !ctx.repCode) return fail(403, "forbidden");
    const key = String(body.key ?? "");
    const { data: acc } = await sb.from("app_accounts").select("id").eq("rep_code", ctx.repCode).eq("app_key", key).maybeSingle();
    if (!acc) return fail(404, "ไม่พบข้อความ");
    const { data: s } = await sb.from("app_account_secrets").select("enc, expires_at, viewed_at").eq("account_id", acc.id).maybeSingle();
    if (!s) return fail(404, "ไม่มีข้อความ");
    if (s.viewed_at) return fail(410, "ข้อความนี้ถูกเปิดอ่านแล้วและถูกลบออกจากระบบ");
    if (new Date(s.expires_at as string).getTime() < Date.now()) return fail(410, "ข้อความหมดอายุแล้ว (48 ชั่วโมง)");
    // ทำเครื่องหมายว่าอ่านแล้วแบบ atomic ก่อนส่งข้อความกลับ
    const { data: claimed } = await sb.from("app_account_secrets").update({ viewed_at: now, enc: "" }).eq("account_id", acc.id).is("viewed_at", null).select("account_id");
    if (!claimed?.length) return fail(410, "ข้อความนี้ถูกเปิดอ่านแล้ว");
    const text = decryptSecret(s.enc as string);
    if (text == null) return fail(500, "ถอดรหัสข้อความไม่สำเร็จ");
    await addLog(sb, ctx.repCode, key, ctx, await actorName(sb, ctx), "reveal", "เปิดอ่านข้อความรหัสชั่วคราว");
    return NextResponse.json({ ok: true, text }, { headers: H });
  }

  if (body.action === "reg_submit") {
    if (ctx.viewAs || !ctx.repCode) return fail(403, "forbidden");
    const rep = await repInfo(sb, ctx.repCode);
    if (!rep || !needsIncentiveReg(rep.position)) return fail(403, "forbidden");
    const { data: reg } = await sb.from("app_incentive_reg").select("*").eq("rep_code", ctx.repCode).maybeSingle();
    if (!reg || !["todo", "fix"].includes(reg.stage as string)) return fail(409, "ตอนนี้ยังส่งข้อมูลไม่ได้");
    const done = (body.done ?? {}) as Record<string, unknown>;
    const old = { ...emptyItems(), ...((reg.items as Record<RegKey, RegItem>) ?? {}) };
    const items = { ...emptyItems() };
    for (const i of REG_ITEMS) {
      if (old[i.k].verdict === "ok") { items[i.k] = { done: true, verdict: "ok" }; continue; }
      if (done[i.k] !== true) return fail(400, `กรุณาติ๊ก “ทำแล้ว” ที่หัวข้อ ${i.t}`);
      items[i.k] = { done: true };
    }
    const idCopy = reg.stage === "fix" ? !!reg.id_copy : body.idCopy === true;
    const passbook = reg.stage === "fix" ? !!reg.passbook : body.passbook === true;
    if (!idCopy || !passbook) return fail(400, "กรุณายืนยันการแนบสำเนาบัตรประชาชนและสำเนาสมุดบัญชีในพอร์ทัล");
    const round = (reg.round as number) + 1;
    const hist = [...((reg.history as string[]) ?? []), `${new Date().toLocaleDateString("th-TH")} · ส่งให้ SSS ตรวจ (รอบ ${round})`];
    const { data: upd } = await sb.from("app_incentive_reg").update({ stage: "review", round, items, id_copy: idCopy, passbook, history: hist, updated_at: now }).eq("rep_code", ctx.repCode).in("stage", ["todo", "fix"]).select("rep_code");
    if (!upd?.length) return fail(409, "ส่งไปแล้ว");
    const name = rep.nickname ?? rep.name;
    await addLog(sb, ctx.repCode, "qcp", ctx, name, "reg_submit", `ส่งข้อมูลรับค่า Incentive ให้ SSS ตรวจ (รอบ ${round})`);
    // แจ้งผู้รับงาน Q-Chang คนเดิม ถ้าไม่มี = ทั้งทีม SSS
    const { data: q } = await sb.from("app_accounts").select("claimed_by").eq("rep_code", ctx.repCode).eq("app_key", "qcp").maybeSingle();
    if (q?.claimed_by) await notifyUsers(sb, [q.claimed_by as string], `ข้อมูลรับค่า Incentive รอตรวจ: ${name}`, `ส่งตรวจรอบที่ ${round}`, "/app/accounts/queue", ctx.isTest);
    else await notifyTeam(sb, "sss", `ข้อมูลรับค่า Incentive รอตรวจ: ${name}`, `ส่งตรวจรอบที่ ${round}`, "/app/accounts/queue", ctx.isTest);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  return fail(400, "ไม่รู้จักคำสั่ง");
}
