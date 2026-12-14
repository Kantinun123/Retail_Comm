/* Sync "วางแผนการผลิต" — คำนวณความต้องการสินค้าจากใบเสนอราคา Speedy (Roof Service) แล้วเก็บ snapshot ลง production_plan_snapshots
   ต้นทาง: zip Speedy ล่าสุดใน commission-app/ใบเสนอราคา Speedy/ (วางมือสัปดาห์ละครั้ง) + rudy_project_all + win_contract_all + crm_trn_opportunity + NEO Report + LP หลังคา
   - คำนวณเหมือน scripts/mock-production.mjs ทุกอย่าง (แก้กติกาให้แก้ทั้งสองไฟล์ จนกว่าจะลบ mock)
   - data = ตาราง/สรุป (ชื่อร้าน) ; detail = รายใบ (มีชื่อลูกค้า) — อ่านผ่าน /api/production เฉพาะ admin
   - เก็บ snapshot ล่าสุด 14 ชุด
   DRY RUN: node --max-old-space-size=8192 scripts/sync-production-plan.mjs
   APPLY:   node --max-old-space-size=8192 scripts/sync-production-plan.mjs --apply [--zip <path>]
*/
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";
import { streamXlsxRows } from "./lib/xlsx-stream.mjs";
import { QP_OPEN_DAYS, QP_QUIET_DAYS } from "../src/lib/commission/quote-plan.ts";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const BASE = "commission-app/ใบเสนอราคา Speedy/";
/* zip รายการสินค้า: ทุกไฟล์ใน BASE และ BASE/ฐานข้อมูลใบเสนอราคา/ (ทยอยเพิ่มได้ ไม่นับใบซ้ำ) */
const ZIP_DIRS = [BASE, BASE + "ฐานข้อมูลใบเสนอราคา/"];
const ZIPS = arg("--zip", null) ? [arg("--zip")] : ZIP_DIRS.filter(existsSync).flatMap((d) => readdirSync(d).filter((f) => /^speedy-roofService.*\.zip$/i.test(f)).map((f) => d + f)).sort();
const ZIP = ZIPS.map((z) => z.split("/").at(-1)).join(" + ");
/* หัวใบเสนอราคาจากหน้าเว็บ Speedy (วันที่ ร้าน จังหวัด รุ่น สี Package ลูกค้า) */
const WEB_DIR = BASE + "Speedy วันที่ ดึงจากหน้าเว็บ/";
const SP = "D:/OneDrive - The Siam Cement Public Company Limited/";
const TODAY = new Date(arg("--today", new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)) + "T00:00:00");
const DAY = 864e5;
const OPEN_DAYS = QP_OPEN_DAYS, QUIET_DAYS = QP_QUIET_DAYS, NEED_AFTER_WIN = 11, BIG_QTY = 10000;

/* ---------- แตกไฟล์ zip ---------- */
const dirOf = new Map(); // quotation_number -> โฟลเดอร์ที่แตก zip
const zipDirs = ZIPS.map((z) => {
  const st = statSync(z);
  const d = join(tmpdir(), "speedy-plan-" + z.split("/").at(-1).replace(/\W+/g, "_") + "-" + st.size);
  if (!existsSync(join(d, "summary.csv"))) { mkdirSync(d, { recursive: true }); execSync(`tar -xf "${z}" -C "${d}"`); }
  return d;
});
const parse = (t) => {
  const out = []; let row = [], cur = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
};
const csv = (p) => { const r = parse(readFileSync(p, "utf8").replace(/^\uFEFF/, "")); const h = r[0]; return r.slice(1).filter((x) => x.length >= h.length - 1).map((x) => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };

/* ---------- ใบเสนอราคา: base + เวอร์ชัน + เดือน ---------- */
function qInfo(q) {
  let m = q.match(/^(SRS[A-Z0-9]+)-(\d{2})(\d{2})(\d{2})$/);
  if (m) return { base: m[1], date: new Date(2000 + +m[2], +m[3] - 1, 15), ver: m[2] + m[3] + m[4] };
  m = q.match(/^RFQ(\d{4})(\d{2})(\d{2})-([A-Z0-9]+)/);
  if (m) return { base: "RFQ-" + m[4], date: new Date(+m[1], +m[2] - 1, +m[3]), ver: q };
  return { base: q, date: null, ver: q };
}
const summary = [];
for (const d of zipDirs) for (const s of csv(join(d, "summary.csv"))) {
  if (s.result !== "ok" || dirOf.has(s.quotation_number)) continue;
  dirOf.set(s.quotation_number, d); summary.push(s);
}
const summaryCust = new Map(summary.map((s) => [s.quotation_number, s.customer]));
/* ---------- หัวใบจากหน้าเว็บ ---------- */
const mdy = (v) => { const m = String(v ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return null; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[1] - 1, +m[2]); };
const web = new Map();
if (existsSync(WEB_DIR)) for (const f of readdirSync(WEB_DIR).filter((f) => /\.xlsx$/i.test(f)).sort()) {
  const wb = XLSX.read(readFileSync(WEB_DIR + f), { type: "buffer" });
  for (const r of XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: false })) {
    const q = String(r["Quotation No."] ?? "").trim(); if (!q) continue;
    web.set(q, {
      created: mdy(r["Created Date"]), modified: mdy(r["Modified Date"]), rd: String(r["Rudy ID"] ?? "").trim() || null, agent: String(r["Agent Name"] ?? "").trim() || null,
      prov: r.Province ?? null, district: r.District ?? null, pkg: r.Package ?? null, tile: r["กระเบื้อง"] ?? null, model: r["รุ่น"] ?? null, color: r["สี"] ?? null,
      area: Number(r["พื้นที่หลังคา"]) || null, house: r["แบบบ้าน"] ?? null, sales: r["Sales Status"] ?? null, qStatus: r["Quote Status"] ?? null, amount: Number(r.Amount) || null, cust: r["Customer Name"] ?? null,
    });
  }
}
console.log(`zip ${ZIPS.length} ไฟล์ · ${summary.length} ใบ (เวอร์ชัน) · หัวใบจากหน้าเว็บ ${web.size} ใบ · ตรงกัน ${summary.filter((s) => web.has(s.quotation_number)).length}`);
const quotes = new Map(); // base -> { versions:[{q,date,ver,status}] }
for (const s of summary) {
  const i = qInfo(s.quotation_number);
  const e = quotes.get(i.base) ?? { base: i.base, versions: [] };
  e.versions.push({ q: s.quotation_number, date: i.date, ver: i.ver, status: s.status });
  quotes.set(i.base, e);
}
for (const e of quotes.values()) e.versions.sort((a, b) => String(a.ver).localeCompare(String(b.ver)));

