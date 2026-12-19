import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { appOf, needsIncentiveReg, ownerOf } from "@/lib/server/app-accounts";

/**
 * ข้อมูลหน้าออฟฟิศบัญชีแอป (Admin และผู้ดูแลแอปทุกทีม) — 1 แถว = พนักงาน 1 คน
 * รวมเฉพาะคนที่มีงานค้าง (รอเปิด / รอปิด / ลงทะเบียน Incentive ยังไม่จบ) หรือเพิ่งเสร็จใน 7 วัน ; ไม่มีชื่อผู้รับงานของคนอื่นนอกจากชื่อเล่น ; ไม่ส่ง User/รหัส/Comment
 * บัญชีทดสอบเห็นเฉพาะข้อมูลทดสอบ ; บัญชีจริงไม่เห็นข้อมูลทดสอบ
 */
const H = { "Cache-Control": "no-store" };
const DAY = 86400000;
const RECENT = 7 * DAY;
const MAX = 150;
const days = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY)) : 0);

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401, headers: H });
  const sb = createServiceClient();
  const owner = await ownerOf(sb, ctx);
  if (!owner) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: H });

  const { data: rowsAll } = await sb
    .from("app_accounts")
    .select("rep_code, app_key, status, requested_at, claimed_by, closed_at, done_at, updated_at, is_test")
    .neq("app_key", "rc")
    .in("status", ["req", "done", "close", "closed"])
    .limit(8000);
  const rows = (rowsAll ?? []).filter((r) => r.is_test === ctx.isTest);
  const { data: regsAll } = await sb.from("app_incentive_reg").select("rep_code, stage, updated_at, is_test").limit(3000);
  const regBy = new Map((regsAll ?? []).filter((g) => g.is_test === ctx.isTest).map((g) => [g.rep_code as string, g]));

  const byRep = new Map<string, typeof rows>();
  for (const r of rows) (byRep.get(r.rep_code as string) ?? byRep.set(r.rep_code as string, []).get(r.rep_code as string)!).push(r);

  const now = Date.now();
  const picked = [...byRep.entries()].filter(([rep, rs]) => {
    const reg = regBy.get(rep);
    const pending = rs.some((r) => r.status === "req" || r.status === "close") || (!!reg && reg.stage !== "approved");
    const latest = Math.max(...rs.map((r) => new Date((r.updated_at ?? r.done_at ?? r.requested_at) as string).getTime() || 0), reg ? new Date(reg.updated_at as string).getTime() : 0);
    return pending || now - latest < RECENT;
  }).slice(0, MAX);

  const repCodes = picked.map(([rep]) => rep);
  const { data: reps } = repCodes.length ? await sb.from("sale_reps").select("rep_code, name, nickname, position, dealer_code, dealer_name, is_active").in("rep_code", repCodes) : { data: [] };
  const repBy = new Map((reps ?? []).map((r) => [r.rep_code as string, r]));
  const dcodes = [...new Set((reps ?? []).map((r) => r.dealer_code as string | null).filter((x): x is string => !!x))];
  const { data: dealers } = dcodes.length ? await sb.from("dealers").select("code, region").in("code", dcodes) : { data: [] };
  const regionBy = new Map((dealers ?? []).map((d) => [d.code as string, d.region as string | null]));
  const { data: owners } = await sb.from("app_owners").select("user_id, nick").eq("active", true);
  const nickBy = new Map((owners ?? []).map((o) => [o.user_id as string, (o.nick as string | null) ?? ""]));

  const emps = picked.map(([rep, rs]) => {
    const r = repBy.get(rep);
    const dc = (r?.dealer_code as string | null) ?? null;
    const claimer = rs.find((x) => ["qcb", "qcp"].includes(x.app_key as string) && x.claimed_by)?.claimed_by as string | undefined;
    const reg = regBy.get(rep);
    return {
      id: rep,
      nick: (r?.nickname as string | null) ?? (r?.name as string | undefined) ?? rep,
      name: (r?.name as string | undefined) ?? rep,
      store: (r?.dealer_name as string | null) ?? dc ?? "",
      region: (dc ? regionBy.get(dc) : null) ?? "",
      pos: (r?.position as string | null) ?? "",
      active: r?.is_active !== false,
      claimNick: claimer ? nickBy.get(claimer) ?? null : null,
      apps: rs.map((x) => ({ t: appOf(x.app_key as string)?.t ?? (x.app_key as string), team: appOf(x.app_key as string)?.team ?? "admin", st: x.status as string, days: x.status === "req" ? days(x.requested_at as string | null) : 0 })),
      reg: needsIncentiveReg((r?.position as string | null) ?? null) && reg ? (reg.stage as string) : undefined,
    };
  });
  return NextResponse.json({ ok: true, emps }, { headers: H });
}
