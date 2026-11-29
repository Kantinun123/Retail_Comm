import { NextRequest, NextResponse } from "next/server";
import { canAccessDealer, getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { aggLeads, type LeadItem, type LeadScopeKind, type LeadStatus } from "@/lib/commission/lead-tracking-store";
/**
 * ติดตาม Lead Online (CRM) — ข้อมูลจาก lead_tracking_lines (scripts/sync-lead-tracking.mjs)
 * GET ?period=YYYY | YYYY-MM [&dealerCode=] [&mode=card]
 * ขอบเขต (ต้องมี session จริงเสมอ เพราะมีชื่อ/เบอร์ลูกค้า):
 *   admin            : ทุกร้าน HE/SCG Home + "ขายตรง/ทีมอื่น" ; dealerCode = เจาะร้าน
 *   area_head / area / coach / re : ร้านที่ดูแล ; dealerCode = เจาะร้าน (ต้องอยู่ในขอบเขต)
 *   dealer           : ร้านตัวเอง
 *   sales            : เฉพาะ Lead ที่ตัวเองเป็นเจ้าของ
 * รายการ Lead (มีข้อมูลลูกค้า) ส่งเฉพาะมุมมองร้านเดียว / พนักงาน ; มุมมองหลายร้านส่งแค่ตัวเลขรวม
 * Win Contract = ยอดขาย LHS/Rudy (รวม VAT) ของทุก Opp ที่เปิดจาก Lead (opp.rudy_id -> service_sales_lines.project_number) ตาม Power BI
 */
const ROLES = new Set(["admin", "area_head", "area", "coach", "re", "dealer", "sales"]);
const COLS =
  "lead_id, created_date, updated_date, period, status, reason, topic, category, solution, origin, sub_origin, customer_name, phone, phone2, line_id, province, district, opp_id, opp_stage, opp_count, rudy_ids, dealer_code, rep_code, lead_owner, synced_at";
type Row = {
  lead_id: string; created_date: string; updated_date: string | null; period: string; status: string; reason: string | null; topic: string | null;
  category: string | null; solution: string | null; origin: string | null; sub_origin: string | null; customer_name: string | null; phone: string | null;
  phone2: string | null; line_id: string | null; province: string | null; district: string | null; opp_id: string | null; opp_stage: string | null;
  opp_count: number; rudy_ids: string[] | null; dealer_code: string | null; rep_code: string | null; lead_owner: string | null; synced_at: string;
};
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!ROLES.has(ctx.role)) return json({ ok: false, error: "forbidden" }, 403);
  const sp = req.nextUrl.searchParams;
  const today = bangkokToday();
  const period = sp.get("period")?.trim() || today.slice(0, 4);
  if (!/^\d{4}(-\d{2})?$/.test(period)) return json({ ok: false, error: "invalid period" }, 400);
  const year = period.slice(0, 4);
  const card = sp.get("mode") === "card";
  const reqDealer = sp.get("dealerCode")?.trim() || null;

  /* ---- ขอบเขต ---- */
  let kind: LeadScopeKind;
  let dealerFilter: string[] | null = null; // null = ไม่กรองร้าน (admin ทุกแถว)
  let repFilter: string | null = null;
  if (ctx.role === "sales") {
    if (!ctx.repCode) return json({ ok: false, error: "forbidden" }, 403);
    kind = "rep";
    repFilter = ctx.repCode;
  } else if (reqDealer) {
    if (!canAccessDealer(ctx, reqDealer)) return json({ ok: false, error: "forbidden" }, 403);
    kind = "store";
    dealerFilter = [reqDealer];
  } else if (ctx.allowedDealerCodes === "all") {
    kind = "all";
  } else if (ctx.allowedDealerCodes.length === 1 || ctx.role === "dealer") {
    if (!ctx.allowedDealerCodes.length) return json({ ok: false, error: "forbidden" }, 403);
    kind = "store";
    dealerFilter = [ctx.allowedDealerCodes[0]];
  } else {
    kind = "stores";
    dealerFilter = ctx.allowedDealerCodes;
  }

  /* ---- อ่านข้อมูลของทั้งปี (keyset ตาม lead_id ; PostgREST คืนครั้งละ 1,000 แถว) ---- */
  const sb = createServiceClient();
  const rows: Row[] = [];
  for (let last = ""; ; ) {
    let q = sb.from("lead_tracking_lines").select(COLS).gte("period", `${year}-01`).lte("period", `${year}-12`).gt("lead_id", last).order("lead_id").limit(1000);
    if (dealerFilter) q = q.in("dealer_code", dealerFilter.length ? dealerFilter : ["__none__"]);
    if (repFilter) q = q.eq("rep_code", repFilter);
    const { data, error } = await q;
    if (error) return json({ ok: false, error: error.message }, 500);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
    last = (data[data.length - 1] as Row).lead_id;
  }
  const [{ data: freshRow }, { data: yearRows }] = await Promise.all([
    sb.from("lead_tracking_lines").select("created_date, synced_at").lte("created_date", today).order("created_date", { ascending: false }).limit(1).maybeSingle(),
    card ? Promise.resolve({ data: [] as { period: string }[] }) : sb.from("lead_tracking_lines").select("period").order("period", { ascending: true }).limit(1),
  ]);
  const firstYear = Number(((yearRows ?? [])[0]?.period as string | undefined)?.slice(0, 4) ?? year);
  const years: string[] = [];
  for (let y = Number(today.slice(0, 4)); y >= Math.min(firstYear, Number(year)); y--) years.push(String(y));

  /* ---- Win Contract ---- */
  const rudy = [...new Set(rows.flatMap((r) => r.rudy_ids ?? []))];
  const winOf = new Map<string, number>();
  for (let i = 0; i < rudy.length; i += 300) {
    const { data, error } = await sb.from("service_sales_lines").select("project_number, amount_incl_vat").in("project_number", rudy.slice(i, i + 300));
    if (error) return json({ ok: false, error: error.message }, 500);
    (data ?? []).forEach((s) => winOf.set(s.project_number as string, (winOf.get(s.project_number as string) ?? 0) + Number(s.amount_incl_vat ?? 0)));
  }

  /* ---- ชื่อร้าน / พนักงาน ---- */
  const codes = [...new Set([...(dealerFilter ?? []), ...rows.map((r) => r.dealer_code).filter((x): x is string => !!x)])];
  const repCodes = [...new Set(rows.map((r) => r.rep_code).filter((x): x is string => !!x))];
  const [{ data: dealers }, { data: reps }, { data: asg }] = await Promise.all([
    codes.length ? sb.from("dealers").select("code, name, model, region").in("code", codes) : Promise.resolve({ data: [] as { code: string; name: string; model: string | null; region: string | null }[] }),
    repCodes.length ? sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", repCodes) : Promise.resolve({ data: [] as { rep_code: string; name: string; nickname: string | null }[] }),
    !card && kind !== "store" && kind !== "rep" && codes.length
      ? sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store").in("dealer_code", codes).in("role_in_store", ["coach", "manager"])
      : Promise.resolve({ data: [] as { rep_code: string; dealer_code: string; role_in_store: string }[] }),
  ]);
  const dmap = new Map((dealers ?? []).map((d) => [d.code as string, d]));
  const repName = new Map((reps ?? []).map((r) => [r.rep_code as string, (r.nickname ? `${r.name} (${r.nickname})` : r.name) as string]));
  const items: LeadItem[] = rows.map((r) => ({
    id: r.lead_id,
    created: r.created_date,
    updated: r.updated_date,
    period: r.period,
    status: r.status as LeadStatus,
    reason: r.reason,
    topic: r.topic,
    category: r.category,
    solution: r.solution,
    origin: r.sub_origin ?? r.origin,
    customer: r.customer_name,
    phone: r.phone,
    phone2: r.phone2,
    lineId: r.line_id,
    province: r.province,
    district: r.district,
    age: r.status === "New" ? Math.max(0, dayDiff(r.created_date, today)) : null,
    sinceUpdate: r.updated_date ? Math.max(0, dayDiff(r.updated_date, today)) : null,
    oppId: r.opp_id,
    oppStage: r.opp_stage,
    oppCount: r.opp_count,
    win: Math.round((r.rudy_ids ?? []).reduce((s, x) => s + (winOf.get(x) ?? 0), 0)),
    owner: (r.rep_code && repName.get(r.rep_code)) || (r.lead_owner ? r.lead_owner.toLowerCase() : null),
    repCode: r.rep_code,
    dealerCode: r.dealer_code,
    dealerName: r.dealer_code ? ((dmap.get(r.dealer_code)?.name as string | undefined) ?? r.dealer_code) : null,
  }));
  const inP = items.filter((l) => (period.length === 7 ? l.period === period : true));
  const mine = kind === "all" ? inP.filter((l) => l.dealerCode) : inP;
  const monthly: Record<string, number> = {};
  (kind === "all" ? items.filter((l) => l.dealerCode) : items).forEach((l) => (monthly[l.period] = (monthly[l.period] ?? 0) + 1));
  const oneDealer = kind === "store" ? dealerFilter![0] : null;
  const scope = {
    kind,
    dealerCode: oneDealer ?? (kind === "rep" ? ctx.dealerCode : null),
    dealerName: oneDealer ? ((dmap.get(oneDealer)?.name as string | undefined) ?? oneDealer) : null,
    storeCount: kind === "all" ? new Set(mine.map((l) => l.dealerCode)).size : (dealerFilter ?? []).length,
    repName: repFilter ? (repName.get(repFilter) ?? null) : null,
  };
  const base = {
    ok: true as const,
    period,
    today,
    dataDate: (freshRow?.created_date as string | undefined) ?? null,
    syncedAt: (freshRow?.synced_at as string | undefined) ?? null,
    scope,
    me: { role: ctx.role },
    years,
    total: aggLeads(mine),
  };
  if (card) return json({ ...base, other: null, monthly: {}, stores: [], regions: [], reps: [], leads: [] });

  /* ---- แยกตามร้าน / ภาค / พนักงาน ---- */
  const coachOf = new Map<string, string>(), areaOf = new Map<string, string>();
  (asg ?? []).forEach((a) => {
    const m = a.role_in_store === "coach" ? coachOf : areaOf;
    if (!m.has(a.dealer_code as string)) m.set(a.dealer_code as string, a.rep_code as string);
  });
  const supCodes = [...new Set([...coachOf.values(), ...areaOf.values()])];
  const { data: sups } = supCodes.length ? await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", supCodes) : { data: [] as { rep_code: string; name: string; nickname: string | null }[] };
  const supName = new Map((sups ?? []).map((s) => [s.rep_code as string, ((s.nickname as string | null) ?? (s.name as string))]));
  const multi = kind === "all" || kind === "stores";
  const byStore = new Map<string, LeadItem[]>();
  if (multi) {
    (dealerFilter ?? []).forEach((c) => byStore.set(c, []));
    mine.forEach((l) => l.dealerCode && byStore.set(l.dealerCode, [...(byStore.get(l.dealerCode) ?? []), l]));
  }
  const stores = [...byStore.entries()]
    .filter(([code]) => dmap.has(code))
    .map(([code, list]) => {
      const d = dmap.get(code)!;
      return { code, name: d.name as string, model: (d.model as string | null) ?? null, region: (d.region as string | null) ?? null, coach: supName.get(coachOf.get(code) ?? "") ?? null, area: supName.get(areaOf.get(code) ?? "") ?? null, ...aggLeads(list) };
    })
    .sort((a, b) => b.by.New - a.by.New || b.stale - a.stale || b.total - a.total);
  const byRegion = new Map<string, LeadItem[]>();
  if (kind === "all") mine.forEach((l) => { const k = (dmap.get(l.dealerCode!)?.region as string | null) ?? "ไม่ระบุภาค"; byRegion.set(k, [...(byRegion.get(k) ?? []), l]); });
  const regions = [...byRegion.entries()].map(([region, list]) => ({ region, ...aggLeads(list) })).sort((a, b) => b.by.New - a.by.New || b.total - a.total);
  const byRep = new Map<string, LeadItem[]>();
  if (kind === "store") mine.forEach((l) => { const k = l.repCode ?? "—"; byRep.set(k, [...(byRep.get(k) ?? []), l]); });
  const repsAgg = [...byRep.entries()].map(([key, list]) => ({ key, name: key === "—" ? "ไม่ระบุพนักงาน" : (repName.get(key) ?? key), ...aggLeads(list) })).sort((a, b) => b.total - a.total);
  const leads = multi ? [] : [...mine].sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : a.id < b.id ? 1 : -1));
  return json({ ...base, other: kind === "all" ? aggLeads(inP.filter((l) => !l.dealerCode)) : null, monthly, stores, regions, reps: repsAgg, leads });
}
