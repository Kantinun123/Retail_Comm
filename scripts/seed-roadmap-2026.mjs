// ใส่ประวัติปี 2026 (งานที่ขึ้นจริงแล้ว) ลง roadmap_items — ครั้งเดียว ; รหัสต่อจากงานที่มี (R###)
//   node scripts/seed-roadmap-2026.mjs          -> dry-run (แสดงรายการ)
//   node scripts/seed-roadmap-2026.mjs --apply  -> ใส่ (หยุดถ้ามีงานที่เริ่มในปี 2026 อยู่แล้ว ไม่ใส่ซ้ำ)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { HISTORY_2026 } from "../src/lib/roadmap/data.ts";
const env = {};
for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
for (const i of HISTORY_2026) console.log(`  ${i.start} – ${i.end} · สาย ${i.stream} · ${i.status} · ${i.title}`);
console.log(`ประวัติ 2026: ${HISTORY_2026.length} งาน`);
if (!process.argv.includes("--apply")) { console.log("(dry-run) ใส่จริงใช้ --apply"); process.exit(0); }
const { count } = await sb.from("roadmap_items").select("id", { count: "exact", head: true }).gte("start_date", "2026-01-01").lte("start_date", "2026-12-31");
if (count) { console.log(`มีงานปี 2026 อยู่แล้ว ${count} งาน — ไม่ใส่ซ้ำ`); process.exit(0); }
const { data: all, error: e0 } = await sb.from("roadmap_items").select("id");
if (e0) throw e0;
let max = Math.max(0, ...all.map((x) => Number(String(x.id).slice(1)) || 0));
const rows = HISTORY_2026.map((i) => ({
  id: `R${String(++max).padStart(3, "0")}`, year: Number(i.start.slice(0, 4)), title: i.title, detail: i.detail ?? null, kind: i.kind, stream: i.stream, roles: i.roles, pillar: i.pillar ?? null,
  start_date: i.start, end_date: i.end, start_m: Number(i.start.slice(5, 7)), end_m: Number(i.end.slice(5, 7)), status: i.status, progress: i.progress, slips: 0, updated_by: "seed-2026",
}));
const { error } = await sb.from("roadmap_items").insert(rows);
if (error) throw error;
console.log(`ใส่แล้ว ${rows.length} งาน (${rows[0].id} – ${rows.at(-1).id})`);
