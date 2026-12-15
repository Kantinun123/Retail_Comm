import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { GROUPS, ITEMS, closesOn, itemsOf } from "@/lib/commission/store-audit-items";
import { getMode, isClosed, periodOf, scoresForStores, validPeriod } from "@/lib/server/store-audit";

/** ภาพรวมเครือข่าย (Admin / หัวหน้า Area): คะแนนร้าน × หมวด · เทียบ Area/Coach กับคนนอก · งานค้าง */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin" && ctx.role !== "area_head") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const period = req.nextUrl.searchParams.get("period") ?? periodOf();
  if (!validPeriod(period)) return NextResponse.json({ ok: false, error: "bad period" }, { status: 400 });
  const sb = createServiceClient();
  const mode = await getMode(sb);
  const trial = mode === "trial" || ctx.isTest;
  let q = sb.from("dealers").select("code, name, model, region").eq("is_active", true).order("name");
  if (ctx.allowedDealerCodes !== "all") q = q.in("code", ctx.allowedDealerCodes.length ? ctx.allowedDealerCodes : ["-"]);
  const { data: ds } = await q;
  const stores = ds ?? [];
  const codes = stores.map((s) => s.code as string);
  const sc = await scoresForStores(sb, codes, period, trial);
  // Area ของร้าน (manager)
  const { data: asg } = await sb.from("rep_store_assignments").select("dealer_code, rep_code, role_in_store").in("dealer_code", codes.length ? codes : ["-"]).eq("role_in_store", "manager");
  const reps = [...new Set((asg ?? []).map((a) => a.rep_code as string))];
  const { data: rn } = reps.length ? await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", reps) : { data: [] as { rep_code: string; name: string; nickname: string | null }[] };
  const repName = new Map((rn ?? []).map((r) => [r.rep_code as string, (r.nickname ? `${r.name} (${r.nickname})` : r.name) as string]));
  const areaOf = new Map<string, string>();
  for (const a of asg ?? []) if (!areaOf.has(a.dealer_code as string)) areaOf.set(a.dealer_code as string, repName.get(a.rep_code as string) ?? (a.rep_code as string));

  const rows = stores.map((s) => {
    const x = sc[s.code as string];
    const groups: Record<string, number | null> = {};
    for (const g of GROUPS) {
      const its = itemsOf(g.key), max = its.reduce((a, i) => a + i.pts, 0);
      groups[g.key] = x.byItem ? Math.round((its.reduce((a, i) => a + (x.byItem![i.id] ?? 0), 0) / max) * 100) : null;
    }
    return { code: s.code, name: s.name, model: s.model, region: s.region, area: areaOf.get(s.code as string) ?? null, total: x.total, groups, dealerStatus: x.dealerStatus, areaStatus: x.areaStatus, areaBy: x.areaBy, thirdCount: x.thirdCount, openFindings: x.openFindings };
  });

  // เทียบอัตราผ่าน: Area/Coach vs คนนอก (เฉพาะข้อที่คนนอกตรวจ ในร้านที่มีผลทั้งคู่)
  const { data: subs } = await sb.from("sa_submissions").select("id, dealer_code, source, submitter_name").in("dealer_code", codes.length ? codes : ["-"]).eq("period", period).eq("is_trial", trial).eq("status", "submitted").in("source", ["area", "third", "dealer"]);
  const ids = (subs ?? []).map((s) => s.id as number);
  const { data: ans } = ids.length ? await sb.from("sa_answers").select("submission_id, item_id, ans").in("submission_id", ids).eq("emp_rep", "") : { data: [] as { submission_id: number; item_id: string; ans: string | null }[] };
  const third = new Set(ITEMS.filter((i) => i.third && GROUPS.find((g) => g.key === i.g)?.side === "store").map((i) => i.id));
  const bySub = new Map<number, Map<string, string>>();
  for (const a of ans ?? []) { if (!a.ans || !third.has(a.item_id as string)) continue; (bySub.get(a.submission_id as number) ?? bySub.set(a.submission_id as number, new Map()).get(a.submission_id as number)!).set(a.item_id as string, a.ans as string); }
  const gap = new Map<string, { who: string; n: number; areaPass: number; thirdPass: number; dealerPass: number; dealerN: number }>();
  for (const code of codes) {
    const a = (subs ?? []).find((s) => s.dealer_code === code && s.source === "area");
    const ts = (subs ?? []).filter((s) => s.dealer_code === code && s.source === "third");
    const d = (subs ?? []).find((s) => s.dealer_code === code && s.source === "dealer");
    if (!a || ts.length === 0) continue;
    const am = bySub.get(a.id as number) ?? new Map(), dm = d ? bySub.get(d.id as number) ?? new Map() : null;
    const key = areaOf.get(code) ?? (a.submitter_name as string) ?? "-";
    const g = gap.get(key) ?? { who: key, n: 0, areaPass: 0, thirdPass: 0, dealerPass: 0, dealerN: 0 };
    for (const t of ts) for (const [item, v] of bySub.get(t.id as number) ?? new Map()) {
      if (!am.has(item)) continue;
      g.n++; if (am.get(item) === "p") g.areaPass++; if (v === "p") g.thirdPass++;
      if (dm?.has(item)) { g.dealerN++; if (dm.get(item) === "p") g.dealerPass++; }
    }
    gap.set(key, g);
  }
  const compare = [...gap.values()].filter((g) => g.n > 0).map((g) => ({ area: g.who, n: g.n, areaRate: Math.round((g.areaPass / g.n) * 100), thirdRate: Math.round((g.thirdPass / g.n) * 100), dealerRate: g.dealerN ? Math.round((g.dealerPass / g.dealerN) * 100) : null })).sort((a, b) => b.areaRate - b.thirdRate - (a.areaRate - a.thirdRate));

  const scored = rows.filter((r) => r.total != null);
  return NextResponse.json({
    ok: true, period, trial, closesOn: closesOn(period), closed: isClosed(period),
    summary: { stores: rows.length, avg: scored.length ? Math.round((scored.reduce((a, r) => a + (r.total ?? 0), 0) / scored.length) * 10) / 10 : null, dealerDone: rows.filter((r) => r.dealerStatus === "submitted").length, areaDone: rows.filter((r) => r.areaStatus === "submitted").length, thirdStores: rows.filter((r) => r.thirdCount > 0).length, openFindings: rows.reduce((a, r) => a + r.openFindings, 0), pass90: scored.filter((r) => (r.total ?? 0) >= 90).length },
    rows, compare,
  }, { headers: { "Cache-Control": "private, no-store" } });
}