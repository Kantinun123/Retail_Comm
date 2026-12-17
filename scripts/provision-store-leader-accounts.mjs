/* สร้างบัญชีส่วนตัวของ ผู้บริหารร้าน (store_exec) + ผู้จัดการร้าน (store_mgr)
   -------------------------------------------------------------
   - กลุ่ม: sale_reps position in (store_exec, store_mgr), is_active, อยู่ในร้านที่ active  (--only=SR0001,SR0002 จำกัดรายคนได้)
   - ชื่อผู้ใช้ = รหัสพนักงาน (เช่น SR0201) -> อีเมลภายใน sr0201@retail-comm.local ; role = sales + rep_code
     (ร้านอ่านจาก sale_reps ปัจจุบัน) ; status approved ; must_change_password = true
   - ไม่ได้ให้สิทธิ์ดูข้อมูลร้านอัตโนมัติ: Admin เปิดรายคนเองในแผง "สิทธิ์ข้อมูลและผลประโยชน์" (store_view_access)
   - คนที่มีบัญชีแล้ว (role sales + rep_code เดียวกัน) -> ข้าม (ไม่รีเซ็ตรหัส) เว้นแต่ --reset
   - ไฟล์แจกรหัส: commission-app/accounts-<date>/Leaders/ผู้บริหาร_ผู้จัดการร้าน[_รอบ<เวลา>].xlsx (gitignored, มีรหัสผ่าน)
   DRY RUN: node scripts/provision-store-leader-accounts.mjs
   APPLY:   node scripts/provision-store-leader-accounts.mjs --apply [--reset] [--only=SR0201,SR0202]
*/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";
const APPLY = process.argv.includes("--apply");
const RESET = process.argv.includes("--reset");
const ONLY = (process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
const DOMAIN = "retail-comm.local";
const LOGIN_URL = "https://retail-comm.vercel.app/";
const POS_LABEL = { store_exec: "ผู้บริหารร้าน", store_mgr: "ผู้จัดการร้าน" };
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const die = (msg) => { console.error(msg); process.exit(1); };
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const tempPassword = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join("");

const { data: dealers, error: dErr } = await sb.from("dealers").select("code,name,is_active").eq("is_active", true);
if (dErr) die(dErr.message);
const dealerByCode = new Map(dealers.map((d) => [d.code, d]));
const { data: reps, error: rErr } = await sb.from("sale_reps").select("rep_code,name,nickname,position,dealer_code,is_active,store_view_access").in("position", ["store_exec", "store_mgr"]);
if (rErr) die(rErr.message);
const { data: profiles, error: pErr } = await sb.from("profiles").select("id,role,rep_code,is_test");
if (pErr) die(pErr.message);
const users = [];
for (let page = 1; ; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) die(error.message);
  users.push(...data.users);
  if (data.users.length < 1000) break;
}
const userByEmail = new Map(users.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u]));

const targets = reps
  .filter((r) => r.is_active && dealerByCode.has(r.dealer_code) && (!ONLY.length || ONLY.includes(r.rep_code.toUpperCase())))
  .sort((a, b) => a.dealer_code.localeCompare(b.dealer_code) || a.position.localeCompare(b.position) || a.rep_code.localeCompare(b.rep_code));
const plan = targets.map((r) => {
  const email = `${r.rep_code.toLowerCase()}@${DOMAIN}`;
  const prof = profiles.find((p) => !p.is_test && p.role === "sales" && p.rep_code === r.rep_code);
  const existing = userByEmail.get(email);
  // กันชนกับบัญชีอื่นที่ใช้อีเมลนี้แต่ไม่ใช่คนเดียวกัน
  const action = prof ? (RESET ? "reset" : "skip") : existing ? "attach" : "create";
  return { rep: r, dealer: dealerByCode.get(r.dealer_code), username: r.rep_code.toUpperCase(), email, action, userId: prof?.id ?? existing?.id };
});
const cnt = {};
plan.forEach((p) => (cnt[p.action] = (cnt[p.action] ?? 0) + 1));
console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
const skippedInactive = reps.filter((r) => !(r.is_active && dealerByCode.has(r.dealer_code))).length;
console.log(`ผู้บริหาร/ผู้จัดการร้านทั้งหมด ${reps.length} คน · เข้าเกณฑ์ (active + ร้าน active) ${plan.length} คน · ข้าม ${skippedInactive} คน (พักงาน/ร้านปิด)`);
console.log("แผน:", JSON.stringify(cnt));
for (const p of plan) console.log(`  ${p.action.padEnd(6)} ${p.username} ${p.rep.name} (${POS_LABEL[p.rep.position]}) · ${p.dealer.code} ${p.dealer.name}`);
if (!APPLY) { console.log("\n(DRY RUN) เพิ่ม --apply เพื่อทำจริง"); process.exit(0); }