/* ---------- Win + NEO ---------- */
const sheet = (p) => { const wb = XLSX.read(readFileSync(p), { type: "buffer", cellDates: true }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null }); };
const dt = (v) => {
  if (v instanceof Date && !isNaN(v)) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === "number") return new Date(Math.round((v - 25569) * DAY));
  if (typeof v === "string") { const m = v.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) { let y = +m[3]; if (y > 2400) y -= 543; return new Date(y, m[2] - 1, m[1]); } }
  return null;
};
const allQ = new Set(summary.map((s) => s.quotation_number));
const wonBy = new Map(); // quote number -> { close, rd }
for (const w of sheet(SP + "RSS  System - PRD_CSD/win_contract_all.xlsx")) {
  const q = String(w.speedyq_number ?? "").trim();
  if (allQ.has(q)) wonBy.set(q, { close: dt(w.project_close_date), rd: String(w.project_number ?? "").trim() });
}
/* ---------- Rudy (rudy_project_all): วันที่สร้างใบจริง + เลขโครงการ + สถานะ ---------- */
const xd = (v) => (typeof v === "number" ? new Date(1899, 11, 30 + Math.floor(v)) : dt(v));
const rudyQ = new Map();
{
  let rh = null;
  for await (const row of streamXlsxRows(SP + "RSS  System - PRD_CSD/rudy_project_all.xlsx")) {
    if (!rh) { rh = Object.fromEntries(row.map((x, i) => [String(x ?? "").trim(), i])); continue; }
    const q = String(row[rh.speedyq_number] ?? "").trim();
    if (!allQ.has(q)) continue;
    rudyQ.set(q, { created: xd(row[rh.quotation_created_date]), rd: String(row[rh.project_number] ?? "").trim() || null, refOpp: String(row[rh.ref_opp] ?? "").trim() || null, status: String(row[rh.project_status] ?? "").trim() });
  }
}
for (const e of quotes.values()) {
  for (const v of e.versions) { const wh = web.get(v.q), r = rudyQ.get(v.q); if (wh?.created) { v.date = wh.created; v.exact = true; v.modified = wh.modified; } else if (r?.created) { v.date = r.created; v.exact = true; } }
  e.versions.sort((a, b) => (a.date && b.date ? a.date - b.date : 0) || String(a.ver).localeCompare(String(b.ver)));
}
/* ---------- CRM Opportunity: rudy_id -> Opp (stage) ; ref_opp เป็นทางสำรอง ---------- */
const oppByRd = new Map(), oppById = new Map();
for (const o of sheet(SP + "RSS  System - PRD_CSD/crm_trn_opportunity.xlsx")) {
  const x = { id: String(o.id ?? "").trim(), stage: String(o.stage ?? "").trim(), lead: o.lead_id ?? null };
  if (!x.id) continue;
  oppById.set(x.id, x);
  const rd = String(o.rudy_id ?? "").trim();
  if (rd) oppByRd.set(rd, x);
}
/* ---------- ร้าน: Opp -> design_intake_lines.dealer_code -> dealers ---------- */
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const dealerOfOpp = new Map();
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("design_intake_lines").select("opp_id, dealer_code").not("dealer_code", "is", null).order("opp_id").range(from, from + 999);
  if (error) throw error;
  data.forEach((r) => dealerOfOpp.set(r.opp_id, r.dealer_code));
  if (data.length < 1000) break;
}
const { data: dealerRows } = await sb.from("dealers").select("code, name, region, model");
const dealerInfo = new Map((dealerRows ?? []).map((d) => [d.code, d]));
const nameKey = (s) => String(s ?? "").replace(/บริษัท|บจก\.?|บ\.|จก\.?|จำกัด|หจก\.?|ห้างหุ้นส่วนจำกัด|\s|\.|\(|\)|\+/g, "");
const dealerByName = new Map((dealerRows ?? []).map((d) => [nameKey(d.name), d.code]));

const rds = new Set([...wonBy.values()].map((w) => w.rd));
for (const r of rudyQ.values()) if (r.rd) rds.add(r.rd);
const neo = new Map();
for (const r of sheet(SP + "RSS  System - rawdata_neo/NEO Report.xlsx")) {
  const rd = String(r["Rudy No"] ?? "").trim();
  if (!rds.has(rd)) continue;
  (neo.get(rd) ?? neo.set(rd, []).get(rd)).push({
    job: String(r["รหัสงานติตดั้ง"] ?? r["รหัสงานติดตั้ง"] ?? "").trim() || null, phase: String(r["รหัสโครงการ(เฟส)"] ?? "").trim() || null,
    type: r["ประเภทงานติดตั้ง"], status: r["สถานะงานติดตั้ง"], need: dt(r["วันที่หน้างานต้องการของ"]), deliv: dt(r["วันที่ส่งสินค้า/วันที่สินค้าเข้า"]),
    start: dt(r["วันที่ติดตั้งจริง"]), plan: dt(r["แผนเริ่ม"]), prov: r["จังหวัด (ของงานติดตั้ง)"],
    planEnd: dt(r["แผนจบ"]), cPlan: dt(r["Confirm แผนเริ่ม"]), end: dt(r["วันที่ติดตั้งจบ"]), handover: dt(r["วันที่ส่งงานลูกค้า"]), dueHandover: dt(r["วันที่กำหนดส่งงาน"]),
    hoStatus: r["สถานะการส่งมอบงาน"] ?? null, ship: r["สถานะการจัดส่งสินค้า"] ?? null, team: r["หน่วยงานติดตั้ง"] ?? null,
  });
}
const minD = (a) => a.filter(Boolean).sort((x, y) => x - y)[0] ?? null;

