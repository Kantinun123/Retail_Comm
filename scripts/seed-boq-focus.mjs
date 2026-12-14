/* เปิดสิทธิ์ขอ BOQ DECAAR ให้ร้าน Decaar Focus 2027 จากไฟล์ทีม (11 ธ.ค. 69)
   ไฟล์: commission-app/BOQ Decaar/ร้าน Focus.xlsx คอลัมน์ "Decaar Focus 2027" (ค่า "Decaar Focus 2027 L" / "... M" / "Decaar Focus 2027")
   ข้ามร้านที่ไม่อยู่ใน dealers (active) — เช่น 5102737 รอทีมยืนยัน ; ไม่ปิดร้านอื่นที่ Admin เปิดไว้เอง
   DRY RUN: node scripts/seed-boq-focus.mjs     APPLY: --apply */
import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const APPLY = process.argv.includes("--apply");
const env = {}; for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const rows = XLSX.utils.sheet_to_json(XLSX.read(readFileSync("commission-app/BOQ Decaar/ร้าน Focus.xlsx"), { type: "buffer" }).Sheets.Sheet1, { header: 1, defval: null });
const h = rows.findIndex((r) => r.some((c) => String(c ?? "").includes("DealerName")));
const ci = rows[h].findIndex((c) => String(c ?? "").trim() === "Decaar Focus 2027");
if (ci < 0) throw new Error("ไม่พบคอลัมน์ Decaar Focus 2027");
const want = rows.slice(h + 1).filter((r) => /^\d{7}$/.test(String(r[2] ?? "").trim()) && r[ci]).map((r) => ({ code: String(r[2]).trim(), name: r[3], focus: /\bL$/.test(String(r[ci]).trim()) ? "L" : /\bM$/.test(String(r[ci]).trim()) ? "M" : null }));
const { data: ds } = await sb.from("dealers").select("code,name,is_active,boq_enabled");
const by = new Map(ds.map((d) => [d.code, d]));
const ok = want.filter((w) => by.get(w.code)?.is_active), skip = want.filter((w) => !by.get(w.code)?.is_active);
console.log(`Focus 2027 ในไฟล์ ${want.length} ร้าน · เปิดได้ ${ok.length} (L ${ok.filter((x) => x.focus === "L").length} / M ${ok.filter((x) => x.focus === "M").length} / ไม่ระบุ ${ok.filter((x) => !x.focus).length}) · ข้าม ${skip.length}: ${skip.map((s) => `${s.code} ${s.name}`).join(", ") || "-"}`);
console.log("เปิดอยู่แล้ว", ok.filter((x) => by.get(x.code).boq_enabled).length, "· ร้านที่เปิดอยู่นอกรายการนี้", ds.filter((d) => d.boq_enabled && !want.some((w) => w.code === d.code)).length);
if (!APPLY) { console.log("dry-run (ใส่ --apply เพื่อทำจริง)"); process.exit(0); }
const now = new Date().toISOString();
for (const f of ["L", "M", null]) {
  const codes = ok.filter((x) => x.focus === f).map((x) => x.code); if (!codes.length) continue;
  const { error } = await sb.from("dealers").update({ boq_enabled: true, boq_focus: f, boq_focus_year: "2027", boq_enabled_at: now, boq_enabled_by: "นำเข้าจากไฟล์ ร้าน Focus.xlsx" }).in("code", codes);
  if (error) throw error;
}
await sb.from("boq_store_log").insert(ok.map((x) => ({ dealer_code: x.code, enabled: true, focus: x.focus, source: "import", by_name: "นำเข้าจากไฟล์ ร้าน Focus.xlsx" })));
console.log("เปิดสิทธิ์แล้ว", ok.length, "ร้าน");
