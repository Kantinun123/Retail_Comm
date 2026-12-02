/* Sync Timeline ลูกค้า -> customer_timeline_jobs
   -------------------------------------------------------------
   1 แถว = 1 งาน แยก 3 กลุ่ม Solution (ROOF SERVICE / SMART SOLUTION / Qchang) แต่ละกลุ่มมี Flow ของตัวเอง
   ตั้งต้น:
     - โครงการ Rudy (SharePoint PRD_CSD/rudy_project_all.xlsx ; 1 แถว = 1 order = 1 เวอร์ชันใบเสนอราคา) เปิดตั้งแต่ SINCE ร้าน HE / SCG Home
       กลุ่ม = H5 -> H3 (จาก win_contract_all) ตามกติกาเดียวกับ import-service-sales ; H5 "HOUSE DESIGN" = ROOF SERVICE (ผู้ใช้กำหนด) ; H5 ว่าง = ไม่นับ
       ร้าน = channel_detail -> dealers/Master_Dealer (ไม่เจอใช้ source_work_detail)
     - งาน BA (Google Sheet BA = env BA_GSHEET_CSV_URL) เปิดตั้งแต่ SINCE ร้าน HE / SCG Home = กลุ่ม Qchang (รวมแถว S / I ของ job_code เดียวกัน)
   ต่อเข้า:
     - App Script (Google Sheet ASSISTANT: ASE / Survey / File log ; env TIMELINE_APPSCRIPT_GSHEET_ID) — ขีดแนวอะเส, ไฟล์ห้องแบบ, สำรวจ, ปิดขาย
     - Rudy: win_contract_all + rudy_upload_file (รหัสโครงการ Rudy สำหรับลิงก์ + เอกสารแนบ)
     - DB: design_intake_lines (Opp), service_sales_lines (Win), line_tracking_jobs (กลุ่ม Line)
   พนักงาน: Rudy project_created_name / BA seller_name -> sale_reps.name (ตัดคำนำหน้า, ร้านเดียวกันก่อน) ; ผู้แจ้ง ASE -> sale_reps.email
   วันที่: ASE = เดือน/วัน, File log = วัน/เดือน, Survey ปน 2 แบบ (อ่านตามแถว ; กำกวมใช้ วัน/เดือน)
   sync ด้วย job_id: เพิ่ม / แก้ / ลบ ; กันพังถ้าจำนวนแถวลดเกิน 30% (exit 2)
   DRY RUN: node --max-old-space-size=8192 scripts/sync-customer-timeline.mjs
   APPLY:   node --max-old-space-size=8192 scripts/sync-customer-timeline.mjs --apply [--force] */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { streamXlsxRows } from "./lib/xlsx-stream.mjs";

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const SP = "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - PRD_CSD/";
const SINCE = "2026-01-01";
const MAX_DROP = 0.3;
const env = {}; for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const APPSCRIPT = env.TIMELINE_APPSCRIPT_GSHEET_ID || "1-BOEz6ua2UQ_I4Yo1bWF3gM-x4XA4Ki2Gy57mxJSb-w";
const GID = { survey: "0", ase: "513285442", filelog: "1588235807" };

