import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { TL_LATE, TL_META, TL_QUIET_DAYS, TL_SALES, type TlFilters, type TlGroup, type TlJob, type TlStep } from "@/lib/commission/customer-timeline-store";
/**
 * Timeline ลูกค้า — customer_timeline_jobs (scripts/sync-customer-timeline.mjs)
 * GET ?grp=roof|smart|qchang &q= &next=<step key | done | cancelled> &mine=1 &late=1 &sort=long|recent &page=0 [&mode=card]
 * ขอบเขต (ต้องมี session จริง เพราะมีชื่อลูกค้า):
 *   admin: ทุกร้าน ; area_head / area / coach / re: ร้านที่ดูแล ; dealer: ร้านตัวเอง ; sales: งานที่ตัวเองเป็นผู้สร้าง/ผู้ขาย (rep_code)
 */
const ROLES = new Set(["admin", "area_head", "area", "coach", "re", "dealer", "sales"]);
const PAGE = 40;
type Light = { job_id: string; grp: TlGroup; dealer_code: string; next_key: string | null; next_owner: string | null; last_at: string | null; cancelled: boolean; created_date: string; search_text: string | null };
const json = (b: unknown, s = 200) => NextResponse.json(b, { status: s });
const daysSince = (iso: string | null, today: string) => (iso ? Math.max(0, Math.round((Date.parse(today) - Date.parse(iso.slice(0, 10))) / 864e5)) : null);

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!ROLES.has(ctx.role)) return json({ ok: false, error: "forbidden" }, 403);
  const sp = req.nextUrl.searchParams;
  const grp = (["roof", "smart", "qchang"].includes(sp.get("grp") ?? "") ? sp.get("grp") : null) as TlGroup | null;
  const q = (sp.get("q") ?? "").trim().toLowerCase().replace(/-/g, "").slice(0, 60);
  const nextF = sp.get("next");
  const mine = sp.get("mine") === "1";
  const lateOnly = sp.get("late") === "1";
  const recentFirst = sp.get("sort") === "recent";
  const page = Math.max(0, Math.min(500, Number(sp.get("page") ?? 0) || 0));
  const card = sp.get("mode") === "card";
  const today = bangkokToday();

  /* ---- ขอบเขต ---- */
  let kind: "all" | "stores" | "store" | "rep";
  let dealers: string[] | null = null;
  let rep: string | null = null;
  if (ctx.role === "sales") {
    if (!ctx.repCode) return json({ ok: false, error: "forbidden" }, 403);
    kind = "rep";
    rep = ctx.repCode;
  } else if (ctx.allowedDealerCodes === "all") kind = "all";
  else {
    dealers = ctx.allowedDealerCodes;
    kind = ctx.role === "dealer" || dealers.length === 1 ? "store" : "stores";
  }
  const sb = createServiceClient();

  /* ---- แถวย่อ (นับ / กรอง) ---- */
  const lightAll: Light[] = [];
  for (let last = ""; ; ) {
    let qq = sb.from("customer_timeline_jobs").select("job_id, grp, dealer_code, next_key, next_owner, last_at, cancelled, created_date, search_text").gt("job_id", last).order("job_id").limit(1000);
    if (rep) qq = qq.eq("rep_code", rep);
    if (dealers) qq = qq.in("dealer_code", dealers.length ? dealers : ["__none__"]);
    const { data, error } = await qq;
    if (error) return json({ ok: false, error: error.message }, 500);
    lightAll.push(...((data ?? []) as Light[]));
    if (!data || data.length < 1000) break;
    last = (data[data.length - 1] as Light).job_id;
  }
  /* ---- ตัวกรอง โมเดล / ภาค / ร้าน / ผู้ดูแล ----
     ตัวเลือกสร้างจากงานในขอบเขตสิทธิ์ของผู้ใช้เท่านั้น (admin ทุกร้าน, Area/Coach ร้านที่ดูแล) ; พนักงานขายและขอบเขตร้านเดียวไม่มีตัวกรอง
     ตัวกรองมีผลก่อนนับทุกตัวเลขในหน้า (กลุ่ม / กล่องขั้นตอน / รายการ) เพื่อให้ตัวเลขตรงกับรายการ */
  const PARAM_OK = /^[A-Za-z0-9_\-ก-๙ ]{1,60}$/;
  const pv = (k: string) => { const v = sp.get(k); return v && PARAM_OK.test(v) ? v : null; };
  const fModel = pv("model"), fRegion = pv("region"), fStore = pv("store"), fSup = pv("sup");
  let filters: TlFilters | null = null;
  let light = lightAll;
  if (!card && (kind === "all" || kind === "stores")) {
    const counts = new Map<string, number>();
    lightAll.forEach((r) => counts.set(r.dealer_code, (counts.get(r.dealer_code) ?? 0) + 1));
    const codes = [...counts.keys()];
    type Dl = { code: string; name: string | null; model: string | null; region: string | null };
    type Asg = { rep_code: string; dealer_code: string; role_in_store: string };
    type Rep = { rep_code: string; name: string | null; nickname: string | null; is_active: boolean | null };
    const { data: dlRows } = codes.length ? await sb.from("dealers").select("code, name, model, region").in("code", codes) : { data: [] as Dl[] };
    const { data: asgRows } = codes.length ? await sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store").in("dealer_code", codes).in("role_in_store", ["manager", "coach"]) : { data: [] as Asg[] };
    const repCodes = [...new Set(((asgRows ?? []) as Asg[]).map((a) => a.rep_code))];
    const { data: repRows } = repCodes.length ? await sb.from("sale_reps").select("rep_code, name, nickname, is_active").in("rep_code", repCodes) : { data: [] as Rep[] };
    const repMap = new Map(((repRows ?? []) as Rep[]).filter((r) => r.is_active !== false).map((r) => [r.rep_code, r]));
    const asg = ((asgRows ?? []) as Asg[]).filter((a) => repMap.has(a.rep_code));
    const supsOf = new Map<string, string[]>();
    asg.forEach((a) => supsOf.set(a.dealer_code, [...(supsOf.get(a.dealer_code) ?? []), a.rep_code]));
    const stores = ((dlRows ?? []) as Dl[]).map((d) => ({
      code: d.code, name: d.name ?? d.code, model: d.model ?? "ไม่ระบุ", region: d.region ?? "-", n: counts.get(d.code) ?? 0, sups: supsOf.get(d.code) ?? [],
    })).sort((a, b) => a.name.localeCompare(b.name, "th"));
    const supAgg = new Map<string, { code: string; name: string; kind: "area" | "coach"; n: number }>();
    asg.forEach((a) => {
      const r = repMap.get(a.rep_code)!;
      const cur = supAgg.get(a.rep_code) ?? { code: a.rep_code, name: `${r.name ?? a.rep_code}${r.nickname ? ` (${r.nickname})` : ""}`, kind: a.role_in_store === "coach" ? ("coach" as const) : ("area" as const), n: 0 };
      cur.n += counts.get(a.dealer_code) ?? 0;
      supAgg.set(a.rep_code, cur);
    });
    const sups = [...supAgg.values()].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "th") : a.kind === "area" ? -1 : 1));
    filters = { stores, sups };
    if (fModel || fRegion || fStore || fSup) {
      const supStores = fSup ? new Set(asg.filter((a) => a.rep_code === fSup).map((a) => a.dealer_code)) : null;
      const allowed = new Set(stores.filter((s) => (!fModel || s.model === fModel) && (!fRegion || s.region === fRegion) && (!fStore || s.code === fStore) && (!supStores || supStores.has(s.code))).map((s) => s.code));
      light = lightAll.filter((r) => allowed.has(r.dealer_code));
    }
  }
  // เงียบ = ยังไม่จบแต่ไม่ขยับเกิน TL_QUIET_DAYS วัน — แยกออกจาก "ค้างนาน" / "รอทีมขาย" / รายการหลัก (ยังค้นหาได้)
  const isQuiet = (r: Light) => !r.cancelled && !!r.next_key && (daysSince(r.last_at, today) ?? 0) > TL_QUIET_DAYS;
  const isLate = (r: Light) => {
    if (r.cancelled || !r.next_key || isQuiet(r)) return false;
    const w = daysSince(r.last_at, today) ?? 0;
    return r.next_key === "ase_back" ? w > TL_LATE.aseBack : w > TL_LATE.other;
  };
  const groups = { roof: 0, smart: 0, qchang: 0 } as Record<TlGroup, number>;
  light.forEach((r) => (groups[r.grp] = (groups[r.grp] ?? 0) + 1));
  const inGrp = light.filter((r) => !grp || r.grp === grp);
  const searched = q ? inGrp.filter((r) => (r.search_text ?? "").replace(/-/g, "").includes(q) || r.job_id.toLowerCase().includes(q)) : inGrp;
  const open = searched.filter((r) => !r.cancelled);
  const active = open.filter((r) => !isQuiet(r));
  const bucketMap = new Map<string, number>();
  active.forEach((r) => { if (r.next_key) bucketMap.set(r.next_key, (bucketMap.get(r.next_key) ?? 0) + 1); });
  const base = {
    ok: true as const,
    today,
    scope: { kind, label: kind === "rep" ? "งานของฉัน" : kind === "store" ? "งานของร้าน" : kind === "stores" ? `ร้านที่ดูแล ${dealers?.length ?? 0} ร้าน` : "ทุกร้าน" },
    groups,
    filters: card ? null : filters,
    total: light.length,
    buckets: [...bucketMap.entries()].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n),
    cancelled: searched.filter((r) => r.cancelled).length,
    done: open.filter((r) => !r.next_key).length,
    late: active.filter(isLate).length,
    quiet: open.filter(isQuiet).length,
    salesTurn: active.filter((r) => r.next_owner === TL_SALES).length,
  };
  const { data: fresh } = await sb.from("customer_timeline_jobs").select("synced_at").order("synced_at", { ascending: false }).limit(1).maybeSingle();
  if (card) return json({ ...base, syncedAt: fresh?.synced_at ?? null, matched: searched.length, jobs: [] });

  /* ---- รายการหน้านี้ ---- */
  const filtered = searched
    // งานเงียบ: แสดงเมื่อค้นหา หรือกดกล่อง "เงียบ" เท่านั้น
    .filter((r) => nextF === "quiet" ? isQuiet(r) : !isQuiet(r) || (!!q && !nextF && !mine && !lateOnly))
    .filter((r) => (!mine || (!r.cancelled && r.next_owner === TL_SALES)) && (!lateOnly || isLate(r)))
    .filter((r) => !nextF || nextF === "quiet" || (nextF === "cancelled" ? r.cancelled : nextF === "done" ? !r.cancelled && !r.next_key : !r.cancelled && r.next_key === nextF))
    // เรียงตามวันที่ขยับล่าสุด: ค่าเริ่มต้น = ค้างนานสุดก่อน (last_at เก่าสุดอยู่บน) ; sort=recent = เพิ่งขยับก่อน ; งานที่ไม่มีวันที่อยู่ท้ายสุดเสมอ
    .sort((a, b) => {
      // งานที่ยังเดินอยู่ขึ้นก่อน ; ครบทุกขั้น / ยกเลิก ไปท้าย (ไม่ให้งานเก่าที่จบแล้วมาอยู่บนสุดตอนเรียง "ค้างนานสุด")
      const tier = (r: Light) => (r.cancelled ? 2 : !r.next_key ? 1 : 0);
      if (tier(a) !== tier(b)) return tier(a) - tier(b);
      const x = a.last_at, y = b.last_at;
      if (!x && !y) return 0;
      if (!x) return 1;
      if (!y) return -1;
      const d = x < y ? -1 : x > y ? 1 : 0;
      return recentFirst ? -d : d;
    });
  const ids = filtered.slice(page * PAGE, page * PAGE + PAGE).map((r) => r.job_id);
  let jobs: TlJob[] = [];
  if (ids.length) {
    const { data, error } = await sb.from("customer_timeline_jobs").select("*").in("job_id", ids);
    if (error) return json({ ok: false, error: error.message }, 500);
    const codes = [...new Set((data ?? []).map((r) => r.dealer_code as string))];
    const { data: ds } = codes.length ? await sb.from("dealers").select("code, name").in("code", codes) : { data: [] as { code: string; name: string }[] };
    const dn = new Map((ds ?? []).map((d) => [d.code as string, d.name as string]));
    const byId = new Map((data ?? []).map((r) => [r.job_id as string, r]));
    jobs = ids.map((id) => byId.get(id)).filter(Boolean).map((r) => {
      const w = daysSince(r!.last_at as string | null, today);
      const late = isLate(r as unknown as Light);
      return {
        id: r!.job_id as string, group: r!.grp as TlGroup, sub: (r!.sub as string | null) ?? null, dealerCode: r!.dealer_code as string, storeName: dn.get(r!.dealer_code as string) ?? null,
        salesName: (r!.sales_name as string | null) ?? null, customer: (r!.customer_name as string | null) ?? null, province: (r!.province as string | null) ?? null, district: (r!.district as string | null) ?? null,
        solution: (r!.solution as string | null) ?? null, created: r!.created_date as string, cancelled: !!r!.cancelled, lostReason: (r!.lost_reason as string | null) ?? null,
        oppId: (r!.opp_id as string | null) ?? null, rudyProjectId: (r!.rudy_project_id as string | null) ?? null, trackingUrl: (r!.tracking_url as string | null) ?? null, folderUrl: (r!.folder_url as string | null) ?? null,
        steps: ((r!.steps as TlStep[]) ?? []).filter((s) => TL_META[s.key]), nextKey: (r!.next_key as string | null) ?? null, nextOwner: (r!.next_owner as string | null) ?? null,
        lastAt: (r!.last_at as string | null) ?? null, waitDays: w, late, quiet: isQuiet(r as unknown as Light),
      };
    });
  }
  return json({ ...base, syncedAt: fresh?.synced_at ?? null, matched: filtered.length, jobs });
}
