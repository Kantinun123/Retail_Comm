/* Sync ยอดขายสินค้า (สรุปรายเดือน) -> product_sales_lines
   -------------------------------------------------------------
   แหล่ง (เลือกด้วย --source di|odoo ; ไม่ใส่ = ทั้งสอง):
   - di   : hpb_salesout_details.csv  (คั่นด้วย ; , ภาษาไทย windows-874) — Housing Expert
            วันที่ ReformatSalesDate (YYYYMMDD), ยอด Netamount, จำนวน Qty, กลุ่ม MISL5_Name, พนักงาน SaleName (สำรอง SaleCode)
            แถวที่คอลัมน์ไม่ครบ (ต้นทางส่งออกขาด): ใช้เฉพาะช่องที่ยังอยู่ตำแหน่งเดิม ช่องที่ไม่แน่ใจ -> "ไม่ระบุ"
   - odoo : odoo_hpb_vendor_sales_detail.xlsx (อ่านแบบ stream) — SCG Home
            วันที่ date, ยอด sales, จำนวน qty, กลุ่ม MCH2, พนักงาน sale_pc_name
   - ระดับ: เดือน × ร้าน × กลุ่มสินค้า × พนักงาน (× ช่องทาง DI Retail/Project) ; ตั้งแต่ 2025-01 ; ไม่เก็บลูกค้า/เลขบิล
   - group6 = 6 กลุ่มตาม Power BI (DI COMPANY_NAME / Odoo MCH2+MCH3) ; channel = DI Channel (Odoo = Retail)
     เทียบเป้า (TG) ใช้เฉพาะ channel = Retail และ group6 ไม่ว่าง (ขอบเขตเดียวกับรายงาน Power BI) ; หน้ายอดขายยังแสดงทุกช่องทาง
   - sync ด้วย row_key (เพิ่ม/แก้/ลบ ต่อแหล่ง) ; กันพัง: ยอดรวมของแหล่งลดลงเกิน 30% -> หยุด (--force)
   ไฟล์ดีฟอลต์อยู่ในโฟลเดอร์ OneDrive ที่ sync จาก SharePoint RFS ; เปลี่ยนด้วย --di <path> / --odoo <path>

   DRY RUN: node scripts/sync-product-sales.mjs [--source di|odoo]
   APPLY:   node scripts/sync-product-sales.mjs --apply [--source di|odoo] [--force]
*/
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { streamXlsxRows, excelDate } from "./lib/xlsx-stream.mjs";

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const ONLY = arg("--source");
const BASE = "D:/OneDrive - The Siam Cement Public Company Limited/";
const DI_FILE = arg("--di") ?? BASE + "RSS  System - rawdata_di/hpb_salesout_details.csv";
const ODOO_FILE = arg("--odoo") ?? BASE + "RSS  System - rawdata_odoo/odoo_hpb_vendor_sales_detail.xlsx";
const SINCE = "2025-01";
const MAX_DROP = 0.3;
const NA = "ไม่ระบุ";

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: dealers, error: dErr } = await sb.from("dealers").select("code,name,model");
if (dErr) { console.error("โหลด dealers ไม่สำเร็จ:", dErr.message); process.exit(1); }
const dealerSet = new Map(dealers.map((d) => [d.code, d]));

/* จับคู่ชื่อพนักงานขายในไฟล์ -> sale_reps.rep_code (เฉพาะภายในร้านเดียวกัน)
   ลองตามลำดับ: ชื่อเต็ม, ชื่อต้น, ชื่อในวงเล็บ (ชื่อเล่น), ชื่อที่ตัดวงเล็บออก
   ตัดคำนำหน้า/เบอร์โทร/ช่องว่าง/จุด ; key ที่ชนกันหลายคนในร้านเดียว = ไม่ใช้ (กันจับผิดคน) */
