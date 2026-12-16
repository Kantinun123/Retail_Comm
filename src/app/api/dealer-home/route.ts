import { NextRequest, NextResponse } from "next/server";
import { canAccessDealer, getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { TL_LATE, TL_QUIET_DAYS, TL_SALES } from "@/lib/commission/customer-timeline-store";

/**
 * ติดตามงานของร้าน (หน้าใหม่ร้านค้า): งานค้างรายพนักงาน + รีวิวเชิงลบ 30 วัน
 * GET ?dealer= ; ร้านค้า = ร้านตัวเอง ; Admin / Area-Coach = ร้านในขอบเขต
 */
const LEAD_NEW_LATE = 4, LEAD_FOLLOW_STALE = 7;
const days = (d: string | null | undefined, today: string) => (d ? Math.floor((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 864e5) : null);

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const dealer = req.nextUrl.searchParams.get("dealer") ?? ctx.dealerCode ?? "";
  if (!dealer) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  if (!["admin", "dealer", "area", "coach", "re", "area_head"].includes(ctx.role) || !canAccessDealer(ctx, dealer)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sb = createServiceClient();
  const today = bangkokToday(), year = today.slice(0, 4);
  const since30 = new Date(Date.parse(today) - 30 * 864e5).toISOString().slice(0, 10);
  const [reps, leads, tl, csat] = await Promise.all([
    sb.from("sale_reps").select("rep_code, name, nickname, photo_url, position").eq("dealer_code", dealer).eq("is_active", true).order("rep_code"),
    sb.from("lead_tracking_lines").select("rep_code, status, created_date, updated_date").eq("dealer_code", dealer).in("status", ["New", "Follow-up"]).gte("period", `${year}-01`).limit(3000),
    sb.from("customer_timeline_jobs").select("rep_code, next_key, next_owner, last_at").eq("dealer_code", dealer).eq("cancelled", false).not("next_key", "is", null).limit(5000),
    sb.from("cust_sat_lines").select("q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer").eq("dealer_code", dealer).gte("eval_date", since30).limit(2000),
  ]);
  const per = new Map<string, { lead: number; tl: number }>();
  const bump = (rep: string | null, k: "lead" | "tl") => { const key = rep ?? ""; const x = per.get(key) ?? { lead: 0, tl: 0 }; x[k]++; per.set(key, x); };
  for (const l of leads.data ?? []) {
    const isNew = l.status === "New";
    const d = (isNew ? days(l.created_date, today) : days(l.updated_date ?? l.created_date, today)) ?? 0;
    if (d > TL_QUIET_DAYS) continue;
    if (isNew ? d > LEAD_NEW_LATE : d > LEAD_FOLLOW_STALE) bump(l.rep_code as string | null, "lead");
  }
  for (const j of tl.data ?? []) {
    const w = days(j.last_at, today) ?? 0;
    if (w > TL_QUIET_DAYS || j.next_owner !== TL_SALES) continue;
    if (j.next_key === "ase_back" ? w > TL_LATE.aseBack : w > TL_LATE.other) bump(j.rep_code as string | null, "tl");
  }
  const known = new Set((reps.data ?? []).map((r) => r.rep_code as string));
  const team = (reps.data ?? []).filter((r) => r.position === "se" || per.has(r.rep_code as string)).map((r) => ({ rep: r.rep_code, name: r.name, nickname: r.nickname, photo: r.photo_url, ...(per.get(r.rep_code as string) ?? { lead: 0, tl: 0 }) }));
  const un = { lead: 0, tl: 0 };
  for (const [k, v] of per) if (!k || !known.has(k)) { un.lead += v.lead; un.tl += v.tl; }
  const neg = (csat.data ?? []).filter((c) => [c.q_welcome, c.q_recommend, c.q_inform, c.q_ontime, c.q_estimate, c.q_refer].some((v) => v != null && Number(v) < 7)).length;
  return NextResponse.json({ ok: true, today, team: team.sort((a, b) => b.lead + b.tl - (a.lead + a.tl)), unassigned: un, csat: { reviews30: (csat.data ?? []).length, negative30: neg } }, { headers: { "Cache-Control": "private, no-store" } });
}