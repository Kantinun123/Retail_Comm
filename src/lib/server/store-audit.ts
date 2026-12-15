import { canAccessDealer, type AuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEMS, ITEM_BY_ID, SIDE_OF, applicable, closesOn, scoreOf, todayTH, type AuditEmp, type EvalRole, type Grid, type StoreAns } from "@/lib/commission/store-audit-items";

/** ประเมินร้านค้า 2027 — ตัวช่วยฝั่ง server (สิทธิ์ / โหมดทดลอง / รวมผล / ตรวจความครบ) */
export type Sb = ReturnType<typeof createServiceClient>;
export const SA_BUCKET = "store-audit-photos";
export type Side = "dealer" | "area" | "admin" | "view" | "se";

export async function getMode(sb: Sb): Promise<"trial" | "live"> {
  const { data } = await sb.from("sa_config").select("value").eq("key", "mode").maybeSingle();
  return data?.value === "live" ? "live" : "trial";
}

/** บทบาทของผู้ใช้ต่อร้านนี้ (null = ไม่มีสิทธิ์) */
export function sideOf(ctx: AuthContext, dealer: string): Side | null {
  if (ctx.role === "admin") return "admin";
  if (!canAccessDealer(ctx, dealer)) return null;
  if (ctx.role === "dealer") return "dealer";
  if (["area", "coach", "re"].includes(ctx.role)) return "area";
  if (ctx.role === "area_head") return "view";
  if (ctx.role === "sales") return "se";
  return null;
}

