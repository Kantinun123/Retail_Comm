/* ยอดขายและเป้า (Admin / หัวหน้า Area / Area / Coach / RE)
   - ภาพรวม: kpi_actuals_monthly (ACT) + sales_targets (TG) ปีก่อน + ปีนี้ รายร้าน × เดือน × กลุ่ม ; LY = ACT เดือนเดียวกันปีก่อน
   - รายงานเจาะดู (มีชื่อลูกค้า): งานบริการราย Job (service_sales_union) / แบบรับเข้าราย Opp / สินค้า ราย กลุ่ม × พนักงาน × เดือน
   ขอบเขตร้านตัดสินที่ API (allowedDealerCodes) — ไฟล์นี้รับรายการร้านที่อนุญาตแล้ว */
import { createServiceClient } from "@/lib/supabase/service";

export const SO_KINDS = ["service_sales", "product_sales", "design_intake"] as const;
export type SoKind = (typeof SO_KINDS)[number];
export const SO_ROLES = new Set(["admin", "area_head", "area", "coach", "re"]);

/** [ACT, TG, { group: [ACT, TG] }] */
export type SoCell = [number, number, Record<string, [number, number]>];
export interface SoStore { code: string; name: string; model: string; region: string; area: string; coach: string; k: Record<SoKind, SoCell[]> }
export interface SoOverview { year: number; curMonth: number; generatedAt: string; groups: Record<string, string[]>; stores: SoStore[] }

