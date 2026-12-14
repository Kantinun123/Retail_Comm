/* ดึงไฟล์กลุ่ม Line (bot sentiment) จากโฟลเดอร์ Google Drive แล้วนำเข้าด้วย import-line-groups.mjs
   - โฟลเดอร์: env LINE_GROUPS_GDRIVE_FOLDER_ID (แชร์แบบ "ทุกคนที่มีลิงก์ดูได้") ; อ่านรายชื่อไฟล์จากหน้า embeddedfolderview
   - "ลงทะเบียนแล้ว" -> register : ทีมวางไฟล์แยกรายสัปดาห์ (..._07_ธันวาคม_-_13_ธันวาคม_2569.xlsx) บางไฟล์สะสมซ้ำกับไฟล์ก่อน
     -> ดึง **ทุกไฟล์** มารวมเป็นชีตเดียว ตัดแถวที่เหมือนกันทุกช่อง (เดิมเลือกไฟล์ล่าสุดไฟล์เดียว ทำให้สัปดาห์ก่อนหายตั้งแต่ 9 ธ.ค. 69)
   - "ยังไม่ลงทะเบียน" -> not_register : เลือกไฟล์ล่าสุดไฟล์เดียว (ไฟล์นี้ไม่มีเลขงาน import ไม่ใช้จับคู่)
   - บันทึกเป็นชื่อคงที่ gdrive_group_register.xlsx / gdrive_group_not_register.xlsx ในโฟลเดอร์เดิม
     -> นำเข้าแทนที่ชุดเดิมทุกครั้ง (line_group_entries แทนที่ตามชื่อไฟล์) ไม่เกิดชุดซ้ำ
   - เนื้อไฟล์ไม่เปลี่ยน (sha256 ของทุกไฟล์) = ไม่นำเข้า ; --force = นำเข้าแม้ไม่เปลี่ยน
   - exit 2 = guard: จำนวนไฟล์ "ลงทะเบียนแล้ว" น้อยกว่ารอบก่อน (ไฟล์ถูกลบ/ย้าย) หรือ guard ของ import-line-groups (ข้อมูลลดผิดปกติ)
     -> sync-runner บันทึก guard ไม่อัปเดต state รอบหน้าลองใหม่ ; ตั้งใจลบไฟล์จริง = รันเองด้วย --force
   ใช้: node scripts/sync-line-groups-gdrive.mjs [--apply] [--force] [--out <ไฟล์>] (--out = เขียนไฟล์รวมไว้ตรวจ ไม่นำเข้า) */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import * as XLSX from "xlsx";

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const DIR = "commission-app/ข้อมูลการ Add กลุ่ม Line";
const STATE = `${DIR}/.gdrive-state.json`;
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const FOLDER = env.LINE_GROUPS_GDRIVE_FOLDER_ID;
if (!FOLDER) { console.error("ไม่มี LINE_GROUPS_GDRIVE_FOLDER_ID ใน .env"); process.exit(1); }
if (!existsSync(DIR)) { console.error(`ไม่พบโฟลเดอร์ ${DIR}`); process.exit(1); }

/* ---------- 1) รายชื่อไฟล์ในโฟลเดอร์ ---------- */
const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(FOLDER)}`, { redirect: "follow" });
if (!res.ok) { console.error(`อ่านโฟลเดอร์ไม่ได้ (HTTP ${res.status}) — ตรวจว่าโฟลเดอร์แชร์แบบทุกคนที่มีลิงก์`); process.exit(1); }
const html = await res.text();
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const files = [...html.matchAll(/href="https:\/\/drive\.google\.com\/file\/d\/([\w-]+)[^"]*"[\s\S]*?flip-entry-title">([^<]+)</g)].map((m) => ({ id: m[1], name: decode(m[2]).trim() }));
if (!files.length) { console.error("ไม่พบไฟล์ในโฟลเดอร์ (โฟลเดอร์ว่าง หรือ Google เปลี่ยนหน้าเว็บ)"); process.exit(1); }

/* วันสิ้นสุดจากชื่อไฟล์ "..._-_22_พฤศจิกายน_2569" -> เรียงหาไฟล์ล่าสุด (ไม่มีวันที่ = 0) */
const TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const endDate = (name) => {
  const all = [...name.matchAll(/(\d{1,2})[_\s]+([ก-๙]+)[_\s]+(\d{4})/g)].map((m) => {
    const mo = TH_MONTH.indexOf(m[2]);
    return mo < 0 ? 0 : (Number(m[3]) - 543) * 10000 + (mo + 1) * 100 + Number(m[1]);
  });
  return all.length ? Math.max(...all) : 0;
};
const kindOf = (name) => (!/\.xlsx$/i.test(name) ? null : /ยังไม่ลงทะเบียน|not[_\s-]?regist/i.test(name) ? "not_register" : /ลงทะเบียน|regist/i.test(name) ? "register" : null);
const registers = files.filter((f) => kindOf(f.name) === "register").sort((a, b) => endDate(a.name) - endDate(b.name) || a.name.localeCompare(b.name));
let notReg = null;
for (const f of files) {
  const k = kindOf(f.name);
  if (!k) { console.log(`  ข้าม ${f.name}`); continue; }
  if (k === "not_register" && (!notReg || endDate(f.name) > endDate(notReg.name))) notReg = f;
}
if (!registers.length) { console.error("ไม่พบไฟล์ 'กลุ่มที่ลงทะเบียนแล้ว' ในโฟลเดอร์ — ไม่นำเข้า"); process.exit(1); }

/* ---------- 2) ดาวน์โหลด + เทียบกับครั้งก่อน ---------- */
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const prevCount = state.register?.files?.length ?? 0;
if (registers.length < prevCount && !FORCE) {
  console.error(`ไฟล์ 'กลุ่มที่ลงทะเบียนแล้ว' เหลือ ${registers.length} ไฟล์ (รอบก่อน ${prevCount}) — ไม่นำเข้า ; ถ้าทีมตั้งใจลบไฟล์ ให้รันเองด้วย --apply --force`);
  process.exit(2);
}
async function download(f) {
  const r = await fetch(`https://drive.google.com/uc?export=download&id=${f.id}`, { redirect: "follow" });
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok || buf[0] !== 0x50 || buf[1] !== 0x4b) { console.error(`ดาวน์โหลด ${f.name} ไม่ได้ (HTTP ${r.status}, ไม่ใช่ไฟล์ Excel)`); process.exit(1); }
  return buf;
}
const shaOf = (buf) => createHash("sha256").update(buf).digest("hex");
let changed = false;
const next = { ...state };
const now = new Date().toISOString();

