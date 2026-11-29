/* Sync ติดตาม Lead Online จาก CRM -> lead_tracking_lines
   -------------------------------------------------------------
   ต้นทาง (SharePoint PRD_CSD ที่ sync ลงเครื่อง, เขียนทับวันละครั้ง ~09:03):
     crm_trn_lead.xlsx (Lead) + crm_trn_lead_category.xlsx (กลุ่มสินค้า/Solution) + crm_trn_account.xlsx (ชื่อ/เบอร์ลูกค้า)
     + crm_trn_opportunity.xlsx (Opp ที่เปิดจาก Lead: opportunity.lead_id = lead.id)
   - ขอบเขต (ตาม Power BI "Lead Performance (Online)" ทุกตัวกรอง = All): crm_created_date >= 2025-01-01 · business_unit ≠ HomeSmile
   - สถานะ: Canceled -> Cancelled, Nurturing -> Follow-up, Verified Lead -> New
   - ร้าน: group_owner -> dealers (ชื่อ + Master_Dealer + OVERRIDE ชุดเดียวกับ sync-design-intake) ; เก็บเฉพาะร้าน HE / SCG Home
     ที่เหลือ (Roof Direct, Solar, SCG XP ...) dealer_code = null = "ขายตรง/ทีมอื่น" (admin เห็น)
   - พนักงาน: lead_owner (ถ้าว่างใช้ผู้อัปเดตล่าสุด) -> sale_reps.email (เต็ม หรือ ส่วนหน้า @ ที่ไม่ชนกัน)
   - Win Contract ไม่เก็บที่นี่ — API รวมยอดจาก rudy_ids (ทุก Opp ของ Lead) -> service_sales_lines.project_number (รวม VAT)
     ตรวจกับ Power BI แล้ว 55/55 Lead ตรงทุกบาท (฿12,070,055)
   - sync ด้วย lead_id: เพิ่ม / แก้ / ลบ ; กันพังถ้าจำนวนแถวลดเกิน 30% (exit 2)
   DRY RUN: node --max-old-space-size=8192 scripts/sync-lead-tracking.mjs [--dir <โฟลเดอร์>]
   APPLY:   node --max-old-space-size=8192 scripts/sync-lead-tracking.mjs --apply [--force]
*/
import { readFileSync, statSync } from "node:fs";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const dIdx = process.argv.indexOf("--dir");
const DIR = (dIdx > -1 ? process.argv[dIdx + 1] : "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - PRD_CSD").replace(/[\\/]$/, "") + "/";
const SINCE = "2025-01-01";
const MAX_DROP = 0.3;
const STORE_MODELS = new Set(["Housing Expert", "SCG Home"]);

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const str = (v) => { const s = String(v ?? "").trim(); return s === "" ? null : s; };
const okDate = (d) => d instanceof Date && !Number.isNaN(d.getTime()) && d.getFullYear() > 1900;
const isoTs = (d) => (okDate(d) ? d.toISOString() : null);
/* SheetJS cellDates สร้าง Date แบบ local -> ใช้ getter แบบ local (ห้าม toISOString().slice) */
const localDate = (d) => (okDate(d) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);
const STATUS = { Canceled: "Cancelled", Cancelled: "Cancelled", Nurturing: "Follow-up", "Follow-up": "Follow-up", "Verified Lead": "New", New: "New", Qualified: "Qualified", Disqualified: "Disqualified" };
const phoneOf = (v) => { const s = String(v ?? "").replace(/[^0-9+]/g, ""); if (!s) return null; return /^\d{9}$/.test(s) && !s.startsWith("0") ? "0" + s : s; };

function readSheet(file, need) {
  const st = statSync(DIR + file);
  const wb = XLSX.read(readFileSync(DIR + file), { type: "buffer", cellDates: true });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
  const missing = need.filter((k) => !(k in (rows[0] ?? {})));
  if (missing.length) { console.error(`${file}: ไม่พบคอลัมน์ ${missing.join(", ")} — โครงสร้างเปลี่ยน ยกเลิก`); process.exit(1); }
  console.log(`  ${file}: ${rows.length} แถว (${(st.size / 1048576).toFixed(1)} MB, แก้ไข ${st.mtime.toLocaleString("sv-SE")})`);
  return rows;
}