const { data: reps, error: rErr } = await sb.from("sale_reps").select("rep_code,name,nickname,dealer_code");
if (rErr) { console.error("โหลด sale_reps ไม่สำเร็จ:", rErr.message); process.exit(1); }
const TITLE = /^(นาย|นางสาว|นาง|น\.ส\.|คุณ)\s*/;
/* ตัดของที่ไม่ใช่ชื่อ: คำนำหน้า, เบอร์โทร, รหัสร้านภาษาอังกฤษหน้าชื่อ (OSR / YHP / BCW-), "+online" ; เว้นวรรครอบวงเล็บ (ชื่อ(เล่น) ติดกัน) */
const repClean = (s) => String(s ?? "")
  .replace(TITLE, "")
  .replace(/^[A-Za-z]{2,4}[\s\-]*(?=[\u0E00-\u0E7F])/, "")
  .replace(TITLE, "")
  .replace(/\+?\s*online/gi, "")
  .replace(/\d[\d\-\s]{6,}\d/g, "")
  .replace(/\s*\(\s*/g, " (").replace(/\s*\)\s*/g, ") ")
  .trim();
/** วรรณยุกต์ที่พิมพ์เกินท้ายคำ (เช่น "อัศนัย่(ต้อม)่") — ใช้เป็นตัวเลือกสำรองตอนจับคู่ ไม่ตัดทิ้งเลยเพราะบางชื่อลงท้ายด้วยวรรณยุกต์จริง */
const dropTrailingMark = (k) => k.replace(/[\u0E48-\u0E4B]+$/, "");
const repKey = (s) => String(s ?? "").replace(/[\s.\-()0-9]+/g, "").toLowerCase();
const repIdx = new Map(); // dealer -> key -> rep_code | "DUP"
const putRep = (d, key, rep) => {
  if (!key || key.length < 2) return;
  const m = repIdx.get(d) ?? new Map(); repIdx.set(d, m);
  const cur = m.get(key); m.set(key, cur && cur !== rep ? "DUP" : rep);
};
for (const r of reps) {
  if (!r.dealer_code || !r.name || r.name === "N/A") continue;
  const n = repClean(r.name);
  putRep(r.dealer_code, repKey(n), r.rep_code);
  putRep(r.dealer_code, repKey(n.split(/\s+/)[0]), r.rep_code);
  if (r.nickname) putRep(r.dealer_code, repKey(r.nickname), r.rep_code);
}
const repSurname = new Map(reps.map((r) => [r.rep_code, repKey(repClean(r.name).split(/\s+/).slice(1).join(""))]));
const NOT_SURNAME = new Set(["พนักงานขาย", "ฝ่ายขาย", "โครงการ"]);
/** ชื่อในไฟล์มี "นามสกุล" ที่ไม่ใช่ของพนักงานคนนี้หรือไม่ (กันจับคู่ชื่อต้นซ้ำกันแต่คนละคน)
 *  ถือว่าตรงถ้าขึ้นต้น 2 ตัวอักษรเหมือนกัน (เผื่อสะกดต่างเล็กน้อย) */