export const isClosed = (period: string) => todayTH() > closesOn(period);
/** ช่วงที่ยังกรอกได้: เดือนปัจจุบัน และเดือนก่อนหน้าถ้ายังไม่เกินวันที่ 3 */
export function validPeriod(p: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

export interface Sub { id: number; period: string; dealer_code: string; source: string; status: string; submitted_by: string | null; submitter_name: string | null; submitter_role: string | null; is_trial: boolean; submitted_at: string | null; updated_at: string }
export interface AnsRow { item_id: string; emp_rep: string; ans: "p" | "f" | null; comment: string | null }

/** รายชื่อ SE ของร้าน (ตำแหน่ง SE ที่ยังทำงาน) */
export async function storeEmps(sb: Sb, dealer: string) {
  const { data } = await sb.from("sale_reps").select("rep_code, name, nickname, photo_url, eval_role, start_date").eq("dealer_code", dealer).eq("is_active", true).eq("position", "se").order("rep_code");
  return (data ?? []) as { rep_code: string; name: string; nickname: string | null; photo_url: string | null; eval_role: EvalRole | null; start_date: string | null }[];
}

export async function loadSubs(sb: Sb, dealer: string, period: string, trial: boolean) {
  const { data } = await sb.from("sa_submissions").select("id, period, dealer_code, source, status, submitted_by, submitter_name, submitter_role, is_trial, submitted_at, updated_at").eq("dealer_code", dealer).eq("period", period).eq("is_trial", trial);
  return (data ?? []) as Sub[];
}

export async function loadAnswers(sb: Sb, subId: number) {
  const [{ data: a }, { data: p }, { data: e }] = await Promise.all([
    sb.from("sa_answers").select("item_id, emp_rep, ans, comment").eq("submission_id", subId),
    sb.from("sa_photos").select("id, item_id, emp_rep").eq("submission_id", subId).is("finding_id", null).order("id"),
    sb.from("sa_emps").select("rep_code, name, nickname, eval_role, absent").eq("submission_id", subId),
  ]);
  return { answers: (a ?? []) as AnsRow[], photos: (p ?? []) as { id: number; item_id: string; emp_rep: string }[], emps: (e ?? []) as { rep_code: string; name: string; nickname: string | null; eval_role: EvalRole; absent: boolean }[] };
}

export function toStoreAns(rows: AnsRow[]): StoreAns {
  const o: StoreAns = {};
  for (const r of rows) if (r.emp_rep === "" && r.ans) o[r.item_id] = r.ans;
  return o;
}
export function toGrid(rows: AnsRow[]): Grid {
  const g: Grid = {};
  for (const r of rows) if (r.emp_rep !== "" && r.ans) (g[r.item_id] ??= {})[r.emp_rep] = r.ans;
  return g;
}

/** รวมผลทั้งสามฝ่ายเป็นคะแนน (ฝ่ายที่ยังไม่ส่ง = ไม่มี) */
export async function computeScore(sb: Sb, dealer: string, period: string, trial: boolean) {
  const subs = await loadSubs(sb, dealer, period, trial);
  const d = subs.find((s) => s.source === "dealer" && s.status === "submitted");
  const a = subs.find((s) => s.source === "area" && s.status === "submitted");
  const dAns = d ? await loadAnswers(sb, d.id) : null;
  const aAns = a ? await loadAnswers(sb, a.id) : null;
  const { data: fnd } = await sb.from("sa_findings").select("item_id, status").eq("dealer_code", dealer).eq("period", period).eq("is_trial", trial);
  const thirdFail = new Set<string>(), restored = new Set<string>();
  for (const f of fnd ?? []) { if (f.status === "approved") restored.add(f.item_id as string); else thirdFail.add(f.item_id as string); }
  const emps: AuditEmp[] = (aAns?.emps ?? []).map((e) => ({ rep: e.rep_code, name: e.name, nickname: e.nickname, role: e.eval_role, absent: e.absent }));
  const r = scoreOf({ dealer: dAns ? toStoreAns(dAns.answers) : null, area: aAns ? toStoreAns(aAns.answers) : null, areaGrid: aAns ? toGrid(aAns.answers) : {}, emps, thirdFail, restored });
  return { ...r, dealerSub: d ?? null, areaSub: a ?? null, emps, areaGrid: aAns ? toGrid(aAns.answers) : {}, dealerAns: dAns ? toStoreAns(dAns.answers) : null, areaAns: aAns ? toStoreAns(aAns.answers) : null };
}

/** ผลคะแนนมองเห็นได้หรือไม่ (ตามบทบาท) */
export function resultsVisible(side: Side, mode: "trial" | "live", period: string, hasDealer: boolean, hasArea: boolean) {
  if (side === "admin") return true;
  if (side === "area") return hasArea;
  return isClosed(period) || (mode === "trial" && hasDealer && hasArea);
}

/** ตรวจความครบก่อนส่ง (คืนรายการที่ขาด ว่าง = ครบ) */
export async function validateSubmit(sb: Sb, sub: Sub): Promise<string[]> {
  const { answers, photos, emps } = await loadAnswers(sb, sub.id);
  const errs: string[] = [];
  const ans = new Map(answers.map((r) => [`${r.item_id}|${r.emp_rep}`, r.ans]));
  const ph = new Map<string, number>();
  for (const p of photos) ph.set(`${p.item_id}|${p.emp_rep}`, (ph.get(`${p.item_id}|${p.emp_rep}`) ?? 0) + 1);
  if (sub.source === "dealer") {
    for (const it of ITEMS.filter((i) => SIDE_OF(i.g) === "store")) {
      if (!ans.get(`${it.id}|`)) errs.push(`ยังไม่ตอบข้อ: ${it.text.slice(0, 40)}`);
      if (it.photo && !ph.get(`${it.id}|`)) errs.push(`ยังไม่แนบรูป: ${it.text.slice(0, 40)}`);
    }
    return errs;
  }
  for (const it of ITEMS.filter((i) => SIDE_OF(i.g) === "store")) {
    if (!ans.get(`${it.id}|`)) errs.push(`ยังไม่ตอบข้อ: ${it.text.slice(0, 40)}`);
    if (it.photo && !ph.get(`${it.id}|`)) errs.push(`ยังไม่แนบรูป: ${it.text.slice(0, 40)}`);
  }
  const list: AuditEmp[] = emps.map((e) => ({ rep: e.rep_code, name: e.name, nickname: e.nickname, role: e.eval_role, absent: e.absent }));
  for (const it of ITEMS.filter((i) => SIDE_OF(i.g) === "staff")) {
    for (const e of applicable(it.g, list)) {
      if (!ans.get(`${it.id}|${e.rep}`)) errs.push(`ยังไม่ตอบ: ${e.nickname ?? e.name} · ${it.text.slice(0, 30)}`);
      if (it.photo && !ph.get(`${it.id}|${e.rep}`)) errs.push(`ยังไม่แนบรูป: ${e.nickname ?? e.name} · ${it.text.slice(0, 30)}`);
    }
  }
  return errs;
}

export function itemExists(id: string) { return !!ITEM_BY_ID[id]; }
/** ข้อมูลที่ใช้ตัดสินสิทธิ์อ่านของร้าน+เดือนนี้ (โหมดทดลอง/จริง อ่านเฉพาะชุดของตัวเอง) */
export async function visibility(sb: Sb, ctx: AuthContext, dealer: string, period: string) {
  const side = sideOf(ctx, dealer);
  if (!side) return null;
  const mode = await getMode(sb);
  const trial = mode === "trial" || ctx.isTest;
  const subs = await loadSubs(sb, dealer, period, trial);
  const dSub = subs.find((s) => s.source === "dealer") ?? null;
  const aSub = subs.find((s) => s.source === "area") ?? null;
  const dSubmitted = dSub?.status === "submitted", aSubmitted = aSub?.status === "submitted";
  const closed = isClosed(period);
  const resultsOk = resultsVisible(side, mode, period, dSubmitted, aSubmitted);
  const mineA = !!aSub && (aSub.submitted_by === ctx.userId || side === "admin");
  const showD = !!dSub && (side === "admin" || (side === "dealer" && dSub.submitted_by === ctx.userId) || (side === "area" && (aSubmitted || closed) && dSubmitted) || (["view"].includes(side) && resultsOk && dSubmitted));
  const showA = !!aSub && (side === "admin" || mineA || (aSubmitted && (side === "area" || resultsOk)));
  return { side, mode, trial, subs, dSub, aSub, closed, resultsOk, showD, showA };
}

/** หา/สร้างฉบับร่างของฝ่ายนั้น (ร้าน 1 ฉบับ · Area/Coach 1 ฉบับต่อร้าน ใครเริ่มก่อนล็อกให้คนนั้น) */
export async function ensureSubmission(sb: Sb, ctx: AuthContext, side: Side, dealer: string, period: string, source: "dealer" | "area") {
  if (!validPeriod(period)) return { error: "เดือนไม่ถูกต้อง", status: 400 as const };
  if (source === "dealer" && side !== "dealer") return { error: "เฉพาะร้านค้าเท่านั้น", status: 403 as const };
  if (source === "area" && side !== "area" && side !== "admin") return { error: "เฉพาะ Area/Coach เท่านั้น", status: 403 as const };
  const cur = periodOf(), prev = prevPeriod(cur);
  if (!(period === cur || (period === prev && !isClosed(prev)))) return { error: "ปิดรับเดือนนี้แล้ว", status: 409 as const };
  const mode = await getMode(sb);
  const trial = mode === "trial" || ctx.isTest;
  const subs = await loadSubs(sb, dealer, period, trial);
  let sub = subs.find((s) => s.source === source) ?? null;
  if (sub && source === "area" && sub.submitted_by && sub.submitted_by !== ctx.userId && side !== "admin") {
    return { error: `${sub.submitter_name ?? "อีกคน"} เริ่มตรวจร้านนี้แล้ว (ใครคนใดคนหนึ่งตรวจก็พอ)`, status: 409 as const };
  }
  if (!sub) {
    const { data: prof } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
    const { data, error } = await sb.from("sa_submissions").insert({ period, dealer_code: dealer, source, submitted_by: ctx.userId, submitter_name: (prof?.full_name as string | null) ?? ctx.email, submitter_role: ctx.role, submitter_rep: ctx.repCode, is_trial: trial }).select("id, period, dealer_code, source, status, submitted_by, submitter_name, submitter_role, is_trial, submitted_at, updated_at").single();
    if (error || !data) {
      // ชนกับอีกคนที่เพิ่งสร้างพร้อมกัน
      const again = (await loadSubs(sb, dealer, period, trial)).find((s) => s.source === source);
      if (again && again.submitted_by !== ctx.userId && side !== "admin") return { error: `${again.submitter_name ?? "อีกคน"} เริ่มตรวจร้านนี้แล้ว`, status: 409 as const };
      if (!again) return { error: error?.message ?? "สร้างไม่ได้", status: 500 as const };
      sub = again;
    } else sub = data as Sub;
  }
  return { sub, trial };
}

export function prevPeriod(p: string) {
  const [y, m] = p.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
export function periodOf(d = new Date()) { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit" }).format(d).slice(0, 7); }

/** คะแนนของหลายร้านพร้อมกัน (ใช้ในหน้ารายการ / ภาพรวม) */
export async function scoresForStores(sb: Sb, dealers: string[], period: string, trial: boolean) {
  const out: Record<string, { dealerStatus: string | null; areaStatus: string | null; areaBy: string | null; total: number | null; storePts: number; staffPts: number; thirdCount: number; openFindings: number; byItem: Record<string, number> | null }> = {};
  if (dealers.length === 0) return out;
  const { data: subs } = await sb.from("sa_submissions").select("id, dealer_code, source, status, submitter_name").in("dealer_code", dealers).eq("period", period).eq("is_trial", trial);
  const list = (subs ?? []) as { id: number; dealer_code: string; source: string; status: string; submitter_name: string | null }[];
  const subIds = list.filter((s) => s.source !== "third" && s.status === "submitted").map((s) => s.id);
  const [{ data: ans }, { data: emps }, { data: fnd }] = await Promise.all([
    subIds.length ? sb.from("sa_answers").select("submission_id, item_id, emp_rep, ans").in("submission_id", subIds) : Promise.resolve({ data: [] as { submission_id: number; item_id: string; emp_rep: string; ans: string | null }[] }),
    subIds.length ? sb.from("sa_emps").select("submission_id, rep_code, name, nickname, eval_role, absent").in("submission_id", subIds) : Promise.resolve({ data: [] as { submission_id: number; rep_code: string; name: string; nickname: string | null; eval_role: EvalRole; absent: boolean }[] }),
    sb.from("sa_findings").select("dealer_code, item_id, status").in("dealer_code", dealers).eq("period", period).eq("is_trial", trial),
  ]);
  for (const d of dealers) {
    const ds = list.find((s) => s.dealer_code === d && s.source === "dealer");
    const as = list.find((s) => s.dealer_code === d && s.source === "area");
    const thirds = list.filter((s) => s.dealer_code === d && s.source === "third" && s.status === "submitted").length;
    const f = (fnd ?? []).filter((x) => x.dealer_code === d);
    let total: number | null = null, storePts = 0, staffPts = 0, byItem: Record<string, number> | null = null;
    if (ds?.status === "submitted" || as?.status === "submitted") {
      const rows = (id?: number) => (ans ?? []).filter((r) => r.submission_id === id).map((r) => ({ item_id: r.item_id, emp_rep: r.emp_rep, ans: r.ans as "p" | "f" | null, comment: null }));
      const aRows = as?.status === "submitted" ? rows(as.id) : null;
      const dRows = ds?.status === "submitted" ? rows(ds.id) : null;
      const em: AuditEmp[] = as?.status === "submitted" ? (emps ?? []).filter((e) => e.submission_id === as.id).map((e) => ({ rep: e.rep_code, name: e.name, nickname: e.nickname, role: e.eval_role, absent: e.absent })) : [];
      const r = scoreOf({ dealer: dRows ? toStoreAns(dRows) : null, area: aRows ? toStoreAns(aRows) : null, areaGrid: aRows ? toGrid(aRows) : {}, emps: em, thirdFail: new Set(f.filter((x) => x.status !== "approved").map((x) => x.item_id as string)), restored: new Set(f.filter((x) => x.status === "approved").map((x) => x.item_id as string)) });
      total = r.total; storePts = r.storePts; staffPts = r.staffPts; byItem = r.byItem;
    }
    out[d] = { dealerStatus: ds?.status ?? null, areaStatus: as?.status ?? null, areaBy: as?.submitter_name ?? null, total, storePts, staffPts, thirdCount: thirds, openFindings: f.filter((x) => x.status === "open" || x.status === "evidence").length, byItem };
  }
  return out;
}
/** ตรวจความครบของฉบับคนนอก: ตอบครบ 17 ข้อ + รูปหน้าร้าน + รูปหลักฐานข้อกายภาพ (ข้อพฤติกรรมไม่ต้องมีรูป) */
export async function validateThirdSubmit(sb: Sb, subId: number): Promise<string[]> {
  const { answers, photos } = await loadAnswers(sb, subId);
  const { data: front } = await sb.from("sa_photos").select("id").eq("submission_id", subId).eq("item_id", "front").limit(1);
  const errs: string[] = [];
  if (!front?.length) errs.push("ยังไม่แนบรูปหน้าร้าน");
  const ans = new Set(answers.filter((a) => a.ans).map((a) => a.item_id));
  const ph = new Set(photos.map((p) => p.item_id));
  for (const it of ITEMS.filter((i) => i.third)) {
    if (!ans.has(it.id)) errs.push(`ยังไม่ตอบข้อ: ${it.text.slice(0, 40)}`);
    const need = it.photoThird === undefined ? it.photo : it.photoThird;
    if (need && !ph.has(it.id)) errs.push(`ยังไม่แนบรูป: ${it.text.slice(0, 40)}`);
  }
  return errs;
}