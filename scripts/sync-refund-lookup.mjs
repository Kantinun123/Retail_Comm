/* ข้อมูลช่วยกรอกฟอร์มขอคืนเงิน (ค้นจากเลขใบเสร็จ CSD / SO / Project)
   -------------------------------------------------------------
   - rudy_project_all.xlsx (1 แถว = 1 order) : ใบเสร็จ receipt_number_1..10 + ยอด actual_installment_N_amount + วันที่ receipt_N_date + วิธีชำระ
     เก็บเฉพาะ order ที่ออก SO แล้ว หรือมีใบเสร็จ (รวม order ที่ยกเลิกแต่มีใบเสร็จ = กรณีคืนเต็มจำนวน) ตั้งแต่ SINCE
   - win_contract_all.xlsx : ชื่อลูกค้า / ชื่อนิติบุคคล / เลขผู้เสียภาษี + H5 -> H3 (กลุ่มงาน)
   - ร้าน = channel_detail -> dealers / Master_Dealer (ไม่เจอใช้ source_work_detail) เหมือน sync-customer-timeline
   - ตาราง refund_lookup + refund_lookup_receipts (เข้าถึงผ่าน service role เท่านั้น)
   DRY RUN: node scripts/sync-refund-lookup.mjs     APPLY: node scripts/sync-refund-lookup.mjs --apply
*/
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { streamXlsxRows } from "./lib/xlsx-stream.mjs";

