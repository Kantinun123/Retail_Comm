/* สร้างบัญชีผู้ดูแลแอป (role app_owner) : ทีมโย 1 คน + ทีม SSS 4 คน
   -------------------------------------------------------------
   - login ด้วยอีเมลจริง @scg.com + รหัสชั่วคราว (หน้า /auth/email) ; role = app_owner ; status approved ; must_change_password = true
   - เพิ่มแถวใน app_owners (user_id, team, nick) : yo = ทีมโย, sss = ทีม SSS (กดรับงานแบบ BOQ)
   - คนที่มีอีเมลนี้อยู่แล้วและ role อื่น (เช่น Area) -> ไม่แตะ role (แสดงเตือน) ; คนที่มีบัญชี app_owner อยู่แล้ว -> ข้าม (ไม่รีเซ็ตรหัส) เว้นแต่ --reset
   - ไฟล์แจกรหัส: commission-app/accounts-<date>/App_Owners.xlsx (gitignored, มีรหัสผ่าน ห้าม commit)
   DRY RUN: node scripts/provision-app-owners.mjs
   APPLY:   node scripts/provision-app-owners.mjs --apply [--reset]
*/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const RESET = process.argv.includes("--reset");
const LOGIN_URL = "https://retail-comm.vercel.app/auth/email";
const PEOPLE = [
  { email: "gunkanip@scg.com", name: "กันต์กนิษฐ์ พันโภคา", nick: "โย", phone: "092-246-6685", team: "yo", note: "ทีมโย (CRM / Rudy / Speedy / Roof Smart Design)" },
  { email: "kittilam@scg.com", name: "กฤติน ละม้ายกุล", nick: "จัส", phone: "089-268-9089", team: "sss", note: "ทีม SSS · ดูแลภาคเหนือ + ใต้ (ป้ายแนะนำ)" },
  { email: "kantiyap@scg.com", name: "กัณติยา ภูชฎาภิรมย์", nick: "ไอซ์", phone: "062-989-4544", team: "sss", note: "ทีม SSS · ดูแลภาคตะวันออก + ตะวันตก (ป้ายแนะนำ)" },
  { email: "worapiin@scg.com", name: "วรพิชชา อินทอง", nick: "แพน", phone: "096-108-4127", team: "sss", note: "ทีม SSS · ดูแลภาคนครหลวง + กลาง (ป้ายแนะนำ)" },
  { email: "nattayut@scg.com", name: "นัฐพล ยุตรัตน์", nick: "ตี๋", phone: "083-473-0319", team: "sss", note: "ทีม SSS · ดูแลภาคอีสาน 1 + 2 (ป้ายแนะนำ)" },
];

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const die = (msg) => { console.error(msg); process.exit(1); };
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const tempPassword = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join("");

const users = [];
for (let page = 1; ; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) die(error.message);
  users.push(...data.users);
  if (data.users.length < 1000) break;
}
const userByEmail = new Map(users.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u]));
const { data: profs, error: pErr } = await sb.from("profiles").select("id,role,status").in("id", users.map((u) => u.id));
if (pErr) die(pErr.message);
const profBy = new Map(profs.map((p) => [p.id, p]));
const { data: owners, error: oErr } = await sb.from("app_owners").select("user_id,team");
if (oErr) die(oErr.message);

const plan = PEOPLE.map((p) => {
  const u = userByEmail.get(p.email);
  const prof = u ? profBy.get(u.id) : null;
  let action = "create";
  if (u) action = prof?.role === "app_owner" ? (RESET ? "reset" : "owner-only") : prof?.role && prof.role !== "app_owner" ? "conflict" : "attach";
  return { ...p, userId: u?.id ?? null, existingRole: prof?.role ?? null, action };
});
console.log(APPLY ? "================ APPLY ================" : "================ DRY RUN ================");
for (const p of plan) console.log(`  ${p.action.padEnd(10)} ${p.email.padEnd(20)} ${p.nick.padEnd(5)} ทีม ${p.team}${p.existingRole ? ` (role เดิม: ${p.existingRole})` : ""}`);
if (plan.some((p) => p.action === "conflict")) console.log("\n! conflict = อีเมลนี้มีบัญชี role อื่นอยู่แล้ว สคริปต์จะไม่แก้ role (ต้องตัดสินใจเอง)");
if (!APPLY) { console.log("\n(DRY RUN) เพิ่ม --apply เพื่อทำจริง"); process.exit(0); }

const now = new Date().toISOString();
const done = [];
for (const p of plan) {
  if (p.action === "conflict") continue;
  let id = p.userId;
  let pwd = null;
  try {
    if (p.action === "create" || p.action === "attach" || p.action === "reset") {
      pwd = tempPassword();
      if (p.action === "create") {
        const { data, error } = await sb.auth.admin.createUser({ email: p.email, password: pwd, email_confirm: true, user_metadata: { full_name: p.name } });
        if (error) throw error;
        id = data.user.id;
      } else {
        const { error } = await sb.auth.admin.updateUserById(id, { password: pwd, ban_duration: "none" });
        if (error) throw error;
      }
      const { error: e2 } = await sb.from("profiles").update({ role: "app_owner", status: "approved", full_name: p.name, phone: p.phone, must_change_password: true, approved_at: now }).eq("id", id);
      if (e2) { if (p.action === "create") await sb.auth.admin.deleteUser(id); throw e2; }
    }
    const has = owners.some((o) => o.user_id === id && o.team === p.team);
    if (!has) {
      const { error: e3 } = await sb.from("app_owners").insert({ user_id: id, team: p.team, nick: p.nick, active: true });
      if (e3) throw e3;
    } else {
      await sb.from("app_owners").update({ nick: p.nick, active: true }).eq("user_id", id).eq("team", p.team);
    }
    done.push({ ...p, password: pwd });
  } catch (e) {
    console.error(`  ผิดพลาด ${p.email}: ${e.message}`);
  }
}
console.log(`สำเร็จ ${done.length}/${plan.filter((p) => p.action !== "conflict").length}`);
const stamp = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
const dir = `commission-app/accounts-${stamp}`;
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
const rows = [["ชื่อ", "ชื่อเล่น", "ทีม", "ชื่อผู้ใช้ (อีเมล)", "รหัสผ่านชั่วคราว", "เข้าใช้งาน", "หมายเหตุ"], ...done.map((d) => [d.name, d.nick, d.team === "yo" ? "ทีมโย" : "ทีม SSS", d.email, d.password ?? "ใช้รหัสเดิม (ไม่ได้รีเซ็ต)", LOGIN_URL, d.note])];
const ws = XLSX.utils.aoa_to_sheet(rows);
ws["!cols"] = [{ wch: 26 }, { wch: 8 }, { wch: 10 }, { wch: 24 }, { wch: 18 }, { wch: 40 }, { wch: 50 }];
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "ผู้ดูแลแอป");
const out = `${dir}/App_Owners.xlsx`;
writeFileSync(out, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log("ไฟล์แจกรหัส:", out);
