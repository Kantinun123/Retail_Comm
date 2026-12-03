/* HSE Rewarding · คำนวณผลใหม่อัตโนมัติหลัง sync (ใช้สูตรเดียวกับ API: src/lib/server/hse.ts)
   - ทำเฉพาะรอบที่ยังไม่ล็อก (ร่าง / ตรวจสอบ) ; ล็อกแล้ว = ข้าม ไม่แตะผล
   ใช้: node scripts/hse-recompute.mjs [--apply] */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { computeRound } from "../src/lib/server/hse.ts";

const APPLY = process.argv.includes("--apply");
const env = { ...process.env };
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: rounds, error } = await sb.from("hse_rounds").select("*").in("stage", ["draft", "review"]);
if (error) throw error;
if (!rounds.length) { console.log("ไม่มีรอบที่ต้องคำนวณ (ล็อกแล้วทั้งหมด)"); process.exit(0); }
for (const round of rounds) {
  const t = Date.now();
  const { rows, productSyncedAt } = await computeRound(sb, round);
  const total = rows.reduce((n, r) => n + r.metrics.total, 0);
  console.log(`${round.code}: ${rows.length} ร้าน · ค่าระบบรวม ${Math.round(total)} · ${Date.now() - t}ms${APPLY ? "" : " (dry-run)"}`);
  if (!APPLY) continue;
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 10) {
    const { error: e } = await sb.from("hse_results").upsert(rows.slice(i, i + 10).map((r) => ({ round_id: round.id, ...r, computed_at: now })), { onConflict: "round_id,dealer_code" });
    if (e) throw new Error(e.message);
  }
  await sb.from("hse_results").delete().eq("round_id", round.id).lt("computed_at", now);
  // ระหว่างคำนวณ ถ้ามีคนล็อกรอบไปแล้ว ไม่ต้องอัปเดตเวลาคำนวณ (ผลชุดนี้ถูกเขียนก่อนล็อก)
  await sb.from("hse_rounds").update({ computed_at: now, data_through: productSyncedAt ? productSyncedAt.slice(0, 10) : null }).eq("id", round.id).in("stage", ["draft", "review"]);
  await sb.from("hse_override_log").insert({ round_id: round.id, action: "recompute", change: `คำนวณใหม่อัตโนมัติหลัง sync ${rows.length} ร้าน`, by_email: "sync-runner" });
}