/* ---------- LP: สินค้าสั่งผลิต ---------- */
const LPD = BASE + "LP หลังคา/";
const CODE = /^Z[A-Z0-9]{9,19}$/;
const lpMto = new Set(), lpCodes = new Set();
if (existsSync(LPD)) for (const f of readdirSync(LPD).filter((f) => /\.xls/i.test(f))) {
  const wb = XLSX.read(readFileSync(LPD + f), { type: "buffer" });
  for (const n of wb.SheetNames) {
    const g = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null });
    g.forEach((row, r) => row.forEach((v, c) => {
      const s = String(v ?? "").trim(); if (!CODE.test(s)) return; lpCodes.add(s);
      for (let k = r - 1; k >= Math.max(0, r - 40); k--) { const h = String(g[k]?.[c] ?? ""); if (/\*\*/.test(h)) { lpMto.add(s); break; } }
    }));
  }
}

/* ---------- จัดกลุ่มสินค้า: รุ่น + สี ---------- */
const FAMS = [
  ["เพรสทีจ X-Shield Slim", /เพรสทีจ.*สลิม|สลิม.*เพรสทีจ/], ["เพรสทีจ", /เพรสทีจ/], ["X-Shield", /x-?shield|\bXS\b/i], ["เอ็กซ์เซลล่า", /เอ็ก(ซ์)?เซลล่า/],
  ["เซลิกา", /เซลิกา/], ["ไอยร่า", /ไอยร่า/], ["ซีแพค", /ซีแพค|cpac/i], ["นีโอคลาส", /นีโอคลาส/], ["โอเรียนทอล", /โอเรียนทอล/], ["นิวสไตล์/ซีดาร์", /นิวสไตล์|ซีดาร์|ซีด้าร์/],
  ["พรีม่า", /พรีม่า/], ["ลอนคู่", /ลอนคู่/], ["เมทัล", /เมทัล|snap|lumax|noisetech/i],
];
const COLORS = ["ดาร์ค เกรย์", "ดาร์ก เกรย์", "ดาร์กเกรย์", "มิดไนท์ เกรย์", "มิดไนท์เกรย์", "มิดไนท์ บลู", "เคลาดี เกรย์", "ช็อคโก้ บราวน์", "ฮาร์โมนี่ เคลย์", "ฮาร์โมนี่เคลย์", "เทาเกรย์", "ออบซิเดียน เกรย์", "ออบซิเดียนเกรย์", "ซิลเวอร์เกรย์", "โคโค่บราวน์", "แพลทตินั่ม", "ทิมเบอร์บราวน์", "ไดมอนด์เกรย์", "ชาโคล เกรย์", "เฮเซลบราวน์", "บริค", "เทาแทนทาลัม", "เทาปีกนางนวล", "เคบิ้นบราวน์", "เกรย์ซเลท", "CHARCOALGRAY"];
const norm = (s) => s.replace(/\s+/g, " ").trim();
const famOf = (n) => FAMS.find(([, re]) => re.test(n))?.[0] ?? "อื่น ๆ";
const colorOf = (n) => { const s = n.replace(/\s+/g, ""); const c = COLORS.map((x) => x.replace(/\s+/g, "")).find((x) => s.includes(x)); return c ? c.replace("ดาร์ก", "ดาร์ค").replace(/เกรย์$/, " เกรย์").replace(/บราวน์$/, " บราวน์").replace(/บลู$/, " บลู").replace("เกรย์ซเลท", "เกรย์ ซเลท").replace(/\s+/g, " ").trim() : "–"; };
const catOf = (n) => (/^(กระเบื้อง(?!.*(สัน|ครอบ))|หลังคา|แผ่นหลังคา|เมทัลชีท)/.test(n) ? "tile" : /ครอบ|สันหลังคา/.test(n) ? "ridge" : "acc");

/* ---------- รายการสินค้าต่อเวอร์ชัน ---------- */
const LINES = (q) => join(dirOf.get(q) ?? zipDirs[0], "roofService", "all");
const linesOf = new Map();
const readLines = (q) => {
  if (linesOf.has(q)) return linesOf.get(q);
  const p = join(LINES(q), q + ".csv");
  const out = [];
  if (existsSync(p)) for (const o of csv(p)) {
    const mat = String(o["mat_code(for others)"] ?? "").trim(); const qty = Number(o.qty) || 0;
    if (o.head_bomb === "Y" && !out.pkg) out.pkg = norm(o.product);
    if (!mat || mat === "0" || qty <= 0) continue;
    out.push({ mat, name: norm(o.product), unit: o.unit, qty });
  }
  linesOf.set(q, out);
  return out;
};

