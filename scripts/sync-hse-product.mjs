/* HSE Rewarding · ยอดสินค้า DI สำหรับ KPI3 -> hse_product_lines
   - อ่านไฟล์ DI ดิบ (hpb_salesout_details.csv) เฉพาะร้านโมเดล Housing Expert ตั้งแต่ SINCE
   - เก็บระดับ เดือน × ร้าน × COMPANY_NAME × กลุ่มลูกค้า × บทบาทลูกค้า (BWmainrole) × ช่องทาง × เหตุผลไม่นับ
   - เกณฑ์ (ผู้ใช้ยืนยัน 3 ธ.ค. 69): 5 กลุ่มสินค้า ; ไม่นับ สินค้างานบริการ (CategoryName) / GL-METAL SHEET (MISL6)
     บทบาทลูกค้าที่นับ (Home Owner / Local Contractor) ตัดสินตอนคำนวณ ไม่ใช่ตอน sync
   - ปลอดภัย: insert ชุดใหม่ (synced_at ใหม่) ก่อน แล้วค่อยลบชุดเก่า ; ยอดรวมลดเกิน 30% = หยุด (exit 2)
   ใช้: node scripts/sync-hse-product.mjs [--apply] [--file <csv>] */
import { readFileSync, createReadStream, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const SINCE = "2026-01";
const env = { ...process.env };
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const fileArg = args.indexOf("--file");
const SP = JSON.parse(readFileSync("scripts/sync-runner.mjs", "utf8").match(/const SP\s*=\s*("[^"]+")/)[1]);
const DI_FILE = fileArg >= 0 ? args[fileArg + 1] : SP + "RSS  System - rawdata_di/hpb_salesout_details.csv";

const G5 = { "ROOF&FITTING": "ROOF", "ROOF C&W ACCESSORIES": "ROOF C&W ACCESSORIES", "CEILING&WALL": "CW", "CEMENT BOARD": "CW", LANDSCAPE: "LANDSCAPE", SFG: "SFG" };
const { data: dealers, error: de } = await sb.from("dealers").select("code").eq("model", "Housing Expert");
if (de) throw de;
const codes = new Set(dealers.map((d) => d.code));

const agg = new Map();
const cgName = new Map();
let lines = 0, kept = 0, shifted = 0, lastDate = "";
await new Promise((res, rej) => {
  const TS = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  let head = null, I = null, buf = "";
  const dec = new TextDecoder("windows-874");
  const onLine = (line) => {
    if (!line) return;
    const r = line.split(";");
    if (!head) { head = r.map((h) => h.replace(/^\uFEFF/, "").trim()); I = Object.fromEntries(head.map((h, i) => [h, i])); for (const k of ["DealerCode", "ReformatSalesDate", "Netamount", "COMPANY_NAME", "Channel", "CustGroupCode", "BWmainrole", "CategoryName", "MISL6_Name"]) if (!(k in I)) throw new Error(`DI: ไม่พบคอลัมน์ ${k}`); return; }
    lines++;
    let valid = r.length;
    if (r.length !== head.length) { shifted++; if (TS.test((r[r.length - 1] ?? "").trim())) valid = r.length - 2; }
    const at = (k) => (I[k] < valid ? String(r[I[k]] ?? "").trim() : "");
    const code = at("DealerCode"); if (!codes.has(code)) return;
    const d = at("ReformatSalesDate"); if (!/^\d{8}$/.test(d)) return;
    const period = `${d.slice(0, 4)}-${d.slice(4, 6)}`; if (period < SINCE) return;
    const co = at("COMPANY_NAME") || "(ไม่ระบุ)";
    const cg = at("CustGroupCode") || null, cn = at("CustGroupName");
    const ex = at("CategoryName") === "งานบริการ" ? "สินค้างานบริการ (ค่าติดตั้ง)" : /GL-METAL/i.test(at("MISL6_Name")) ? "GL-METAL SHEET" : null;
    const key = [period, code, co, cg ?? "", at("BWmainrole"), at("Channel"), ex ?? ""].join("|");
    const e = agg.get(key) ?? { period, dealer_code: code, company_name: co, group5: G5[co] ?? null, cust_code: cg, bw_role: at("BWmainrole") || null, channel: at("Channel") || null, exclude_reason: ex, amount: 0, line_count: 0 };
    e.amount += Number(at("Netamount").replace(/,/g, "")) || 0; e.line_count++; agg.set(key, e);
    if (cg && cn) { const m = cgName.get(cg) ?? new Map(); m.set(cn, (m.get(cn) ?? 0) + 1); cgName.set(cg, m); }
    kept++; if (d > lastDate) lastDate = d;
  };
  const st = createReadStream(DI_FILE);
  st.on("data", (c) => { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf("\n")) >= 0) { try { onLine(buf.slice(0, i).replace(/\r$/, "")); } catch (e) { st.destroy(); rej(e); return; } buf = buf.slice(i + 1); } });
  st.on("end", () => { buf += dec.decode(); try { onLine(buf.replace(/\r$/, "")); } catch (e) { rej(e); return; } res(); });
  st.on("error", rej);
});
const name = Object.fromEntries([...cgName].map(([g, m]) => [g, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
const rows = [...agg.values()].map((e) => ({ ...e, cust_name: e.cust_code ? name[e.cust_code] ?? null : null, amount: Math.round(e.amount * 100) / 100 }));
const total = rows.reduce((n, r) => n + r.amount, 0);

/* ยอดเดิมในตาราง (เทียบ guard) */
let oldTotal = 0;
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from("hse_product_lines").select("id, amount").order("id").range(from, from + 999);
  if (error) throw error;
  oldTotal += data.reduce((n, r) => n + Number(r.amount), 0);
  if (data.length < 1000) break;
}
console.log(JSON.stringify({ file: DI_FILE, lines, shifted, kept, rows: rows.length, total: Math.round(total), oldTotal: Math.round(oldTotal), lastDate, apply: APPLY }));
if (!rows.length) { console.error("ไม่มีข้อมูล — หยุด"); process.exit(2); }
if (oldTotal > 0 && total < oldTotal * 0.7) { console.error(`ยอดลดผิดปกติ ${Math.round((1 - total / oldTotal) * 100)}% — หยุด (guard)`); process.exit(2); }
if (!APPLY) process.exit(0);

const syncedAt = new Date().toISOString();
for (let i = 0; i < rows.length; i += 1000) {
  const { error } = await sb.from("hse_product_lines").insert(rows.slice(i, i + 1000).map((r) => ({ ...r, synced_at: syncedAt })));
  if (error) throw new Error(`insert: ${error.message}`);
}
const { error: delErr } = await sb.from("hse_product_lines").delete().lt("synced_at", syncedAt);
if (delErr) throw new Error(`delete old: ${delErr.message}`);
console.log(`apply ok: ${rows.length} rows · synced_at ${syncedAt}`);
