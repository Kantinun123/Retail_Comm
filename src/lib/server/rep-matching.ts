import { createServiceClient } from "@/lib/supabase/service";

/**
 * จับคู่ชื่อพนักงานขายในยอดขายสินค้า (DI / Odoo) กับ sale_reps แบบมีคนยืนยัน
 * - ระบบเสนอคู่ที่น่าจะใช่ (ชื่อต้น / ชื่อเล่น / นามสกุล ภายในร้านเดียวกัน) ; คนกดยืนยัน -> rep_sales_aliases
 * - ยืนยันแล้ว: เขียน rep_code ลง product_sales_lines ทันที และ sync-product-sales.mjs ใช้คำตัดสินนี้ทุกรอบ
 * - ผู้ใช้: Admin (ทุกร้าน) / หัวหน้า Area / Area / Coach / RE (ร้านที่ดูแล)
 */
export const RM_ROLES = new Set(["admin", "area_head", "area", "coach", "re"]);
const NA = "ไม่ระบุ";
const STORE_MODELS = ["Housing Expert", "SCG Home"];

export type Level = "high" | "mid" | "low";
export interface Suggestion { rep: string; level: Level; why: string[] }
export interface NameRow { source: string; salesperson: string; amount: number; months: number; last: string; suggestion: Suggestion | null; rejected: string[] }
export interface RepRow { rep: string; name: string; nickname: string | null; position: string | null; active: boolean; amount: number; names: { source: string; salesperson: string; amount: number; aliasId: number | null }[] }
export interface Decision { id: number; source: string; salesperson: string; rep: string | null; status: "confirmed" | "not_staff" | "rejected"; by: string | null; at: string }
export interface StoreSummary { code: string; name: string; model: string; region: string | null; unmatchedAmount: number; unmatchedNames: number; suggestions: number; people: number; peopleNoSales: number }

/** ช่วงที่ดู: 12 เดือนล่าสุด (รวมเดือนนี้) */
export function sincePeriod(today = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth() - 11, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/* ---------- ทำความสะอาดชื่อ + คะแนนความคล้าย (ชุดเดียวกับ scripts/analyze-rep-matching.mjs) ---------- */
const TITLE = /^(นาย|นางสาว|นาง|น\.ส\.|คุณ)\s*/;
const clean = (s: string) => s
  .replace(TITLE, "").replace(/^[A-Za-z]{2,4}[\s-]*(?=[\u0E00-\u0E7F])/, "").replace(TITLE, "")
  .replace(/\+?\s*online/gi, "").replace(/\d[\d\-\s]{6,}\d/g, "").replace(/ฝ่ายขาย|พนักงานขาย/g, "").trim();
const key = (s: string) => s.replace(/[\s.\-()0-9]+/g, "").replace(/[\u0E48-\u0E4B]+$/, "").toLowerCase();
const tokens = (s: string) => clean(s).replace(/[()]/g, " ").split(/\s+/).map(key).filter((t) => t.length >= 2);
function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bg = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const A = bg(a), B = bg(b);
  let n = 0;
  for (const [g, c] of A) n += Math.min(c, B.get(g) ?? 0);
  return (2 * n) / (Math.max(1, a.length - 1) + Math.max(1, b.length - 1));
}
interface Person { rep_code: string; name: string; nickname: string | null }
/** คะแนนว่าชื่อในไฟล์ sp น่าจะเป็นพนักงาน p แค่ไหน (0 = ไม่เข้าเค้า) */
function scoreName(p: Person, sp: string): { score: number; why: string[] } {
  const pt = tokens(p.name), first = pt[0] ?? "", sur = pt.slice(1).join(""), nick = key(p.nickname ?? "");
  const ut = tokens(sp);
  const why: string[] = [];
  let score = 0;
  if (!ut.length) return { score, why };
  const fs = Math.max(...ut.map((t) => dice(first, t)));
  if (fs >= 0.99) { score += 2; why.push("ชื่อต้นตรง"); }
  else if (fs >= 0.6 && first.length >= 3) { score += 1; why.push(`ชื่อต้นคล้าย ${Math.round(fs * 100)}%`); }
  if (nick.length >= 2 && ut.includes(nick)) { score += 1; why.push("ชื่อเล่นตรง"); }
  if (sur.length >= 3 && ut.some((t) => t === sur || dice(sur, t) >= 0.75)) { score += 2; why.push("นามสกุลตรง/คล้าย"); }
  return { score, why };
}
const levelOf = (s: number): Level => (s >= 4 ? "high" : s >= 2 ? "mid" : "low");