const now = new Date().toISOString();
const done = [];
for (const p of plan) {
  if (p.action === "skip") continue;
  const pwd = tempPassword();
  const fullName = p.rep.nickname ? `${p.rep.name} (${p.rep.nickname})` : p.rep.name;
  try {
    let id = p.userId;
    if (p.action === "create") {
      const { data: created, error } = await sb.auth.admin.createUser({ email: p.email, password: pwd, email_confirm: true, user_metadata: { full_name: fullName } });
      if (error) throw error;
      id = created.user.id;
    } else {
      const { error } = await sb.auth.admin.updateUserById(id, { password: pwd, ban_duration: "none" });
      if (error) throw error;
    }
    const { error: e2 } = await sb
      .from("profiles")
      .update({ role: "sales", rep_code: p.rep.rep_code, dealer_code: p.rep.dealer_code, full_name: fullName, status: "approved", must_change_password: true, approved_at: now })
      .eq("id", id);
    if (e2) {
      if (p.action === "create") await sb.auth.admin.deleteUser(id); // ไม่ให้เหลือ auth user ค้าง
      throw e2;
    }
    done.push({ ...p, password: pwd });
  } catch (e) {
    console.error(`  ผิดพลาด ${p.username}: ${e.message}`);
  }
}
console.log(`สำเร็จ ${done.length}/${plan.filter((p) => p.action !== "skip").length}`);
if (!done.length) process.exit(0);

const stamp = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
const hhmm = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(11, 16).replace(":", "");
const dir = `commission-app/accounts-${stamp}/Leaders`;
mkdirSync(dir, { recursive: true });
// วันเดียวกันรันหลายรอบ: ห้ามเขียนทับไฟล์รอบก่อน
const file = `${dir}/ผู้บริหาร_ผู้จัดการร้าน${existsSync(`${dir}/ผู้บริหาร_ผู้จัดการร้าน.xlsx`) ? `_รอบ${hhmm}` : ""}.xlsx`;
const note = [
  [`เข้าใช้งานที่: ${LOGIN_URL}`],
  ["ชื่อผู้ใช้ = รหัสพนักงาน (พิมพ์เล็กหรือใหญ่ก็ได้) · เข้าครั้งแรกระบบจะให้ตั้งรหัสผ่านใหม่ (อย่างน้อย 8 ตัว)"],
  ["สิทธิ์ดูข้อมูลร้านเปิดโดย Admin เป็นรายคน · ไฟล์นี้มีรหัสผ่าน ห้ามส่งต่อในกลุ่มแชตสาธารณะ ส่งให้รายคน"],
  [],
];
const header = ["รหัสร้าน", "ชื่อร้าน", "ตำแหน่ง", "ชื่อ-นามสกุล", "ชื่อเล่น", "ชื่อผู้ใช้", "รหัสผ่านชั่วคราว"];
const rows = done.map((p) => [p.dealer.code, p.dealer.name, POS_LABEL[p.rep.position], p.rep.name, p.rep.nickname ?? "", p.username, p.password]);
const ws = XLSX.utils.aoa_to_sheet([...note, header, ...rows]);
ws["!cols"] = [{ wch: 10 }, { wch: 40 }, { wch: 14 }, { wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 16 }];
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "ผู้บริหาร-ผู้จัดการร้าน");
writeFileSync(file, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log(`ไฟล์แจกรหัส: ${file}`);