function parseCsv(text) { const rows = []; let row = [], cell = "", q = false; text = text.replace(/^\uFEFF/, ""); for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += ch; } if (cell || row.length) { row.push(cell); rows.push(row); } return rows; }
const toObjs = (text) => { const r = parseCsv(text).filter((x) => x.some((c) => c.trim())); const h = (r[0] ?? []).map((x) => x.trim()); return r.slice(1).map((x) => Object.fromEntries(h.map((c, i) => [c, (x[i] ?? "").trim()]))); };
async function fetchCsv(url, label) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) { console.error(`อ่าน ${label} ไม่ได้ (HTTP ${res.status})`); process.exit(1); }
  const rows = toObjs(await res.text());
  console.log(`  ${label}: ${rows.length} แถว`);
  return rows;
}
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => (d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : null);
const md = (s) => { const m = String(s ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/); return m ? new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]) : null; };
const dm = (s) => { const m = String(s ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 9), +(m[5] ?? 0)) : null; };
/** แท็บ Survey: ตัวแรก > 12 = วัน/เดือน, ตัวที่สอง > 12 = เดือน/วัน, กำกวม = วัน/เดือน */
const surveyTs = (s) => { const m = String(s ?? "").match(/^(\d{1,2})\/(\d{1,2})\//); if (!m) return null; return +m[2] > 12 ? md(s) : dm(s); };
const xd = (v) => { const n = Number(v); if (!Number.isFinite(n) || n < 20000) return null; const d = new Date(Math.round((n - 25569) * 864e5)); return `${d.toISOString().slice(0, 10)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const day = (s) => (s ? `${String(s).slice(0, 10)}T09:00` : null);
const baht = (n) => `฿${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
const dd = (a, b) => (a && b ? Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5) : null);
const https = (u) => { const v = String(u ?? "").trim().split(/[\s,]+/)[0]; try { return new URL(v).protocol === "https:" ? v : null; } catch { return null; } };
const str = (v) => { const s = String(v ?? "").trim(); return s && s !== "null" ? s : null; };

/* ---- ร้าน ---- */
const normA = (s) => String(s ?? "").normalize("NFC").replace(/บจก\.?|บริษัท|หจก\.?|ห้างหุ้นส่วนจำกัด|บ\.|จก\.?|จำกัด|\(มหาชน\)/g, " ").replace(/เอสซีจี\s*โฮม|เอสซีจีโฮม|scg\s*home/gi, " ").replace(/วัตถุ/g, "วัสดุ").replace(/[\s.\-_()]/g, "").toLowerCase();
const { data: dl, error: dErr } = await sb.from("dealers").select("code,name,model");
if (dErr) { console.error("โหลด dealers ไม่สำเร็จ:", dErr.message); process.exit(1); }
const dealer = new Map(dl.map((d) => [d.code, d]));
const al = new Map(); const addA = (n, c) => { const k = normA(n); if (!k || !dealer.has(c)) return; (al.get(k) ?? al.set(k, new Set()).get(k)).add(c); };
dl.forEach((d) => addA(d.name, d.code));
{ const md0 = parseCsv(readFileSync("commission-app/Master_Dealer.csv", "utf8")); const h = md0[0].map((x) => x.trim()); const iC = h.indexOf("Dealer Code"); const nc = h.map((x, i) => (/name|ชื่อ/i.test(x) ? i : -1)).filter((i) => i >= 0); for (const r of md0.slice(1)) for (const c of nc) if (String(r[c] ?? "").trim()) addA(r[c], String(r[iC]).trim()); }
const OV = new Map([["บจก.แม็กซ์โฮม แอนด์ เดคคอร์", "5100967"], ["เอสซีจี โฮม แม็กซ์โฮมแอนด์เดคคอร์", "5100967"], ["เอสซีจี โฮม สหะชัยรีเทล (บ้านนา)", "5100974"], ["บริษัท นพดลพานิช จำกัด สาขา 00001", "5101685"], ["บจก.นพดลพานิช โฮมเอ็กซ์เปิร์ท", "5101685"], ["เอสซีจี โฮม แสงอุปกรณ์ (เมืองสุโขทัย)", "5100163"], ["เอสซีจี โฮม บุญถาวร เมืองขอนแก่น", "5100967"]]);
const mapCh = (n) => { n = String(n ?? "").trim(); if (!n) return null; if (OV.has(n)) return OV.get(n); const z = al.get(normA(n)); return z && z.size === 1 ? [...z][0] : null; };
const inApp = (c) => !!c && ["Housing Expert", "SCG Home"].includes(dealer.get(c)?.model);

/* ---- พนักงาน ---- */
const { data: reps } = await sb.from("sale_reps").select("rep_code,name,email,dealer_code");
const nk = (s) => String(s ?? "").replace(/^(นางสาว|น\.ส\.|นาย|นาง|คุณ)\s*/, "").replace(/\(.*?\)/g, "").replace(/\s+/g, "").toLowerCase();
const repByName = new Map(); // name -> [reps]
const repByEmail = new Map();
for (const r of reps ?? []) {
  const k = nk(r.name); if (k) (repByName.get(k) ?? repByName.set(k, []).get(k)).push(r);
  const e = String(r.email ?? "").trim().toLowerCase(); if (e) repByEmail.set(e, r.rep_code);
}
const repOf = (name, dealerCode) => { const list = repByName.get(nk(name)) ?? []; const same = list.filter((r) => r.dealer_code === dealerCode); return (same.length === 1 ? same[0] : list.length === 1 ? list[0] : null)?.rep_code ?? null; };

/* ---- กลุ่ม (H5 -> H3) + รหัสโครงการ Rudy จาก win_contract_all ---- */
console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
const rudyId = new Map();
let hw; const h5h3 = new Map();
for await (const row of streamXlsxRows(SP + "win_contract_all.xlsx")) {
  if (!hw) { hw = row.map((x) => String(x ?? "").trim()); continue; }
  const g = (n) => row[hw.indexOf(n)];
  const h3 = String(g("H3") ?? "").trim().toUpperCase(), h5 = String(g("H5") ?? "").trim().toUpperCase();
  if (h5) { const m = h5h3.get(h5) ?? new Map(); m.set(h3, (m.get(h3) ?? 0) + 1); h5h3.set(h5, m); }
  const rd = String(g("project_number") ?? ""), id = g("project_id");
  if (rd && id) rudyId.set(rd, String(id));
}
const groupOf = (h5) => {
  const u = String(h5 ?? "").trim().toUpperCase();
  if (!u) return null;
  if (["ROOF REPAIR", "REROOF", "ROOF REPAINT", "ROOF RENEW", "TOP UP ROOF"].includes(u)) return "qchang";
  // ผู้ใช้กำหนด (30 พ.ย. 69): HOUSE DESIGN (งานสำรวจ/ออกแบบบ้านใน Rudy) นับเป็น ROOF SERVICE
  if (u === "HOUSE DESIGN") return "roof";
  const m = h5h3.get(u); const h3 = m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
  if (["AIR SOLUTION", "SOLAR ROOF", "HOME AUTOMATION", "CEILING & WALL PERFORMANCE"].includes(h3)) return "smart";
  if (h3 === "HOME RENOVATION SYSTEM") return "qchang";
  if (["ROOF SYSTEM", "METAL ROOF"].includes(h3)) return "roof";
  return null;
};

/* ---- Rudy: รวมต่อโครงการ ---- */
let hp; const R = new Map();
for await (const row of streamXlsxRows(SP + "rudy_project_all.xlsx")) {
  if (!hp) {
    hp = row.map((x) => String(x ?? "").trim());
    const need = ["project_number", "project_created_date", "H5", "channel_detail", "quotation_created_date", "order_number", "rudy_document_status", "project_is_win"];
    const miss = need.filter((k) => !hp.includes(k));
    if (miss.length) { console.error(`rudy_project_all: ไม่พบคอลัมน์ ${miss.join(", ")} — โครงสร้างเปลี่ยน ยกเลิก`); process.exit(1); }
    continue;
  }
  const g = (n) => row[hp.indexOf(n)];
  const rd = str(g("project_number"));
  if (!rd) continue;
  let p = R.get(rd);
  if (p === undefined) {
    const created = xd(g("project_created_date"));
    if (!created || created < SINCE) { R.set(rd, null); continue; }
    p = { rd, created, h5: null, ch: null, sw: null, opp: null, win: str(g("project_is_win")), closeNote: str(g("project_close_note")), close: xd(g("project_close_date")), province: str(g("province")), district: str(g("district")), solution: str(g("solution_name")), visit: str(g("visit_status")), projectName: str(g("project_name")), createdBy: str(g("project_created_name")), appt: null, checkin: null, report: null, pay1: null, quotes: [] };
    R.set(rd, p);
  }
  if (p === null) continue;
  p.h5 ??= str(g("H5")); p.ch ??= str(g("channel_detail")); p.sw ??= str(g("source_work_detail")); p.opp ??= str(g("ref_opp"));
  p.appt ??= xd(g("survey_appointment_date")); p.checkin ??= xd(g("survey_checkin_date")); p.report ??= xd(g("survey_report_date")); p.pay1 ??= xd(g("actual_installment_1_date"));
  const q = xd(g("quotation_created_date"));
  if (q) p.quotes.push({ order: String(g("order_number") ?? ""), q, doc: str(g("rudy_document_status")), amount: Number(g("plan_amount_incl_vat") ?? 0) });
}
const rudy = [...R.values()].filter(Boolean).map((p) => ({ ...p, group: groupOf(p.h5), dealer: mapCh(p.ch) ?? mapCh(p.sw) })).filter((p) => p.group && inApp(p.dealer));
rudy.forEach((p) => p.quotes.sort((a, b) => (a.q === b.q ? a.order.localeCompare(b.order) : a.q < b.q ? -1 : 1)));
console.log(`  rudy_project_all: งานในขอบเขต ${rudy.length}`);

/* ---- Rudy: เอกสารแนบ + รหัสโครงการ ---- */
const rudyDocs = new Map();
{
  const want = new Set(rudy.map((p) => p.rd));
  let h = null;
  for await (const row of streamXlsxRows(SP + "rudy_upload_file.xlsx")) {
    if (!h) { h = row.map((x) => String(x ?? "").trim()); continue; }
    const g = (n) => row[h.indexOf(n)];
    const rd = String(g("project_number") ?? "");
    if (!want.has(rd)) continue;
    if (g("project_id")) rudyId.set(rd, String(g("project_id")));
    const type = str(g("document_type"));
    if (!type || type === "อื่นๆ" || String(g("active")) === "0") continue;
    (rudyDocs.get(rd) ?? rudyDocs.set(rd, []).get(rd)).push({ type, at: xd(g("rudy_upload_date")), src: "rudy" });
  }
  rudyDocs.forEach((v) => v.sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? -1 : 1)));
}
const DOC_STEP = (t) => (/ใบส่งมอบงาน/.test(t) ? "handover" : /รายงานการสำรวจ/.test(t) ? "report" : /ใบเสนอราคา|เอกสารประมาณการ/.test(t) ? "quote" : /หลักฐานการชำระเงิน/.test(t) ? "pay" : /ใบเปิดงาน|หนังสือหัก|ใบแจ้งหนี้/.test(t) ? "close" : /แบบก่อสร้าง|BOQ|แบบ3D/i.test(t) ? "open" : null);
function attachRudyDocs(rd, steps) {
  const by = (k) => steps.find((s) => s.key === k);
  for (const d of rudyDocs.get(rd) ?? []) {
    let k = DOC_STEP(d.type);
    if (!k) continue;
    if (k === "quote") { const qs = ["quote0", "quote1", "quote2"].map(by).filter((s) => s && !s.skip && s.at && s.at.slice(0, 10) <= (d.at ?? "").slice(0, 10)); k = qs.at(-1)?.key ?? "quote0"; }
    if (k === "pay" && !by("pay")) k = "close";
    const s = by(k);
    if (!s) continue;
    s.files = [...(s.files ?? []), d].slice(-8);
    if (!s.at && ["report", "handover"].includes(k)) s.at = d.at;
  }
}

/* ---- Google Sheet ---- */
if (!env.BA_GSHEET_CSV_URL) { console.error("ไม่พบ BA_GSHEET_CSV_URL ใน .env"); process.exit(1); }
const gs = (gid) => `https://docs.google.com/spreadsheets/d/${APPSCRIPT}/export?format=csv&gid=${gid}`;
const [A, S, F, BA] = await Promise.all([fetchCsv(gs(GID.ase), "App Script ASE"), fetchCsv(gs(GID.survey), "App Script Survey"), fetchCsv(gs(GID.filelog), "App Script File log"), fetchCsv(env.BA_GSHEET_CSV_URL, "Sheet BA")]);
// Google Sheet บางครั้งตอบว่าง (เคยได้ File log 0 แถว) — ถ้าปล่อยผ่าน ขั้นแนวอะเส/ไฟล์ห้องแบบจะหายจากทุกงาน
for (const [label, list] of [["ASE", A], ["Survey", S], ["File log", F], ["Sheet BA", BA]]) if (!list.length) { console.error(`หยุด: อ่าน ${label} ได้ 0 แถว (Google ตอบว่างชั่วคราว?) — ไม่เขียนข้อมูล ลองใหม่รอบหน้า`); process.exit(2); }
const aseByRd = new Map();
for (const a of A) {
  const rd = a["เลขที่งาน"]; if (!/^RD/.test(rd)) continue;
  const t = md(a.Timestamp); const x = aseByRd.get(rd);
  if (!x) aseByRd.set(rd, { pid: a.ProjectID, t, n: 1, type: a["ประเภทงานห้องแบบ"], customer: str(a["ชื่อลูกค้า"]), email: str(a["อีเมลผู้ขอรับบริการ"])?.toLowerCase() ?? null, folder: https(a.ProjectFolderUrl) });
  else { x.n++; if (t < x.t) x.t = t; }
}
const fBy = new Map(); F.forEach((f) => { const t = dm(f.Timestamp); if (!t) return; for (const k of new Set([f.ProjectID, f["เลขที่งาน"]].filter(Boolean))) (fBy.get(k) ?? fBy.set(k, []).get(k)).push({ ...f, t }); });
const sByRd = new Map(), sByP = new Map(); S.forEach((s) => { if (s["เลขที่งาน"]) sByRd.set(s["เลขที่งาน"], s); sByP.set(s.ProjectID, s); });

/* ---- DB: Opp / Win / กลุ่ม Line ---- */
const rds = rudy.map((p) => p.rd);
const oppDate = new Map(), win = new Map(), line = new Map();
for (let i = 0; i < rds.length; i += 300) {
  const c = rds.slice(i, i + 300);
  const [a, b, l] = await Promise.all([
    sb.from("design_intake_lines").select("rudy_id, opp_id, created_date").in("rudy_id", c),
    sb.from("service_sales_lines").select("project_number, amount_incl_vat, order_date, period").in("project_number", c),
    sb.from("line_tracking_jobs").select("project_number, customer_status, group_created, batch").in("project_number", c).order("batch", { ascending: false }),
  ]);
  const err = a.error || b.error || l.error;
  if (err) { console.error("อ่านฐานข้อมูลไม่สำเร็จ:", err.message); process.exit(1); }
  (a.data ?? []).forEach((r) => oppDate.set(r.rudy_id, r));
  (b.data ?? []).forEach((r) => { const w = win.get(r.project_number) ?? { amount: 0, date: r.order_date ?? `${r.period}-01` }; w.amount += Number(r.amount_incl_vat ?? 0); win.set(r.project_number, w); });
  (l.data ?? []).forEach((r) => { if (!line.has(r.project_number)) line.set(r.project_number, r); });
}
const LINE_ST = { register: "ลงทะเบียนกลุ่มแล้ว", not_register: "มีกลุ่ม ยังไม่ลงทะเบียน", none: "ยังไม่มีกลุ่ม", no_bot: "ยังไม่มีกลุ่ม" };
const files = (list) => list.map((f) => ({ type: f["File Type"] || "ไฟล์", at: iso(f.t), url: https(f.FileUrl), src: "drive" }));

/* ---- NEO Report (ติดตั้ง / ส่งมอบ) : เชื่อมด้วย Rudy No = job_id ; 1 Rudy No มีได้หลายแถว (ประเภทงานติดตั้งละแถว) ---- */
const NEO_FILE = SP.replace("PRD_CSD", "rawdata_neo") + "NEO Report.xlsx";
const neo = new Map();
if (!existsSync(NEO_FILE)) console.log("  NEO Report: ไม่พบไฟล์ — ข้ามขั้นติดตั้ง/ส่งมอบ");
else {
  let hn = null, n = 0;
  const nd = (v) => (typeof v === "number" ? xd(v) : iso(dm(v)));
  for await (const row of streamXlsxRows(NEO_FILE)) {
    if (!hn) {
      hn = row.map((x) => String(x ?? "").trim());
      const need = ["Rudy No", "ประเภทงานติดตั้ง", "สถานะงานติดตั้ง", "สถานะการส่งมอบงาน", "วันที่ติดตั้งจริง", "วันที่ติดตั้งจบ", "วันที่ส่งงานลูกค้า"];
      const miss = need.filter((k) => !hn.includes(k));
      if (miss.length) { console.error(`NEO Report: ไม่พบคอลัมน์ ${miss.join(", ")} — โครงสร้างเปลี่ยน ยกเลิก`); process.exit(1); }
      continue;
    }
    const g = (c) => row[hn.indexOf(c)];
    const rd = str(g("Rudy No"));
    if (!rd || !R.get(rd)) continue;
    n++;
    (neo.get(rd) ?? neo.set(rd, []).get(rd)).push({
      type: str(g("ประเภทงานติดตั้ง")), status: str(g("สถานะงานติดตั้ง")), deliv: str(g("สถานะการส่งมอบงาน")),
      plan: nd(g("แผนเริ่ม")), start: nd(g("วันที่ติดตั้งจริง")), end: nd(g("วันที่ติดตั้งจบ")), delivAt: nd(g("วันที่ส่งงานลูกค้า")),
      pct: Number(g("ความคืบหน้างานติดตั้ง")), doc: https(g("Link ใบส่งงาน")), war: https(g("Link ใบรับประกัน")),
    });
  }
  console.log(`  NEO Report: ${n} แถว -> ${neo.size} งาน (Rudy No ตรงกับโครงการ Rudy)`);
}
const maxD = (a) => a.filter(Boolean).sort().at(-1) ?? null;
const minD = (a) => a.filter(Boolean).sort()[0] ?? null;
/** ขั้น ติดตั้งหน้างาน + ส่งมอบงาน จาก NEO (ไม่มีข้อมูล = 2 ขั้นว่าง รอข้อมูล) */
function neoSteps(rd) {
  const all = neo.get(rd) ?? [];
  const live = all.filter((r) => r.status !== "ยกเลิก");
  if (!all.length) return [{ key: "install", at: null }, { key: "handover", at: null }];
  if (!live.length) return [{ key: "install", at: null, note: "NEO: ยกเลิกงานติดตั้ง", skip: true }, { key: "handover", at: null, skip: true }];
  const types = [...new Set(live.map((r) => r.type).filter(Boolean))];
  const instDone = live.every((r) => r.end);
  const start = minD(live.map((r) => r.start)), plan = minD(live.map((r) => r.plan));
  const pcts = live.map((r) => r.pct).filter((x) => Number.isFinite(x));
  const pct = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null;
  const delivN = live.filter((r) => r.deliv === "ส่งงานสำเร็จ").length;
  const delivDone = delivN === live.length;
  const files = [];
  for (const r of live) { if (r.doc && files.length < 6) files.push({ type: `ใบส่งงาน${r.type ? ` · ${r.type}` : ""}`, at: r.delivAt, url: r.doc, src: "neo" }); }
  for (const r of live) { if (r.war && files.length < 6) files.push({ type: `ใบรับประกัน${r.type ? ` · ${r.type}` : ""}`, at: r.delivAt, url: r.war, src: "neo" }); }
  const tl = types.slice(0, 3).join(" + ") + (types.length > 3 ? ` +${types.length - 3}` : "");
  return [
    { key: "install", at: instDone ? maxD(live.map((r) => r.end)) : null, note: [tl, instDone ? null : start ? `เริ่ม ${start.slice(0, 10)}${pct !== null ? ` · ${pct}%` : ""}` : plan ? `แผนเริ่ม ${plan.slice(0, 10)}` : null].filter(Boolean).join(" · ") || null },
    { key: "handover", at: delivDone ? maxD(live.map((r) => r.delivAt)) ?? maxD(live.map((r) => r.end)) : null, done: delivDone, note: delivDone ? (live.length > 1 ? `ส่งมอบครบ ${live.length} รายการ` : null) : delivN ? `ส่งมอบแล้ว ${delivN}/${live.length} รายการ` : null, files },
  ];
}
/* ---- Flow ---- */
function roofSteps(p) {
  const a = aseByRd.get(p.rd);
  const fs = [...(a ? fBy.get(a.pid) ?? [] : []), ...(fBy.get(p.rd) ?? [])].filter((f, i, arr) => arr.findIndex((x) => x.FileUrl === f.FileUrl && x.Timestamp === f.Timestamp) === i).sort((x, y) => x.t - y.t);
  const s = sByRd.get(p.rd) ?? (a ? sByP.get(a.pid) : null);
  const back = a ? fs.filter((f) => f.t >= a.t && f.TemplateType === "EXTRA" && /แนวอะเส/.test(f["File Type"])) : [];
  const truss = fs.filter((f) => f.TemplateType === "EXTRA" && /Truss/.test(f["File Type"]) && (!a || f.t >= a.t));
  const repF = fs.filter((f) => /รายงานสำรวจ/.test(f["File Type"]));
  const report = iso(repF[0]?.t ?? null) ?? p.report;
  const survF = fs.find((f) => /สำรวจ/.test(f.TemplateType));
  const survey = iso(survF?.t ?? null) ?? (s ? iso(surveyTs(s.Timestamp)) : null) ?? p.appt;
  const after2 = report ?? survey;
  const q = p.quotes, first = q[0] ?? null;
  const backDay = back[0] ? iso(back[0].t).slice(0, 10) : null;
  const fromDrawing = backDay ? q.find((x) => x !== first && x.q.slice(0, 10) >= backDay && (!after2 || x.q < after2)) ?? null : null;
  const post = after2 ? q.filter((x) => x !== first && x.q >= after2.slice(0, 10)) : [];
  const so = q.find((x) => x.doc === "so");
  const q2 = after2 ? (so && so !== first ? so : post.at(-1) ?? null) : null;
  const closeRow = fs.find((f) => /ปิดขาย|ชำระ|ยกเลิก/.test(f.closeSaleStatus));
  const closeSt = s?.closeSaleStatus || closeRow?.closeSaleStatus || null;
  const soSt = s?.soStatus || fs.find((f) => f.soStatus)?.soStatus || null;
  const w = win.get(p.rd), ln = line.get(p.rd), o = oppDate.get(p.rd);
  const viaDesign = !!a;
  const needTruss = /Truss/i.test(a?.type ?? "") || truss.length > 0;
  return {
    sub: viaDesign ? "จากแบบ (ขีดแนวอะเส)" : "สำรวจหน้างาน",
    steps: [
      { key: "open", at: day(o?.created_date) ?? p.created, ref: o?.opp_id ?? p.opp },
      { key: "quote0", at: first?.q ?? null, ref: first?.order ?? null, note: first ? `${baht(first.amount)}${q.length > 1 ? ` · ทั้งหมด ${q.length} เวอร์ชัน` : ""}` : null },
      { key: "ase", at: iso(a?.t ?? null), skip: !viaDesign, note: a ? `${a.type}${a.n > 1 ? ` · แจ้ง ${a.n} ครั้ง` : ""}` : null, files: files(fs.filter((f) => f.TemplateType === "ASE")).slice(0, 8) },
      { key: "ase_back", at: iso(back[0]?.t ?? null), skip: !viaDesign, files: files(back).slice(0, 8), note: a && back[0] ? `${dd(iso(a.t), iso(back[0].t))} วันหลังแจ้ง` : null },
      { key: "quote1", at: fromDrawing?.q ?? null, skip: !viaDesign, ref: fromDrawing?.order ?? null, note: fromDrawing ? `${baht(fromDrawing.amount)} · ${dd(backDay, fromDrawing.q)} วันหลังได้แนวอะเส` : null },
      { key: "survey", at: survey, note: s?.AppointmentDate ? `นัด ${s.AppointmentDate}${s.AppointmentTimeSlot && s.AppointmentTimeSlot !== "-" ? ` ${s.AppointmentTimeSlot}` : ""}` : p.appt ? `นัด ${p.appt.slice(0, 10)}` : null },
      { key: "report", at: report, files: files(repF).slice(0, 8) },
      { key: "truss", at: iso(truss[0]?.t ?? null), skip: !needTruss, files: files(truss).slice(0, 8) },
      { key: "quote2", at: q2?.q ?? null, ref: q2?.order ?? null, note: q2 ? `${baht(q2.amount)} · ${q2.doc === "so" ? "ใบที่ปิดขาย (SO)" : "ฉบับล่าสุด"}${post.length > 1 ? ` · แก้ ${post.length} เวอร์ชัน` : ""}` : null },
      { key: "close", at: closeRow ? iso(closeRow.t) : p.close && p.win === "win" ? p.close : null, note: [closeSt, soSt ? `SO ${soSt}` : null].filter(Boolean).join(" · ") || null },
      { key: "win", at: w ? day(w.date) : null, note: w ? baht(w.amount) : null },
      { key: "line", at: day(ln?.group_created), done: ln?.customer_status === "register", note: ln ? LINE_ST[ln.customer_status] ?? null : null },
      ...neoSteps(p.rd),
    ],
  };
}
function smartSteps(p) {
  const q = p.quotes, first = q[0] ?? null;
  const after2 = p.report ?? p.checkin;
  const so = q.find((x) => x.doc === "so");
  const post = after2 ? q.filter((x) => x !== first && x.q >= after2.slice(0, 10)) : [];
  const q2 = so && so !== first ? so : post.at(-1) ?? null;
  const w = win.get(p.rd);
  const contacted = !!p.visit && p.visit !== "ยังไม่ติดต่อลูกค้า";
  return {
    sub: p.h5 ?? null,
    steps: [
      { key: "open", at: p.created, ref: p.opp },
      { key: "contact", at: null, done: contacted, note: p.visit },
      { key: "appt", at: p.appt },
      { key: "checkin", at: p.checkin },
      { key: "report", at: p.report },
      { key: "quote2", at: q2?.q ?? null, ref: q2?.order ?? null, note: q2 ? `${baht(q2.amount)} · ${q2.doc === "so" ? "ใบที่ปิดขาย (SO)" : "ฉบับล่าสุด"}` : null },
      { key: "close", at: p.win === "win" ? p.close : null },
      { key: "pay", at: p.pay1 },
      { key: "win", at: w ? day(w.date) : null, note: w ? baht(w.amount) : null },
      ...neoSteps(p.rd),
    ],
  };
}
const firstOf = (rows, f) => rows.map(f).filter(Boolean).sort()[0] ?? null;
/* BA: แถว S (สำรวจ) — sale_status "win" = ลูกค้าชำระค่าสำรวจ (ไม่ใช่ตกลงติดตั้ง)
       แถว I (ติดตั้ง) — ใบเสนอราคา / Win / Loss / ติดตั้ง / ส่งมอบ ใช้จากแถว I เท่านั้น
   งานที่มีแต่ S = สำรวจแล้ว รอใบเสนอราคา (เปิดงานติดตั้ง) */
const BA_DONE = new Set(["paid_to_contractor", "installation_accepted", "installation_finished"]);
function baSteps(r) {
  const S = r.filter((x) => /^S/.test(x.type_of_job)), I = r.filter((x) => /^I/.test(x.type_of_job));
  const num = (v) => Number(String(v ?? "").replace(/,/g, "")) || 0;
  const gmvI = I.reduce((s, x) => s + num(x.gmv), 0);
  const qt = Math.max(0, ...I.map((x) => num(x.sum_qt_amount)));
  const winI = firstOf(I, (x) => (x.sale_status === "win" ? x.win_date : null));
  const lossI = I.length > 0 && I.every((x) => x.sale_status === "loss");
  const surveyPaid = S.some((x) => x.sale_status === "win");
  const surveyDone = S.some((x) => ["survey_finished", "paid_to_contractor"].includes(x.job_status));
  return {
    lost: lossI,
    lostReason: lossI ? str(I.find((x) => x.loss_detail)?.loss_detail) ?? "Loss" : null,
    steps: [
      { key: "ba_open", at: day(firstOf(r, (x) => x.created_date)), note: r[0].service_group || null },
      { key: "ba_call", at: day(firstOf(r, (x) => x.first_call_date)) },
      { key: "ba_survey", at: day(firstOf(S, (x) => x.survey_date)), done: surveyDone, skip: !S.length, note: surveyPaid ? "ชำระค่าสำรวจแล้ว" : S.length ? null : null },
      { key: "ba_quote", at: day(firstOf(I, (x) => x.quotation_date)), note: qt ? baht(qt) : null },
      { key: "ba_win", at: winI ? day(winI) : null, note: lossI ? "Loss" : winI && gmvI ? baht(gmvI) : null },
      { key: "ba_install", at: day(firstOf(I, (x) => x.installation_start_date)), note: firstOf(I, (x) => x.installation_end_date) ? `ถึง ${firstOf(I, (x) => x.installation_end_date)}` : null },
      // ผู้ใช้ให้ซ่อนคำว่า "จ่ายช่าง" — ใช้สถานะแถว I ตัดสินว่าส่งมอบแล้ว แต่ไม่แสดงข้อความ
      { key: "ba_done", at: day(firstOf(I, (x) => x.installation_accepted_date)), done: I.some((x) => BA_DONE.has(x.job_status)) },
    ],
  };
}

/* ---- สถานะปัจจุบัน (ตรงกับหน้าจอ) ---- */
const SALES = "ทีมขาย";
const OWNER = { open: SALES, quote0: SALES, ase: SALES, ase_back: "ห้องแบบ", quote1: SALES, survey: SALES, report: "KIM / ทีมสำรวจ", truss: "ห้องแบบ", quote2: SALES, close: SALES, win: "ระบบ Rudy", line: SALES, install: "KIM / ทีมติดตั้ง", handover: "KIM / ทีมติดตั้ง", contact: SALES, appt: SALES, checkin: "ทีมสำรวจ", pay: "ลูกค้า", ba_open: "Q-Chang", ba_call: "Q-Chang", ba_survey: "Q-Chang", ba_quote: "Q-Chang", ba_win: "ลูกค้า", ba_install: "ช่าง Q-Chang", ba_done: "Q-Chang" };
const doneOf = (s) => (s.key === "line" ? !!s.done : !!s.at || !!s.done);
function status(steps, created, cancelled) {
  const live = steps.filter((s) => !s.skip);
  let last = -1; live.forEach((s, i) => { if (doneOf(s)) last = i; });
  const next = cancelled ? null : live.slice(last + 1).find((s) => !doneOf(s)) ?? null;
  const lastAt = [...live.slice(0, last + 1)].reverse().find((s) => s.at)?.at ?? created;
  return { next_key: next?.key ?? null, next_owner: next ? OWNER[next.key] ?? null : null, last_at: lastAt, done_steps: live.filter(doneOf).length, total_steps: live.length };
}
const clean = (steps) => steps.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length))));
const bkk = (s) => (s ? `${s.slice(0, 16)}:00+07:00` : null);