function surnameConflict(rep, n) {
  const sur = repSurname.get(rep);
  if (!sur) return false;
  const all = n.replace(/\(.*?\)/g, " ").split(/\s+/).slice(1).map((t) => dropTrailingMark(repKey(t))).filter((t) => t.length >= 2 && !NOT_SURNAME.has(t));
  // มีคำไหนตรงนามสกุล = ไม่ขัด (รองรับชื่อเล่นแทรกกลาง เช่น "ขนิษฐา เปิ้ล เสนา")
  if (all.some((t) => t === sur || (t.length >= 3 && t.slice(0, 2) === sur.slice(0, 2)))) return false;
  // ขัดเมื่อมีคำที่ยาวพอจะเป็นนามสกุล (≥5 ตัวอักษร) แต่ไม่ตรง
  return all.some((t) => t.length >= 5);
}
/* คำตัดสินจากคน (rep_sales_aliases) — มาก่อนการจับคู่อัตโนมัติ */
const { data: aliasRows, error: aErr } = await sb.from("rep_sales_aliases").select("source,dealer_code,salesperson,rep_code,status");
if (aErr) { console.error("โหลด rep_sales_aliases ไม่สำเร็จ:", aErr.message); process.exit(1); }
const aliasKey = (src, d, s) => `${src}|${d}|${s}`;
const aliasDecision = new Map(); // -> rep_code | null (not_staff)
const aliasRejected = new Map(); // -> Set(rep_code)
for (const a of aliasRows ?? []) {
  const k = aliasKey(a.source, a.dealer_code, a.salesperson);
  if (a.status === "rejected") { const s = aliasRejected.get(k) ?? new Set(); s.add(a.rep_code); aliasRejected.set(k, s); }
  else aliasDecision.set(k, a.status === "confirmed" ? a.rep_code : null);
}
const aliasStat = { confirmed: 0, notStaff: 0, rejected: 0 };
function matchRep(dealer, name, source) {
  const k = aliasKey(source, dealer, name);
  if (aliasDecision.has(k)) { const v = aliasDecision.get(k); v ? aliasStat.confirmed++ : aliasStat.notStaff++; return v; }
  const v = matchAuto(dealer, name);
  if (v && aliasRejected.get(k)?.has(v)) { aliasStat.rejected++; return null; }
  return v;
}
function matchAuto(dealer, name) {
  const m = repIdx.get(dealer);
  if (!m || !name || name === NA) return null;
  const n = repClean(name), noParen = n.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  const look = (k) => { const v = m.get(k) ?? m.get(dropTrailingMark(k)); return v && v !== "DUP" ? v : null; };
  const full = look(repKey(n)) ?? look(repKey(noParen));
  if (full) return full;
  const cands = [repKey(n.split(/\s+/)[0]), ...[...n.matchAll(/\(([^)]+)\)/g)].map((x) => repKey(x[1])), repKey(noParen.split(/\s+/)[0])];
  for (const c of cands) {
    const v = look(c);
    if (v && !surnameConflict(v, n)) return v;
  }
  return null;
}

/* รหัสร้านใน Odoo ที่ไม่ตรงกับรหัสในแอป (ผู้ใช้ยืนยันจากชื่อสาขา 2026-11) */
const OVERRIDE = {
  odoo: {
    "5102738": "5102714", // ทีเค-ฉะเชิงเทรา
    "5102651": "5102652", // อุบลฯ-วารินชำราบ
    "8030": "5100657", // ลพบุรี
    "8190": "5101733", // ทรีเค โฮมเบส
    "8210": "3052659", // โคราช-หัวทะเล
    "5100983": "5100289", // นครศรีธรรมราช
    "5102649": "5102653", // บุญทวีวัสดุ
  },
};
// ที่เหลือ (ไม่มีในแอป / ไม่ได้ขายภายใต้ร้าน เช่น 8B10 สำนักงานกลาง, 8B20 Ecommerce, Promptplus) -> dealer_code = null (ไม่ระบุร้าน)

const clean = (v) => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return s && s !== "-" ? s : null; };

/* 6 กลุ่มตามรายงาน Power BI (Structure L1 = 1.MATERIAL) — ใช้เทียบเป้า (TG) ยอดขายสินค้า
   ไม่อยู่ใน 6 กลุ่ม (เช่น DI HOME IMPROVEMENT: แป/ตะปู/เคมีภัณฑ์, Odoo [01BM07]) = null -> ไม่นับในการเทียบเป้า (ตาม Power BI) */
