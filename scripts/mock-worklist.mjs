/* MOCK: หน้า "ติดตามงาน" แยกตามบทบาท — คำนวณจากข้อมูลจริงใน Supabase แล้วเขียน JSON ให้หน้า /mock/worklist
   เลือกตัวอย่างอัตโนมัติ: Area ที่ดูแลร้านมากสุด, Coach ที่ดูแลร้านซ้อนกับ Area นั้นมากสุด, ร้านใต้ Area ที่มีงานมากสุด, SE ในร้านนั้นที่มีงานมากสุด
   ใช้: node scripts/mock-worklist.mjs  -> src/components/worklist-mock/data.json */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildTracking } from "../src/lib/server/eval-tracking.ts";
import { loadSalesTools } from "../src/lib/server/sales-tools.ts";

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function all(table, cols, build = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(sb.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/* ---------- วันที่ / เกณฑ์ ---------- */
const today = process.env.MOCK_TODAY ?? new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const period = today.slice(0, 7);
const year = period.slice(0, 4);
const dayOfMonth = Number(today.slice(8));
const daysInMonth = new Date(Date.UTC(Number(year), Number(period.slice(5)), 0)).getUTCDate();
const daysAgo = (d) => (d ? Math.floor((Date.parse(today) - Date.parse(String(d).slice(0, 10))) / 86400000) : null);
function workDaysSince(d) {
  if (!d) return null;
  let n = 0;
  const t = new Date(today + "T00:00:00Z");
  for (let x = new Date(String(d).slice(0, 10) + "T00:00:00Z"); x < t; x.setUTCDate(x.getUTCDate() + 1)) {
    const w = x.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}
/** เกณฑ์วัน (ค่าตั้งต้นที่ผู้ใช้ยอมรับ ; ระบบจริง Admin แก้ได้) */
export const SLA = [
  { key: "ase_back", label: "แจ้งขีดแนวอะเสแล้ว ยังไม่ได้แนวกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "report", label: "แจ้งสำรวจแล้ว ยังไม่มีรายงานสำรวจ", days: 3, wd: false, owner: "ทีมสำรวจ" },
  { key: "truss", label: "แบบ Truss / Cutting list ยังไม่ส่งกลับ", days: 5, wd: true, owner: "ห้องแบบ" },
  { key: "win", label: "แจ้งปิดขายแล้ว ยังไม่ Win ใน Rudy", days: 7, wd: false, owner: "ทีมขาย" },
  { key: "deliver", label: "ปิดขายแล้ว ไม่มีแผนจัดส่ง", days: 3, wd: false, owner: "SCM", pending: true },
  { key: "deliver_part", label: "มีแผนจัดส่ง แต่สินค้าไม่ครบ", days: 0, wd: false, owner: "SCM", pending: true },
];
const OPP_STALE = 14;
const LEAD_STALE = 7;
const QUIET = 60;

/* ---------- ข้อมูลกลาง ---------- */
const dealers = (await all("dealers", "code, name, model, region", (q) => q.eq("is_active", true).in("model", ["Housing Expert", "SCG Home"]))).sort((a, b) => a.code.localeCompare(b.code));
const dealerName = new Map(dealers.map((d) => [d.code, d.name]));
const codes = dealers.map((d) => d.code);
const assigns = await all("rep_store_assignments", "rep_code, dealer_code, role_in_store");
const reps = await all("sale_reps", "rep_code, name, nickname, dealer_code, position, level, is_active");
const repById = new Map(reps.map((r) => [r.rep_code, r]));
const storesOf = (rep, role) => assigns.filter((a) => a.rep_code === rep && a.role_in_store === role && dealerName.has(a.dealer_code)).map((a) => a.dealer_code);
const seOf = (code) => reps.filter((r) => r.is_active && r.dealer_code === code && !["area_mng", "coach"].includes(r.position ?? ""));

const [kpi, tg, leads, opps, tl, csat, lineRows] = await Promise.all([
  all("kpi_actuals_monthly", "kind, dealer_code, period, actual", (q) => q.eq("period", period)),
  all("sales_targets", "kind, dealer_code, period, target", (q) => q.eq("period", period)),
  all("lead_tracking_lines", "lead_id, dealer_code, rep_code, status, created_date, updated_date, customer_name, solution", (q) => q.in("status", ["New", "Follow-up"])),
  all("design_intake_lines", "opp_id, dealer_code, rep_code, stage, crm_modified_at, created_date, design_type", (q) => q.in("stage", ["Opp 0", "Opp>0"]).gte("period", `${year}-01`)),
  all("customer_timeline_jobs", "job_id, grp, dealer_code, rep_code, customer_name, next_key, last_at, cancelled", (q) => q.eq("cancelled", false).in("next_key", ["ase_back", "report", "truss", "win"])),
  all("cust_sat_lines", "dealer_code, period, eval_date, q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer, improve_text", (q) => q.gte("period", `${year}-01`)),
  (async () => {
    const { data: last } = await sb.from("line_tracking_jobs").select("batch").order("batch", { ascending: false }).limit(1).maybeSingle();
    return all("line_tracking_jobs", "customer_id, customer_name, customer_period, customer_dealer, dealer_code, rep_code, customer_status, amount", (q) => q.eq("batch", last.batch));
  })(),
]);
const intakeMonth = await all("design_intake_lines", "dealer_code, rep_code", (q) => q.eq("period", period).not("design_type", "is", null));
const eval_ = await buildTracking(sb, period, null);
const evalStores = new Map(eval_.coaches.flatMap((c) => c.stores).map((s) => [s.code, s]));

/* ---------- ตัวชี้วัดตามขอบเขต ---------- */
const KINDS = [
  { kind: "service_sales", label: "ยอดขายงานบริการ", unit: "฿" },
  { kind: "product_sales", label: "ยอดขายสินค้า", unit: "฿" },
  { kind: "design_intake", label: "แบบรับเข้า", unit: "แบบ" },
];
const sumBy = (rows, f) => rows.reduce((s, r) => s + Number(f(r) ?? 0), 0);

function targetsOf(scope) {
  const set = new Set(scope);
  return KINDS.map((k) => {
    const t = sumBy(tg.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.target);
    const a = sumBy(kpi.filter((r) => r.kind === k.kind && set.has(r.dealer_code)), (r) => r.actual);
    return { ...k, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null };
  });
}
async function repTargets(rep, code) {
  const nSe = Math.max(1, seOf(code).length);
  const store = targetsOf([code]);
  const [svc, prod] = await Promise.all([
    all("service_sales_union", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
    all("product_sales_lines", "amount", (q) => q.eq("rep_code", rep).eq("period", period)),
  ]);
  const act = { service_sales: sumBy(svc, (r) => r.amount), product_sales: sumBy(prod, (r) => r.amount), design_intake: intakeMonth.filter((r) => r.rep_code === rep).length };
  return { nSe, rows: store.map((s) => { const t = s.target / nSe; const a = act[s.kind]; return { ...s, target: Math.round(t), actual: Math.round(a), pct: t > 0 ? Math.round((a / t) * 100) : null }; }) };
}
function leadsOf(f) {
  const rows = leads.filter(f);
  const stale = rows.filter((l) => (daysAgo(l.updated_date ?? l.created_date) ?? 0) > LEAD_STALE);
  const newLate = rows.filter((l) => l.status === "New" && (daysAgo(l.created_date) ?? 0) > 4);
  return {
    open: rows.length, new: rows.filter((l) => l.status === "New").length, follow: rows.filter((l) => l.status === "Follow-up").length,
    urgent: stale.length, newLate: newLate.length,
    top: stale.sort((a, b) => String(b.updated_date ?? b.created_date).localeCompare(String(a.updated_date ?? a.created_date))).slice(0, 4)
      .map((l) => ({ id: l.lead_id, name: l.customer_name, store: dealerName.get(l.dealer_code) ?? null, status: l.status, days: daysAgo(l.updated_date ?? l.created_date), solution: l.solution })),
  };
}
function oppsOf(f) {
  const rows = opps.filter(f);
  const stale = rows.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > OPP_STALE);
  return { open: rows.length, stale: stale.length, staleOver60: stale.filter((o) => (daysAgo(o.crm_modified_at ?? o.created_date) ?? 0) > 60).length };
}
function slaOf(f) {
  const rows = tl.filter(f).map((j) => {
    const rule = SLA.find((s) => s.key === j.next_key);
    const age = rule.wd ? workDaysSince(j.last_at) : daysAgo(j.last_at);
    return { ...j, age, rule, quiet: (daysAgo(j.last_at) ?? 0) > QUIET };
  }).filter((j) => !j.quiet && j.age !== null && j.age > j.rule.days);
  return SLA.map((s) => {
    const hit = rows.filter((j) => j.rule.key === s.key).sort((a, b) => b.age - a.age);
    return { key: s.key, label: s.label, days: s.days, wd: s.wd, owner: s.owner, pending: !!s.pending, n: s.pending ? null : hit.length,
      top: hit.slice(0, 3).map((j) => ({ id: j.job_id, name: j.customer_name, store: dealerName.get(j.dealer_code) ?? null, age: j.age })) };
  });
}
function lineOf(f) {
  const byCust = new Map();
  for (const r of lineRows.filter(f)) if (!byCust.has(r.customer_id)) byCust.set(r.customer_id, r);
  const cust = [...byCust.values()].filter((c) => c.customer_period >= `${year}-01`);
  const month = cust.filter((c) => c.customer_period === period);
  const notOpen = (c) => c.customer_status !== "register";
  return { total: cust.length, missing: cust.filter(notOpen).length, month: month.length, monthMissing: month.filter(notOpen).length,
    top: cust.filter(notOpen).sort((a, b) => b.customer_period.localeCompare(a.customer_period)).slice(0, 3).map((c) => ({ name: c.customer_name, store: dealerName.get(c.customer_dealer ?? c.dealer_code) ?? null, period: c.customer_period, status: c.customer_status ?? "none" })) };
}
function csatOf(scope) {
  const set = new Set(scope);
  const lowOf = (r) => Math.min(...["q_welcome", "q_recommend", "q_inform", "q_ontime", "q_estimate", "q_refer"].map((k) => r[k]).filter((v) => v !== null && v !== undefined).map(Number));
  const rows = csat.filter((r) => set.has(r.dealer_code));
  const neg = rows.filter((r) => lowOf(r) < 7).sort((a, b) => String(b.eval_date).localeCompare(String(a.eval_date)));
  const recent = neg.filter((r) => (daysAgo(r.eval_date) ?? 999) <= 30);
  return { reviews: rows.length, negative: neg.length, recent: recent.length, top: neg.slice(0, 3).map((r) => ({ date: r.eval_date, store: dealerName.get(r.dealer_code) ?? null, text: (r.improve_text ?? "").slice(0, 120) || null, low: lowOf(r) })) };
}
function evalOf(scope) {
  const st = scope.map((c) => evalStores.get(c)).filter((s) => s && s.required);
  return { total: st.length, done: st.filter((s) => s.status === "done").length, missing: st.filter((s) => s.status === "missing").map((s) => ({ code: s.code, name: s.name, streak: s.missedStreak, chronic: s.chronic, coach: repById.get(s.coachRep)?.nickname ?? null })) };
}
function storeTable(scope) {
  return scope.map((c) => {
    const t = targetsOf([c]);
    const svc = t[0], prod = t[1];
    const tgt = svc.target + prod.target, act = svc.actual + prod.actual;
    return { code: c, name: dealerName.get(c), pct: tgt > 0 ? Math.round((act / tgt) * 100) : null, target: tgt, actual: act,
      leads: leadsOf((l) => l.dealer_code === c).urgent, opps: oppsOf((o) => o.dealer_code === c).stale, eval: evalStores.get(c)?.status ?? null };
  }).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999));
}
const inScope = (scope) => { const s = new Set(scope); return (r) => s.has(r.dealer_code); };

/* ---------- เลือกตัวอย่าง ---------- */
const areaRep = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))].sort((a, b) => storesOf(b, "manager").length - storesOf(a, "manager").length)[0];
const areaStores = storesOf(areaRep, "manager");
const coachRep = [...new Set(assigns.filter((a) => a.role_in_store === "coach").map((a) => a.rep_code))]
  .sort((a, b) => storesOf(b, "coach").filter((c) => areaStores.includes(c)).length - storesOf(a, "coach").filter((c) => areaStores.includes(c)).length)[0];