/* ---------- สถานะใบ + โอกาสปิด ---------- */
const median = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const Q = [...quotes.values()].map((e) => {
  const wonV = e.versions.find((v) => wonBy.has(v.q));
  const r = e.versions.map((v) => rudyQ.get(v.q)).filter(Boolean);
  const rd = (wonV ? wonBy.get(wonV.q).rd : null) ?? r.find((x) => x.rd)?.rd ?? null;
  const refOpp = r.find((x) => x.refOpp)?.refOpp ?? null;
  const opp = (rd && oppByRd.get(rd)) || (refOpp && oppById.get(refOpp)) || null;
  const oppVia = opp ? (rd && oppByRd.get(rd) ? "rudy_id" : "ref_opp") : null;
  const wh = e.versions.map((v) => web.get(v.q)).find(Boolean) ?? null;
  const dealer = (opp ? dealerOfOpp.get(opp.id) ?? null : null) ?? (wh?.agent ? dealerByName.get(nameKey(wh.agent)) ?? null : null);
  const di = dealer ? dealerInfo.get(dealer) : null;
  const latest = wonV ?? e.versions.at(-1);
  const first = e.versions[0];
  // Win: win_contract (มีวันปิดขาย) หรือ Opp ใน CRM = Won
  const w = wonV ? wonBy.get(wonV.q) : opp?.stage === "Won" ? { close: null, rd, src: "crm" } : null;
  const rows = rd ? neo.get(rd) ?? [] : [];
  const live = rows.filter((x) => x.status !== "ยกเลิก");
  const neoCancel = !!w && rows.length > 0 && live.length === 0;
  const rudyCancel = r.some((x) => x.status === "ยกเลิกการขาย");
  const lastDate = latest.date ? new Date(Math.min(latest.date, TODAY)) : null;
  const age = lastDate ? Math.round((TODAY - lastDate) / DAY) : 999;
  const state = neoCancel || (!w && (opp?.stage === "Canceled" || rudyCancel)) ? "cancel"
    : w ? "won"
    : opp?.stage === "Lost" ? "lost"
    : age <= OPEN_DAYS ? "open" : age <= QUIET_DAYS ? "quiet" : "stale";
  const why = opp?.stage === "Lost" ? "CRM: Lost" : opp?.stage === "Canceled" ? "CRM: Canceled" : rudyCancel ? "Rudy: ยกเลิกการขาย" : neoCancel ? "NEO: ยกเลิกงานติดตั้ง" : null;
  return {
    base: e.base, nVer: e.versions.length, first, latest, status: latest.status, w, live, state, why, age, pkg: readLines(latest.q).pkg ?? "–", wh,
    rd, opp: opp?.id ?? null, oppStage: opp?.stage ?? null, oppVia, inRudy: r.length > 0, exact: !!latest.exact,
    dealer, store: di?.name ?? null, region: di?.region ?? (dealer ? "ไม่ระบุภาค" : "ไม่ทราบร้าน"),
  };
});
/* ---------- ใบทางเลือก / งานคู่ (ผู้ใช้ยืนยัน 8 ธ.ค. 69) ----------
   ลูกค้า 1 ราย (ร้าน + ชื่อลูกค้า) ทำใบเปรียบเทียบหลายแพ็กเกจแต่ซื้อ 1 ใบ "ต่อส่วนงาน"
   ส่วนงาน = รอบบน / รอบล่าง (ช่อง "แบบบ้าน") / Truss — ซื้อคู่กันได้ นับทุกส่วน
   ในแต่ละ (ลูกค้า, ส่วนงาน): ใบหลัก = ใบที่ Win ไม่งั้นใบที่ยังเปิดและสร้างล่าสุด ; ใบอื่น = ทางเลือก (alt)
   ลูกค้าที่ Win ส่วนงานหนึ่งแล้ว -> ส่วนงานที่เหลือใช้โอกาสปิด PART_BOOST (คำนวณจากข้อมูล) */
