import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import {
  APP_CATALOG, REG_ITEMS, SECRET_TTL_MS, SSS_APPS, addLog, appOf, emptyItems, encryptSecret, needsIncentiveReg, isTestRep, notifyRep, notifyTeam, notifyUsers, ownerOf, repInfo,
  type RegItem, type RegKey, type TeamKey,
} from "@/lib/server/app-accounts";

/**
 * คิวของผู้ดูแลแอป (admin = ทุกทีม ; ผู้ใช้ใน app_owners = ทีมของตน)
 * GET  -> { owner, me, teams: { admin?, yo?, sss? } }
 *   admin/yo : { open[], close[] }
 *   sss      : { pool[], mine[], others[], review[], close[] }   (ระบบกดรับงานแบบ BOQ ; รับทีเดียวทั้ง 2 แอปของ Q-Chang)
 * POST { action: claim | release | assign | done | na | close_done | review, ... }
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });

interface Row { id: number; rep_code: string; app_key: string; status: string; username: string | null; requested_at: string | null; claimed_by: string | null; is_test: boolean }
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0);

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  const sb = createServiceClient();
  const owner = await ownerOf(sb, ctx);
  if (!owner) return fail(403, "forbidden");
  const teamApps = APP_CATALOG.filter((a) => owner.teams.includes(a.team)).map((a) => a.k).filter((k) => k !== "rc");
  const { data: rowsAll } = await sb.from("app_accounts").select("id, rep_code, app_key, status, username, requested_at, claimed_by, is_test").in("app_key", teamApps).in("status", ["req", "close"]).limit(3000);
  // บัญชีทดสอบเห็นเฉพาะข้อมูลทดสอบ ; admin เห็นทั้งหมด
  const rows = ((rowsAll ?? []) as Row[]).filter((r) => owner.isAdmin || r.is_test === ctx.isTest);
  const { data: regs } = owner.teams.includes("sss") ? await sb.from("app_incentive_reg").select("rep_code, round, items, id_copy, passbook, is_test").eq("stage", "review") : { data: [] as { rep_code: string; round: number; items: Record<string, RegItem>; id_copy: boolean; passbook: boolean; is_test: boolean }[] };
  const regRows = (regs ?? []).filter((r) => owner.isAdmin || r.is_test === ctx.isTest);
  const repCodes = [...new Set([...rows.map((r) => r.rep_code), ...regRows.map((r) => r.rep_code as string)])];
  const { data: reps } = repCodes.length ? await sb.from("sale_reps").select("rep_code, name, nickname, position, dealer_code, dealer_name, is_active").in("rep_code", repCodes) : { data: [] };
  const repBy = new Map((reps ?? []).map((r) => [r.rep_code as string, r]));
  const dcodes = [...new Set((reps ?? []).map((r) => r.dealer_code as string | null).filter((x): x is string => !!x))];
  const { data: dealers } = dcodes.length ? await sb.from("dealers").select("code, region").in("code", dcodes) : { data: [] };
  const regionBy = new Map((dealers ?? []).map((d) => [d.code as string, d.region as string | null]));
  const claimIds = [...new Set(rows.map((r) => r.claimed_by).filter((x): x is string => !!x))];
  const { data: owners } = await sb.from("app_owners").select("user_id, nick, team").eq("active", true);
  const nickBy = new Map((owners ?? []).map((o) => [o.user_id as string, (o.nick as string | null) ?? "SSS"]));
  const { data: adminProf } = claimIds.length ? await sb.from("profiles").select("id, full_name").in("id", claimIds).eq("role", "admin") : { data: [] };
  for (const a of adminProf ?? []) nickBy.set(a.id as string, "Admin");

  const emp = (repCode: string, rs: Row[]) => {
    const r = repBy.get(repCode);
    const dc = (r?.dealer_code as string | null) ?? null;
    return {
      repCode, name: (r?.name as string) ?? repCode, nickname: (r?.nickname as string | null) ?? null, position: (r?.position as string | null) ?? null,
      store: (r?.dealer_name as string | null) ?? dc, region: dc ? regionBy.get(dc) ?? null : null, active: r?.is_active !== false,
      apps: rs.map((x) => ({ id: x.id, key: x.app_key, name: appOf(x.app_key)?.t ?? x.app_key, status: x.status, username: x.username, days: daysSince(x.requested_at), claimedBy: x.claimed_by, claimedNick: x.claimed_by ? nickBy.get(x.claimed_by) ?? "—" : null })),
      days: Math.max(0, ...rs.map((x) => daysSince(x.requested_at))),
    };
  };
  const group = (list: Row[]) => { const m = new Map<string, Row[]>(); for (const r of list) (m.get(r.rep_code) ?? m.set(r.rep_code, []).get(r.rep_code)!).push(r); return m; };
  const teams: Record<string, unknown> = {};
  for (const t of owner.teams) {
    if (t === "sss") continue;
    const mine = rows.filter((r) => appOf(r.app_key)?.team === t);
    teams[t] = {
      open: [...group(mine.filter((r) => r.status === "req"))].map(([c, rs]) => emp(c, rs)).sort((a, b) => b.days - a.days),
      close: [...group(mine.filter((r) => r.status === "close"))].map(([c, rs]) => emp(c, rs)),
    };
  }
  if (owner.teams.includes("sss")) {
    const s = rows.filter((r) => SSS_APPS.includes(r.app_key));
    const req = group(s.filter((r) => r.status === "req"));
    const pool = [...req].filter(([, rs]) => rs.every((r) => !r.claimed_by)).map(([c, rs]) => emp(c, rs));
    const claimed = [...req].filter(([, rs]) => rs.some((r) => r.claimed_by));
    const mineReq = claimed.filter(([, rs]) => owner.isAdmin || rs.some((r) => r.claimed_by === ctx.userId)).map(([c, rs]) => emp(c, rs));
    const others = owner.isAdmin ? [] : claimed.filter(([, rs]) => !rs.some((r) => r.claimed_by === ctx.userId)).map(([c, rs]) => emp(c, rs));
    // รีวิว Incentive: ผู้รับงานคนเดิม (คนที่ claim qcp) หรือ admin
    const { data: qcp } = regRows.length ? await sb.from("app_accounts").select("rep_code, claimed_by").eq("app_key", "qcp").in("rep_code", regRows.map((r) => r.rep_code as string)) : { data: [] };
    const claimerBy = new Map((qcp ?? []).map((q) => [q.rep_code as string, q.claimed_by as string | null]));
    const review = regRows
      .filter((r) => owner.isAdmin || !claimerBy.get(r.rep_code as string) || claimerBy.get(r.rep_code as string) === ctx.userId)
      .map((r) => ({ ...emp(r.rep_code as string, []), reg: { round: r.round as number, items: r.items, idCopy: !!r.id_copy, passbook: !!r.passbook }, claimedNick: claimerBy.get(r.rep_code as string) ? nickBy.get(claimerBy.get(r.rep_code as string)!) ?? null : null }));
    teams.sss = {
      pool: pool.sort((a, b) => b.days - a.days),
      mine: mineReq.sort((a, b) => b.days - a.days),
      others,
      review,
      close: [...group(s.filter((r) => r.status === "close" && (owner.isAdmin || !r.claimed_by || r.claimed_by === ctx.userId)))].map(([c, rs]) => emp(c, rs)),
    };
  }
  const sssPeople = owner.isAdmin ? (owners ?? []).filter((o) => o.team === "sss").map((o) => ({ userId: o.user_id as string, nick: (o.nick as string | null) ?? "SSS" })) : [];
  return NextResponse.json({ ok: true, owner, me: ctx.userId, teams, people: sssPeople }, { headers: H });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  const sb = createServiceClient();
  const owner = await ownerOf(sb, ctx);
  if (!owner) return fail(403, "forbidden");
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const action = String(body.action ?? "");
  const repCode = String(body.repCode ?? "").trim();
  const rep = repCode ? await repInfo(sb, repCode) : null;
  if (!rep) return fail(404, "ไม่พบพนักงาน");
  const now = new Date().toISOString();
  const myName = owner.nick ?? ctx.email ?? "ผู้ดูแล";
  const nick = rep.nickname ?? rep.name;
  // ข้อมูลทดสอบ (หรือผู้กดเป็นบัญชีทดสอบ) -> แจ้งเตือนเฉพาะบัญชีทดสอบ
  const test = ctx.isTest || (await isTestRep(sb, repCode));
  const teamOk = (t: TeamKey) => owner.teams.includes(t);

  if (action === "claim") {
    if (!teamOk("sss")) return fail(403, "forbidden");
    const { data } = await sb.from("app_accounts").update({ claimed_by: ctx.userId, claimed_at: now, updated_at: now }).eq("rep_code", repCode).in("app_key", SSS_APPS).eq("status", "req").is("claimed_by", null).select("id");
    if (!data?.length) return fail(409, "มีคนรับงานนี้ไปแล้ว");
    await addLog(sb, repCode, null, ctx, myName, "claim", `รับงานเปิด User Q-Chang (${data.length} แอป)`);
    await notifyRep(sb, repCode, "ทีม SSS รับเรื่องเปิด User Q-Chang แล้ว", `${myName} กำลังดำเนินการให้คุณ`, "/app/accounts", test);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  if (action === "release") {
    if (!teamOk("sss")) return fail(403, "forbidden");
    let q = sb.from("app_accounts").update({ claimed_by: null, claimed_at: null, updated_at: now }).eq("rep_code", repCode).in("app_key", SSS_APPS).in("status", ["req", "close"]);
    if (!owner.isAdmin) q = q.eq("claimed_by", ctx.userId);
    const { data } = await q.select("id");
    if (!data?.length) return fail(409, "ไม่มีงานที่รับไว้ให้ปล่อย");
    await addLog(sb, repCode, null, ctx, myName, "release", "ปล่อยงานกลับกองกลาง");
    await notifyTeam(sb, "sss", `งานกลับเข้ากองกลาง: ${nick}`, `${myName} ปล่อยงาน · ใครกดรับก่อนได้งาน`, "/app/accounts/queue", test);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  if (action === "assign") {
    if (!owner.isAdmin) return fail(403, "forbidden");
    const target = String(body.userId ?? "");
    const { data: t } = await sb.from("app_owners").select("user_id, nick").eq("user_id", target).eq("team", "sss").eq("active", true).maybeSingle();
    if (!t) return fail(400, "ผู้รับงานไม่ถูกต้อง");
    const { data } = await sb.from("app_accounts").update({ claimed_by: target, claimed_at: now, updated_at: now }).eq("rep_code", repCode).in("app_key", SSS_APPS).in("status", ["req", "done", "close"]).select("id");
    if (!data?.length) return fail(409, "ไม่มีงานให้โอน");
    await addLog(sb, repCode, null, ctx, myName, "assign", `มอบหมายให้ ${t.nick ?? "SSS"}`);
    await notifyUsers(sb, [target], `มอบหมายงานให้คุณ: ${nick}`, "เปิด User Q-Chang / ตรวจข้อมูลรับค่า Incentive", "/app/accounts/queue", test);
    return NextResponse.json({ ok: true }, { headers: H });
  }

  if (action === "done" || action === "na" || action === "close_done") {
    const key = String(body.key ?? "");
    const app = appOf(key);
    if (!app || key === "rc") return fail(400, "แอปไม่ถูกต้อง");
    if (!teamOk(app.team)) return fail(403, "forbidden");
    const { data: row } = await sb.from("app_accounts").select("id, status, claimed_by").eq("rep_code", repCode).eq("app_key", key).maybeSingle();
    if (!row) return fail(404, "ไม่พบคำขอ");
    if (app.team === "sss" && !owner.isAdmin && row.claimed_by !== ctx.userId && !(action === "close_done" && !row.claimed_by)) return fail(409, "งานนี้ต้องกดรับก่อน หรือมีคนอื่นรับไปแล้ว");
    if (action === "done") {
      if (row.status !== "req") return fail(409, "คำขอนี้ไม่ได้อยู่ในสถานะรอเปิด User");
      const username = String(body.username ?? "").trim().slice(0, 150);
      if (!username) return fail(400, "กรุณากรอก User ที่เปิดให้");
      const comment = String(body.comment ?? "").trim().slice(0, 600) || null;
      const secret = String(body.secret ?? "").trim().slice(0, 600);
      const { data: u } = await sb.from("app_accounts").update({ status: "done", username, comment, done_at: now, done_by: ctx.userId, updated_at: now }).eq("id", row.id).eq("status", "req").select("id");
      if (!u?.length) return fail(409, "คำขอนี้ดำเนินการไปแล้ว");
      if (secret) await sb.from("app_account_secrets").upsert({ account_id: row.id, enc: encryptSecret(secret), created_at: now, expires_at: new Date(Date.now() + SECRET_TTL_MS).toISOString(), viewed_at: null });
      else await sb.from("app_account_secrets").delete().eq("account_id", row.id);
      if (key === "qcp" && needsIncentiveReg(rep.position)) await sb.from("app_incentive_reg").upsert({ rep_code: repCode, stage: "todo", round: 0, items: emptyItems(), id_copy: false, passbook: false, history: [], is_test: ctx.isTest, updated_at: now }, { onConflict: "rep_code", ignoreDuplicates: true });
      await addLog(sb, repCode, key, ctx, myName, "done", `เปิด User ${app.t}${secret ? " (มีข้อความรหัสชั่วคราว)" : ""}`);
      await notifyRep(sb, repCode, `${app.t} เปิด User ให้คุณแล้ว`, key === "qcp" && needsIncentiveReg(rep.position) ? "ดู User ในเช็คลิสต์ แล้วลงทะเบียนข้อมูลรับค่า Incentive ต่อ" : "ดู User ในเช็คลิสต์ของฉัน", "/app/accounts", test);
    } else if (action === "na") {
      await sb.from("app_accounts").update({ status: "na", updated_at: now }).eq("id", row.id).eq("status", "req");
      await addLog(sb, repCode, key, ctx, myName, "na", `ทำเครื่องหมายไม่ต้องใช้ ${app.t}`);
    } else {
      if (row.status !== "close") return fail(409, "ไม่ได้อยู่ในสถานะรอปิด User");
      await sb.from("app_accounts").update({ status: "closed", closed_at: now, updated_at: now }).eq("id", row.id);
      await sb.from("app_account_secrets").delete().eq("account_id", row.id);
      await addLog(sb, repCode, key, ctx, myName, "closed", `ปิด User ${app.t}`);
    }
    return NextResponse.json({ ok: true }, { headers: H });
  }

  if (action === "review") {
    if (!teamOk("sss")) return fail(403, "forbidden");
    const { data: q } = await sb.from("app_accounts").select("claimed_by").eq("rep_code", repCode).eq("app_key", "qcp").maybeSingle();
    if (!owner.isAdmin && q?.claimed_by && q.claimed_by !== ctx.userId) return fail(409, "งานนี้เป็นของผู้รับงานคนอื่น");
    const { data: reg } = await sb.from("app_incentive_reg").select("*").eq("rep_code", repCode).maybeSingle();
    if (!reg || reg.stage !== "review") return fail(409, "ไม่ได้อยู่ในสถานะรอตรวจ");
    const dec = (body.decisions ?? {}) as Record<string, { v?: string; c?: string }>;
    const items = { ...emptyItems(), ...((reg.items as Record<RegKey, RegItem>) ?? {}) };
    let bad = 0;
    for (const i of REG_ITEMS) {
      if (items[i.k].verdict === "ok") continue;
      const d = dec[i.k];
      if (d?.v === "ok") items[i.k] = { done: true, verdict: "ok" };
      else if (d?.v === "bad") {
        const c = String(d.c ?? "").trim().slice(0, 400);
        if (!c) return fail(400, `กรุณาใส่ Comment ที่หัวข้อ ${i.t}`);
        bad++;
        items[i.k] = { done: false, verdict: "bad", comment: c };
      } else return fail(400, `กรุณาตัดสินหัวข้อ ${i.t}`);
    }
    const today = new Date().toLocaleDateString("th-TH");
    const stage = bad === 0 ? "approved" : "fix";
    const hist = [...((reg.history as string[]) ?? []), bad === 0 ? `${today} · ${myName} อนุมัติ` : `${today} · ${myName} ส่งกลับแก้ ${bad} ข้อ`];
    const { data: u } = await sb.from("app_incentive_reg").update({ stage, items, history: hist, approved_at: bad === 0 ? now : null, approved_by: bad === 0 ? ctx.userId : null, updated_at: now }).eq("rep_code", repCode).eq("stage", "review").select("rep_code");
    if (!u?.length) return fail(409, "ตรวจไปแล้ว");
    await addLog(sb, repCode, "qcp", ctx, myName, bad === 0 ? "reg_approved" : "reg_returned", bad === 0 ? "อนุมัติข้อมูลรับค่า Incentive" : `ส่งกลับแก้ ${bad} ข้อ`);
    await notifyRep(sb, repCode, bad === 0 ? "ข้อมูลรับค่า Incentive ผ่านการตรวจแล้ว" : `SSS ส่งกลับให้แก้ข้อมูลรับค่า Incentive (${bad} ข้อ)`, bad === 0 ? "พร้อมรับ Incentive แล้ว" : "ดู Comment รายข้อในเช็คลิสต์ แล้วแก้ในพอร์ทัล", "/app/accounts", test);
    return NextResponse.json({ ok: true, stage }, { headers: H });
  }
  return fail(400, "ไม่รู้จักคำสั่ง");
}
