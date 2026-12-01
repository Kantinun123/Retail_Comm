/* นับ "Job" จากยอดขายสินค้า Odoo (SCG Home) -> odoo_job_counts
   ใช้เป็นตัวหารของ "สัดส่วนผู้ประเมิน" (ผู้ประเมินแบบสอบถาม SCG Home / ลูกค้าที่ใช้บริการ)

   กติกา (ทีมงานกำหนด):
   - Job = ใบสั่งขาย (sale_order) ที่ยอดขายรวม > 0
   - ลูกค้าเดียวกัน (customer_code) ที่ซื้อซ้ำในวันเดียวกันหรือช่วงวันที่ใกล้กัน (ห่างกัน <= --window วัน, ค่าเริ่มต้น 0 = วันเดียวกัน ทีมงานยืนยัน 2 ธ.ค. 69) นับเป็น 1 Job
   - รหัสลูกค้ากลาง (ลูกค้าทั่วไป/Walk-in ที่มีใบสั่งขายมากผิดปกติ > GENERIC_ORDERS) ไม่รวม -> นับทีละใบสั่งขาย
   - รหัสร้านใน Odoo ที่ไม่ตรงกับแอปใช้ OVERRIDE เดียวกับ sync-product-sales ; ที่ map ไม่ได้ข้าม
   - เดือน = เดือนของ Job แรกในกลุ่ม

   ปลอดภัย: upsert ชุดใหม่ก่อน แล้วลบคีย์ที่ไม่มีแล้ว ; guard จำนวน Job รวมลด > 30% -> exit 2 (--force ข้าม)
   DRY RUN: node scripts/sync-odoo-jobs.mjs [--window 3]
   APPLY:   node scripts/sync-odoo-jobs.mjs --apply
*/
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { streamXlsxRows, excelDate } from "./lib/xlsx-stream.mjs";

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const WINDOW = Number(arg("--window") ?? 0);
const BASE = "D:/OneDrive - The Siam Cement Public Company Limited/";
const FILE = arg("--file") ?? BASE + "RSS  System - rawdata_odoo/odoo_hpb_vendor_sales_detail.xlsx";
const GENERIC_ORDERS = 150;

/* รหัสร้านใน Odoo ที่ไม่ตรงกับรหัสในแอป (ชุดเดียวกับ sync-product-sales.mjs) */
const OVERRIDE = {
  "5102738": "5102714", "5102651": "5102652", "8030": "5100657", "8190": "5101733",
  "8210": "3052659", "5100983": "5100289", "5102649": "5102653",
};

const env = {};
for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: dl, error: dErr } = await sb.from("dealers").select("code,model");
if (dErr) { console.error("โหลด dealers ไม่สำเร็จ:", dErr.message); process.exit(1); }
const model = new Map(dl.map((d) => [d.code, d.model]));

/* ---- อ่านไฟล์: รวมเป็นใบสั่งขาย (ร้าน, sale_order) ---- */
let header = null;
const orders = new Map(); // key "dealer|so" -> { dealer, cust, date(min), sales }
let rowsRead = 0, unmapped = 0;
for await (const r of streamXlsxRows(FILE)) {
  if (!header) { header = r; continue; }
  rowsRead++;
  const o = {};
  header.forEach((h, i) => (o[h] = r[i]));
  const d = excelDate(o.date);
  if (!d) continue;
  const ds = typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10);
  let dealer = String(o.dealer_code ?? "").trim();
  dealer = OVERRIDE[dealer] ?? dealer;
  if (!model.has(dealer)) { unmapped++; continue; }
  const so = String(o.sale_order ?? "").trim();
  if (!so) continue;
  const key = dealer + "|" + so;
  const e = orders.get(key) ?? { dealer, cust: String(o.customer_code ?? "").trim(), date: ds, sales: 0 };
  e.sales += Number(o.sales) || 0;
  if (ds < e.date) e.date = ds;
  orders.set(key, e);
}
const paid = [...orders.values()].filter((o) => o.sales > 0);

/* รหัสลูกค้ากลาง = มีใบสั่งขายมากผิดปกติ */
const perCust = new Map();
for (const o of paid) if (o.cust) perCust.set(o.cust, (perCust.get(o.cust) ?? 0) + 1);
const generic = new Set([...perCust].filter(([, n]) => n > GENERIC_ORDERS).map(([c]) => c));

