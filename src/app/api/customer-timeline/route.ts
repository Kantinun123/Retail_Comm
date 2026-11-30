import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { TL_LATE, TL_META, TL_QUIET_DAYS, TL_SALES, type TlGroup, type TlJob, type TlStep } from "@/lib/commission/customer-timeline-store";
/**
 * Timeline ลูกค้า — customer_timeline_jobs (scripts/sync-customer-timeline.mjs)
 * GET ?grp=roof|smart|qchang &q= &next=<step key | done | cancelled> &mine=1 &late=1 &page=0 [&mode=card]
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
  const light: Light[] = [];
  for (let last = ""; ; ) {
    let qq = sb.from("customer_timeline_jobs").select("job_id, grp, dealer_code, next_key, next_owner, last_at, cancelled, created_date, search_text").gt("job_id", last).order("job_id").limit(1000);
    if (rep) qq = qq.eq("rep_code", rep);
    if (dealers) qq = qq.in("dealer_code", dealers.length ? dealers : ["__none__"]);
    const { data, error } = await qq;
    if (error) return json({ ok: false, error: error.message }, 500);
    light.push(...((data ?? []) as Light[]));
    if (!data || data.length < 1000) break;
    last = (data[data.length - 1] as Light).job_id;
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
    // ค้างนานก่อน แล้วเรียงงานที่ขยับล่าสุด
    .sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || ((a.last_at ?? "") < (b.last_at ?? "") ? 1 : (a.last_at ?? "") > (b.last_at ?? "") ? -1 : 0));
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
