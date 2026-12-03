/**
 * HSE Rewarding (โปรแกรมผลประโยชน์ร้าน Housing Expert) — คำนวณรายร้าน + รวมการปรับของทีม
 * เกณฑ์ (ผู้ใช้ยืนยัน 1–3 ธ.ค. 69):
 *  KPI1 แบบรับเข้าหลังคา = design_intake_lines ที่ design_type ไม่ว่าง และระบุสินค้า (product_solution ไม่ว่าง)
 *  KPI2 Store Standard เฉลี่ย (store_eval_effective) + Top 2 Box (cust_sat overall 9–10) + อัตราตอบ
 *       ผู้ใช้บริการ = Opp CRM (ตัดซ้ำ account_id) + งานสำรวจ BA แถว S (ตัดซ้ำชื่อลูกค้า) นับครั้งเดียวต่อร้าน ภายในช่วงโปรแกรม
 *  KPI3 สินค้า = hse_product_lines ลูกค้า Home Owner / Local Contractor 5 กลุ่ม ไม่นับงานบริการ / GL-METAL
 *       + งานบริการ B2C 3 กลุ่ม (service_sales_union = Rudy OB/NONRES + BA)
 *  rules.merge = รหัสร้านเดิม -> ร้านปัจจุบัน (เจ้าของเดียวกัน)
 */
import type { createServiceClient } from "@/lib/supabase/service";
type Sb = ReturnType<typeof createServiceClient>;

export interface HseRules {
  model: string;
  intake: { s1: number; s2: number; r1: number; r2: number };
  quality: { std: number; top2: number; resp: number; reward: number };
  sales: { s1: number; s2: number; p1: number; p2: number };
  merge?: Record<string, string>;
}
export interface HseRound {
  id: number; code: string; name: string; period_from: string; period_to: string;
  stage: "draft" | "review" | "locked" | "published"; rules: HseRules;
  computed_at: string | null; data_through: string | null; locked_at: string | null; locked_by: string | null;
  published_at: string | null; published_by: string | null; notify_on_publish: boolean;
}
export interface HseMetrics {
  intake: number; intakeAll: number; intakeMonths: Record<string, number>; k1: number; r1: number;
  std: number | null; stdMonths: number; top2: number | null; csat: number; served: number; resp: number | null; k2: boolean; r2: number;
  product: number; productAll: number; productG5: Record<string, number>; service: number; serviceBy: Record<string, number>;
  sales: number; k3: number; r3: number; total: number;
}
export interface HseDetail {
  intake: { id: string; date: string | null; p: string; type: string | null; prod: string | null; sub: string | null; stage: string | null; by: string | null; ok: boolean; why: string | null }[];
  evals: { id: string; date: string | null; p: string; by: string | null; pct: number | null; result: string | null; ok: boolean; why: string | null }[];
  csat: { id: number; date: string | null; p: string; score: number | null; top2: boolean; purpose: string | null; prod: string | null; note: string | null }[];
  served: { src: string; ref: string; cust: string | null; p: string; date: string | null; ok: boolean; why: string | null }[];
  product: { p: string; grp: string; g5: string | null; cg: string | null; cgName: string | null; bw: string | null; ch: string | null; ex: string | null; a: number; n: number; ok: boolean; why: string | null }[];
  service: { src: string; ref: string | null; cust: string | null; p: string; date: string | null; g3: string | null; sub: string | null; a: number; ok: boolean; why: string | null }[];
}
export interface HseOverride { k1: number | null; k2: boolean | null; k3: number | null; r3_amount: number | null; status: "pay" | "nopay" | "hold" | null; updated_by?: string | null; updated_at?: string | null }

export const BW_ROLES = ["Home Owner", "Local Contractor"];
const G3 = ["ROOF SERVICE", "SMART SOLUTION", "Qchang"];