/* ---- รวมลูกค้าซ้ำ -> Job ---- */
const dayNum = (s) => Date.parse(s + "T00:00:00Z") / 86400000;
const counts = new Map(); // "period|dealer" -> { jobs, raw }
const bump = (period, dealer, jobs, raw) => {
  const k = period + "|" + dealer;
  const c = counts.get(k) ?? { period, dealer, jobs: 0, raw: 0 };
  c.jobs += jobs; c.raw += raw; counts.set(k, c);
};
const byCust = new Map();
for (const o of paid) {
  if (!o.cust || generic.has(o.cust)) { bump(o.date.slice(0, 7), o.dealer, 1, 1); continue; }
  const k = o.dealer + "|" + o.cust;
  (byCust.get(k) ?? byCust.set(k, []).get(k)).push(o);
}
for (const list of byCust.values()) {
  list.sort((a, b) => (a.date < b.date ? -1 : 1));
  let last = -1e9, clusterPeriod = null;
  for (const o of list) {
    const n = dayNum(o.date);
    if (n - last > WINDOW) { clusterPeriod = o.date.slice(0, 7); bump(clusterPeriod, o.dealer, 1, 1); }
    else bump(clusterPeriod, o.dealer, 0, 1); // ใบสั่งขายดิบนับในเดือนของ Job
    last = n;
  }
}
const rows = [...counts.values()].map((c) => ({ period: c.period, dealer_code: c.dealer, jobs: c.jobs, raw_orders: c.raw, window_days: WINDOW }));

/* ---- สรุป + เทียบ ---- */
const perMonth = new Map();
for (const r of rows) {
  const v = perMonth.get(r.period) ?? { scg: 0, scgRaw: 0, he: 0 };
  if (model.get(r.dealer_code) === "SCG Home") { v.scg += r.jobs; v.scgRaw += r.raw_orders; } else v.he += r.jobs;
  perMonth.set(r.period, v);
}
console.log(`ไฟล์ ${rowsRead} แถว | ใบสั่งขาย(ยอด>0) ${paid.length} | รหัสร้านที่ map ไม่ได้ ${unmapped} แถว | รหัสลูกค้ากลาง ${generic.size} | window ${WINDOW} วัน`);
for (const p of [...perMonth.keys()].sort()) { const v = perMonth.get(p); console.log(`  ${p} | SCG Home jobs ${v.scg} (ใบสั่งขายดิบ ${v.scgRaw}) | ร้านโมเดลอื่น ${v.he}`); }
const totalJobs = rows.reduce((s, r) => s + r.jobs, 0);
const existing = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("odoo_job_counts").select("period,dealer_code,jobs").order("period").order("dealer_code").range(from, from + 999);
  if (error) { console.error("อ่านข้อมูลเดิมไม่สำเร็จ:", error.message); process.exit(1); }
  existing.push(...data);
  if (data.length < 1000) break;
}
const oldJobs = existing.reduce((s, r) => s + r.jobs, 0);
console.log(`รวม ${rows.length} คีย์ ${totalJobs} Job | เดิมใน DB ${existing.length} คีย์ ${oldJobs} Job`);
if (!rows.length) { console.error("หยุด: ไม่มีข้อมูล"); process.exit(2); }
if (!FORCE && oldJobs > 0 && totalJobs < oldJobs * 0.7) { console.error("หยุด: จำนวน Job ลดผิดปกติ (>30%) ใช้ --force ถ้าตั้งใจ"); process.exit(2); }
if (!APPLY) { console.log("\n(DRY RUN) เพิ่ม --apply เพื่อนำเข้าจริง"); process.exit(0); }

for (let i = 0; i < rows.length; i += 500) {
  const { error } = await sb.from("odoo_job_counts").upsert(rows.slice(i, i + 500).map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: "period,dealer_code" });
  if (error) { console.error("upsert ล้มเหลว:", error.message); process.exit(1); }
}
const keep = new Set(rows.map((r) => r.period + "|" + r.dealer_code));
const stale = existing.filter((r) => !keep.has(r.period + "|" + r.dealer_code));
for (const s of stale) {
  const { error } = await sb.from("odoo_job_counts").delete().eq("period", s.period).eq("dealer_code", s.dealer_code);
  if (error) { console.error("ลบคีย์เก่าล้มเหลว:", error.message); process.exit(1); }
}
console.log(`DONE odoo-jobs: ${rows.length} คีย์ ${totalJobs} Job (ลบคีย์เก่า ${stale.length})`);