const coachStores = storesOf(coachRep, "coach");
const busy = (c) => leads.filter((l) => l.dealer_code === c).length + opps.filter((o) => o.dealer_code === c).length / 5 + tl.filter((j) => j.dealer_code === c).length;
const dealerCode = [...areaStores].sort((a, b) => busy(b) - busy(a))[0];
const seRep = seOf(dealerCode).map((r) => r.rep_code).sort((a, b) =>
  (leads.filter((l) => l.rep_code === b).length + opps.filter((o) => o.rep_code === b).length + tl.filter((j) => j.rep_code === b).length) -
  (leads.filter((l) => l.rep_code === a).length + opps.filter((o) => o.rep_code === a).length + tl.filter((j) => j.rep_code === a).length))[0];
const person = (rep) => ({ rep, name: repById.get(rep)?.name ?? rep, nickname: repById.get(rep)?.nickname ?? null, level: repById.get(rep)?.level ?? null });

function bundle(scope, repFilter) {
  const f = repFilter ? (r) => r.rep_code === repFilter : inScope(scope);
  return { leads: leadsOf(f), opps: oppsOf(f), sla: slaOf(f), line: lineOf(repFilter ? f : (r) => scope.includes(r.customer_dealer ?? r.dealer_code)) };
}

const out = {
  generatedAt: new Date().toISOString(), today, period, dayOfMonth, daysInMonth,
  rules: { sla: SLA, oppStale: OPP_STALE, leadStale: LEAD_STALE, quiet: QUIET },
  dealer: { code: dealerCode, name: dealerName.get(dealerCode), seCount: seOf(dealerCode).length, targets: targetsOf([dealerCode]), csat: csatOf([dealerCode]), eval: evalOf([dealerCode]), ...bundle([dealerCode]),
    team: seOf(dealerCode).map((r) => ({ rep: r.rep_code, name: r.nickname ?? r.name, level: r.level, leads: leadsOf((l) => l.rep_code === r.rep_code).urgent, opps: oppsOf((o) => o.rep_code === r.rep_code).stale })) },
  sales: { ...person(seRep), dealer: dealerName.get(dealerCode), ...(await repTargets(seRep, dealerCode)), csat: csatOf([dealerCode]), ...bundle([dealerCode], seRep),
    intake: intakeMonth.filter((r) => r.rep_code === seRep).length },
  area: { ...person(areaRep), storeCount: areaStores.length, targets: targetsOf(areaStores), stores: storeTable(areaStores), eval: evalOf(areaStores), ...bundle(areaStores) },
  coach: { ...person(coachRep), storeCount: coachStores.length, eval: evalOf(coachStores), stores: storeTable(coachStores), ...bundle(coachStores) },
  admin: { storeCount: codes.length, targets: targetsOf(codes), stores: storeTable(codes), eval: evalOf(codes), csat: csatOf(codes), ...bundle(codes) },
};
/* หัวหน้า Area: ทุกร้านที่มี Area ดูแล + เทียบ Area ต่อ Area */
const managers = [...new Set(assigns.filter((a) => a.role_in_store === "manager").map((a) => a.rep_code))];
const headStores = [...new Set(managers.flatMap((m) => storesOf(m, "manager")))];
function areaRow(rep) {
  const sc = storesOf(rep, "manager");
  const t = targetsOf(sc);
  const tgt = t[0].target + t[1].target, act = t[0].actual + t[1].actual;
  const tbl = storeTable(sc);
  const ev = evalOf(sc);
  const b = bundle(sc);
  return { rep, name: repById.get(rep)?.nickname ?? repById.get(rep)?.name ?? rep, storeCount: sc.length, pct: tgt > 0 ? Math.round((act / tgt) * 100) : null,
    actual: act, target: tgt, behind: tbl.filter((s) => s.pct !== null && s.pct < Math.round((dayOfMonth / daysInMonth) * 100) * 0.8).length,
    leads: b.leads.urgent, sla: b.sla.reduce((n, x) => n + (x.n ?? 0), 0), evalDone: ev.done, evalTotal: ev.total, lineMissing: b.line.monthMissing };
}
out.areaHead = { storeCount: headStores.length, areaCount: managers.filter((m) => storesOf(m, "manager").length > 0).length, targets: targetsOf(headStores), stores: storeTable(headStores), eval: evalOf(headStores), csat: csatOf(headStores), ...bundle(headStores),
  areas: managers.filter((m) => storesOf(m, "manager").length > 0).map(areaRow).sort((a, b) => (a.pct ?? 999) - (b.pct ?? 999)) };
