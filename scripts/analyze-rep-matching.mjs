/* วิเคราะห์การจับคู่ชื่อพนักงานขายในยอดขายสินค้า (DI / Odoo) กับ sale_reps — อ่านอย่างเดียว ไม่แก้ข้อมูล
   - นับพนักงาน active (ไม่รวม Area/Coach) ในร้าน HE / SCG Home ที่มี / ไม่มียอดผูกชื่อ (ปี 2026, ช่องทาง Retail)
   - หาชื่อในไฟล์ที่ยังไม่ผูกใครในร้านเดียวกัน ที่น่าจะเป็นคนเดียวกัน (ชื่อต้นคล้าย / ชื่อเล่น / นามสกุล)
   ผล: commission-app/mockdesk/rep-matching/report.json + candidates.csv (gitignored — มีชื่อจริง)
   ใช้: node scripts/analyze-rep-matching.mjs [--since 2026-01] */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const SINCE = arg("--since") ?? "2026-01";
const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function all(table, cols, f = (q) => q) {
  const out = []; let last = 0;
  for (;;) {
    const { data, error } = await f(sb.from(table).select(`id,${cols}`)).gt("id", last).order("id").limit(1000);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data); if (data.length < 1000) break; last = data.at(-1).id;
  }
  return out;
}

const { data: dealers } = await sb.from("dealers").select("code,name,model,is_active");
const stores = new Map(dealers.filter((d) => d.is_active && ["Housing Expert", "SCG Home"].includes(d.model)).map((d) => [d.code, d]));
const { data: reps } = await sb.from("sale_reps").select("rep_code,name,nickname,dealer_code,position,is_active");
const people = reps.filter((r) => r.is_active && stores.has(r.dealer_code) && !["area_mng", "coach"].includes(r.position ?? ""));

const lines = await all("product_sales_lines", "source,period,dealer_code,salesperson,rep_code,amount,channel", (q) => q.gte("period", SINCE).eq("channel", "Retail"));
const rows = lines.filter((l) => stores.has(l.dealer_code));

/* ---------- ทำความสะอาดชื่อ (ชุดเดียวกับ sync-product-sales) ---------- */
const TITLE = /^(นาย|นางสาว|นาง|น\.ส\.|คุณ)\s*/;
const clean = (s) => String(s ?? "").replace(TITLE, "").replace(/\d[\d\-\s]{6,}\d/g, "").replace(/ฝ่ายขาย|พนักงานขาย/g, "").trim();
const key = (s) => String(s ?? "").replace(/[\s.\-()0-9]+/g, "").toLowerCase();
const tokens = (s) => clean(s).replace(/[()]/g, " ").split(/\s+/).map(key).filter((t) => t.length >= 2);
function dice(a, b) {
  if (!a || !b) return 0; if (a === b) return 1;
  const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const A = bg(a), B = bg(b); let n = 0;
  for (const [g, c] of A) n += Math.min(c, B.get(g) ?? 0);
  return (2 * n) / (Math.max(1, a.length - 1) + Math.max(1, b.length - 1));
}

/* ---------- รวมยอดต่อ (ร้าน, ชื่อในไฟล์) ---------- */
const bySp = new Map(); // dealer|sp -> {amount, rep set, sources}
for (const r of rows) {
  const k = `${r.dealer_code}|${r.salesperson}`;
  const v = bySp.get(k) ?? { dealer: r.dealer_code, sp: r.salesperson, amount: 0, reps: new Set(), src: new Set() };
  v.amount += Number(r.amount) || 0; if (r.rep_code) v.reps.add(r.rep_code); v.src.add(r.source); bySp.set(k, v);
}
const matchedAmt = new Map();
for (const r of rows) if (r.rep_code) matchedAmt.set(r.rep_code, (matchedAmt.get(r.rep_code) ?? 0) + (Number(r.amount) || 0));
const unmatched = [...bySp.values()].filter((v) => !v.reps.size && v.sp && v.sp !== "ไม่ระบุ");

