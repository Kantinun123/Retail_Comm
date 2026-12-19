import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { APP_CATALOG, templateFor, type AppStatus } from "@/lib/server/app-accounts";

/** ภาพรวมบัญชีแอปของพนักงานทุกคน (Admin เท่านั้น) : ตาราง พนักงาน x แอป + สถานะขั้น Incentive */
const H = { "Cache-Control": "no-store" };
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0);

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401, headers: H });
  if (ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: H });
  const sb = createServiceClient();
  const [{ data: reps }, { data: rows }, { data: regs }] = await Promise.all([
    sb.from("sale_reps").select("rep_code, name, nickname, position, dealer_code, dealer_name, is_active").eq("is_active", true).in("position", ["se", "area_mng", "coach"]).limit(2000),
    sb.from("app_accounts").select("rep_code, app_key, status, requested_at").limit(20000),
    sb.from("app_incentive_reg").select("rep_code, stage").limit(5000),
  ]);
  const dcodes = [...new Set((reps ?? []).map((r) => r.dealer_code as string | null).filter((x): x is string => !!x))];
  const { data: dealers } = dcodes.length ? await sb.from("dealers").select("code, region").in("code", dcodes) : { data: [] };
  const regionBy = new Map((dealers ?? []).map((d) => [d.code as string, d.region as string | null]));
  const byRep = new Map<string, Map<string, { status: AppStatus; days: number }>>();
  for (const r of rows ?? []) {
    const m = byRep.get(r.rep_code as string) ?? new Map();
    m.set(r.app_key as string, { status: r.status as AppStatus, days: r.status === "req" ? daysSince(r.requested_at as string | null) : 0 });
    byRep.set(r.rep_code as string, m);
  }
  const regBy = new Map((regs ?? []).map((r) => [r.rep_code as string, r.stage as string]));
  const employees = (reps ?? []).map((r) => {
    const tpl = templateFor(r.position as string | null);
    const m = byRep.get(r.rep_code as string);
    const apps = Object.fromEntries(APP_CATALOG.map((a) => [a.k, !tpl.includes(a.k) ? { status: "na", days: 0 } : a.k === "rc" ? { status: "done", days: 0 } : m?.get(a.k) ?? { status: "none", days: 0 }]));
    return { repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, store: (r.dealer_name as string | null) ?? r.dealer_code, region: regionBy.get(r.dealer_code as string) ?? null, apps, reg: r.position === "se" ? regBy.get(r.rep_code as string) ?? null : null };
  });
  return NextResponse.json({ ok: true, apps: APP_CATALOG.map((a) => ({ k: a.k, t: a.t })), employees }, { headers: H });
}