/* ---- รวม ---- */
const rows = [];
for (const p of rudy) {
  const x = p.group === "roof" ? roofSteps(p) : smartSteps(p);
  attachRudyDocs(p.rd, x.steps);
  const a = aseByRd.get(p.rd);
  const cancelled = p.win === "loss" || p.win === "reject";
  const storeName = dealer.get(p.dealer)?.name ?? "";
  const customer = a?.customer ?? p.projectName;
  const rep = repOf(p.createdBy, p.dealer) ?? (a?.email ? repByEmail.get(a.email) ?? null : null);
  const opp = x.steps.find((s) => s.key === "open")?.ref ?? null;
  rows.push({
    job_id: p.rd, grp: p.group, sub: String(p.h5 ?? "").toUpperCase() === "HOUSE DESIGN" ? `HOUSE DESIGN · ${x.sub}` : x.sub, dealer_code: p.dealer, rep_code: rep, sales_name: p.createdBy, customer_name: customer,
    province: p.province, district: p.district, solution: p.solution, created_at_src: bkk(p.created), created_date: p.created.slice(0, 10),
    cancelled, lost_reason: cancelled ? p.closeNote : null, opp_id: /^OP\d{6,}$/.test(opp ?? "") ? opp : null, rudy_project_id: rudyId.get(p.rd) ?? null,
    tracking_url: null, folder_url: a?.folder ?? https((sByRd.get(p.rd) ?? {}).ProjectFolderUrl), steps: clean(x.steps),
    ...status(x.steps, p.created, cancelled), search_text: [customer, p.rd, opp, storeName, p.createdBy].filter(Boolean).join(" ").toLowerCase(),
  });
}
const baJobs = new Map();
for (const b of BA) { const k = b.job_code || b.job_id; if (!k) continue; (baJobs.get(k) ?? baJobs.set(k, []).get(k)).push(b); }
let baIn = 0;
for (const [code, r] of baJobs) {
  const r0 = r[0];
  if (!inApp(r0.dealer_code)) continue;
  const created = firstOf(r, (x) => x.created_date);
  if (!created || created < SINCE) continue;
  baIn++;
  const { steps, lost, lostReason } = baSteps(r);
  const seller = str(r.find((x) => x.seller_name)?.seller_name);
  const createdAt = day(created);
  rows.push({
    job_id: code, grp: "qchang", sub: `BA · ${r0.service_group}`, dealer_code: r0.dealer_code, rep_code: seller ? repOf(seller, r0.dealer_code) : null, sales_name: seller, customer_name: str(r0.customer_name),
    province: null, district: null, solution: str(r0.product_name), created_at_src: bkk(createdAt), created_date: created.slice(0, 10),
    cancelled: lost, lost_reason: lostReason, opp_id: null, rudy_project_id: null,
    tracking_url: r.map((x) => https(x.link_tracking)).find((u) => u && /^https:\/\/www\.q-chang\.com\//.test(u)) ?? null, folder_url: null, steps: clean(steps),
    ...status(steps, createdAt, lost), search_text: [r0.customer_name, code, dealer.get(r0.dealer_code)?.name, seller].filter(Boolean).join(" ").toLowerCase(),
  });
}
rows.forEach((r) => { r.last_at = bkk(r.last_at); });

/* ---- รายงาน ---- */
const cnt = (f) => { const m = {}; rows.forEach((x) => { const k = f(x) ?? "(ว่าง)"; m[k] = (m[k] ?? 0) + 1; }); return m; };
console.log(`งาน ${rows.length} | กลุ่ม ${JSON.stringify(cnt((x) => x.grp))} | BA ${baIn}`);
console.log(`มีพนักงาน ${rows.filter((x) => x.rep_code).length} | มี Opp ${rows.filter((x) => x.opp_id).length} | มีรหัส Rudy ${rows.filter((x) => x.rudy_project_id).length} | มีลิงก์ Q-Chang ${rows.filter((x) => x.tracking_url).length} | มีโฟลเดอร์ ${rows.filter((x) => x.folder_url).length}`);
console.log(`ขั้นถัดไป ${JSON.stringify(Object.entries(cnt((x) => x.next_key)).sort((a, b) => b[1] - a[1]).slice(0, 12))}`);

/* ---- เทียบฐานข้อมูล ---- */
const FIELDS = Object.keys(rows[0] ?? {}).filter((k) => k !== "job_id");
const db = [];
for (let last = ""; ; ) {
  const { data, error } = await sb.from("customer_timeline_jobs").select(["job_id", ...FIELDS].join(",")).gt("job_id", last).order("job_id").limit(1000);
  if (error) { console.error("อ่านฐานข้อมูลไม่สำเร็จ:", error.message); process.exit(1); }
  db.push(...data);
  if (data.length < 1000) break;
  last = data[data.length - 1].job_id;
}
const TS = new Set(["created_at_src", "last_at"]);
const nv = (k, v) => (v == null || v === "" ? null : TS.has(k) ? new Date(v).getTime() : typeof v === "object" ? JSON.stringify(v) : v);
const dbMap = new Map(db.map((x) => [x.job_id, x]));
const ups = rows.filter((r) => { const c = dbMap.get(r.job_id); return !c || FIELDS.some((k) => nv(k, c[k]) !== nv(k, k === "steps" ? r[k] : r[k])); });
const keys = new Set(rows.map((r) => r.job_id));
const del = db.filter((x) => !keys.has(x.job_id)).map((x) => x.job_id);
const inserts = ups.filter((r) => !dbMap.has(r.job_id)).length;
console.log(`\nฐานข้อมูล: ${db.length} แถว → เพิ่ม ${inserts} | แก้ ${ups.length - inserts} | ลบ ${del.length}`);
if (db.length && rows.length < db.length * (1 - MAX_DROP) && !FORCE) { console.error(`หยุด: จำนวนแถวลดลงเกิน ${MAX_DROP * 100}% (${db.length} → ${rows.length}) ใช้ --force ถ้าตั้งใจ`); process.exit(2); }
if (!APPLY) { console.log("\n(DRY RUN) เพิ่ม --apply เพื่อ sync จริง"); process.exit(0); }
const now = new Date().toISOString();
for (let i = 0; i < ups.length; i += 500) {
  const { error } = await sb.from("customer_timeline_jobs").upsert(ups.slice(i, i + 500).map((r) => ({ ...r, synced_at: now })), { onConflict: "job_id" });
  if (error) { console.error("upsert ไม่สำเร็จ:", error.message); process.exit(1); }
}
for (let i = 0; i < del.length; i += 500) {
  const { error } = await sb.from("customer_timeline_jobs").delete().in("job_id", del.slice(i, i + 500));
  if (error) { console.error("ลบไม่สำเร็จ:", error.message); process.exit(1); }
}
const { count } = await sb.from("customer_timeline_jobs").select("job_id", { count: "exact", head: true });
console.log(`DONE: เพิ่ม ${inserts} | แก้ ${ups.length - inserts} | ลบ ${del.length} | ทั้งตาราง ${count} แถว`);