const custName = (s) => String(s ?? "").replace(/คุณ|นาย|นางสาว|นาง|บจก\.?|บริษัท|จำกัด|\s|\.|\(.*?\)/g, "").slice(0, 30);
const partOf = (q) => {
  const wh = q.wh, pk = `${wh?.pkg ?? ""} ${q.pkg ?? ""}`;
  if (/truss/i.test(pk) && !/complete|top hat|value|มุง/i.test(String(wh?.pkg ?? ""))) return "truss";
  const h = String(wh?.house ?? ""); const up = /บน/.test(h), lo = /ล่าง/.test(h);
  return up && !lo ? "upper" : lo && !up ? "lower" : "roof";
};
for (const q of Q) {
  const name = custName(q.wh?.cust ?? summaryCust.get(q.latest.q));
  q.custKey = name ? `${q.dealer ?? q.wh?.agent ?? "?"}|${name}` : q.rd ? `rd|${q.rd}` : `q|${q.base}`;
  q.part = partOf(q);
}
let PART_BOOST = 0.6;
{
  const byCust = new Map();
  for (const q of Q) (byCust.get(q.custKey) ?? byCust.set(q.custKey, []).get(q.custKey)).push(q);
  let hit = 0, tot = 0;
  for (const list of byCust.values()) {
    const parts = new Map();
    for (const q of list) (parts.get(q.part) ?? parts.set(q.part, []).get(q.part)).push(q);
    const wonParts = [...parts.entries()].filter(([, l]) => l.some((q) => q.state === "won")).map(([k]) => k);
    for (const [part, l] of parts) {
      const won = l.filter((q) => q.state === "won");
      const live = l.filter((q) => q.state === "open" || q.state === "quiet").sort((a, b) => (b.latest.date ?? 0) - (a.latest.date ?? 0));
      const primary = new Set(won.length ? won : live.slice(0, 1));
      for (const q of l) { q.alt = l.length > 1 && !primary.has(q); q.altOf = q.alt ? [...primary][0]?.base ?? null : null; q.projQuotes = l.length; q.custWon = wonParts.some((p) => p !== part); }
      if (parts.size > 1 && wonParts.some((p) => p !== part) && l.some((q) => q.first.date && TODAY - q.first.date > 60 * DAY)) { tot++; if (won.length) hit++; }
    }
  }
  if (tot >= 20) PART_BOOST = hit / tot;
  console.log(`ลูกค้า ${byCust.size} ราย · ส่วนงาน ${Q.length - Q.filter((q) => q.alt).length} · ใบทางเลือก ${Q.filter((q) => q.alt).length} · โอกาสส่วนงานคู่หลัง Win ${Math.round(PART_BOOST * 100)}% (n=${tot})`);
}
// --dump <ไฟล์>: ข้อมูลรายใบสำหรับวิเคราะห์ย้อนหลัง (มีชื่อลูกค้าในคีย์ลูกค้า -> เก็บใน commission-app เท่านั้น)
if (arg("--dump", null)) {
  const ymd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);
  const meta = {};
  const rows = Q.map((q) => {
    const items = {};
    for (const l of readLines(q.latest.q)) {
      items[l.mat] = (items[l.mat] ?? 0) + l.qty;
      meta[l.mat] ??= { n: l.name, u: l.unit, f: famOf(l.name), c: colorOf(l.name), k: catOf(l.name), m: lpMto.has(l.mat) || /MTO/i.test(l.name) };
    }
    return {
      b: q.base, cr: ymd(q.wh?.created ?? q.first.date), vd: [...new Set(quotes.get(q.base).versions.map((v) => ymd(v.date)).filter(Boolean))], st: q.status, s: q.state,
      wc: ymd(q.w?.close ?? null), ws: q.w ? q.w.src ?? "win_contract" : null, need: ymd(minD(q.live.map((r) => r.need))), deliv: ymd(minD(q.live.map((r) => r.deliv))),
      reg: q.region, dealer: q.dealer, part: q.part, alt: !!q.alt, cust: q.custKey, items,
    };
  });
  writeFileSync(arg("--dump"), JSON.stringify({ today: ymd(TODAY), rows, meta }));
  console.log(`dump ${rows.length} ใบ -> ${arg("--dump")}`);
}
const lagWins = Q.filter((q) => q.w?.close && q.first.date).map((q) => Math.round((q.w.close - q.first.date) / DAY)).sort((a, b) => a - b);
const lagWin = median(lagWins);
const pct = (a, x) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * x))] : null;
const lagLo = Math.max(0, pct(lagWins, 0.25) ?? 7), lagHi = Math.max(lagLo + 7, pct(lagWins, 0.75) ?? 45);
const SPREAD = 6; // กระจายยอดใบที่ยังเปิดเป็น 6 จุดในช่วงที่ใบเคย Win จริง (25–75%)
const lagWinLast = Math.max(0, median(Q.filter((q) => q.w?.close && q.latest.date).map((q) => Math.round((q.w.close - q.latest.date) / DAY))) ?? 14);
const lagNeed = median(Q.filter((q) => q.w?.close).map((q) => { const n = minD(q.live.map((r) => r.need)); return n ? Math.round((n - q.w.close) / DAY) : null; })) ?? NEED_AFTER_WIN;
// อัตรา Win จากใบที่ "โตพอ" (เวอร์ชันแรกเก่ากว่า 60 วัน) แยกตามระดับการอนุมัติ
const mature = Q.filter((q) => q.first.date && TODAY - q.first.date > 60 * DAY);
const rate = (f) => { const a = mature.filter(f); return a.length ? a.filter((q) => q.w).length / a.length : 0; };
const P = { approved: rate((q) => q.status === "approved"), selfApproval: rate((q) => q.status === "selfApproval"), all: rate(() => true) };
const probOf = (q) => { const base = q.state === "open" ? (P[q.status] ?? P.all) : q.state === "quiet" ? (P[q.status] ?? P.all) * 0.4 : 0; return base && q.custWon ? Math.max(base, PART_BOOST) : base; };