const st = await loadSalesTools().catch(() => ({ items: [] }));
out.salesTools = st.items.map((t) => ({ title: t.title, category: t.category, kind: t.kind, hasUrl: !!t.url, desc: t.description[0] ?? null }));
/* MOCK_PUBLIC=1: หน้า Mock เปิดได้โดยไม่ login -> เปลี่ยนชื่อคน (ลูกค้า / พนักงาน / Area / Coach) และข้อความรีวิวเป็นตัวอย่าง */
if (process.env.MOCK_PUBLIC === "1") {
  let n = 0;
  const cust = () => `ลูกค้าตัวอย่าง ${++n}`;
  for (const k of ["dealer", "sales", "area", "coach", "admin", "areaHead"]) {
    const b = out[k];
    b.leads.top.forEach((x) => { x.name = cust(); });
    b.sla.forEach((s) => s.top.forEach((x) => { x.name = cust(); }));
    b.line.top.forEach((x) => { x.name = cust(); });
    if (b.csat) b.csat.top.forEach((x) => { x.text = x.text ? "(ตัวอย่างความเห็นลูกค้า)" : null; });
    if (b.eval) b.eval.missing.forEach((x) => { if (x.coach) x.coach = "Bob"; });
  }
  out.areaHead.areas.forEach((a, i) => { a.name = a.rep === areaRep ? "John" : `Area ${String.fromCharCode(65 + i)}`; });
  Object.assign(out.sales, { name: "Alice Brown", nickname: "Alice" });
  Object.assign(out.area, { name: "John Smith", nickname: "John" });
  Object.assign(out.coach, { name: "Bob Lee", nickname: "Bob" });
  out.dealer.team.forEach((t, i) => { t.name = i === 0 ? "Alice" : `พนักงาน ${String.fromCharCode(65 + i)}`; });
}
mkdirSync("src/components/worklist-mock", { recursive: true });
writeFileSync("src/components/worklist-mock/data.json", JSON.stringify(out, null, 1));
const brief = (k) => ({ leads: out[k].leads.urgent, opps: out[k].opps.stale, sla: out[k].sla.map((s) => s.n), line: out[k].line.missing });
console.log(JSON.stringify({ dealer: out.dealer.name, se: out.sales.name, area: out.area.name, coach: out.coach.name, d: brief("dealer"), s: brief("sales"), a: brief("area"), c: brief("coach"), adm: brief("admin"), evalA: out.area.eval.total + "/" + out.area.eval.done }, null, 1));