/* ---------- หาคู่ที่น่าจะเป็นคนเดียวกัน (ภายในร้านเดียวกัน) ---------- */
const cands = [];
for (const p of people) {
  const pt = tokens(p.name), first = pt[0] ?? "", sur = pt.slice(1).join(""), nick = key(p.nickname);
  for (const u of unmatched.filter((x) => x.dealer === p.dealer_code)) {
    const ut = tokens(u.sp);
    if (!ut.length) continue;
    const why = [];
    const fs = Math.max(...ut.map((t) => dice(first, t)));
    if (fs >= 0.99) why.push("ชื่อต้นตรง"); else if (fs >= 0.6 && first.length >= 3) why.push(`ชื่อต้นคล้าย ${Math.round(fs * 100)}%`);
    if (nick && nick.length >= 2 && ut.includes(nick)) why.push("ชื่อเล่นตรง");
    if (sur && sur.length >= 3 && ut.some((t) => t === sur || dice(sur, t) >= 0.75)) why.push("นามสกุลตรง/คล้าย");
    if (!why.length) continue;
    // คะแนน: ชื่อต้นตรง+นามสกุล = สูง ; ชื่อต้นตรงอย่างเดียว / ชื่อเล่น = กลาง ; คล้าย = ต่ำ
    const score = (why.includes("ชื่อต้นตรง") ? 2 : why.some((w) => w.startsWith("ชื่อต้นคล้าย")) ? 1 : 0) + (why.includes("นามสกุลตรง/คล้าย") ? 2 : 0) + (why.includes("ชื่อเล่นตรง") ? 1 : 0);
    cands.push({ dealer: p.dealer_code, store: stores.get(p.dealer_code)?.name, rep: p.rep_code, repName: p.name, nick: p.nickname, position: p.position, matchedK: Math.round((matchedAmt.get(p.rep_code) ?? 0) / 1e3), sp: u.sp, spK: Math.round(u.amount / 1e3), src: [...u.src].join("+"), why: why.join(", "), score });
  }
}
// ชื่อในไฟล์ที่เข้าได้หลายคนในร้าน = กำกวม
const spCount = new Map(); for (const c of cands) spCount.set(`${c.dealer}|${c.sp}`, (spCount.get(`${c.dealer}|${c.sp}`) ?? 0) + 1);
for (const c of cands) { c.ambiguous = spCount.get(`${c.dealer}|${c.sp}`) > 1; c.level = c.ambiguous ? "กำกวม" : c.score >= 4 ? "สูง" : c.score >= 2 ? "กลาง" : "ต่ำ"; }
cands.sort((a, b) => b.score - a.score || b.spK - a.spK);

const withSales = people.filter((p) => (matchedAmt.get(p.rep_code) ?? 0) > 0);
const noSales = people.filter((p) => !(matchedAmt.get(p.rep_code) > 0));
const fixable = new Set(cands.filter((c) => !c.ambiguous && c.score >= 2).map((c) => c.rep));
const total = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0), matched = rows.filter((r) => r.rep_code).reduce((a, r) => a + (Number(r.amount) || 0), 0);
const report = {
  since: SINCE, stores: stores.size,
  amount: { totalM: +(total / 1e6).toFixed(1), matchedM: +(matched / 1e6).toFixed(1), pct: +((matched / total) * 100).toFixed(1) },
  people: { active: people.length, se: people.filter((p) => p.position === "se").length, withSales: withSales.length, noSales: noSales.length, noSalesSe: noSales.filter((p) => p.position === "se").length },
  fileNames: { total: bySp.size, unmatched: unmatched.length, unmatchedM: +(unmatched.reduce((a, v) => a + v.amount, 0) / 1e6).toFixed(1) },
  candidates: { total: cands.length, byLevel: Object.fromEntries(["สูง", "กลาง", "ต่ำ", "กำกวม"].map((l) => [l, cands.filter((c) => c.level === l).length])), repsFixable: fixable.size, repsFixableNoSales: noSales.filter((p) => fixable.has(p.rep_code)).length,
    addM: +(cands.filter((c) => !c.ambiguous && c.score >= 2).reduce((a, c) => a + c.spK, 0) / 1e3).toFixed(1) },
  storesNoRepMatched: [...stores.keys()].filter((code) => people.some((p) => p.dealer_code === code) && !people.some((p) => p.dealer_code === code && matchedAmt.get(p.rep_code) > 0)).length,
};
const dir = "commission-app/mockdesk/rep-matching";
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/report.json`, JSON.stringify({ report, candidates: cands }, null, 1));
const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
writeFileSync(`${dir}/candidates.csv`, "\uFEFF" + ["ระดับ,รหัสร้าน,ร้าน,rep_code,ชื่อในระบบ,ชื่อเล่น,ตำแหน่ง,ยอดที่ผูกแล้ว(พัน),ชื่อในไฟล์,ยอดชื่อนี้(พัน),แหล่ง,เหตุผล",
  ...cands.map((c) => [c.level, c.dealer, c.store, c.rep, c.repName, c.nick, c.position, c.matchedK, c.sp, c.spK, c.src, c.why].map(esc).join(","))].join("\n"));
console.log(JSON.stringify(report, null, 1));
