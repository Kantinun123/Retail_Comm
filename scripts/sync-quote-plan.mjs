/* สรุปความต้องการสินค้าจากใบเสนอราคา Speedy -> qp_quotes / qp_products (หน้า /app/quote-plan)
   อินพุต: production_plan_snapshots ล่าสุด (detail.quotes + data.products ; สร้างโดย sync-production-plan.mjs)
           + export หน้าเว็บ Speedy (Modified / Created / ผู้สร้างใบ / Package / จังหวัด / อำเภอ)
           + win_contract_deposit.xlsx (ค่ามัดจำ/ค่าเตรียมการ) + sale_reps / dealers / rep_store_assignments
   ขอบเขต: ใบที่ Modify ย้อนหลัง 6 เดือน (ตั้งแต่วันที่ 1 ของเดือน) + ใบ Win ที่มีวันส่งของตั้งแต่เดือนนี้ ; Win (A/B) + ยังไม่ Win (C: กำลังเสนอ / เงียบ)
   ใบที่หลุดขอบเขต = active=false (ไม่ลบ เพราะคำตอบ/รอบเก่าอ้างถึง)
   ใช้: node --max-old-space-size=4096 scripts/sync-quote-plan.mjs [--apply] */
import * as XLSX from "xlsx";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const env = {};
for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const since = (() => { const d = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 - 5, 1)); return d.toISOString().slice(0, 10); })();

/* ---------- ชุดข้อมูลวางแผนผลิตล่าสุด ---------- */
const { data: snap, error: snapErr } = await sb.from("production_plan_snapshots").select("data, detail, created_at").order("created_at", { ascending: false }).limit(1).single();
if (snapErr) throw snapErr;
const products = new Map(snap.data.products.map((p) => [p.c, p]));

