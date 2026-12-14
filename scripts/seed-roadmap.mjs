// ใส่แผนตั้งต้น Project Timeline 2027 (src/lib/roadmap/data.ts) ลง roadmap_items / roadmap_ideas — ครั้งเดียว
//   node scripts/seed-roadmap.mjs          -> dry-run
//   node scripts/seed-roadmap.mjs --apply  -> ใส่ (หยุดถ้ามีแผนปีนี้อยู่แล้ว ไม่ทับของที่แก้บนหน้าจอ)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { SEED_IDEAS, SEED_ITEMS, YEAR } from "../src/lib/roadmap/data.ts";
const env = {};
for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const items = SEED_ITEMS.map((i) => ({ id: i.id, year: YEAR, title: i.title, detail: i.detail ?? null, kind: i.kind, stream: i.stream, roles: i.roles, pillar: i.pillar ?? null, start_m: i.start, end_m: i.end, status: i.status, progress: i.progress, slips: 0, updated_by: "seed" }));
const ideas = SEED_IDEAS.map((d) => ({ year: YEAR, text: d.text, from_name: d.from, role: d.role, month: d.month }));
console.log(`แผน ${items.length} งาน · ไอเดีย ${ideas.length} ข้อ · ปี ${YEAR}`);
if (!process.argv.includes("--apply")) { console.log("(dry-run) ใส่จริงใช้ --apply"); process.exit(0); }
const { count } = await sb.from("roadmap_items").select("id", { count: "exact", head: true }).eq("year", YEAR);
if (count) { console.log(`มีแผนปี ${YEAR} อยู่แล้ว ${count} งาน — ไม่ใส่ซ้ำ`); process.exit(0); }
const { error } = await sb.from("roadmap_items").insert(items);
if (error) throw error;
const { error: e2 } = await sb.from("roadmap_ideas").insert(ideas);
if (e2) throw e2;
console.log("ใส่แล้ว");