/* ---------- อ่านข้อมูล ---------- */
interface NameAgg { source: string; dealer_code: string; salesperson: string; rep_code: string | null; amount: number; months: number; last_period: string }
async function loadNames(dealers: string[] | null): Promise<NameAgg[]> {
  const sb = createServiceClient();
  const out: NameAgg[] = [];
  // RPC คืนแถวสรุปไม่มาก (~2,000 ทั้งระบบ) แต่ PostgREST จำกัด 1,000 ต่อครั้ง -> วน range
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.rpc("rep_alias_names", { p_dealers: dealers, p_since: sincePeriod() }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as NameAgg[]).map((r) => ({ ...r, amount: Number(r.amount) || 0 })));
    if (!data || data.length < 1000) break;
  }
  return out;
}
interface AliasRow { id: number; source: string; dealer_code: string; salesperson: string; rep_code: string | null; status: Decision["status"]; created_by_email: string | null; created_at: string }
async function loadAliases(dealers: string[] | null): Promise<AliasRow[]> {
  let q = createServiceClient().from("rep_sales_aliases").select("id,source,dealer_code,salesperson,rep_code,status,created_by_email,created_at");
  if (dealers) q = q.in("dealer_code", dealers);
  const { data, error } = await q.limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as AliasRow[];
}
interface RepDb { rep_code: string; name: string; nickname: string | null; dealer_code: string; position: string | null; is_active: boolean }
async function loadReps(dealers: string[] | null): Promise<RepDb[]> {
  let q = createServiceClient().from("sale_reps").select("rep_code,name,nickname,dealer_code,position,is_active").not("dealer_code", "is", null);
  if (dealers) q = q.in("dealer_code", dealers);
  const { data, error } = await q.limit(5000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as RepDb[]).filter((r) => !["area_mng", "coach"].includes(r.position ?? "") && r.name && r.name !== "N/A");
}
async function loadStores(allowed: "all" | string[]) {
  let q = createServiceClient().from("dealers").select("code,name,model,region,is_active").eq("is_active", true).in("model", STORE_MODELS);
  if (allowed !== "all") q = q.in("code", allowed);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as { code: string; name: string; model: string; region: string | null }[];
}

/** ชื่อที่ยังไม่ผูก + คำเสนอของร้านหนึ่ง (ใช้ทั้งหน้ารายการร้านและหน้ารายละเอียด) */
function analyzeStore(names: NameAgg[], reps: RepDb[], aliases: AliasRow[]) {
  const decided = new Set(aliases.filter((a) => a.status !== "rejected").map((a) => `${a.source}|${a.salesperson}`));
  const rejected = new Map<string, string[]>();
  for (const a of aliases.filter((x) => x.status === "rejected")) { const k = `${a.source}|${a.salesperson}`; rejected.set(k, [...(rejected.get(k) ?? []), a.rep_code!]); }
  // รวมแถว (source, ชื่อ) — ชื่อที่ยังไม่ผูก = ทุกแถวไม่มี rep_code
  const byName = new Map<string, { source: string; salesperson: string; amount: number; months: number; last: string; reps: Set<string> }>();
  for (const n of names) {
    const k = `${n.source}|${n.salesperson}`;
    const v = byName.get(k) ?? { source: n.source, salesperson: n.salesperson, amount: 0, months: 0, last: "", reps: new Set<string>() };
    v.amount += n.amount; v.months = Math.max(v.months, n.months); if (n.last_period > v.last) v.last = n.last_period;
    if (n.rep_code) v.reps.add(n.rep_code);
    byName.set(k, v);
  }
  const active = reps.filter((r) => r.is_active);
  const unmatched: NameRow[] = [];
  for (const [k, v] of byName) {
    if (v.reps.size || !v.salesperson || v.salesperson === NA || decided.has(k)) continue;
    const rej = rejected.get(k) ?? [];
    const scored = active.filter((p) => !rej.includes(p.rep_code)).map((p) => ({ p, ...scoreName(p, v.salesperson) })).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score);
    // เสนอเฉพาะเมื่อมีผู้ชนะชัด (คะแนนสูงสุดไม่เท่ากับอันดับสอง)
    const best = scored[0] && (!scored[1] || scored[1].score < scored[0].score) ? scored[0] : null;
    unmatched.push({ source: v.source, salesperson: v.salesperson, amount: Math.round(v.amount), months: v.months, last: v.last,
      suggestion: best ? { rep: best.p.rep_code, level: levelOf(best.score), why: best.why } : null, rejected: rej });
  }
  unmatched.sort((a, b) => Number(!!b.suggestion) - Number(!!a.suggestion) || b.amount - a.amount);
  return { byName, unmatched };
}