/* register: รวมทุกไฟล์เป็นชีตเดียว (หัวคอลัมน์ตามไฟล์แรก + คอลัมน์ใหม่ต่อท้าย) ตัดแถวซ้ำทุกช่อง */
const regFiles = [];
const head = [];
const seen = new Set();
const rows = [];
for (const f of registers) {
  const buf = await download(f);
  const wb = XLSX.read(buf);
  // raw:false = ข้อความตามที่แสดงในไฟล์ (เหมือนตัวอ่านใน line-groups-compute) -> รวมแล้วอ่านกลับได้ค่าเดิม
  const recs = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
  let added = 0;
  for (const r of recs) {
    for (const k of Object.keys(r)) if (!head.includes(k)) head.push(k);
    const key = JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
    if (seen.has(key)) continue;
    seen.add(key); rows.push(r); added++;
  }
  regFiles.push({ name: f.name, id: f.id, sha: shaOf(buf), rows: recs.length, added });
  console.log(`  • ${f.name}: ${recs.length} แถว (ใหม่ ${added})`);
}
const regSha = shaOf(Buffer.from(JSON.stringify(regFiles.map((x) => [x.id, x.sha]))));
const regSame = state.register?.sha === regSha;
console.log(`${regSame ? "=" : "*"} register: รวม ${registers.length} ไฟล์ -> ${rows.length} แถว (ตัดแถวซ้ำ ${regFiles.reduce((s, x) => s + x.rows, 0) - rows.length})${regSame ? " ไม่เปลี่ยน" : " มีการเปลี่ยนแปลง"}`);
if (!regSame) changed = true;
const merged = () => {
  const out = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(out, XLSX.utils.json_to_sheet(rows, { header: head }), "data");
  return XLSX.write(out, { type: "buffer", bookType: "xlsx" });
};
const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
if (OUT) { writeFileSync(OUT, merged()); console.log(`เขียนไฟล์รวมไว้ที่ ${OUT} (ไม่นำเข้า ไม่บันทึกสถานะ)`); process.exit(0); }
if (APPLY) writeFileSync(`${DIR}/gdrive_group_register.xlsx`, merged());
next.register = { sha: regSha, files: regFiles.map(({ name, id, sha, rows: n }) => ({ name, id, sha, rows: n })), rows: rows.length, at: now };

if (notReg) {
  const buf = await download(notReg);
  const sha = shaOf(buf);
  const same = state.not_register?.sha === sha;
  console.log(`${same ? "=" : "*"} not_register: ${notReg.name} (${(buf.length / 1024).toFixed(0)} KB)${same ? " ไม่เปลี่ยน" : " มีการเปลี่ยนแปลง"}`);
  if (!same) changed = true;
  if (APPLY) writeFileSync(`${DIR}/gdrive_group_not_register.xlsx`, buf);
  next.not_register = { sha, name: notReg.name, id: notReg.id, at: now };
}
if (!changed && !FORCE) { console.log("ไม่มีไฟล์เปลี่ยน — ไม่นำเข้า"); process.exit(0); }
if (!APPLY) { console.log("dry-run — เพิ่ม --apply เพื่อดาวน์โหลดและนำเข้า"); process.exit(0); }

/* ---------- 3) นำเข้าด้วยสคริปต์เดิม (เฉพาะไฟล์ในโฟลเดอร์ ไม่อ่านไฟล์ Rudy) ---------- */
const run = spawnSync(process.execPath, ["--max-old-space-size=8192", "scripts/import-line-groups.mjs", "--no-win", "--dir", DIR, "--apply"], { stdio: "inherit" });
if (run.status !== 0) process.exit(run.status ?? 1); // ไม่บันทึก state -> รอบหน้าลองใหม่
writeFileSync(STATE, JSON.stringify(next, null, 2));
console.log("บันทึกสถานะแล้ว");