const DI_GROUP6 = {
  "ROOF&FITTING": "ROOF",
  "ROOF C&W ACCESSORIES": "ROOF C&W ACCESSORIES",
  "CEILING&WALL": "CW",
  "CEMENT BOARD": "CW",
  LANDSCAPE: "LANDSCAPE",
  SFG: "SFG",
  WINDSOR: "WINDSOR",
};
function odooGroup6(mch2, mch3) {
  const c2 = String(mch2 ?? "").match(/^\[(\w+)\]/)?.[1] ?? "";
  const c3 = String(mch3 ?? "").match(/^\[(\w+)\]/)?.[1] ?? "";
  if (c2 === "01BM01") return c3 === "01BM0106" ? "ROOF C&W ACCESSORIES" : "ROOF"; // อุปกรณ์ติดตั้งหลังคา = Accessories
  if (c2 === "01BM03" || c2 === "01BM04" || c2 === "01BM05") return "CW";          // ยิปซั่ม / แผ่นบอร์ด / ไม้ตกแต่ง
  if (c2 === "01BM06") return "LANDSCAPE";
  if (c2 === "01BM02") return "SFG";                                                // ฉนวน
  if (c2.startsWith("08DW") || c2.startsWith("09PB")) return "WINDSOR";              // ประตูหน้าต่างไวนิล / รางน้ำ
  return null;
}
const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };

/** เพิ่มยอดเข้ากลุ่มสรุป */
function makeAgg(source) {
  const map = new Map();
  const stat = { lines: 0, before: 0, badDate: 0, unknownDealer: new Map(), shifted: 0, naGroup: 0, naSales: 0, amount: 0, ch: {}, g6: {} };
  const add = ({ date, dealer, group, sales, amount, qty, group6 = null, channel = "Retail" }) => {
    stat.lines++;
    const period = date.slice(0, 7);
    const mapped = OVERRIDE[source]?.[dealer] ?? dealer;
    const code = dealerSet.has(mapped) ? mapped : null;
    if (!code) stat.unknownDealer.set(dealer ?? "(ว่าง)", (stat.unknownDealer.get(dealer ?? "(ว่าง)") ?? 0) + 1);
    const g = group ?? NA, s = sales ?? NA;
    if (!group) stat.naGroup++;
    if (!sales) stat.naSales++;
    stat.amount += amount;
    // key เดิม + ต่อท้ายเฉพาะกรณีที่ต้องแยกแถว (คง row_key เดิมของแถว Retail ไว้)
    //   DI Channel Project -> "|PRJ" ; Odoo อุปกรณ์ติดตั้งหลังคา (MCH3 01BM0106) แยกจากหลังคาใน MCH2 เดียวกัน -> "|ACC"
    const suffix = (channel !== "Retail" ? "|PRJ" : "") + (source === "odoo" && group6 === "ROOF C&W ACCESSORIES" ? "|ACC" : "");
    const key = [source, period, code ?? `?${dealer ?? ""}`, g, s].join("|") + suffix;
    stat.ch[channel] = (stat.ch[channel] ?? 0) + amount;
    stat.g6[group6 ?? "(ไม่อยู่ใน 6 กลุ่ม)"] = (stat.g6[group6 ?? "(ไม่อยู่ใน 6 กลุ่ม)"] ?? 0) + amount;
    let a = map.get(key);
    if (!a) {
      a = { row_key: key, source, period, dealer_code: code, source_dealer: dealer, product_group: g, group6, channel, salesperson: s, rep_code: code ? matchRep(code, s, source) : null, amount: 0, qty: 0, line_count: 0, last_sale_date: null };
      map.set(key, a);
    }
    a.amount += amount; a.qty += qty; a.line_count++;
    if (!a.last_sale_date || date > a.last_sale_date) a.last_sale_date = date;
  };
  return { map, stat, add };
}