const APPLY = process.argv.includes("--apply");
const SP = "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - PRD_CSD/";
const SINCE = "2025-01-01";
const MAX_DROP = 0.3;
const env = {}; for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const die = (m) => { console.error(m); process.exit(1); };
const str = (v) => { const s = String(v ?? "").trim(); return s && s !== "null" && s !== "-" ? s : null; };
const pad = (n) => String(n).padStart(2, "0");
/** Excel serial -> YYYY-MM-DD (เวลาไทย) */
const xday = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < 20000) return null; const d = new Date(Math.round((n - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
function parseCsv(text) { const rows = []; let row = [], cell = "", q = false; text = text.replace(/^\uFEFF/, ""); for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += ch; } if (cell || row.length) { row.push(cell); rows.push(row); } return rows; }

/* ---- ร้าน (กติกาเดียวกับ sync-customer-timeline) ---- */
const normA = (s) => String(s ?? "").normalize("NFC").replace(/บจก\.?|บริษัท|หจก\.?|ห้างหุ้นส่วนจำกัด|บ\.|จก\.?|จำกัด|\(มหาชน\)/g, " ").replace(/เอสซีจี\s*โฮม|เอสซีจีโฮม|scg\s*home/gi, " ").replace(/วัตถุ/g, "วัสดุ").replace(/[\s.\-_()]/g, "").toLowerCase();
const { data: dl, error: dErr } = await sb.from("dealers").select("code,name,model");
if (dErr) die("โหลด dealers ไม่สำเร็จ: " + dErr.message);
const dealer = new Map(dl.map((d) => [d.code, d]));
const al = new Map(); const addA = (n, c) => { const k = normA(n); if (!k || !dealer.has(c)) return; (al.get(k) ?? al.set(k, new Set()).get(k)).add(c); };
dl.forEach((d) => addA(d.name, d.code));
{ const md0 = parseCsv(readFileSync("commission-app/Master_Dealer.csv", "utf8")); const h = md0[0].map((x) => x.trim()); const iC = h.indexOf("Dealer Code"); const nc = h.map((x, i) => (/name|ชื่อ/i.test(x) ? i : -1)).filter((i) => i >= 0); for (const r of md0.slice(1)) for (const c of nc) if (String(r[c] ?? "").trim()) addA(r[c], String(r[iC]).trim()); }
const OV = new Map([["บจก.แม็กซ์โฮม แอนด์ เดคคอร์", "5100967"], ["เอสซีจี โฮม แม็กซ์โฮมแอนด์เดคคอร์", "5100967"], ["เอสซีจี โฮม สหะชัยรีเทล (ฉ่างฉา)", "5100974"], ["บริษัท นพดลพานิช จำกัด สาขา 00001", "5101685"], ["บจก.นพดลพานิช โฮมเอ็กซ์เพิร์ท", "5101685"], ["เอสซีจี โฮม แสงอุปกรณ์ (เมืองสุโขทัย)", "5100163"], ["เอสซีจี โฮม บุญถาวร เมืองขอนแก่น", "5100967"]]);
const mapCh = (n) => { n = String(n ?? "").trim(); if (!n) return null; if (OV.has(n)) return OV.get(n); const z = al.get(normA(n)); return z && z.size === 1 ? [...z][0] : null; };

console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
/* ---- win_contract_all : ลูกค้า + H5 -> H3 ---- */
let hw; const h5h3 = new Map(); const cust = new Map();
for await (const row of streamXlsxRows(SP + "win_contract_all.xlsx")) {
  if (!hw) { hw = row.map((x) => String(x ?? "").trim()); continue; }
  const g = (n) => row[hw.indexOf(n)];
  const h3 = String(g("H3") ?? "").trim().toUpperCase(), h5 = String(g("H5") ?? "").trim().toUpperCase();
  if (h5) { const m = h5h3.get(h5) ?? new Map(); m.set(h3, (m.get(h3) ?? 0) + 1); h5h3.set(h5, m); }
  const rd = str(g("project_number"));
  if (!rd || cust.has(rd)) continue;
  const company = str(g("company_name")), person = [str(g("customer_first_name")), str(g("customer_last_name"))].filter(Boolean).join(" ") || null;
  const tax = str(g("company_tax_no"));
  cust.set(rd, { company, person, tax: tax && /^\d[\d-]{9,}$/.test(tax) ? tax : null });
}
console.log(`  win_contract_all: ลูกค้า ${cust.size} โครงการ`);
/** กลุ่มงานของฟอร์มคืนเงิน : roof / metal / reno / smart */
const jobGroupOf = (h5, solution) => {
  const u = String(h5 ?? "").trim().toUpperCase();
  if (["ROOF REPAIR", "REROOF", "ROOF REPAINT", "ROOF RENEW", "TOP UP ROOF"].includes(u)) return "reno";
  const m = u ? h5h3.get(u) : null; const h3 = m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
  if (["AIR SOLUTION", "SOLAR ROOF", "HOME AUTOMATION", "CEILING & WALL PERFORMANCE"].includes(h3)) return "smart";
  if (h3 === "HOME RENOVATION SYSTEM") return "reno";
  if (h3 === "METAL ROOF") return "metal";
  if (h3 === "ROOF SYSTEM" || u === "HOUSE DESIGN") return "roof";
  const s = String(solution ?? "").toUpperCase();
  if (/METAL/.test(s)) return "metal";
  if (/SOLAR|AIR|AAF|AAQ|AUTOMATION/.test(s)) return "smart";
  return null;
};

/* ---- rudy_project_all : 1 แถว = 1 order ---- */
let hp; const rows = new Map(); let scanned = 0;
for await (const row of streamXlsxRows(SP + "rudy_project_all.xlsx")) {
  if (!hp) {
    hp = row.map((x) => String(x ?? "").trim());
    const need = ["project_number", "order_number", "rudy_document_status", "receipt_number_1", "actual_installment_1_amount", "receipt_1_date", "channel_detail", "project_created_date"];
    const miss = need.filter((k) => !hp.includes(k));
    if (miss.length) die(`rudy_project_all: ไม่พบคอลัมน์ ${miss.join(", ")} — โครงสร้างเปลี่ยน ยกเลิก`);
    continue;
  }
  scanned++;
  const g = (n) => row[hp.indexOf(n)];
  const so = str(g("order_number")), rd = str(g("project_number"));
  if (!so || !rd) continue;
  const created = xday(g("order_created_date")) ?? xday(g("project_created_date"));
  if (!created || created < SINCE) continue;
  const receipts = [];
  for (let i = 1; i <= 10; i++) {
    const no = str(g(`receipt_number_${i}`));
    if (!no || !/^CSD-/i.test(no)) continue;
    receipts.push({ no: no.toUpperCase(), inst: i, amount: num(g(`actual_installment_${i}_amount`)), date: xday(g(`receipt_${i}_date`)), method: [str(g(`payment_type_${i}`)), str(g(`payment_method_${i}`))].filter(Boolean).join(" · ") || null });
  }
  const doc = str(g("rudy_document_status"));
  if (!receipts.length && doc !== "so") continue;
  const c = cust.get(rd) ?? {};
  const category = str(g("customer_category"));
  const juristic = category ? /นิติ/.test(category) : !!c.company;
  rows.set(so, {
    so_no: so, project_no: rd, project_name: str(g("project_name")),
    place: [str(g("district")), str(g("province"))].filter(Boolean).join(" ") || null,
    solution: str(g("solution_name")), h5: str(g("H5")), job_group: jobGroupOf(g("H5"), g("solution_name")),
    dealer_code: mapCh(g("channel_detail")) ?? mapCh(g("source_work_detail")),
    cust_category: category, cust_name: (juristic ? c.company : c.person) ?? c.company ?? c.person ?? null, tax_id: juristic ? c.tax ?? null : null,
    doc_status: doc, sale_type: str(g("sale_type")), plan_amount: num(g("plan_amount_incl_vat")), plan_installment: num(g("plan_installment")),
    receipts, paid_total: Math.round(receipts.reduce((a, r) => a + r.amount, 0) * 100) / 100, order_date: created,
  });
}
const list = [...rows.values()];
const rc = list.reduce((a, r) => a + r.receipts.length, 0);
const noStore = list.filter((r) => !r.dealer_code).length;
console.log(`  rudy_project_all: อ่าน ${scanned} แถว · เก็บ ${list.length} order (มีใบเสร็จ ${list.filter((r) => r.receipts.length).length} · ใบเสร็จรวม ${rc}) · ไม่รู้ร้าน ${noStore} · ไม่รู้กลุ่ม ${list.filter((r) => !r.job_group).length} · มีชื่อลูกค้า ${list.filter((r) => r.cust_name).length}`);

/* ---- เขียนลงฐานข้อมูล : upsert ก่อน แล้วลบที่หายไป (กันลดผิดปกติ > 30%) ---- */
const { count: before } = await sb.from("refund_lookup").select("so_no", { count: "exact", head: true });
if ((before ?? 0) > 100 && list.length < (before ?? 0) * (1 - MAX_DROP)) { console.error(`guard: จำนวน order ลดจาก ${before} เหลือ ${list.length} (เกิน ${MAX_DROP * 100}%) — ไม่เขียน`); process.exit(2); }
if (!APPLY) { console.log(`\n(DRY RUN) ในตารางตอนนี้ ${before ?? 0} order · เพิ่ม --apply เพื่อเขียน`); process.exit(0); }
const now = new Date().toISOString();
for (let i = 0; i < list.length; i += 500) {
  const { error } = await sb.from("refund_lookup").upsert(list.slice(i, i + 500).map((r) => ({ ...r, synced_at: now })), { onConflict: "so_no" });
  if (error) die("upsert refund_lookup: " + error.message);
}
const rcpt = list.flatMap((r) => r.receipts.map((x) => ({ receipt_no: x.no, so_no: r.so_no })));
const seen = new Set(); const rcptU = rcpt.filter((x) => (seen.has(x.receipt_no) ? false : seen.add(x.receipt_no)));
for (let i = 0; i < rcptU.length; i += 1000) {
  const { error } = await sb.from("refund_lookup_receipts").upsert(rcptU.slice(i, i + 1000), { onConflict: "receipt_no" });
  if (error) die("upsert receipts: " + error.message);
}
// ลบ order / ใบเสร็จที่ไม่อยู่ในไฟล์แล้ว (keyset อ่านทีละ 1000)
const keep = new Set(list.map((r) => r.so_no)); const drop = [];
for (let last = ""; ;) {
  const { data, error } = await sb.from("refund_lookup").select("so_no").gt("so_no", last).order("so_no").limit(1000);
  if (error) die("อ่าน refund_lookup: " + error.message);
  if (!data.length) break;
  for (const r of data) if (!keep.has(r.so_no)) drop.push(r.so_no);
  last = data[data.length - 1].so_no;
}
for (let i = 0; i < drop.length; i += 200) await sb.from("refund_lookup").delete().in("so_no", drop.slice(i, i + 200));
const keepR = new Set(rcptU.map((x) => x.receipt_no)); const dropR = [];
for (let last = ""; ;) {
  const { data, error } = await sb.from("refund_lookup_receipts").select("receipt_no").gt("receipt_no", last).order("receipt_no").limit(1000);
  if (error) die("อ่าน receipts: " + error.message);
  if (!data.length) break;
  for (const r of data) if (!keepR.has(r.receipt_no)) dropR.push(r.receipt_no);
  last = data[data.length - 1].receipt_no;
}
for (let i = 0; i < dropR.length; i += 200) await sb.from("refund_lookup_receipts").delete().in("receipt_no", dropR.slice(i, i + 200));
console.log(`เขียนแล้ว ${list.length} order · ใบเสร็จ ${rcptU.length} · ลบ order ${drop.length} · ลบใบเสร็จ ${dropR.length}`);