/** อ่านทั้งตารางแบบแบ่งหน้า — ต้องเรียงด้วยคีย์ไม่ซ้ำเสมอ ไม่งั้นแต่ละหน้าอาจซ้ำ/ขาด */
async function all<T>(sb: Sb, table: string, cols: string, order: string[], build: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = build(sb.from(table).select(cols));
    for (const k of order) q = q.order(k);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data as T[]));
    if ((data as T[]).length < 1000) break;
  }
  return out;
}

const step = (v: number, s1: number, s2: number) => (v >= s2 ? 2 : v >= s1 ? 1 : 0);
const r1Of = (k: number, R: HseRules) => (k === 2 ? R.intake.r2 : k === 1 ? R.intake.r1 : 0);
const r3Of = (k: number, sales: number, R: HseRules) => Math.round(sales * (k === 2 ? R.sales.p2 : k === 1 ? R.sales.p1 : 0) * 100) / 100;

/** คำนวณทุกร้านของรอบ (ไม่เขียนฐานข้อมูล) */
export async function computeRound(sb: Sb, round: Pick<HseRound, "period_from" | "period_to" | "rules">) {
  const R = round.rules, FROM = round.period_from, TO = round.period_to;
  const merge = R.merge ?? {};
  const to = (c: string | null) => (c ? merge[c] ?? c : null);
  const { data: dealerRows, error } = await sb.from("dealers").select("code, name, region, is_active").eq("model", R.model).eq("is_active", true).order("code");
  if (error) throw new Error(error.message);
  const S = new Map<string, { name: string; region: string | null; m: Omit<HseMetrics, "k1" | "r1" | "k2" | "r2" | "k3" | "r3" | "total" | "std" | "top2" | "resp" | "sales"> & { stdSum: number }; d: HseDetail }>();
  for (const d of dealerRows ?? []) S.set(d.code as string, {
    name: d.name as string, region: (d.region as string | null) ?? null,
    m: { intake: 0, intakeAll: 0, intakeMonths: {}, stdSum: 0, stdMonths: 0, csat: 0, served: 0, product: 0, productAll: 0, productG5: {}, service: 0, serviceBy: {} },
    d: { intake: [], evals: [], csat: [], served: [], product: [], service: [] },
  });
  const top2Count = new Map<string, number>();

  /* KPI1 */
  type Intake = { opp_id: string; dealer_code: string | null; period: string; created_date: string | null; design_type: string | null; product_solution: string | null; product_sub_solution: string | null; stage: string | null; creator: string | null; account_id: string | null };
  const intakeAll = await all<Intake>(sb, "design_intake_lines", "opp_id, dealer_code, period, created_date, design_type, product_solution, product_sub_solution, stage, creator, account_id", ["id"], (q) => q.gte("period", FROM).lte("period", TO));
  for (const r of intakeAll) {
    const s = S.get(to(r.dealer_code) ?? ""); if (!s || !r.design_type) continue;
    s.m.intakeAll++;
    const ok = !!r.product_solution;
    if (ok) { s.m.intake++; s.m.intakeMonths[r.period] = (s.m.intakeMonths[r.period] ?? 0) + 1; }
    s.d.intake.push({ id: r.opp_id, date: r.created_date, p: r.period, type: r.design_type, prod: r.product_solution, sub: r.product_sub_solution, stage: r.stage, by: r.creator, ok, why: ok ? null : "ไม่ระบุสินค้าที่นำเสนอ" });
  }
  /* KPI2 ผลตรวจ */
  type Ev = { submission_id: string; dealer_code: string | null; period: string; eval_date: string | null; inspector: string | null; pct: number | null; result: string | null };
  const eff = await all<Ev>(sb, "store_eval_effective", "submission_id, dealer_code, period, eval_date, inspector, pct, result", ["id"], (q) => q.gte("period", FROM).lte("period", TO));
  const effIds = new Set<string>();
  for (const r of eff) {
    const s = S.get(to(r.dealer_code) ?? ""); if (!s || r.pct === null) continue;
    s.m.stdSum += Number(r.pct); s.m.stdMonths++; effIds.add(r.submission_id);
    s.d.evals.push({ id: r.submission_id, date: r.eval_date, p: r.period, by: r.inspector, pct: Math.round(Number(r.pct) * 1000) / 10, result: r.result, ok: true, why: null });
  }
  for (const r of await all<Ev>(sb, "store_eval_lines", "submission_id, dealer_code, period, eval_date, inspector, pct, result", ["id"], (q) => q.gte("period", FROM).lte("period", TO))) {
    const s = S.get(to(r.dealer_code) ?? ""); if (!s || effIds.has(r.submission_id)) continue;
    s.d.evals.push({ id: r.submission_id, date: r.eval_date, p: r.period, by: r.inspector, pct: r.pct === null ? null : Math.round(Number(r.pct) * 1000) / 10, result: r.result, ok: false, why: "ตรวจซ้ำในเดือนเดียวกัน (ไม่ใช่ครั้งที่นับ)" });
  }
  /* KPI2 แบบประเมิน */
  type Cs = { id: number; dealer_code: string | null; period: string; eval_date: string | null; overall: number | null; purpose: string | null; product: string | null; improve_text: string | null };
  for (const r of await all<Cs>(sb, "cust_sat_lines", "id, dealer_code, period, eval_date, overall, purpose, product, improve_text", ["id"], (q) => q.gte("period", FROM).lte("period", TO))) {
    const c = to(r.dealer_code) ?? ""; const s = S.get(c); if (!s) continue;
    s.m.csat++;
    const top = Number(r.overall) >= 9;
    if (top) top2Count.set(c, (top2Count.get(c) ?? 0) + 1);
    s.d.csat.push({ id: r.id, date: r.eval_date, p: r.period, score: r.overall === null ? null : Number(r.overall), top2: top, purpose: r.purpose, prod: r.product, note: r.improve_text ? String(r.improve_text).slice(0, 200) : null });
  }
  /* KPI2 ผู้ใช้บริการ: ตัดซ้ำภายในช่วงโปรแกรม */
  type SvcRow = { code: string; key: string; src: string; ref: string; cust: string | null; p: string; date: string | null };
  const first = new Map<string, SvcRow>(); const svc: SvcRow[] = [];
  const seen = (row: SvcRow) => { svc.push(row); const k = `${row.code}|${row.key}`; const f = first.get(k); if (!f || row.p < f.p || (row.p === f.p && String(row.date) < String(f.date))) first.set(k, row); };
  for (const r of intakeAll) { const c = to(r.dealer_code); if (c && S.has(c)) seen({ code: c, key: "o:" + (r.account_id || r.opp_id), src: "Opp CRM", ref: r.opp_id, cust: r.account_id ? `บัญชี ${r.account_id}` : null, p: r.period, date: r.created_date }); }
  type Ba = { dealer_code: string | null; period: string; win_date: string | null; customer_name: string | null; job_code: string };
  for (const r of await all<Ba>(sb, "ba_service_sales_lines", "dealer_code, period, win_date, customer_name, job_code", ["id"], (q) => q.gte("period", FROM).lte("period", TO).eq("type_of_job", "S"))) {
    const c = to(r.dealer_code); if (c && S.has(c)) seen({ code: c, key: "b:" + String(r.customer_name?.trim() || r.job_code).toLowerCase().replace(/\s+/g, ""), src: "BA สำรวจ (S)", ref: r.job_code, cust: r.customer_name, p: r.period, date: r.win_date });
  }
  for (const r of svc) {
    const f = first.get(`${r.code}|${r.key}`)!;
    const ok = f === r;
    const s = S.get(r.code)!;
    if (ok) s.m.served++;
    s.d.served.push({ src: r.src, ref: r.ref, cust: r.cust, p: r.p, date: r.date, ok, why: ok ? null : `ลูกค้าซ้ำในช่วงโปรแกรม (นับแล้วที่ ${f.ref} ${f.p})` });
  }
  /* KPI3 งานบริการ */
  type Su = { dealer_code: string | null; period: string; sale_date: string | null; group3: string | null; sub_group: string | null; solution_name: string | null; project_number: string | null; customer_name: string | null; amount: number; source: string };
  for (const r of await all<Su>(sb, "service_sales_union", "dealer_code, period, sale_date, group3, sub_group, solution_name, project_number, customer_name, amount, source", ["source", "project_number", "period", "amount", "sale_date"], (q) => q.gte("period", FROM).lte("period", TO))) {
    const s = S.get(to(r.dealer_code) ?? ""); if (!s) continue;
    const ok = G3.includes(r.group3 ?? "");
    if (ok) { s.m.service += Number(r.amount); s.m.serviceBy[r.group3!] = (s.m.serviceBy[r.group3!] ?? 0) + Number(r.amount); }
    s.d.service.push({ src: r.source === "rudy" ? "LHS / Rudy" : "BA", ref: r.project_number, cust: r.customer_name, p: r.period, date: r.sale_date, g3: r.group3, sub: r.sub_group ?? r.solution_name, a: Math.round(Number(r.amount)), ok, why: ok ? null : "ไม่อยู่ใน 3 กลุ่ม" });
  }
  type Sl = { dealer_code: string | null; period: string; order_date: string | null; group3: string | null; sub_group: string | null; project_number: string | null; project_name: string | null; amount_incl_vat: number; building_type: string | null };
  for (const r of await all<Sl>(sb, "service_sales_lines", "dealer_code, period, order_date, group3, sub_group, project_number, project_name, amount_incl_vat, building_type", ["id"], (q) => q.gte("period", FROM).lte("period", TO).not("building_type", "in", "(OB,NONRES)"))) {
    const s = S.get(to(r.dealer_code) ?? ""); if (!s) continue;
    s.d.service.push({ src: "LHS / Rudy", ref: r.project_number, cust: r.project_name, p: r.period, date: r.order_date, g3: r.group3, sub: r.sub_group, a: Math.round(Number(r.amount_incl_vat)), ok: false, why: `ประเภทอาคาร ${r.building_type ?? "ไม่ระบุ"} (นับเฉพาะ OB / NONRES)` });
  }
  /* KPI3 สินค้า */
  type Pl = { period: string; dealer_code: string; company_name: string; group5: string | null; cust_code: string | null; cust_name: string | null; bw_role: string | null; channel: string | null; exclude_reason: string | null; amount: number; line_count: number; synced_at: string };
  let productSyncedAt: string | null = null;
  for (const r of await all<Pl>(sb, "hse_product_lines", "period, dealer_code, company_name, group5, cust_code, cust_name, bw_role, channel, exclude_reason, amount, line_count, synced_at", ["id"], (q) => q.gte("period", FROM).lte("period", TO))) {
    if (!productSyncedAt || r.synced_at > productSyncedAt) productSyncedAt = r.synced_at;
    const s = S.get(to(r.dealer_code) ?? ""); if (!s) continue;
    const a = Number(r.amount);
    s.m.productAll += a;
    const bwOk = BW_ROLES.includes(r.bw_role ?? "");
    const ok = !!r.group5 && !r.exclude_reason && bwOk;
    if (ok) { s.m.product += a; s.m.productG5[r.group5!] = (s.m.productG5[r.group5!] ?? 0) + a; }
    const why = ok ? null : !r.group5 ? `กลุ่มสินค้า ${r.company_name} ไม่นับ (นับ 5 กลุ่ม)` : r.exclude_reason ? `${r.exclude_reason} ไม่นับ` : `บทบาทลูกค้า ${r.bw_role ?? "ไม่ระบุ"} ไม่นับ (นับ Home Owner / Local Contractor)`;
    s.d.product.push({ p: r.period, grp: r.company_name, g5: r.group5, cg: r.cust_code, cgName: r.cust_name, bw: r.bw_role, ch: r.channel, ex: r.exclude_reason, a: Math.round(a), n: r.line_count, ok, why });
  }

  const rows = [...S].map(([code, s]) => {
    const m = s.m;
    const std = m.stdMonths ? m.stdSum / m.stdMonths : null;
    const top2 = m.csat ? (top2Count.get(code) ?? 0) / m.csat : null;
    const resp = m.served ? m.csat / m.served : null;
    const sales = m.product + m.service;
    const k1 = step(m.intake, R.intake.s1, R.intake.s2);
    const k2 = std !== null && top2 !== null && resp !== null && std >= R.quality.std && top2 >= R.quality.top2 && resp >= R.quality.resp;
    const k3 = step(sales, R.sales.s1, R.sales.s2);
    const r1 = r1Of(k1, R), r2 = k2 ? R.quality.reward : 0, r3 = r3Of(k3, sales, R);
    const round1 = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);
    const metrics: HseMetrics = {
      intake: m.intake, intakeAll: m.intakeAll, intakeMonths: m.intakeMonths, k1, r1,
      std: round1(std), stdMonths: m.stdMonths, top2: round1(top2), csat: m.csat, served: m.served, resp: round1(resp), k2, r2,
      product: Math.round(m.product), productAll: Math.round(m.productAll), productG5: Object.fromEntries(Object.entries(m.productG5).map(([k, v]) => [k, Math.round(v)])),
      service: Math.round(m.service), serviceBy: Object.fromEntries(Object.entries(m.serviceBy).map(([k, v]) => [k, Math.round(v)])),
      sales: Math.round(sales), k3, r3, total: r1 + r2 + r3,
    };
    const sortBy = <T,>(arr: T[], f: (x: T) => string) => arr.sort((a, b) => f(a).localeCompare(f(b)));
    sortBy(s.d.intake, (x) => String(x.date)); sortBy(s.d.evals, (x) => String(x.date)); sortBy(s.d.csat, (x) => String(x.date));
    s.d.served.sort((a, b) => Number(b.ok) - Number(a.ok) || String(a.date).localeCompare(String(b.date)));
    s.d.service.sort((a, b) => Number(b.ok) - Number(a.ok) || String(a.date).localeCompare(String(b.date)));
    s.d.product.sort((a, b) => a.p.localeCompare(b.p) || b.a - a.a);
    return { dealer_code: code, dealer_name: s.name, region: s.region, metrics, detail: s.d };
  });
  return { rows, productSyncedAt };
}