type Svc = ReturnType<typeof createServiceClient>;
type Row = Record<string, unknown>;
type Q = any;
async function all(svc: Svc, table: string, cols: string, build: (q: Q) => Q, order: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let f = 0; ; f += 1000) {
    let q = build(svc.from(table).select(cols));
    for (const o of order) q = q.order(o);
    const { data, error } = await q.range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    const rows = (data ?? []) as unknown as Row[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
const bkk = () => new Date(Date.now() + 7 * 3600e3);
const repLabel = (r: Row) => String(r.name ?? "") + (r.nickname ? ` (${r.nickname})` : "");

let cache: { at: number; data: SoOverview } | null = null;
const TTL = 10 * 60 * 1000;

/** ภาพรวมทุกร้าน HE / SCG Home ที่ยังเป็นตัวแทน (cache 10 นาที) */
async function overviewAll(): Promise<SoOverview> {
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  const svc = createServiceClient();
  const now = bkk();
  const Y = now.getUTCFullYear(), CUR_M = now.getUTCMonth() + 1;
  const from = `${Y - 1}-01`, to = `${Y}-12`;
  const { data: dealers, error } = await svc.from("dealers").select("code, name, model, region, report_active, is_active").in("model", ["Housing Expert", "SCG Home"]);
  if (error) throw new Error(error.message);
  const scope = (dealers ?? []).filter((d) => d.is_active !== false && d.report_active !== false);
  const [act, tg, asg] = await Promise.all([
    all(svc, "kpi_actuals_monthly", "kind, dealer_code, period, group3, actual", (q) => q.gte("period", from).lte("period", to), ["kind", "dealer_code", "period", "group3"]),
    all(svc, "sales_targets", "kind, dealer_code, period, group3, target", (q) => q.gte("period", from).lte("period", to), ["id"]),
    all(svc, "rep_store_assignments", "rep_code, dealer_code, role_in_store", (q) => q.in("role_in_store", ["manager", "coach"]), ["id"]),
  ]);
  const repCodes = [...new Set(asg.map((a) => String(a.rep_code)))];
  const { data: reps } = repCodes.length ? await svc.from("sale_reps").select("rep_code, name, nickname, is_active").in("rep_code", repCodes) : { data: [] };
  const repName = new Map((reps ?? []).filter((r) => r.is_active !== false).map((r) => [r.rep_code as string, repLabel(r)]));
  const groups: Record<string, Set<string>> = { service_sales: new Set(), product_sales: new Set() };
  const M = (p: string) => (+p.slice(0, 4) - (Y - 1)) * 12 + +p.slice(5, 7) - 1;
  const S = new Map(scope.map((d) => [d.code as string, Object.fromEntries(SO_KINDS.map((k) => [k, Array.from({ length: 24 }, () => ({ a: 0, t: 0, g: {} as Record<string, [number, number]> }))]))]));
  const add = (r: Row, val: number, slot: 0 | 1) => {
    const s = S.get(String(r.dealer_code)), kind = String(r.kind);
    if (!s || !(SO_KINDS as readonly string[]).includes(kind)) return;
    const c = s[kind][M(String(r.period))];
    if (!c) return;
    if (slot === 0) c.a += val; else c.t += val;
    if (r.group3 && kind !== "design_intake") { groups[kind].add(String(r.group3)); (c.g[String(r.group3)] ??= [0, 0])[slot] += val; }
  };
  for (const r of act) add(r, Number(r.actual) || 0, 0);
  for (const r of tg) add(r, Number(r.target) || 0, 1);
  const round = (x: number) => Math.round(x);
  const firstName = (code: string, role: string, none: string) =>
    asg.filter((x) => x.dealer_code === code && x.role_in_store === role).map((x) => repName.get(String(x.rep_code))).filter(Boolean).sort()[0] ?? none;
  const stores: SoStore[] = scope.map((d) => ({
    code: d.code, name: d.name, model: d.model, region: d.region ?? "ไม่ระบุภาค",
    area: firstName(d.code, "manager", "ไม่มี Area"), coach: firstName(d.code, "coach", "ไม่มี Coach"),
    k: Object.fromEntries(SO_KINDS.map((k) => [k, S.get(d.code)![k].map((c) => [round(c.a), round(c.t), Object.fromEntries(Object.entries(c.g).map(([g, v]) => [g, [round(v[0]), round(v[1])]]))] as SoCell)])) as Record<SoKind, SoCell[]>,
  })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const data: SoOverview = { year: Y, curMonth: CUR_M, generatedAt: now.toISOString().slice(0, 16), groups: { service_sales: [...groups.service_sales], product_sales: [...groups.product_sales] }, stores };
  cache = { at: Date.now(), data };
  return data;
}

export async function getSalesOverview(allowed: "all" | string[]): Promise<SoOverview> {
  const d = await overviewAll();
  if (allowed === "all") return d;
  const set = new Set(allowed);
  return { ...d, stores: d.stores.filter((s) => set.has(s.code)) };
}

export const SO_JOB_COLS: Record<SoKind, string[]> = {
  service_sales: ["period", "date", "source", "job", "group", "sub", "customer", "province", "amount", "sales", "jobType"],
  design_intake: ["period", "date", "opp", "type", "solution", "sub", "stage", "sales", "rudy"],
  product_sales: ["period", "group", "sales", "source", "amount", "lines", "matched"],
};

/** รายงานของร้านเดียว ช่วง from..to (YYYY-MM) */
export async function getSalesJobs(kind: SoKind, dealer: string, from: string, to: string): Promise<unknown[][]> {
  const svc = createServiceClient();
  const repNames = async (codes: string[]) => {
    const u = [...new Set(codes.filter(Boolean))];
    if (!u.length) return new Map<string, string>();
    const { data } = await svc.from("sale_reps").select("rep_code, name, nickname").in("rep_code", u);
    return new Map((data ?? []).map((r) => [r.rep_code as string, repLabel(r)]));
  };
  const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
  if (kind === "service_sales") {
    const rows = await all(svc, "service_sales_union", "source, period, sale_date, group3, sub_group, solution_name, sub_solution_name, province_name, project_number, amount, customer_name, type_of_job, sales_name, rep_code",
      (q) => q.eq("dealer_code", dealer).gte("period", from).lte("period", to), ["period", "source", "project_number", "sale_date", "amount"]);
    const names = await repNames(rows.map((r) => String(r.rep_code ?? "")));
    return rows.map((r) => [r.period, r.sale_date, r.source, r.project_number, r.group3, r.sub_group || r.sub_solution_name || r.solution_name, r.customer_name, r.province_name, r2(r.amount),
      (r.rep_code ? names.get(String(r.rep_code)) : null) ?? r.sales_name, r.type_of_job]);
  }
  if (kind === "design_intake") {
    const rows = await all(svc, "design_intake_lines", "opp_id, period, created_date, design_type, product_solution, product_sub_solution, service_solution, service_sub_solution, stage, rep_code, creator, rudy_id",
      (q) => q.eq("dealer_code", dealer).gte("period", from).lte("period", to).not("design_type", "is", null), ["id"]);
    const names = await repNames(rows.map((r) => String(r.rep_code ?? "")));
    return rows.map((r) => [r.period, r.created_date, r.opp_id, r.design_type, r.product_solution ?? r.service_solution, r.product_sub_solution ?? r.service_sub_solution, r.stage,
      (r.rep_code ? names.get(String(r.rep_code)) : null) ?? r.creator, r.rudy_id]);
  }
  // สินค้า: ช่องทาง Retail + มีกลุ่ม 6 กลุ่ม (กติกาเดียวกับ ACT) รวมเป็น กลุ่ม × พนักงาน × เดือน
  const rows = await all(svc, "product_sales_lines", "period, group6, salesperson, rep_code, amount, line_count, source",
    (q) => q.eq("dealer_code", dealer).gte("period", from).lte("period", to).eq("channel", "Retail").not("group6", "is", null), ["id"]);
  const names = await repNames(rows.map((r) => String(r.rep_code ?? "")));
  const agg = new Map<string, unknown[]>();
  for (const r of rows) {
    const who = (r.rep_code ? names.get(String(r.rep_code)) : null) ?? (r.salesperson ? String(r.salesperson) : "ไม่ระบุพนักงาน");
    const k = [r.period, r.group6, who, r.source].join("|");
    const e = agg.get(k) ?? [r.period, r.group6, who, r.source, 0, 0, !!r.rep_code];
    e[4] = (e[4] as number) + (Number(r.amount) || 0);
    e[5] = (e[5] as number) + (Number(r.line_count) || 0);
    agg.set(k, e);
  }
  return [...agg.values()].map((e) => { e[4] = r2(e[4]); return e; });
}
