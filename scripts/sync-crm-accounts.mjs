/* Sync ชื่อ / เบอร์ลูกค้า CRM -> crm_accounts (ใช้ในรายละเอียดสัดส่วนผู้ประเมิน + Excel)
   - ต้นทาง: crm_trn_account.xlsx (SharePoint RSS PRD_CSD) หรือ --file <path>
   - เก็บเฉพาะบัญชีที่ผูกกับแบบรับเข้า (design_intake_lines.account_id) ของร้านในแอป — ไม่เก็บทั้งไฟล์
   - ชื่อ: company_name ถ้ามี ไม่งั้น คำนำหน้า + ชื่อ + นามสกุล ; ตัด "คุณ" หน้าชื่อบริษัท ; kind = นิติบุคคล ถ้ามีคำ บริษัท/หจก./ห้างหุ้นส่วน/จำกัด
   - เบอร์: เก็บตัวเลขล้วน ; 000.../สั้นกว่า 9 หลัก = ไม่มีเบอร์
   - กันพัง: ไฟล์มีบัญชีน้อยกว่า 1,000 แถว -> หยุด (exit 2)
   DRY RUN: node scripts/sync-crm-accounts.mjs
   APPLY:   node scripts/sync-crm-accounts.mjs --apply */
import { readFileSync, existsSync } from "node:fs";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const fIdx = process.argv.indexOf("--file");
const FILE = fIdx > -1 ? process.argv[fIdx + 1] : "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - PRD_CSD/crm_trn_account.xlsx";
const env = { ...process.env };
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const str = (v) => { const s = String(v ?? "").replace(/\s+/g, " ").trim(); return s || null; };
const COMPANY = /บริษัท|บจก|หจก|ห้างหุ้นส่วน|จำกัด|co\.,?\s*ltd|limited/i;
const phone = (v) => { const d = String(v ?? "").replace(/\D/g, ""); return d.length >= 9 && !/^0{3}/.test(d) && !/^(\d)\1+$/.test(d) ? d : null; };

// บัญชีที่ต้องใช้ (keyset pagination)
const want = new Set();
for (let last = 0; ; ) {
  const { data, error } = await sb.from("design_intake_lines").select("id, account_id").not("dealer_code", "is", null).not("account_id", "is", null).gt("id", last).order("id").limit(1000);
  if (error) throw error;
  if (!data.length) break;
  for (const r of data) if (r.account_id) want.add(r.account_id);
  last = data[data.length - 1].id;
}
const wb = XLSX.read(readFileSync(FILE), { type: "buffer" });
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null });
if (rows.length < 1000) { console.error(`ไฟล์มีบัญชีแค่ ${rows.length} แถว — ผิดปกติ หยุด`); process.exit(2); }
const out = [];
for (const r of rows) {
  if (!want.has(r.id)) continue;
  let name = str(r.company_name) ?? str([r.title, r.first_name, r.last_name].filter(Boolean).join(" "));
  if (name && COMPANY.test(name)) name = name.replace(/^(คุณ|นาย|นาง|นางสาว|น\.ส\.)\s*/, "");
  const p1 = phone(r.primary_phone), p2 = phone(r.secondary_phone);
  out.push({ account_id: r.id, name, kind: str(r.company_name) || (name && COMPANY.test(name)) ? "นิติบุคคล" : "บุคคล", phone: p1 ?? p2, phone2: p1 && p2 && p2 !== p1 ? p2 : null, synced_at: new Date().toISOString() });
}
console.log(`บัญชีที่ใช้ ${want.size} · พบในไฟล์ ${out.length} · มีชื่อ ${out.filter((x) => x.name).length} · มีเบอร์ ${out.filter((x) => x.phone).length}${APPLY ? "" : " (dry-run)"}`);
if (!APPLY) process.exit(0);
for (let i = 0; i < out.length; i += 500) {
  const { error } = await sb.from("crm_accounts").upsert(out.slice(i, i + 500), { onConflict: "account_id" });
  if (error) throw error;
}
console.log("บันทึกแล้ว");
process.exit(0);
