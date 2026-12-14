// ใส่แผนตั้งต้น Project Timeline 2027 (src/lib/roadmap/data.ts) ลง roadmap_items / roadmap_ideas — ครั้งเดียว (ใส่ไปแล้ว 14 ธ.ค. 69)
//   node scripts/seed-roadmap.mjs          -> dry-run
//   node scripts/seed-roadmap.mjs --apply  -> ใส่ (หยุดถ้ามีแผนปี 2027 อยู่แล้ว ไม่ทับของที่แก้บนหน้าจอ)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { SEED_IDEAS, SEED_ITEMS } from "../src/lib/roadmap/data.ts";
const env = {};
for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const row = (i) => ({ id: i.id, year: Number(i.start.slice(0, 4)), title: i.title, detail: i.detail ?? null, kind: i.kind, stream: i.stream, roles: i.roles, pillar: i.pillar ?? null,
  start_date: i.start, end_date: i.end, start_m: Number(i.start.slice(5, 7)), end_m: Number(i.end.slice(5, 7)), status: i.status, progress: i.progress, slips: 0, updated_by: "seed" });
const items = SEED_ITEMS.map(row);
const ideas = SEED_IDEAS.map((d) => ({ year: 2027, month: 1, text: d.text, from_name: d.from, role: d.role }));
console.log(`แผน ${items.length} งาน · ไอเดีย ${ideas.length} ข้อ`);
if (!process.argv.includes("--apply")) { console.log("(dry-run) ใส่จริงใช้ --apply"); process.exit(0); }
const { count } = await sb.from("roadmap_items").select("id", { count: "exact", head: true }).gte("start_date", "2027-01-01").lte("start_date", "2027-12-31");
if (count) { console.log(`มีแผนปี 2027 อยู่แล้ว ${count} งาน — ไม่ใส่ซ้ำ`); process.exit(0); }
const { error } = await sb.from("roadmap_items").insert(items);
if (error) throw error;
const { error: e2 } = await sb.from("roadmap_ideas").insert(ideas);
if (e2) throw e2;
console.log("ใส่แล้ว");