export async function getStoreList(allowed: "all" | string[]): Promise<StoreSummary[]> {
  const stores = await loadStores(allowed);
  const codes = stores.map((s) => s.code);
  const scope = allowed === "all" ? null : codes;
  const [names, reps, aliases] = await Promise.all([loadNames(scope), loadReps(scope), loadAliases(scope)]);
  return stores.map((s) => {
    const n = names.filter((x) => x.dealer_code === s.code), r = reps.filter((x) => x.dealer_code === s.code), a = aliases.filter((x) => x.dealer_code === s.code);
    const { unmatched } = analyzeStore(n, r, a);
    const withSales = new Set(n.filter((x) => x.rep_code && x.amount > 0).map((x) => x.rep_code));
    const people = r.filter((x) => x.is_active);
    return { code: s.code, name: s.name, model: s.model, region: s.region, unmatchedAmount: unmatched.reduce((t, u) => t + u.amount, 0), unmatchedNames: unmatched.length,
      suggestions: unmatched.filter((u) => u.suggestion).length, people: people.length, peopleNoSales: people.filter((p) => !withSales.has(p.rep_code)).length };
  }).sort((a, b) => b.suggestions - a.suggestions || b.unmatchedAmount - a.unmatchedAmount);
}

export async function getStoreDetail(code: string) {
  const sb = createServiceClient();
  const { data: store } = await sb.from("dealers").select("code,name,model,region").eq("code", code).maybeSingle();
  if (!store) return null;
  const [names, reps, aliases] = await Promise.all([loadNames([code]), loadReps([code]), loadAliases([code])]);
  const { byName, unmatched } = analyzeStore(names, reps, aliases);
  const aliasOf = new Map(aliases.filter((a) => a.status === "confirmed").map((a) => [`${a.source}|${a.salesperson}`, a.id]));
  const repRows: RepRow[] = reps.map((r) => {
    const mine = [...byName.values()].filter((v) => v.reps.has(r.rep_code));
    return { rep: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, active: r.is_active,
      amount: Math.round(names.filter((n) => n.rep_code === r.rep_code).reduce((t, n) => t + n.amount, 0)),
      names: mine.map((v) => ({ source: v.source, salesperson: v.salesperson, amount: Math.round(v.amount), aliasId: aliasOf.get(`${v.source}|${v.salesperson}`) ?? null })).sort((a, b) => b.amount - a.amount) };
  }).sort((a, b) => Number(b.active) - Number(a.active) || b.amount - a.amount);
  const decisions: Decision[] = aliases.map((a) => ({ id: a.id, source: a.source, salesperson: a.salesperson, rep: a.rep_code, status: a.status, by: a.created_by_email, at: a.created_at }))
    .sort((a, b) => b.at.localeCompare(a.at));
  return { store, since: sincePeriod(), reps: repRows, unmatched, decisions };
}

