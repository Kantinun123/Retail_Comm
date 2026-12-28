/* บัญชีทีมแจ้งทำแบบประมาณการ Model GT (26 ธ.ค. 69): SE ณุ (gt_se) + วางบิล เก๋ (gt_billing)
   - ชื่อผู้ใช้ = อีเมล ; ผู้ใช้ที่มีอยู่แล้ว (อีเมลเดียวกัน): ข้าม เว้นแต่ --reset (ออกรหัสชั่วคราวใหม่) ; ไม่เปลี่ยน role ของ admin
   - ทุกบัญชีใหม่ must_change_password ; ไฟล์รหัสผ่าน commission-app/accounts-<date>/GT_Team.xlsx (gitignored)
   - ห้ามแจกรหัสจนกว่าแอปรองรับ role gt_se / gt_billing (ยังไม่ทำหน้าจอ)
   DRY RUN: node scripts/provision-gt-team.mjs   APPLY: --apply [--reset] */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";
const APPLY = process.argv.includes("--apply");
const RESET = process.argv.includes("--reset");
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEAM = [
  { email: "vissanka@scg.com", role: "gt_se", name: "วิษณุ คณารักษ์ (ณุ)", phone: "096-661-3316", label: "SE ผู้ทำแบบประมาณการ GT (ทั้งประเทศ)" },
  { email: "tarinpor@scg.com", role: "gt_billing", name: "ธรินพร สุนทรพิพิธ (เก๋)", phone: "089-813-1804", label: "วางบิลค่าทำแบบ GT" },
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
  const action = !u ? "create" : prof?.role === "admin" ? "skip-admin" : RESET || prof?.role !== t.role ? "update" : "skip";
  console.log(`${action} ${t.email} -> ${t.role}`);
  if (!APPLY) continue;
  if (action.startsWith("skip")) continue;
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
  const { error } = await sb.from("profiles").update({ role: t.role, full_name: t.name, phone: t.phone, status: "approved", must_change_password: true, approved_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    if (!u) await sb.auth.admin.deleteUser(id);
    throw error;
  }
  out.push([t.label, t.name, t.phone, t.email, password]);
}
if (APPLY && out.length) {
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
  ws["!cols"] = [{ wch: 36 }, { wch: 28 }, { wch: 14 }, { wch: 26 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "GT Team");
  writeFileSync(`${dir}/GT_Team.xlsx`, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  console.log(`ไฟล์: ${dir}/GT_Team.xlsx (${out.length} บัญชี)`);
}
if (!APPLY) console.log("dry-run — เพิ่ม --apply เพื่อทำจริง");