/* ---- ร้าน (เหมือน sync-design-intake) ---- */
function norm(s) {
  return String(s ?? "").normalize("NFC")
    .replace(/บจก\.?|บริษัท|หจก\.?|ห้างหุ้นส่วนจำกัด|บ\.|จก\.?|จำกัด|\(มหาชน\)/g, " ")
    .replace(/เอสซีจี\s*โฮม|เอสซีจีโฮม|scg\s*home/gi, " ").replace(/วัตถุ/g, "วัสดุ").replace(/[\s.\-_()]/g, "").toLowerCase();
}
const { data: dealers, error: dErr } = await sb.from("dealers").select("code,name,model");
if (dErr) { console.error("โหลด dealers ไม่สำเร็จ:", dErr.message); process.exit(1); }
const dealerOf = new Map(dealers.map((d) => [d.code, d]));
const alias = new Map();
const addAlias = (name, code) => { const k = norm(name); if (!k || !dealerOf.has(code)) return; (alias.get(k) ?? alias.set(k, new Set()).get(k)).add(code); };
dealers.forEach((d) => addAlias(d.name, d.code));
function parseCsv(text) {
  const out = []; let cur = [], f = "", q = false; text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { cur.push(f); f = ""; }
    else if (c === "\n") { cur.push(f); out.push(cur); cur = []; f = ""; } else if (c !== "\r") f += c;
  }
  if (f.length || cur.length) { cur.push(f); out.push(cur); }
  return out;
}
{
  // ชื่อร้านทุกคอลัมน์ "Dealer Name*" ใน Master_Dealer.csv (ไฟล์ในเครื่อง — งานนี้รันจาก Task Scheduler เครื่องนี้)
  const md = parseCsv(readFileSync("commission-app/Master_Dealer.csv", "utf8"));
  const h = md[0].map((x) => String(x).trim());
  const iCode = h.indexOf("Dealer Code");
  const cols = h.map((x, i) => (/^Dealer Name/.test(x) ? i : -1)).filter((i) => i >= 0);
  for (const r of md.slice(1)) for (const c of cols) if (str(r[c])) addAlias(r[c], String(r[iCode] ?? "").trim());
}
const OVERRIDE = new Map([
  ["เอสซีจี โฮม ช.โลหะกิจ (กระบี่)", "5100971"], ["เอสซีจี โฮม บุญถาวร (เมืองจันทบุรี)", "5102653"], ["เอสซีจี โฮม สหมิตร (นครศรีธรรมราช)", "5100289"],
  ["เอสซีจี โฮม เมืองอำนาจเจริญ", "5102354"], ["เอสซีจี โฮม บุญถาวร ฉะเชิงเทรา", "5102714"], ["บจก.นพดลพานิช โฮมเอ็กซ์เปิร์ท", "5101685"],
  ["บริษัท นพดลพานิช จำกัด สาขา 00001", "5101685"], ["เอสซีจี โฮม สหะชัยรีเทล (บ้านนา)", "5100974"], ["เอสซีจี โฮม แสงอุปกรณ์ (เมืองสุโขทัย)", "5100163"],
  ["เอสซีจี โฮม บุญถาวร เมืองขอนแก่น", "5100967"],
]);
const mapDealer = (n) => {
  if (!n) return null;
  const code = OVERRIDE.get(n) ?? (() => { const s = alias.get(norm(n)); return s && s.size === 1 ? [...s][0] : null; })();
  return code && STORE_MODELS.has(dealerOf.get(code)?.model) ? code : null;
};

/* ---- พนักงาน: อีเมล / ส่วนหน้า @ -> rep_code ---- */
const { data: reps } = await sb.from("sale_reps").select("rep_code,email");
const repByKey = new Map(), dupKey = new Set();
for (const r of reps ?? []) {
  const e = String(r.email ?? "").trim().toLowerCase();
  if (!e) continue;
  for (const k of [e, e.split("@")[0]]) { if (repByKey.has(k) && repByKey.get(k) !== r.rep_code) dupKey.add(k); else repByKey.set(k, r.rep_code); }
}
const mapRep = (v) => {
  const c = String(v ?? "").trim().toLowerCase().replace(/^old\d*_/, "");
  if (!c || c === "admin") return null;
  for (const k of [c, c.split("@")[0]]) if (repByKey.has(k) && !dupKey.has(k)) return repByKey.get(k);
  return null;
};

