/* นำเข้าไฟล์ BA รายเดือนอัตโนมัติ: วางโฟลเดอร์เดือนใหม่ (หรือแก้ไฟล์ในโฟลเดอร์เดิม) แล้วระบบนำเข้าเอง
   - โฟลเดอร์หลัก: commission-app/BA Incentive_พนักงาน/<เดือน>/  (ไฟล์ I-*.xlsx)
                   commission-app/BA Profit Share_ร้านค้า/<เดือน>/  (ไฟล์ P-*.xlsx) — อ่านโฟลเดอร์ย่อยด้วย (เช่น drive-download-...)
   - ต่อโฟลเดอร์เดือน: ลายเซ็น = ชื่อ + ขนาด + เวลาแก้ไขของทุกไฟล์ ; เปลี่ยนจากรอบก่อน = รัน import-ba-monthly.mjs --apply --guard
   - ไฟล์เพิ่งเปลี่ยน < 3 นาที (ยังคัดลอก/แตก zip ไม่เสร็จ) = รอรอบหน้า
   - guard (exit 2): ไฟล์อ่านไม่ได้ / ยอดเดือนเดิมลดเกิน 30% -> ไม่นำเข้า ไม่บันทึกลายเซ็น (รอบหน้าลองใหม่ — แก้ไฟล์หรือรันเองด้วย --apply)
   - สถานะ: logs/ba-monthly-state.json
   ใช้: node scripts/sync-ba-monthly.mjs            (ดูว่าจะนำเข้าอะไร ไม่เขียน)
        node scripts/sync-ba-monthly.mjs --apply    (นำเข้าโฟลเดอร์ที่เปลี่ยน)
        node scripts/sync-ba-monthly.mjs --baseline (บันทึกลายเซ็นปัจจุบันโดยไม่นำเข้า — ใช้ครั้งแรก เพราะเดือนเดิมนำเข้าไว้แล้ว) */
import { readdirSync, statSync, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import { spawnSync } from "node:child_process";

const APPLY = process.argv.includes("--apply");
const BASELINE = process.argv.includes("--baseline");
const SETTLE_MS = 3 * 60 * 1000;
const STATE = "logs/ba-monthly-state.json";
const BASES = [
  { kind: "incentive", dir: "commission-app/BA Incentive_พนักงาน", prefix: /^I-/i },
  { kind: "profit", dir: "commission-app/BA Profit Share_ร้านค้า", prefix: /^P-/i },
];
const listFiles = (dir, prefix) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  const st = statSync(p);
  return st.isDirectory() ? listFiles(p, prefix) : prefix.test(n) && /\.xlsx?$/i.test(n) && !n.startsWith("~$") ? [{ p, st }] : [];
});

mkdirSync("logs", { recursive: true });
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));
const out = [];
let guard = 0, failed = 0, imported = 0;
for (const b of BASES) {
  if (!existsSync(b.dir)) { console.log(`– ไม่พบโฟลเดอร์ ${b.dir}`); continue; }
  for (const month of readdirSync(b.dir)) {
    const dir = join(b.dir, month);
    if (!statSync(dir).isDirectory()) continue;
    const files = listFiles(dir, b.prefix);
    if (!files.length) continue;
    const key = `${b.kind}:${month}`;
    const sig = files.map((f) => `${basename(f.p)}|${f.st.size}|${Math.round(f.st.mtimeMs)}`).sort().join("\n");
    if (state[key]?.sig === sig) continue;
    const newest = Math.max(...files.map((f) => f.st.mtimeMs));
    if (Date.now() - newest < SETTLE_MS) { out.push(`… ${key}: ไฟล์เพิ่งเปลี่ยน รอรอบหน้า`); continue; }
    if (BASELINE) { state[key] = { sig, files: files.length, at: new Date().toISOString(), baseline: true }; out.push(`= ${key}: บันทึกลายเซ็น ${files.length} ไฟล์ (ไม่นำเข้า)`); continue; }
    if (!APPLY) { out.push(`* ${key}: ${files.length} ไฟล์ เปลี่ยน -> จะนำเข้า`); continue; }
    const r = spawnSync(process.execPath, ["scripts/import-ba-monthly.mjs", "--kind", b.kind, "--dir", dir, "--apply", "--guard"], { encoding: "utf8" });
    const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
    const line = (re) => text.split(/\r?\n/).find((l) => re.test(l))?.trim();
    if (r.status === 0) {
      state[key] = { sig, files: files.length, at: new Date().toISOString() };
      save();
      imported++;
      out.push(`✓ ${key}: ${line(/→\s*ใหม่/) ?? "นำเข้าแล้ว"}`);
    } else if (r.status === 2) {
      guard++;
      out.push(`⚠ ${key}: ${line(/^GUARD/) ?? "guard"}`);
    } else {
      failed++;
      out.push(`✗ ${key}: ${(line(/ไม่สำเร็จ|Error|ระบุเดือนไม่ได้/) ?? `exit ${r.status}`).slice(0, 200)}`);
    }
  }
}
if (BASELINE) save();
console.log(out.length ? out.join("\n") : "ไม่มีโฟลเดอร์ BA ที่เปลี่ยน");
console.log(`สรุป: นำเข้า ${imported} · guard ${guard} · ผิดพลาด ${failed}${!APPLY && !BASELINE ? " (ดูอย่างเดียว)" : ""}`);
process.exit(failed ? 1 : guard ? 2 : 0);
