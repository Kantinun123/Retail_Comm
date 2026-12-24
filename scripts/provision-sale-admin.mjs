/* บัญชี Sale Admin (ออกลิงก์ชำระเงิน Sfinpay) — 24 ธ.ค. 69
   - role sale_admin : login แล้วเข้า /app/paylink เท่านั้น ; ชื่อผู้ใช้ = อีเมล ; บัญชีใหม่ must_change_password
   - --test : สร้าง/อัปเดตเฉพาะบัญชีทดสอบ test.saleadmin@retail-comm.local (is_test, ไม่บังคับเปลี่ยนรหัส)
   - ผู้ใช้ที่มีอยู่แล้ว: ข้าม เว้นแต่ --reset ; ไม่แตะ admin
   - ไฟล์รหัสผ่าน commission-app/accounts-<date>/Sale_Admin.xlsx (gitignored)
   DRY RUN: node scripts/provision-sale-admin.mjs [--test]   APPLY: --apply [--reset] */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";
const APPLY = process.argv.includes("--apply");
const RESET = process.argv.includes("--reset");
const TEST = process.argv.includes("--test");
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEAM = TEST
  ? [{ email: "test.saleadmin@retail-comm.local", name: "[ทดสอบ] Sale Admin", phone: null, test: true }]
  : [
      { email: "tanyalaw@scg.com", name: "ธัญญลักษณ์ บุญประดิษฐ์ (ออย)", phone: "086-388-5797" },
      { email: "pontipru@scg.com", name: "ภรณ์ทิพย์ เรืองธง (จ้อ)", phone: "082-700-6218" },
    ];
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const tempPassword = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
const users = [];
for (let page = 1; ; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  users.push(...data.users);
  if (data.users.length < 1000) break;
}
const out = [];
for (const t of TEAM) {
  const u = users.find((x) => x.email?.toLowerCase() === t.email);
  const { data: prof } = u ? await sb.from("profiles").select("role").eq("id", u.id).maybeSingle() : { data: null };
  const action = !u ? "create" : prof?.role === "admin" ? "skip-admin" : RESET || prof?.role !== "sale_admin" ? "update" : "skip";
  console.log(`${action} ${t.email} -> sale_admin${t.test ? " (ทดสอบ)" : ""}`);
  if (!APPLY || action.startsWith("skip")) continue;
  const password = tempPassword();
  let id = u?.id;
  if (!u) {
    const { data, error } = await sb.auth.admin.createUser({ email: t.email, password, email_confirm: true, user_metadata: { full_name: t.name } });
    if (error) throw error;
    id = data.user.id;
  } else {
    const { error } = await sb.auth.admin.updateUserById(u.id, { password, ban_duration: "none" });
    if (error) throw error;
  }
  const { error } = await sb.from("profiles").update({
    role: "sale_admin", full_name: t.name, phone: t.phone, status: "approved", is_test: !!t.test,
    must_change_password: !t.test, approved_at: new Date().toISOString(),
  }).eq("id", id);
  if (error) {
    if (!u) await sb.auth.admin.deleteUser(id);
    throw error;
  }
  out.push(["Sale Admin (ออกลิงก์ชำระเงิน Sfinpay)", t.name, t.phone ?? "", t.email, password]);
}
if (APPLY && out.length && !TEST) {
  const d = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
  const dir = `commission-app/accounts-${d}`;
  mkdirSync(dir, { recursive: true });
  const ws = XLSX.utils.aoa_to_sheet([
    ["เข้าใช้งานที่: https://retail-comm.vercel.app/ (ชื่อผู้ใช้ = อีเมล)"],
    ["เข้าครั้งแรกระบบจะให้ตั้งรหัสผ่านใหม่ (อย่างน้อย 8 ตัว) · ไฟล์นี้มีรหัสผ่าน ห้ามส่งต่อในกลุ่มแชตสาธารณะ"],
    [],
    ["บทบาท", "ชื่อ", "เบอร์", "ชื่อผู้ใช้ (อีเมล)", "รหัสผ่านชั่วคราว"],
    ...out,
  ]);
  ws["!cols"] = [{ wch: 36 }, { wch: 32 }, { wch: 14 }, { wch: 26 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sale Admin");
  writeFileSync(`${dir}/Sale_Admin.xlsx`, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  console.log(`ไฟล์: ${dir}/Sale_Admin.xlsx (${out.length} บัญชี)`);
}
if (!APPLY) console.log("dry-run — เพิ่ม --apply เพื่อทำจริง");