/* ---------- เหตุการณ์ความต้องการ: [วันที่, ชั้น, จำนวน] ต่อสินค้า ---------- */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const add = (d, n) => new Date(d.getTime() + n * DAY);
const prods = new Map();
const prodOf = (l) => {
  let p = prods.get(l.mat);
  if (!p) {
    p = { c: l.mat, name: l.name, unit: l.unit, fam: famOf(l.name), color: colorOf(l.name), cat: catOf(l.name), mto: lpMto.has(l.mat) || /MTO/i.test(l.name), lp: lpCodes.has(l.mat), ev: new Map(), quotes: 0, won: 0, matured: 0, maturedWon: 0 };
    prods.set(l.mat, p);
  }
  return p;
};
const REGIONS = [...new Set(Q.map((q) => q.region))].sort((a, b) => a.localeCompare(b, "th"));
const push = (p, d, layer, qty, ri, alt) => { const k = iso(d) + "|" + layer + "|" + ri + "|" + (alt ? 1 : 0); p.ev.set(k, (p.ev.get(k) ?? 0) + qty); };
const alerts = [];
const detailQ = []; // เฉพาะไฟล์ในเครื่อง (มีชื่อลูกค้า) — ไม่เข้า src
const custOf = new Map(summary.map((s) => [s.quotation_number, web.get(s.quotation_number)?.cust ?? s.customer]));
let wonLines = 0;
for (const q of Q) {
  if (q.state === "cancel") continue;
  const lines = readLines(q.latest.q);
  const isMature = q.first.date && TODAY - q.first.date > 60 * DAY;
  // วันต้องการของ
  let need, layer, prob = 1, spread = null;
  if (q.w) {
    const n = minD(q.live.map((r) => r.need)) ?? (q.w.close ? add(q.w.close, lagNeed) : add(q.latest.date ?? add(TODAY, -lagWinLast), lagWinLast + lagNeed));
    const delivered = minD(q.live.map((r) => r.deliv));
    need = delivered ?? n;
    layer = delivered && delivered <= TODAY ? "d" : "w";
    wonLines += lines.length;
  } else if (q.state === "open" || q.state === "quiet") {
    const base = q.latest.date ? new Date(Math.max(q.latest.date, add(TODAY, -q.age))) : TODAY;
    let lo = add(base, lagLo + lagNeed), hi = add(base, lagHi + lagNeed);
    const minNeed = add(TODAY, 7 + lagNeed);
    if (hi < minNeed) { const w = hi - lo; lo = minNeed; hi = new Date(lo.getTime() + w); } else if (lo < minNeed) lo = minNeed;
    spread = Array.from({ length: SPREAD }, (_, i) => new Date(lo.getTime() + ((hi - lo) * i) / (SPREAD - 1)));
    need = spread[0];
    layer = q.state === "open" ? "f" : "p";
    prob = probOf(q);
  } else need = null;
  const ri = REGIONS.indexOf(q.region);
  const seen = new Set();
  let tileQty = 0, mtoQty = 0;
  for (const l of lines) {
    const p = prodOf(l);
    if (!seen.has(p.c)) { seen.add(p.c); p.quotes++; if (q.w) p.won++; if (isMature) { p.matured++; if (q.w) p.maturedWon++; } }
    if (spread) for (const d of spread) { push(p, d, layer, (l.qty * prob) / SPREAD, ri, q.alt); push(p, d, "o", l.qty / SPREAD, ri, q.alt); }
    else if (need) push(p, need, layer, l.qty, ri, q.alt);
    if (p.cat === "tile" && /PC|SH|แผ่น/i.test(l.unit)) tileQty += l.qty;
    if (p.mto) mtoQty += l.qty;
  }
  if (need) {
    const items = {};
    for (const l of lines) items[l.mat] = (items[l.mat] ?? 0) + l.qty;
    detailQ.push({
      q: q.base, ver: q.latest.q, nVer: q.nVer, created: q.latest.date ? iso(q.latest.date) : null, exact: q.exact, state: q.state, status: q.status, layer, prob: Math.round(prob * 1000) / 1000,
      alt: !!q.alt, altOf: q.altOf ?? null, projQuotes: q.projQuotes ?? 1, part: q.part, custWon: !!q.custWon,
      dates: spread ? spread.map(iso) : [iso(need)], opp: q.opp, oppStage: q.oppStage, rd: q.rd,
      neo: [...new Set(q.live.map((r) => r.job).filter(Boolean))], neoPhase: [...new Set(q.live.map((r) => r.phase).filter(Boolean))],
      neoJobs: (q.w ? neo.get(q.rd) ?? [] : []).map((r) => ({
        job: r.job, type: r.type ?? null, status: r.status ?? null, ship: r.ship, hoStatus: r.hoStatus, team: r.team,
        need: r.need ? iso(r.need) : null, deliv: r.deliv ? iso(r.deliv) : null, plan: r.plan ? iso(r.plan) : null, planEnd: r.planEnd ? iso(r.planEnd) : null, cPlan: r.cPlan ? iso(r.cPlan) : null,
        start: r.start ? iso(r.start) : null, end: r.end ? iso(r.end) : null, due: r.dueHandover ? iso(r.dueHandover) : null, handover: r.handover ? iso(r.handover) : null,
      })),
      cust: custOf.get(q.latest.q) ?? null, store: q.store, region: q.region, items,
    });
  }
  if ((q.state === "open" || q.state === "quiet" || layer === "w") && (tileQty >= BIG_QTY || mtoQty > 0)) {
    const main = lines.map((l) => prods.get(l.mat)).filter((p) => p?.cat === "tile")[0];
    alerts.push({
      q: q.base, state: q.state, status: q.status, need: need ? iso(need) : null, tile: Math.round(tileQty), mto: Math.round(mtoQty), prob: Math.round(prob * 100),
      main: main ? `${main.fam} ${main.color}` : q.pkg, mtoItems: [...new Set(lines.filter((l) => prods.get(l.mat)?.mto).map((l) => l.name))].slice(0, 3),
      prov: q.live.find((r) => r.prov)?.prov ?? null, alt: !!q.alt, altOf: q.altOf ?? null, store: q.store, region: q.region, rd: q.rd, opp: q.opp, oppStage: q.oppStage, exact: q.exact, created: q.latest.date ? iso(q.latest.date) : null,
    });
  }
}

/* ---------- เปลี่ยนใจ: กระเบื้องหลักเวอร์ชันแรก -> สุดท้าย ---------- */
const mainKey = (q) => { const l = readLines(q).map((x) => prods.get(x.mat) ?? prodOf(x)).filter((p) => p.cat === "tile"); return l[0] ? `${l[0].fam} · ${l[0].color}` : null; };
const sw = new Map();
for (const q of Q) {
  if (q.nVer < 2) continue;
  const a = mainKey(q.first.q), b = mainKey(q.latest.q);
  if (a && b && a !== b) { const k = a + " → " + b; const e = sw.get(k) ?? { from: a, to: b, n: 0, won: 0 }; e.n++; if (q.w) e.won++; sw.set(k, e); }
}

/* ---------- อุปกรณ์ต่อกระเบื้อง 1,000 แผ่น (ใบที่ Win) ---------- */
let tilePcs = 0; const accQ = new Map();
for (const q of Q.filter((x) => x.w && x.state !== "cancel")) for (const l of readLines(q.latest.q)) {
  const p = prodOf(l);
  if (p.cat === "tile" && /PC/i.test(l.unit)) tilePcs += l.qty;
  else if (p.cat !== "tile") { const e = accQ.get(p.c) ?? { c: p.c, name: p.name, unit: p.unit, qty: 0, n: 0 }; e.qty += l.qty; e.n++; accQ.set(p.c, e); }
}
const acc = [...accQ.values()].filter((e) => e.n >= 8).sort((a, b) => b.n - a.n).slice(0, 15).map((e) => ({ ...e, per1000: tilePcs ? Math.round((e.qty / tilePcs) * 1000 * 10) / 10 : null, qty: Math.round(e.qty) }));