/* ---------------- DI ---------------- */
async function readDi() {
  const agg = makeAgg("di");
  const split = (line) => { const r = []; let f = "", q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"') { if (line[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ";") { r.push(f); f = ""; } else f += c; } r.push(f); return r; };
  const TS = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  let head = null, I = null;
  const onLine = (line) => {
    if (!line) return;
    if (!head) {
      head = split(line.replace(/^\uFEFF/, "")).map((h) => h.trim());
      I = Object.fromEntries(head.map((h, i) => [h, i]));
      for (const k of ["DealerCode", "ReformatSalesDate", "Netamount", "Qty", "MISL5_Name", "SaleName", "SaleCode", "COMPANY_NAME", "Channel"]) if (!(k in I)) throw new Error(`DI: ไม่พบคอลัมน์ ${k}`);
      return;
    }
    const r = split(line);
    // แถวไม่ครบ: ถ้าช่องท้ายเป็น timestamp แปลว่า 2 ช่องท้าย = created/modified -> ช่องที่เชื่อได้ = ก่อนหน้านั้น
    let valid = r.length;
    if (r.length !== head.length) {
      agg.stat.shifted++;
      if (TS.test((r[r.length - 1] ?? "").trim())) valid = r.length - 2;
    }
    const at = (k) => (I[k] < valid ? r[I[k]] : null);
    const d = String(at("ReformatSalesDate") ?? "").trim();
    if (!/^\d{8}$/.test(d)) { agg.stat.badDate++; return; }
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    if (date.slice(0, 7) < SINCE) { agg.stat.before++; return; }
    agg.add({
      date,
      dealer: clean(at("DealerCode")),
      group: clean(at("MISL5_Name")),
      sales: clean(at("SaleName")) ?? clean(at("SaleCode")),
      amount: num(at("Netamount")),
      qty: num(at("Qty")),
      group6: DI_GROUP6[clean(at("COMPANY_NAME"))] ?? null,
      channel: clean(at("Channel")) === "Project" ? "Project" : "Retail",
    });
  };
  const dec = new TextDecoder("windows-874");
  let buf = "";
  await new Promise((res, rej) => {
    const st = createReadStream(DI_FILE);
    st.on("data", (c) => {
      buf += dec.decode(c, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { try { onLine(buf.slice(0, i).replace(/\r$/, "")); } catch (e) { st.destroy(); rej(e); return; } buf = buf.slice(i + 1); }
    });
    st.on("end", () => { buf += dec.decode(); if (buf) onLine(buf.replace(/\r$/, "")); res(); });
    st.on("error", rej);
  });
  return agg;
}

/* ---------------- Odoo ---------------- */
async function readOdoo() {
  const agg = makeAgg("odoo");
  let I = null;
  for await (const r of streamXlsxRows(ODOO_FILE)) {
    if (!I) {
      I = Object.fromEntries(r.map((h, i) => [String(h ?? "").trim(), i]));
      for (const k of ["date", "dealer_code", "MCH2", "sales", "qty", "sale_pc_name"]) if (!(k in I)) throw new Error(`Odoo: ไม่พบคอลัมน์ ${k}`);
      continue;
    }
    const date = excelDate(r[I.date]);
    if (!date) { agg.stat.badDate++; continue; }
    if (date.slice(0, 7) < SINCE) { agg.stat.before++; continue; }
    agg.add({
      date,
      dealer: clean(r[I.dealer_code]),
      group: clean(r[I.MCH2]),
      sales: clean(r[I.sale_pc_name]),
      amount: num(r[I.sales]),
      qty: num(r[I.qty]),
      group6: odooGroup6(r[I.MCH2], I.MCH3 != null ? r[I.MCH3] : null),
      channel: "Retail",
    });
  }
  return agg;
}

/* ---------------- sync ต่อแหล่ง ---------------- */
const f0 = (n) => Math.round(n).toLocaleString("en-US");
async function syncSource(source, file, reader) {
  const st = statSync(file);
  const t0 = Date.now();
  const agg = await reader();
  const rows = [...agg.map.values()].map((a) => ({ ...a, amount: Math.round(a.amount * 100) / 100, qty: Math.round(a.qty * 1000) / 1000 }));
  const s = agg.stat;
  console.log(`\n===== ${source.toUpperCase()} | ${file.split("/").pop()} (${(st.size / 1048576).toFixed(0)} MB, แก้ไข ${st.mtime.toISOString().slice(0, 16)}) | อ่าน ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  console.log(`รายการที่ใช้ ${s.lines.toLocaleString()} | ก่อน ${SINCE} ${s.before.toLocaleString()} | วันที่อ่านไม่ได้ ${s.badDate} | แถวคอลัมน์ไม่ครบ ${s.shifted.toLocaleString()}`);
  console.log(`ยอดรวม ฿${f0(s.amount)} | กลุ่มไม่ระบุ ${s.naGroup.toLocaleString()} | พนักงานไม่ระบุ ${s.naSales.toLocaleString()} รายการ`);
  console.log(`ช่องทาง: ${Object.entries(s.ch).map(([k, v]) => `${k} ฿${f0(v)}`).join(" | ")}`);
  console.log(`6 กลุ่ม: ${Object.entries(s.g6).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / 1e6).toFixed(1)}M`).join(" | ")}`);
  console.log(`ร้านที่ไม่อยู่ในระบบ: ${s.unknownDealer.size ? [...s.unknownDealer.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(" ") : "ไม่มี"}`);
  const per = {};
  rows.forEach((r) => (per[r.period] = (per[r.period] ?? 0) + r.amount));
  console.log("ยอดต่อเดือน (ล้าน): " + Object.keys(per).sort().map((p) => `${p.slice(2)}:${(per[p] / 1e6).toFixed(1)}`).join(" "));
  const groups = new Set(rows.map((r) => r.product_group)), people = new Set(rows.map((r) => `${r.dealer_code}|${r.salesperson}`));
  console.log(`แถวสรุป ${rows.length.toLocaleString()} | กลุ่มสินค้า ${groups.size} | พนักงาน (ร้าน×ชื่อ) ${people.size}`);
  const repAmt = rows.filter((r) => r.rep_code).reduce((a, r) => a + r.amount, 0);
  const repSet = new Set(rows.map((r) => r.rep_code).filter(Boolean));
  console.log(`จับคู่พนักงานในระบบ: ${repSet.size} คน | ยอดที่จับคู่ได้ ฿${f0(repAmt)} (${((repAmt / (s.amount || 1)) * 100).toFixed(1)}%)`);
  console.log(`คำตัดสินจากคน (แถวสรุป): ยืนยัน ${aliasStat.confirmed} | ไม่ใช่พนักงาน ${aliasStat.notStaff} | ปฏิเสธคู่อัตโนมัติ ${aliasStat.rejected}`);
  aliasStat.confirmed = aliasStat.notStaff = aliasStat.rejected = 0;

  // DB
  // อ่านแบบ keyset (id > ล่าสุด) ไม่ใช่ offset — offset ลึก ๆ บนตาราง 200k แถวเคย statement timeout
  const db = [];
  for (let lastId = 0; ; ) {
    const { data, error } = await sb.from("product_sales_lines").select("id,row_key,amount,qty,line_count,last_sale_date,dealer_code,rep_code,group6,channel").eq("source", source).gt("id", lastId).order("id").limit(1000);
    if (error) throw new Error("อ่านฐานข้อมูลไม่สำเร็จ: " + error.message);
    db.push(...data);
    if (data.length < 1000) break;
    lastId = data[data.length - 1].id;
  }
  const dbMap = new Map(db.map((x) => [x.row_key, x]));
  const toUp = rows.filter((r) => {
    const c = dbMap.get(r.row_key);
    return !c || Number(c.amount) !== r.amount || Number(c.qty) !== r.qty || c.line_count !== r.line_count || c.last_sale_date !== r.last_sale_date || c.dealer_code !== r.dealer_code || (c.rep_code ?? null) !== r.rep_code || (c.group6 ?? null) !== r.group6 || (c.channel ?? null) !== r.channel;
  });
  // การผูกพนักงานที่เปลี่ยน (เทียบกับฐานข้อมูล) — ให้ตรวจก่อน apply
  const repChg = new Map();
  for (const r of rows) {
    const c = dbMap.get(r.row_key);
    if (!c || (c.rep_code ?? null) === r.rep_code) continue;
    const k = `${r.dealer_code}|${r.salesperson}|${c.rep_code ?? "-"}→${r.rep_code ?? "-"}`;
    repChg.set(k, (repChg.get(k) ?? 0) + r.amount);
  }
  if (repChg.size) {
    const repName = new Map(reps.map((x) => [x.rep_code, x.name]));
    console.log(`การผูกพนักงานที่เปลี่ยน ${repChg.size} รายการ (ร้าน | ชื่อในไฟล์ | เดิม → ใหม่ | ยอด):`);
    for (const [k, v] of [...repChg].sort((a, b) => b[1] - a[1]).slice(0, 60)) {
      const [d, sp, ch] = k.split("|"); const [o, nw] = ch.split("→");
      console.log(`  ${d} | ${sp} | ${o === "-" ? "-" : `${o} ${repName.get(o) ?? ""}`} → ${nw === "-" ? "-" : `${nw} ${repName.get(nw) ?? ""}`} | ฿${f0(v)}`);
    }
  }
  const keys = new Set(rows.map((r) => r.row_key));
  const toDel = db.filter((x) => !keys.has(x.row_key));
  const dbTotal = db.reduce((a, x) => a + Number(x.amount), 0);
  const newTotal = rows.reduce((a, x) => a + x.amount, 0);
  console.log(`ฐานข้อมูล: ${db.length.toLocaleString()} แถว ฿${f0(dbTotal)} → เพิ่ม/แก้ ${toUp.length.toLocaleString()} | ลบ ${toDel.length.toLocaleString()} | หลัง sync ฿${f0(newTotal)}`);
  if (dbTotal > 0 && newTotal < dbTotal * (1 - MAX_DROP) && !FORCE) {
    console.error(`หยุด ${source}: ยอดรวมลดลงเกิน ${MAX_DROP * 100}% — ไฟล์อาจไม่ครบ ใช้ --force ถ้าตั้งใจ`);
    return 2;
  }
  if (!APPLY) return 0;
  const now = new Date().toISOString();
  for (let i = 0; i < toUp.length; i += 1000) {
    const { error } = await sb.from("product_sales_lines").upsert(toUp.slice(i, i + 1000).map((r) => ({ ...r, synced_at: now })), { onConflict: "row_key" });
    if (error) throw new Error("upsert ไม่สำเร็จ: " + error.message);
    process.stdout.write(`\r  upsert ${Math.min(i + 1000, toUp.length)}/${toUp.length}`);
  }
  const ids = toDel.map((x) => x.id);
  for (let i = 0; i < ids.length; i += 500) {
    const { error } = await sb.from("product_sales_lines").delete().in("id", ids.slice(i, i + 500));
    if (error) throw new Error("ลบไม่สำเร็จ: " + error.message);
  }
  console.log(`\nDONE ${source}: เพิ่ม/แก้ ${toUp.length} | ลบ ${toDel.length}`);
  return 0;
}

console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
let code = 0;
try {
  if (!ONLY || ONLY === "di") code = Math.max(code, await syncSource("di", DI_FILE, readDi));
  if (!ONLY || ONLY === "odoo") code = Math.max(code, await syncSource("odoo", ODOO_FILE, readOdoo));
} catch (e) {
  console.error("ผิดพลาด:", e.message);
  process.exit(1);
}
if (!APPLY) console.log("\n(DRY RUN) เพิ่ม --apply เพื่อ sync จริง");
else {
  // ยอดสรุปสำหรับเทียบเป้า (kpi_actuals_monthly)
  const { data, error } = await sb.rpc("refresh_kpi_actuals", { p_kind: "product_sales" });
  console.log(error ? `refresh kpi ไม่สำเร็จ: ${error.message}` : `refresh kpi: ${JSON.stringify(data)}`);
}
process.exit(code);