/** ค่าที่ใช้จ่าย = ค่าระบบ + การปรับของทีม */
export function finalOf(m: HseMetrics, R: HseRules, o: HseOverride | null | undefined) {
  const k1 = o?.k1 ?? m.k1, k2 = o?.k2 ?? m.k2, k3 = o?.k3 ?? m.k3;
  const r1 = r1Of(k1, R), r2 = k2 ? R.quality.reward : 0;
  const r3 = o?.r3_amount !== null && o?.r3_amount !== undefined ? Number(o.r3_amount) : r3Of(k3, m.sales, R);
  const status = o?.status ?? (r1 + r2 + r3 > 0 ? "pay" : "nopay");
  const adjusted = !!o && (o.k1 !== null || o.k2 !== null || o.k3 !== null || o.r3_amount !== null || o.status !== null);
  return { k1, k2, k3, r1, r2, r3, sysTotal: m.total, total: status === "pay" ? r1 + r2 + r3 : 0, status, adjusted };
}

/** ใครเห็นอะไร: admin = ทุกร้าน+ปรับได้ ; area/coach/re/area_head = ร้านที่ดูแล อ่านอย่างเดียว (ยกเว้นขั้นร่าง) ; dealer = ร้านตัวเอง หลังเผยแพร่เท่านั้น */
export function hseAccess(role: string, stage: HseRound["stage"]): "admin" | "viewer" | "dealer" | null {
  if (role === "admin") return "admin";
  if (["area", "coach", "re", "area_head"].includes(role)) return stage === "draft" ? null : "viewer";
  if (role === "dealer") return stage === "published" ? "dealer" : null;
  return null;
}