/* ---------- สีที่กำลังขึ้น/ลง (สัดส่วนกระเบื้องที่ถูกเสนอ เดือนล่าสุด vs 2 เดือนก่อน) ---------- */
const mk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const lastM = mk(add(new Date(TODAY.getFullYear(), TODAY.getMonth(), 1), -1));
const prevMs = [mk(add(new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1), -1)), mk(add(new Date(TODAY.getFullYear(), TODAY.getMonth() - 2, 1), -1))];
const share = (months) => { const m = new Map(); let t = 0; for (const q of Q) { if (!q.first.date || !months.includes(mk(q.first.date))) continue; for (const l of readLines(q.latest.q)) { const p = prodOf(l); if (p.cat !== "tile" || !/PC/i.test(l.unit)) continue; const k = `${p.fam} · ${p.color}`; m.set(k, (m.get(k) ?? 0) + l.qty); t += l.qty; } } return { m, t }; };
const sNow = share([lastM]), sPrev = share(prevMs);
const trends = [...new Set([...sNow.m.keys(), ...sPrev.m.keys()])].map((k) => ({ k, now: sNow.t ? (sNow.m.get(k) ?? 0) / sNow.t * 100 : 0, prev: sPrev.t ? (sPrev.m.get(k) ?? 0) / sPrev.t * 100 : 0 }))
  .filter((x) => x.now >= 1 || x.prev >= 1).map((x) => ({ ...x, now: +x.now.toFixed(1), prev: +x.prev.toFixed(1), d: +(x.now - x.prev).toFixed(1) })).sort((a, b) => b.d - a.d);

/* ---------- ส่งของทันวันที่หน้างานต้องการ ---------- */
let onTime = 0, late = 0; const lateDays = [];
for (const q of Q) for (const r of q.live) if (r.need && r.deliv) { const d = Math.round((r.deliv - r.need) / DAY); if (d <= 0) onTime++; else { late++; lateDays.push(d); } }

/* ---------- สรุปรายเดือน (เดือนที่ทำใบ = เวอร์ชันแรก) : ตัวกรองปี/เดือนของการ์ดสรุป / ข้อมูลเชิงลึก / การเชื่อมข้อมูล ---------- */
const monthly = {};
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
for (const q of Q) {
  const k = q.first.date ? mk(q.first.date) : "none";
  const m = (monthly[k] ??= { q: 0, files: 0, alt: 0, s: {}, mat: { approved: [0, 0], selfApproval: [0, 0], all: [0, 0] }, lw: [], ln: [], why: {}, lk: { inRudy: 0, withRd: 0, withOpp: 0, viaRef: 0, withDealer: 0, exact: 0, lead: 0 }, rds: [], stg: {}, reg: {}, t: {}, lowP: {}, sw: {}, dv: [0, 0], late: [] });
  m.q++; m.files += q.nVer; if (q.alt) m.alt++; inc(m.s, q.state);
  if (q.first.date && TODAY - q.first.date > 60 * DAY) for (const g of [q.status, "all"]) if (m.mat[g]) { m.mat[g][0]++; if (q.w) m.mat[g][1]++; }
  if (q.w?.close && q.first.date) m.lw.push(Math.round((q.w.close - q.first.date) / DAY));
  if (q.w?.close) { const n = minD(q.live.map((r) => r.need)); if (n) m.ln.push(Math.round((n - q.w.close) / DAY)); }
  if (q.why) inc(m.why, q.why);
  if (q.inRudy) m.lk.inRudy++; if (q.rd) { m.lk.withRd++; m.rds.push(q.rd); } if (q.opp) m.lk.withOpp++; if (q.oppVia === "ref_opp") m.lk.viaRef++; if (q.dealer) m.lk.withDealer++; if (q.exact) m.lk.exact++; if (q.opp && oppById.get(q.opp)?.lead) m.lk.lead++;
  if (q.oppStage) inc(m.stg, q.oppStage);
  inc(m.reg, q.region);
  const isMat = q.first.date && TODAY - q.first.date > 60 * DAY; const seenP = new Set();
  for (const l of readLines(q.latest.q)) {
    const p = prodOf(l);
    if (p.cat !== "tile") continue;
    if (/PC/i.test(l.unit)) inc(m.t, `${p.fam} · ${p.color}`, l.qty);
    if (isMat && !seenP.has(p.c)) { seenP.add(p.c); const e = (m.lowP[p.c] ??= [0, 0]); e[0]++; if (q.w) e[1]++; }
  }
  if (q.nVer >= 2) { const a = mainKey(q.first.q), b = mainKey(q.latest.q); if (a && b && a !== b) { const e = (m.sw[a + " → " + b] ??= [0, 0]); e[0]++; if (q.w) e[1]++; } }
  for (const r of q.live) if (r.need && r.deliv) { const d = Math.round((r.deliv - r.need) / DAY); if (d <= 0) m.dv[0]++; else { m.dv[1]++; m.late.push(d); } }
}
for (const m of Object.values(monthly)) { m.rds = [...new Set(m.rds)].length; for (const k of Object.keys(m.t)) m.t[k] = Math.round(m.t[k]); }
const tileNames = Object.fromEntries([...prods.values()].filter((p) => p.cat === "tile").map((p) => [p.c, p.name]));

