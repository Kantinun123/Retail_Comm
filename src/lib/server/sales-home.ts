/* หน้าใหม่ของพนักงานขาย — ฝั่ง server
   - buildWorklist : งานทีละชิ้นสำหรับกระดาน / รายการ (แท็บติดตามงาน)
   - buildPerf     : ยอดรายเดือน (ของฉัน + ของร้าน + เป้าร้าน) สำหรับแท็บผลงานของฉัน
   ขอบเขต = พนักงานคนนี้ (ctx.repCode) และร้านที่สังกัด (ctx.dealerCode) เท่านั้น */
import { boqCreateAllowed } from "@/lib/server/boq-stores";
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { TL_LATE, TL_META, TL_QUIET_DAYS, TL_SALES, crmOppUrl } from "@/lib/commission/customer-timeline-store";
import { crmLeadUrl } from "@/lib/commission/lead-tracking-store";

type Sb = ReturnType<typeof createServiceClient>;
export type WorkCol = "today" | "week" | "wait" | "done";
export interface WorkItem {
  id: string; col: WorkCol; type: "lead" | "sla" | "opp" | "line" | "boq" | "refund" | "csat";
  title: string; sub: string; days: number | null; action: string | null; href: string | null; external?: boolean;
}

const daysSince = (d: string | null | undefined, today: string) => (d ? Math.floor((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 864e5) : null);
const shiftPeriod = (p: string, n: number) => { const d = new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
/** อ่านทุกแถว (PostgREST จำกัด 1,000 ต่อครั้ง) */
async function allRows<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
/** เกิน max ชิ้น = เก็บ max ชิ้นแรก + แถวรวม "อีก N รายการ" (ไม่ให้งานชนิดเดียวท่วมกระดาน) */
function capped(items: WorkItem[], max: number, more: (n: number) => WorkItem): WorkItem[] {
  if (items.length <= max) return items;
  return [...items.slice(0, max), more(items.length - max)];
}

export const OPP_STALE = 14;
const LEAD_NEW_LATE = 4; // New เกิน 4 วัน = เกิน SLA (เหมือนน้องเลขา / หน้า Lead)
const LEAD_FOLLOW_STALE = 7;

export async function buildWorklist(sb: Sb, ctx: AuthContext) {
  const rep = ctx.repCode!, dealer = ctx.dealerCode;
  const today = bangkokToday(), period = today.slice(0, 7), year = today.slice(0, 4);
  const boqOn = process.env.BOQ_ENABLED === "1" || ctx.isTest;
  const refundOn = process.env.REFUND_ENABLED === "1" || ctx.isTest;
  const [leads, tl, opps, lineBatch, boq, refund, csat, myProd, mySvc] = await Promise.all([
    sb.from("lead_tracking_lines").select("lead_id, status, created_date, updated_date, customer_name, solution").eq("rep_code", rep).in("status", ["New", "Follow-up"]).gte("period", `${year}-01`).limit(500),
    sb.from("customer_timeline_jobs").select("job_id, customer_name, next_key, next_owner, last_at, opp_id").eq("rep_code", rep).eq("cancelled", false).not("next_key", "is", null).limit(2000),
    sb.from("design_intake_lines").select("opp_id, stage, crm_modified_at, created_date, product_category").eq("rep_code", rep).in("stage", ["Opp 0", "Opp>0"]).gte("period", `${year}-01`).limit(2000),
    sb.from("line_tracking_jobs").select("batch").order("batch", { ascending: false }).limit(1).maybeSingle(),
    boqOn ? sb.from("boq_requests").select("id, req_no, customer_name, status, due_at, updated_at, closed_at, final_amount").eq("rep_code", rep).eq("is_test", ctx.isTest).limit(300) : Promise.resolve({ data: [] as never[] }),
    refundOn ? sb.from("refund_requests").select("id, req_no, cust_name, status, updated_at, closed_at, transfer_date").eq("requester_id", ctx.userId).eq("is_test", ctx.isTest).limit(300) : Promise.resolve({ data: [] as never[] }),
    dealer ? sb.from("cust_sat_lines").select("eval_date, q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer").eq("dealer_code", dealer).gte("eval_date", new Date(Date.parse(today) - 30 * 864e5).toISOString().slice(0, 10)).limit(1000) : Promise.resolve({ data: [] as never[] }),
    sb.from("product_sales_lines").select("amount").eq("rep_code", rep).eq("period", period).eq("channel", "Retail").not("group6", "is", null).limit(1000),
    sb.from("service_sales_union").select("amount").eq("rep_code", rep).eq("period", period).limit(1000),
  ]);
  const items: WorkItem[] = [];

  // Lead Online (ปีนี้) — New เกิน 4 วัน / Follow-up ไม่อัปเดตเกิน 7 วัน = ด่วนวันนี้
  const leadItems: WorkItem[] = (leads.data ?? []).map((l) => {
    const isNew = l.status === "New";
    const d = (isNew ? daysSince(l.created_date, today) : daysSince(l.updated_date ?? l.created_date, today)) ?? 0;
    const late = isNew ? d > LEAD_NEW_LATE : d > LEAD_FOLLOW_STALE;
    return { id: `lead-${l.lead_id}`, col: late ? "today" : "week", type: "lead", title: l.customer_name || l.lead_id, sub: `${isNew ? "ยังไม่ติดต่อ (New)" : "กำลังติดตาม"} · ${l.solution ?? "Lead Online"}`, days: d, action: "อัปเดตใน CRM", href: crmLeadUrl(l.lead_id), external: true } as WorkItem;
  }).sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
  // Lead ที่ไม่ขยับเกิน 60 วัน = เงียบ (กติกาเดียวกับ Timeline / Opp) -> รวมเป็นแถวเดียว ไม่ท่วมคอลัมน์ด่วน
  const quietLeads = leadItems.filter((x) => (x.days ?? 0) > TL_QUIET_DAYS);
  if (quietLeads.length) items.push({ id: "lead-quiet", col: "week", type: "lead", title: `Lead เงียบเกิน ${TL_QUIET_DAYS} วัน ${quietLeads.length} ราย`, sub: "ยังเป็น New / กำลังติดตาม · อัปเดตผลหรือปิด Lead ใน CRM", days: quietLeads[0].days, action: "ดูทั้งหมด", href: "/app/leads" });
  const activeLeads = leadItems.filter((x) => (x.days ?? 0) <= TL_QUIET_DAYS);
  items.push(...capped(activeLeads.filter((x) => x.col === "today"), 8, (n) => ({ id: "lead-more-today", col: "today", type: "lead", title: `Lead ด่วนอีก ${n} ราย`, sub: "ดูทั้งหมดในหน้าติดตาม Lead", days: null, action: "ดูทั้งหมด", href: "/app/leads" })));
  items.push(...capped(activeLeads.filter((x) => x.col === "week"), 5, (n) => ({ id: "lead-more-week", col: "week", type: "lead", title: `Lead อีก ${n} ราย`, sub: "ดูทั้งหมดในหน้าติดตาม Lead", days: null, action: "ดูทั้งหมด", href: "/app/leads" })));

  // Timeline ลูกค้า — กติกาเดียวกับหน้า Timeline (ค้างนาน / เงียบ)
  const tlActive = (tl.data ?? []).filter((j) => (daysSince(j.last_at, today) ?? 0) <= TL_QUIET_DAYS);
  const tlLate = (j: { next_key: string | null; last_at: string | null }) => { const w = daysSince(j.last_at, today) ?? 0; return j.next_key === "ase_back" ? w > TL_LATE.aseBack : w > TL_LATE.other; };
  const tlItem = (j: (typeof tlActive)[number], col: WorkCol): WorkItem => ({
    id: `tl-${j.job_id}`, col, type: "sla", title: j.customer_name || j.job_id, sub: `${TL_META[j.next_key!]?.wait ?? j.next_key} · ${j.next_owner ?? ""}`.replace(/ · $/, ""),
    days: daysSince(j.last_at, today), action: j.next_owner === TL_SALES ? "ดู Timeline" : "ดูสถานะ", href: `/app/timeline?q=${encodeURIComponent(j.job_id)}`,
  });
  const mineLate = tlActive.filter((j) => j.next_owner === TL_SALES && tlLate(j)).sort((a, b) => (a.last_at ?? "").localeCompare(b.last_at ?? ""));
  const mineOk = tlActive.filter((j) => j.next_owner === TL_SALES && !tlLate(j));
  const othersLate = tlActive.filter((j) => j.next_owner !== TL_SALES && tlLate(j)).sort((a, b) => (a.last_at ?? "").localeCompare(b.last_at ?? ""));
  items.push(...capped(mineLate.map((j) => tlItem(j, "today")), 8, (n) => ({ id: "tl-more-today", col: "today", type: "sla", title: `งานค้างนานอีก ${n} งาน`, sub: "ถึงคิวทีมขาย · ดูใน Timeline ลูกค้า", days: null, action: "ดูทั้งหมด", href: "/app/timeline" })));
  if (mineOk.length) items.push({ id: "tl-mine", col: "week", type: "sla", title: `งานที่ถึงคิวคุณ ${mineOk.length} งาน`, sub: "ยังไม่เกินกำหนด · เปิดงาน / เสนอราคา / ปิดขาย", days: null, action: "ดูทั้งหมด", href: "/app/timeline" });
  items.push(...capped(othersLate.map((j) => tlItem(j, "wait")), 6, (n) => ({ id: "tl-more-wait", col: "wait", type: "sla", title: `รอทีมอื่นอีก ${n} งาน`, sub: "ห้องแบบ / ทีมสำรวจ / ระบบ · ดูใน Timeline", days: null, action: "ดูทั้งหมด", href: "/app/timeline" })));

  // Opp CRM ไม่อัปเดต 15–60 วัน (เกิน 4 รายการ = รวมเป็นแถวเดียว)
  const stale = (opps.data ?? []).map((o) => ({ o, d: daysSince(o.crm_modified_at ?? o.created_date, today) ?? 0 })).filter((x) => x.d > OPP_STALE && x.d <= 60).sort((a, b) => b.d - a.d);
  if (stale.length >= 4) items.push({ id: "opp-group", col: "week", type: "opp", title: `Opp ไม่อัปเดต ${stale.length} รายการ`, sub: `ไม่ขยับ ${OPP_STALE + 1}–60 วัน · อัปเดตสถานะใน CRM`, days: stale[0].d, action: "ดูทั้งหมด", href: "/app/timeline" });
  else stale.forEach(({ o, d }) => items.push({ id: `opp-${o.opp_id}`, col: "week", type: "opp", title: o.opp_id, sub: `${o.stage}${o.product_category ? ` · ${o.product_category}` : ""} · ไม่อัปเดต`, days: d, action: "อัปเดตใน CRM", href: crmOppUrl(o.opp_id), external: true }));

  // กลุ่ม Line ลูกค้า (รอบล่าสุด) — ลูกค้า Win เดือนนี้ / เดือนก่อน ที่ยังไม่มีกลุ่ม
  if (lineBatch.data?.batch) {
    const { data: lr } = await sb.from("line_tracking_jobs").select("customer_id, customer_name, customer_period, customer_status").eq("batch", lineBatch.data.batch).eq("rep_code", rep).gte("customer_period", shiftPeriod(period, -1)).limit(1000);
    const byCust = new Map<string, NonNullable<typeof lr>[number]>();
    (lr ?? []).forEach((r) => { if (!byCust.has(r.customer_id)) byCust.set(r.customer_id, r); });
    const cs = [...byCust.values()];
    items.push(...capped(cs.filter((c) => c.customer_status !== "register").map((c) => ({ id: `line-${c.customer_id}`, col: "week" as WorkCol, type: "line" as const, title: c.customer_name || c.customer_id, sub: `Win ${c.customer_period} · ยังไม่มีกลุ่ม Line`, days: null, action: "ดูกลุ่ม Line", href: "/app/line-groups" })), 6,
      (n) => ({ id: "line-more", col: "week", type: "line", title: `ลูกค้ายังไม่มีกลุ่ม Line อีก ${n} ราย`, sub: "ดูทั้งหมดในหน้าติดตามกลุ่ม Line", days: null, action: "ดูทั้งหมด", href: "/app/line-groups" })));
    cs.filter((c) => c.customer_status === "register").slice(0, 4).forEach((c) => items.push({ id: `lined-${c.customer_id}`, col: "done", type: "line", title: c.customer_name || c.customer_id, sub: "เปิดกลุ่ม Line แล้ว", days: null, action: null, href: null }));
  }

  // BOQ DECAAR
  for (const b of boq.data ?? []) {
    const href = `/app/boq/${b.id}`;
    const d = daysSince(b.updated_at, today);
    const base = { id: `boq-${b.id}`, type: "boq" as const, title: b.customer_name || b.req_no, days: d, href };
    if (b.status === "need_info") items.push({ ...base, col: "today", sub: `${b.req_no} · ห้องแบบขอข้อมูลเพิ่ม`, action: "ตอบห้องแบบ" });
    else if (b.status === "submitted") items.push({ ...base, col: "today", sub: `${b.req_no} · ห้องแบบส่ง BOQ แล้ว รอคุณตรวจ`, action: "ตรวจ BOQ" });
    else if (b.status === "boq_ok") items.push({ ...base, col: "week", sub: `${b.req_no} · BOQ ผ่านแล้ว รอเสนอราคาลูกค้า`, action: "ใส่ใบเสนอราคา" });
    else if (b.status === "quoted") items.push({ ...base, col: "week", sub: `${b.req_no} · เสนอราคาแล้ว รอผล Win / Loss`, action: "แจ้งผล" });
    else if (["waiting", "working", "revise"].includes(b.status)) items.push({ ...base, col: "wait", sub: `${b.req_no} · ${b.status === "waiting" ? "รอห้องแบบรับงาน" : b.status === "revise" ? "ห้องแบบกำลังแก้ไข" : "ห้องแบบกำลังทำ"}`, action: "ดูห้องคุยงาน" });
    else if (["win", "loss"].includes(b.status) && (daysSince(b.closed_at ?? b.updated_at, today) ?? 99) <= 7)
      items.push({ ...base, col: "done", days: null, sub: `${b.req_no} · ${b.status === "win" ? `Win${b.final_amount ? ` ฿${Number(b.final_amount).toLocaleString("th-TH")}` : ""}` : "Loss"}`, action: null });
  }

  // คำขอคืนเงินลูกค้า
  const RF_WAIT: Record<string, string> = { pending_approval: "รอผู้อนุมัติ", pending_finance: "รอ Finance รับงาน", finance_working: "Finance กำลังตรวจ", finance_passed: "รอบัญชีโอนเงิน", docs_received: "บัญชีได้รับเอกสารแล้ว" };
  for (const r of refund.data ?? []) {
    const base = { id: `rf-${r.id}`, type: "refund" as const, title: r.cust_name || r.req_no, days: daysSince(r.updated_at, today), href: `/app/refund/${r.id}` };
    if (r.status === "returned" || r.status === "finance_returned") items.push({ ...base, col: "today", sub: `${r.req_no} · ${r.status === "finance_returned" ? "Finance แจ้งแก้ไข" : "ผู้อนุมัติตีกลับ"}`, action: "แก้ไขคำขอ" });
    else if (r.status === "transferred") items.push({ ...base, col: "today", sub: `${r.req_no} · โอนเงินคืนแล้ว รอแจ้งลูกค้า`, action: "แจ้งลูกค้าแล้ว" });
    else if (r.status === "closed") { if ((daysSince(r.closed_at ?? r.updated_at, today) ?? 99) <= 7) items.push({ ...base, col: "done", days: null, sub: `${r.req_no} · ปิดคำขอแล้ว`, action: null }); }
    else if (!["rejected", "cancelled"].includes(r.status)) items.push({ ...base, col: "wait", sub: `${r.req_no} · ${RF_WAIT[r.status] ?? r.status}`, action: "ดูคำขอ" });
  }

  // รีวิวเชิงลบของร้าน 30 วัน (มีหัวข้อใดต่ำกว่า 7)
  const neg = (csat.data ?? []).filter((c) => [c.q_welcome, c.q_recommend, c.q_inform, c.q_ontime, c.q_estimate, c.q_refer].some((v) => v != null && Number(v) < 7));
  if (neg.length) items.push({ id: "csat", col: "week", type: "csat", title: `รีวิวเชิงลบของร้าน ${neg.length} รีวิว`, sub: "30 วันล่าสุด · มีหัวข้อได้ต่ำกว่า 7 · ระดับร้าน", days: null, action: "อ่านรีวิว", href: "/app/cust-sat" });

  const sum = (rows: { amount: number | string }[] | null) => Math.round((rows ?? []).reduce((a, r) => a + (Number(r.amount) || 0), 0));
  return { today, items, monthNow: { period, product: sum(myProd.data), service: sum(mySvc.data) }, flags: { boq: boqOn, boqCreate: boqOn && (await boqCreateAllowed(sb, ctx)), refund: refundOn } };
}

/* ---------- ผลงานของฉัน: ยอดรายเดือน ปีนี้ + ปีก่อน ---------- */
export interface PerfMonth { prod: Record<string, number>; svc: Record<string, number>; mat: number; sol: number; sProd: Record<string, number>; sSvc: Record<string, number>; sDes: number; sProdT: number; sSvcT: number; sDesT: number }
export async function buildPerf(sb: Sb, ctx: AuthContext) {
  const rep = ctx.repCode!, dealer = ctx.dealerCode;
  const today = bangkokToday(), Y = +today.slice(0, 4), from = `${Y - 1}-01`, to = `${Y}-12`;
  const [prodR, svcR, desR, tgR, storeR] = await Promise.all([
    allRows<{ period: string; group6: string; amount: number }>((a, b) => sb.from("product_sales_lines").select("period, group6, amount").eq("rep_code", rep).eq("channel", "Retail").not("group6", "is", null).gte("period", from).order("id").range(a, b)),
    allRows<{ period: string; group3: string | null; amount: number }>((a, b) => sb.from("service_sales_union").select("period, group3, amount").eq("rep_code", rep).gte("period", from).order("period").range(a, b)),
    allRows<{ period: string; design_type: string }>((a, b) => sb.from("design_intake_lines").select("period, design_type").eq("rep_code", rep).not("design_type", "is", null).gte("period", from).order("id").range(a, b)),
    dealer ? allRows<{ kind: string; period: string; target: number }>((a, b) => sb.from("sales_targets").select("kind, period, target").eq("dealer_code", dealer).gte("period", from).lte("period", to).order("period").range(a, b)) : Promise.resolve([]),
    dealer ? allRows<{ kind: string; period: string; group3: string | null; actual: number }>((a, b) => sb.from("kpi_actuals_monthly").select("kind, period, group3, actual").eq("dealer_code", dealer).gte("period", from).order("period").range(a, b)) : Promise.resolve([]),
  ]);
  const M: Record<string, PerfMonth> = {};
  const m = (p: string) => (M[p] ??= { prod: {}, svc: {}, mat: 0, sol: 0, sProd: {}, sSvc: {}, sDes: 0, sProdT: 0, sSvcT: 0, sDesT: 0 });
  const add = (o: Record<string, number>, g: string, v: number) => { o[g] = (o[g] ?? 0) + v; };
  prodR.forEach((r) => add(m(r.period).prod, r.group6, Number(r.amount) || 0));
  svcR.forEach((r) => add(m(r.period).svc, r.group3 ?? "อื่น ๆ", Number(r.amount) || 0));
  desR.forEach((r) => { if (r.design_type === "material") m(r.period).mat++; else m(r.period).sol++; });
  storeR.forEach((r) => {
    const v = Number(r.actual) || 0;
    if (r.kind === "product_sales" && r.group3) add(m(r.period).sProd, r.group3, v);
    else if (r.kind === "service_sales" && r.group3) add(m(r.period).sSvc, r.group3, v);
    else if (r.kind === "design_intake") m(r.period).sDes += v;
  });
  tgR.forEach((r) => {
    const t = Number(r.target) || 0;
    if (r.kind === "product_sales") m(r.period).sProdT += t; else if (r.kind === "service_sales") m(r.period).sSvcT += t; else if (r.kind === "design_intake") m(r.period).sDesT += t;
  });
  const rnd = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
  for (const v of Object.values(M)) { v.prod = rnd(v.prod); v.svc = rnd(v.svc); v.sProd = rnd(v.sProd); v.sSvc = rnd(v.sSvc); v.sDes = Math.round(v.sDes); v.sProdT = Math.round(v.sProdT); v.sSvcT = Math.round(v.sSvcT); v.sDesT = Math.round(v.sDesT); }
  return { today, months: M };
}
