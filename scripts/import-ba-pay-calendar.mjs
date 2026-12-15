/* นำเข้าปฏิทินวันจ่ายเงิน BA (Profit Share ร้านค้า / Incentive พนักงาน) -> ba_pay_calendar
   ไฟล์: commission-app/BA Profit Share_ร้านค้า/B2C Offline_Commission 2026.xlsx ชีต "Tracking"
   หาแถวหัวตาราง "Month | Profit Share | Pay Date | Incentive | Pay Date" แล้วอ่านทุกแถวที่ Month เป็นวันที่
   upsert ต่อเดือน (ไม่ลบเดือนที่หายจากไฟล์ — ทีมมักทำไฟล์ใหม่ทุกปี) ; วันที่ว่าง = ยังไม่กำหนด (null)
   DRY RUN: node scripts/import-ba-pay-calendar.mjs [--file <path>]   APPLY: --apply */
import { readFileSync, existsSync } from "node:fs";
import { basename } from "node:path";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const APPLY = process.argv.includes("--apply");
const FILE = arg("--file") ?? "commission-app/BA Profit Share_ร้านค้า/B2C Offline_Commission 2026.xlsx";
if (!existsSync(FILE)) { console.error(`ไม่พบไฟล์ ${FILE}`); process.exit(1); }
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/** Excel serial / Date / "d/m/yyyy" / "yyyy-mm-dd" -> YYYY-MM-DD */
function ymd(v) {
  if (v === "" || v == null) return null;
  if (typeof v === "number" && v > 30000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

const wb = XLSX.read(readFileSync(FILE));
const ws = wb.Sheets["Tracking"];
if (!ws) { console.error(`ไม่พบชีต "Tracking" (มี: ${wb.SheetNames.join(", ")})`); process.exit(1); }
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
const h = rows.findIndex((r) => String(r[0]).trim().toLowerCase() === "month" && String(r[1]).toLowerCase().includes("profit"));
if (h < 0) { console.error("ไม่พบหัวตาราง Month | Profit Share | Pay Date | Incentive | Pay Date"); process.exit(1); }
const out = [];
for (const r of rows.slice(h + 1)) {
  const month = ymd(r[0]);
  if (!month) { if (out.length) break; continue; } // จบตารางเมื่อเจอแถวที่ไม่ใช่เดือน
  out.push({ period: month.slice(0, 7), profit_share_pay: ymd(r[2]), incentive_pay: ymd(r[4]) });
}
if (!out.length) { console.error("ไม่พบแถวเดือนในตาราง — ไม่นำเข้า"); process.exit(1); }

const { data: old, error: e1 } = await sb.from("ba_pay_calendar").select("period, profit_share_pay, incentive_pay");
if (e1) { console.error(e1.message); process.exit(1); }
const oldBy = new Map((old ?? []).map((o) => [o.period, o]));
let add = 0, upd = 0, same = 0;
for (const r of out) {
  const o = oldBy.get(r.period);
  const tag = !o ? "+" : o.profit_share_pay === r.profit_share_pay && o.incentive_pay === r.incentive_pay ? "=" : "*";
  if (tag === "+") add++; else if (tag === "*") upd++; else same++;
  console.log(`${tag} ${r.period}  Profit Share จ่าย ${r.profit_share_pay ?? "-"}  ·  Incentive จ่าย ${r.incentive_pay ?? "-"}`);
}
console.log(`${out.length} เดือน : เพิ่ม ${add} · แก้ ${upd} · เหมือนเดิม ${same}`);
if (!APPLY) { console.log("(DRY RUN) เพิ่ม --apply เพื่อบันทึก"); process.exit(0); }
const now = new Date().toISOString();
const { error } = await sb.from("ba_pay_calendar").upsert(out.map((r) => ({ ...r, source_file: basename(FILE), updated_at: now })), { onConflict: "period" });
if (error) { console.error(error.message); process.exit(1); }
console.log(`DONE: บันทึก ${out.length} เดือน`);