/* ---------- เขียนคำตัดสิน ---------- */
export type RmAction =
  | { action: "confirm"; dealer: string; source: string; salesperson: string; repCode: string }
  | { action: "not_staff"; dealer: string; source: string; salesperson: string }
  | { action: "reject"; dealer: string; source: string; salesperson: string; repCode: string }
  | { action: "undo"; dealer: string; id: number };

export async function applyAction(a: RmAction, by: { userId: string; email: string | null }): Promise<{ ok: true; updated: number } | { ok: false; status: number; error: string }> {
  const sb = createServiceClient();
  const setRep = async (source: string, salesperson: string, rep: string | null) => {
    const { data, error } = await sb.from("product_sales_lines").update({ rep_code: rep }).eq("source", source).eq("dealer_code", a.dealer).eq("salesperson", salesperson).select("id");
    if (error) throw new Error(error.message);
    return data?.length ?? 0;
  };
  if (a.action === "undo") {
    const { data: row } = await sb.from("rep_sales_aliases").select("id,source,dealer_code,salesperson,status").eq("id", a.id).maybeSingle();
    if (!row || row.dealer_code !== a.dealer) return { ok: false, status: 404, error: "ไม่พบรายการ" };
    const { error } = await sb.from("rep_sales_aliases").delete().eq("id", a.id);
    if (error) return { ok: false, status: 500, error: error.message };
    // ยกเลิกการยืนยัน = ล้างการผูก ; รอบ sync ถัดไปจะจับคู่อัตโนมัติใหม่ (ถ้ากฎเดาได้)
    const updated = row.status === "confirmed" ? await setRep(row.source, row.salesperson, null) : 0;
    return { ok: true, updated };
  }
  if (!["di", "odoo"].includes(a.source) || !a.salesperson || a.salesperson === NA) return { ok: false, status: 400, error: "ข้อมูลไม่ครบ" };
  // ชื่อนี้ต้องมีอยู่จริงในยอดของร้านนี้
  const { count } = await sb.from("product_sales_lines").select("id", { count: "exact", head: true }).eq("source", a.source).eq("dealer_code", a.dealer).eq("salesperson", a.salesperson);
  if (!count) return { ok: false, status: 404, error: "ไม่พบชื่อนี้ในยอดขายของร้าน" };
  if (a.action === "confirm" || a.action === "reject") {
    const { data: rep } = await sb.from("sale_reps").select("rep_code,dealer_code,position").eq("rep_code", a.repCode).maybeSingle();
    if (!rep || rep.dealer_code !== a.dealer || ["area_mng", "coach"].includes(rep.position ?? "")) return { ok: false, status: 400, error: "พนักงานไม่ได้สังกัดร้านนี้" };
  }
  const row = { source: a.source, dealer_code: a.dealer, salesperson: a.salesperson, created_by: by.userId, created_by_email: by.email,
    rep_code: a.action === "not_staff" ? null : a.repCode, status: ({ confirm: "confirmed", not_staff: "not_staff", reject: "rejected" } as const)[a.action] };
  const { error } = await sb.from("rep_sales_aliases").insert(row);
  if (error) return error.code === "23505" ? { ok: false, status: 409, error: "ชื่อนี้มีคำตัดสินแล้ว (มีคนบันทึกก่อนหน้า)" } : { ok: false, status: 500, error: error.message };
  let updated = 0;
  if (a.action === "confirm") updated = await setRep(a.source, a.salesperson, a.repCode);
  else if (a.action === "not_staff") updated = await setRep(a.source, a.salesperson, null);
  else {
    // ไม่ใช่คนนี้: ถ้าระบบผูกอัตโนมัติกับคนนี้อยู่ ให้ล้างออก (sync ก็จะไม่ผูกกับคนนี้อีก)
    const { data, error: e2 } = await sb.from("product_sales_lines").update({ rep_code: null }).eq("source", a.source).eq("dealer_code", a.dealer).eq("salesperson", a.salesperson).eq("rep_code", a.repCode).select("id");
    if (e2) throw new Error(e2.message);
    updated = data?.length ?? 0;
  }
  return { ok: true, updated };
}