/* ---------- export หน้าเว็บ (ทุกไฟล์ในโฟลเดอร์ ; ไฟล์ใหม่ทับไฟล์เก่า) ---------- */
const dir = "commission-app/ใบเสนอราคา Speedy/Speedy วันที่ ดึงจากหน้าเว็บ/";
const web = new Map();
const mdy = (v) => { const m = String(v ?? "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return null; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return `${y}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`; };
const webFiles = readdirSync(dir).filter((f) => /\.xlsx$/i.test(f) && !f.startsWith("~$")).sort();
for (const f of webFiles) {
  const ws = XLSX.read(readFileSync(dir + f), { type: "buffer" }).Sheets["Quotation Raw Data"];
  if (!ws) continue;
  for (const r of XLSX.utils.sheet_to_json(ws, { defval: null, raw: false }))
    web.set(String(r["Quotation No."]).trim(), {
      modified: mdy(r["Modified Date"]), created: mdy(r["Created Date"]), email: String(r.Email ?? "").toLowerCase().trim(), amount: Number(r.Amount) || null,
      sol: String(r.Solution ?? "").trim() || null, pkg: String(r.Package ?? "").trim() || null, prov: String(r.Province ?? "").trim() || null, dist: String(r.District ?? "").trim() || null,
    });
}

/* ---------- พนักงาน / ร้าน / Coach / Area ---------- */
const [{ data: reps }, { data: dealers }, { data: asg }] = await Promise.all([
  sb.from("sale_reps").select("rep_code,email,position,is_active"),
  sb.from("dealers").select("code,name,model,region"),
  sb.from("rep_store_assignments").select("rep_code,dealer_code,role_in_store"),
]);
const byEmail = new Map(reps.filter((r) => r.email && r.is_active !== false).map((r) => [r.email.toLowerCase().trim(), r]));
const dealerByName = new Map(dealers.map((d) => [d.name, d]));
const coachOf = new Map(), areaOf = new Map();
for (const a of asg) { if (a.role_in_store === "coach" && !coachOf.has(a.dealer_code)) coachOf.set(a.dealer_code, a.rep_code); if (a.role_in_store === "manager" && !areaOf.has(a.dealer_code)) areaOf.set(a.dealer_code, a.rep_code); }

/* ---------- ค่ามัดจำ/ค่าเตรียมการ (win_contract_deposit.xlsx) — จับคู่ด้วยเลขโครงการ Rudy / Opp ---------- */
const DEP_FILE = "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - PRD_CSD/win_contract_deposit.xlsx";
const depBy = new Map();
if (existsSync(DEP_FILE)) {
  for (const r of XLSX.utils.sheet_to_json(XLSX.read(readFileSync(DEP_FILE), { type: "buffer" }).Sheets.Sheet1, { defval: null, raw: false })) {
    if (["lost", "reject"].includes(r.project_is_win_name)) continue;
    const v = { at: String(r.actual_installment_1_date ?? r.order_created_date ?? "").slice(0, 10) || null, amount: Number(r.plan_amount_incl_vat) || null };
    for (const k of [r.project_number, r.ref_opp]) if (k) { const o = depBy.get(k); depBy.set(k, o ? { at: o.at && v.at && o.at < v.at ? o.at : v.at ?? o.at, amount: (o.amount ?? 0) + (v.amount ?? 0) } : v); }
  }
} else console.warn("ไม่พบไฟล์ค่ามัดจำ:", DEP_FILE);

/* ---------- จัดใบ ---------- */
const clean = (c) => String(c ?? "").replace(/^(vip|คุณ|นาย|นางสาว|นาง)\s*/gi, "").trim() || null;
const out = [];
for (const q of snap.detail.quotes) {
  const w = web.get(q.ver) ?? {};
  const modified = w.modified ?? q.created ?? null;
  if (!modified || !["won", "open", "quiet"].includes(q.state)) continue;
  const needs = (q.neoJobs ?? []).map((j) => j.need).filter(Boolean).sort();
  // Win + วันส่งของตั้งแต่เดือนนี้ = ใช้เสมอ (ส่งของจริงในอนาคต) ; ที่เหลือใช้ช่วง Modify ย้อนหลัง 6 เดือน
  const futureNeed = q.state === "won" && needs.length > 0 && needs[needs.length - 1].slice(0, 7) >= today.slice(0, 7);
  if (modified < since && !futureNeed) continue;
  const kind = q.state === "won" ? (needs.length ? "A" : "B") : "C";
  const d = dealerByName.get(q.store) ?? null;
  const creator = byEmail.get(w.email);
  // ผู้รับผิดชอบ: คนสร้างใบ (SE / Coach ในระบบ) -> ไม่พบ = Coach ของร้าน ; ไม่รู้ร้าน = ไม่มี (Admin เห็นในกลุ่มไม่ระบุร้าน)
  const ownerRep = creator && ["se", "coach", null].includes(creator.position) ? creator.rep_code : d ? coachOf.get(d.code) ?? null : null;
  const items = Object.entries(q.items ?? {}).filter(([m, n]) => products.has(m) && n > 0).map(([m, n]) => [m, Math.round(n * 100) / 100]);
  if (!items.length) continue;
  const tiles = items.reduce((a, [m, n]) => a + (products.get(m).cat === "tile" ? n : 0), 0);
  const dep = (q.rd && depBy.get(q.rd)) || (q.opp && depBy.get(q.opp)) || null;
  out.push({
    id: q.ver, base: q.q, n_ver: q.nVer ?? null, opp: q.opp ?? null, rd: q.rd ?? null, kind, state: q.state, alt: !!q.alt, part: q.part ?? null,
    modified, created: w.created ?? q.created ?? null, need: needs[0] ?? null, need_month: needs[0]?.slice(0, 7) ?? null,
    store: q.store ?? null, dealer_code: d?.code ?? null, model: d?.model ?? null, region: d?.region ?? q.region ?? null,
    owner_rep: ownerRep, owner_role: creator && ownerRep === creator.rep_code ? (creator.position === "coach" ? "coach" : "se") : ownerRep ? "coach" : null,
    coach_rep: d ? coachOf.get(d.code) ?? null : null, area_rep: d ? areaOf.get(d.code) ?? null : null,
    cust: clean(q.cust), amount: w.amount ?? null, tiles: Math.round(tiles), status: q.status ?? null, items,
    sol: w.sol ?? null, pkg: w.pkg ?? null, prov: w.prov ?? null, dist: w.dist ?? null, dep_sys: dep, active: true, synced_at: new Date().toISOString(),
  });
}
const used = new Set(out.flatMap((q) => q.items.map(([m]) => m)));
const prods = [...used].map((m) => { const p = products.get(m); return { mat: m, name: p.name, unit: p.unit, cat: p.cat, mto: !!p.mto, fam: p.fam ?? null, color: p.color ?? null }; });
const by = (k) => out.filter((q) => q.kind === k).length;
console.log(`ข้อมูลวางแผนผลิต ${snap.created_at} · export หน้าเว็บ ${webFiles.length} ไฟล์ · ตั้งแต่ Modify ${since}`);
console.log(`ใบ ${out.length} · A ${by("A")} · B ${by("B")} · C ${by("C")} · ไม่มีผู้รับผิดชอบ ${out.filter((q) => !q.owner_rep).length} · ไม่รู้ร้าน ${out.filter((q) => !q.dealer_code).length} · มัดจำจากระบบ ${out.filter((q) => q.dep_sys).length} · สินค้า ${prods.length}`);

/* ---------- เขียน ---------- */
const existing = [];
for (let last = ""; ; ) {
  const { data, error } = await sb.from("qp_quotes").select("id").eq("active", true).gt("id", last).order("id").limit(1000);
  if (error) throw error;
  existing.push(...data.map((r) => r.id));
  if (data.length < 1000) break;
  last = data[data.length - 1].id;
}
const ids = new Set(out.map((q) => q.id));
const gone = existing.filter((id) => !ids.has(id));
console.log(`เดิม active ${existing.length} · ใหม่/อัปเดต ${out.length} · หลุดขอบเขต ${gone.length}`);
if (existing.length > 200 && out.length < existing.length * 0.7) { console.error("guard: จำนวนใบลดเกิน 30% — ไม่เขียน"); process.exit(2); }
if (!APPLY) { console.log("dry-run (ใส่ --apply เพื่อเขียน)"); process.exit(0); }
for (let i = 0; i < prods.length; i += 500) { const { error } = await sb.from("qp_products").upsert(prods.slice(i, i + 500), { onConflict: "mat" }); if (error) throw error; }
for (let i = 0; i < out.length; i += 300) { const { error } = await sb.from("qp_quotes").upsert(out.slice(i, i + 300), { onConflict: "id" }); if (error) throw error; }
for (let i = 0; i < gone.length; i += 300) { const { error } = await sb.from("qp_quotes").update({ active: false }).in("id", gone.slice(i, i + 300)); if (error) throw error; }
console.log("เขียนแล้ว");