/* ---- อ่านไฟล์ ---- */
console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
console.log(`โฟลเดอร์: ${DIR}`);
const leads = readSheet("crm_trn_lead.xlsx", ["id", "account_id", "business_unit", "topic", "status", "reason", "lead_owner", "group_owner", "crm_created_date", "crm_updated_name", "crm_updated_date"]);
const scoped = leads.filter((r) => str(r.id) && localDate(r.crm_created_date) >= SINCE && r.business_unit !== "HomeSmile");
const needAcc = new Set(scoped.map((r) => str(r.account_id)).filter(Boolean));
const needLead = new Set(scoped.map((r) => str(r.id)));
const cats = readSheet("crm_trn_lead_category.xlsx", ["lead_id", "category", "solution"]);
const catOf = new Map();
cats.forEach((c) => { const id = str(c.lead_id); if (id && needLead.has(id) && !catOf.has(id)) catOf.set(id, c); });
const accRows = readSheet("crm_trn_account.xlsx", ["id", "record_type", "company_name", "first_name", "last_name", "primary_phone", "secondary_phone", "line_id", "city", "district"]);
const accOf = new Map();
accRows.forEach((a) => { const id = str(a.id); if (id && needAcc.has(id)) accOf.set(id, a); });
const opps = readSheet("crm_trn_opportunity.xlsx", ["id", "lead_id", "stage", "rudy_id", "crm_created_date"]);
const oppsOf = new Map();
opps.forEach((o) => { const lid = str(o.lead_id); if (lid && needLead.has(lid)) (oppsOf.get(lid) ?? oppsOf.set(lid, []).get(lid)).push(o); });

const rows = [];
const seen = new Set();
const unknownStatus = new Map();
let repHit = 0, accHit = 0, dealerHit = 0;
for (const r of scoped) {
  const id = str(r.id);
  if (seen.has(id)) continue;
  seen.add(id);
  const created = localDate(r.crm_created_date);
  const status = STATUS[str(r.status)] ?? str(r.status) ?? "New";
  if (!STATUS[str(r.status)]) unknownStatus.set(str(r.status), (unknownStatus.get(str(r.status)) ?? 0) + 1);
  const owner = str(r.lead_owner), updater = str(r.crm_updated_name);
  const rep_code = mapRep(owner) ?? (owner ? null : /@/.test(updater ?? "") ? mapRep(updater) : null);
  if (rep_code) repHit++;
  const dealer_code = mapDealer(str(r.group_owner));
  if (dealer_code) dealerHit++;
  const a = accOf.get(str(r.account_id));
  if (a) accHit++;
  const person = [str(a?.first_name), str(a?.last_name)].filter(Boolean).join(" ");
  const customer_name = a ? (a.record_type !== "Individual" && str(a.company_name) ? str(a.company_name) : person || str(a.company_name)) : null;
  const c = catOf.get(id);
  const os = (oppsOf.get(id) ?? []).sort((x, y) => String(x.id).localeCompare(String(y.id)));
  const won = os.find((o) => /won/i.test(String(o.stage ?? "")));
  const rudy = [...new Set(os.map((o) => str(o.rudy_id)).filter((x) => x && /^RD/i.test(x)))];
  rows.push({
    lead_id: id,
    created_at_crm: isoTs(r.crm_created_date),
    created_date: created,
    period: created.slice(0, 7),
    updated_at_crm: isoTs(r.crm_updated_date),
    updated_date: localDate(r.crm_updated_date),
    status,
    status_raw: str(r.status),
    reason: str(r.reason),
    topic: str(r.topic),
    lead_type: str(r.type),
    origin: str(r.origin),
    sub_origin: str(r.sub_origin),
    campaign: str(r.campaign),
    business_unit: str(r.business_unit),
    group_owner: str(r.group_owner),
    dealer_code,
    lead_owner: owner,
    updater,
    rep_code,
    category: str(c?.category),
    solution: str(c?.solution),
    account_id: str(r.account_id),
    customer_name,
    phone: phoneOf(a?.primary_phone),
    phone2: phoneOf(a?.secondary_phone),
    line_id: str(a?.line_id),
    province: str(a?.city) ?? str(r.construction_city),
    district: str(a?.district),
    opp_id: os[0] ? str(os[0].id) : null,
    opp_stage: won ? str(won.stage) : os[0] ? str(os[0].stage) ?? "Open" : null,
    opp_count: os.length,
    rudy_ids: rudy.length ? rudy : null,
  });
}