/* ---------- ออก JSON ---------- */
const products = [...prods.values()].filter((p) => p.ev.size).map((p) => ({
  c: p.c, name: p.name, unit: p.unit, fam: p.fam, color: p.color, cat: p.cat, mto: p.mto, lp: p.lp, quotes: p.quotes, won: p.won,
  winRate: p.matured >= 5 ? Math.round((p.maturedWon / p.matured) * 100) : null, matured: p.matured,
  ev: [...p.ev].map(([k, v]) => { const [d, l, r, a] = k.split("|"); return [d, l, Math.round(v * 10) / 10, +r, +a]; }),
})).sort((a, b) => b.quotes - a.quotes);
const lowWin = products.filter((p) => p.cat === "tile" && p.matured >= 8).sort((a, b) => a.winRate - b.winRate).slice(0, 10).map((p) => ({ c: p.c, name: p.name, matured: p.matured, winRate: p.winRate, quotes: p.quotes }));
const states = Object.fromEntries(["won", "open", "quiet", "stale", "lost", "cancel"].map((s) => [s, Q.filter((q) => q.state === s).length]));
/* ---------- การเชื่อมข้อมูล Speedy -> Rudy -> CRM -> ร้าน ---------- */
const cnt = (f) => Q.filter(f).length;
const oppStages = {}; for (const q of Q) if (q.oppStage) oppStages[q.oppStage] = (oppStages[q.oppStage] ?? 0) + 1;
const link = {
  files: summary.length, filesInRudy: summary.filter((s) => rudyQ.has(s.quotation_number)).length,
  quotes: Q.length, inRudy: cnt((q) => q.inRudy), withRd: cnt((q) => q.rd), projects: new Set(Q.map((q) => q.rd).filter(Boolean)).size,
  withOpp: cnt((q) => q.opp), viaRef: cnt((q) => q.oppVia === "ref_opp"), withDealer: cnt((q) => q.dealer), withLead: Q.filter((q) => q.opp && oppById.get(q.opp)?.lead).length,
  exactDate: cnt((q) => q.exact), oppStages,
  byRegion: Object.fromEntries(REGIONS.map((r) => [r, cnt((q) => q.region === r)])),
  unlinked: Q.filter((q) => !q.dealer).map((q) => ({ fm: q.first.date ? mk(q.first.date) : null, q: q.base, why: !q.inRudy ? "ไม่อยู่ใน Rudy" : !q.rd ? "Rudy ไม่มีเลขโครงการ" : !q.opp ? "โครงการ Rudy ไม่มี Opp ใน CRM" : "Opp ไม่ได้ผูกร้าน", rd: q.rd, opp: q.opp, month: q.latest.date ? iso(q.latest.date).slice(0, 7) : null, nVer: q.nVer, state: q.state })),
  sample: Q.filter((q) => q.opp && q.dealer).slice(0, 8).map((q) => ({ q: q.base, ver: q.latest.q, created: q.latest.date ? iso(q.latest.date) : null, rd: q.rd, opp: q.opp, stage: q.oppStage, store: q.store, state: q.state })),
};
const lostWhy = {}; for (const q of Q) if (q.why) lostWhy[q.why] = (lostWhy[q.why] ?? 0) + 1;
const out = {
  today: iso(TODAY), source: ZIP.split("/").at(-1),
  rules: { OPEN_DAYS, QUIET_DAYS, BIG_QTY, lagWin, lagWinLast, lagLo, lagHi, lagNeed, quietFactor: 0.4 },
  stats: { altQuotes: Q.filter((q) => q.alt).length, altProjects: new Set(Q.filter((q) => q.alt).map((q) => q.custKey)).size, customers: new Set(Q.map((q) => q.custKey)).size, partBoost: Math.round(PART_BOOST * 100), parts: Object.fromEntries(["upper", "lower", "truss", "roof"].map((k) => [k, Q.filter((q) => q.part === k && !q.alt).length])), files: summary.length, quotes: Q.length, avgVersions: +(summary.length / Q.length).toFixed(2), ...states, rate: { approved: Math.round(P.approved * 100), selfApproval: Math.round(P.selfApproval * 100), all: Math.round(P.all * 100) }, mature: mature.length, lpCodes: lpCodes.size, lpMto: lpMto.size, productsInLp: products.filter((p) => p.lp).length, products: products.length, mtoProducts: products.filter((p) => p.mto).length, wonLines },
  delivery: { onTime, late, medianLate: median(lateDays) },
  regions: REGIONS, link, lostWhy,
  products, alerts: alerts.sort((a, b) => (a.need ?? "9").localeCompare(b.need ?? "9")), switches: [...sw.values()].sort((a, b) => b.n - a.n).slice(0, 12), acc, trends, trendMonths: { now: lastM, prev: prevMs }, lowWin, monthly, tileNames,
};
const APPLY = process.argv.includes("--apply");
const detail = { today: iso(TODAY), quotes: detailQ };
const sizeKB = Math.round((JSON.stringify(out).length + JSON.stringify(detail).length) / 1024);
console.log(`${APPLY ? "APPLY" : "DRY RUN"} · ใบเสนอราคา ${out.stats.quotes} · Win ${out.stats.won} · กำลังเสนอ ${out.stats.open} · ใบทางเลือก ${out.stats.altQuotes} · รายใบ ${detailQ.length} · ${sizeKB} KB`);
if (!APPLY) process.exit(0);
const { error: insErr } = await sb.from("production_plan_snapshots").insert({ source_file: out.source, data_date: out.today, stats: out.stats, data: out, detail });
if (insErr) { console.error("insert:", insErr.message); process.exit(1); }
const { data: olds } = await sb.from("production_plan_snapshots").select("id").order("created_at", { ascending: false }).range(14, 200);
if (olds?.length) await sb.from("production_plan_snapshots").delete().in("id", olds.map((o) => o.id));
console.log(`บันทึก snapshot แล้ว · ลบชุดเก่า ${olds?.length ?? 0}`);