/* ---- รายงาน ---- */
const cnt = (arr, f) => { const m = {}; arr.forEach((x) => { const k = f(x) ?? "(ว่าง)"; m[k] = (m[k] ?? 0) + 1; }); return m; };
console.log(`ในขอบเขต: ${rows.length} Lead (แถวดิบ ${leads.length})`);
console.log(`สถานะ: ${JSON.stringify(cnt(rows, (x) => x.status))}${unknownStatus.size ? ` | สถานะที่ไม่รู้จัก ${JSON.stringify(Object.fromEntries(unknownStatus))}` : ""}`);
console.log(`ร้าน HE/SCG Home: ${dealerHit} | ขายตรง/อื่นๆ: ${rows.length - dealerHit} | พนักงาน map ได้ ${repHit} | ข้อมูลลูกค้า ${accHit}/${rows.length}`);
console.log(`เปิด Opp: ${rows.filter((x) => x.opp_count).length} | มีเลข Rudy: ${rows.filter((x) => x.rudy_ids).length}`);

/* ---- เทียบฐานข้อมูล ---- */
const FIELDS = Object.keys(rows[0] ?? {}).filter((k) => k !== "lead_id");
const db = [];
for (let last = ""; ; ) {
  const { data, error } = await sb.from("lead_tracking_lines").select(["lead_id", ...FIELDS].join(",")).gt("lead_id", last).order("lead_id").limit(1000);
  if (error) { console.error("อ่านฐานข้อมูลไม่สำเร็จ:", error.message); process.exit(1); }
  db.push(...data);
  if (data.length < 1000) break;
  last = data[data.length - 1].lead_id;
}
const dbMap = new Map(db.map((x) => [x.lead_id, x]));
const TS = new Set(["created_at_crm", "updated_at_crm"]);
const nv = (k, v) => (v == null || v === "" ? null : TS.has(k) ? new Date(v).getTime() : Array.isArray(v) ? v.join(",") : v);
const toInsert = [], toUpdate = [];
for (const r of rows) {
  const cur = dbMap.get(r.lead_id);
  if (!cur) toInsert.push(r);
  else if (FIELDS.some((k) => nv(k, cur[k]) !== nv(k, r[k]))) toUpdate.push(r);
}
const keys = new Set(rows.map((r) => r.lead_id));
const toDelete = db.filter((x) => !keys.has(x.lead_id)).map((x) => x.lead_id);
console.log(`\nฐานข้อมูล: ${db.length} แถว → เพิ่ม ${toInsert.length} | แก้ ${toUpdate.length} | ลบ ${toDelete.length}`);
if (db.length && rows.length < db.length * (1 - MAX_DROP) && !FORCE) {
  console.error(`หยุด: จำนวนแถวลดลงเกิน ${MAX_DROP * 100}% (${db.length} → ${rows.length}) ใช้ --force ถ้าตั้งใจ`);
  process.exit(2);
}
if (!APPLY) { console.log("\n(DRY RUN) เพิ่ม --apply เพื่อ sync จริง"); process.exit(0); }
const ups = [...toInsert, ...toUpdate].map((r) => ({ ...r, synced_at: new Date().toISOString() }));
for (let i = 0; i < ups.length; i += 1000) {
  const { error } = await sb.from("lead_tracking_lines").upsert(ups.slice(i, i + 1000), { onConflict: "lead_id" });
  if (error) { console.error("upsert ไม่สำเร็จ:", error.message); process.exit(1); }
}
for (let i = 0; i < toDelete.length; i += 500) {
  const { error } = await sb.from("lead_tracking_lines").delete().in("lead_id", toDelete.slice(i, i + 500));
  if (error) { console.error("ลบไม่สำเร็จ:", error.message); process.exit(1); }
}
const { count } = await sb.from("lead_tracking_lines").select("lead_id", { count: "exact", head: true });
console.log(`DONE: เพิ่ม ${toInsert.length} | แก้ ${toUpdate.length} | ลบ ${toDelete.length} | ทั้งตาราง ${count} แถว`);
