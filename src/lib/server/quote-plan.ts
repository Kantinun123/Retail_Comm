import type { createServiceClient } from "@/lib/supabase/service";
import type { AuthContext } from "@/lib/supabase/auth-context";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { currentRound, todoQuotes, type Ans, type Dep, type Prod, type Q, type QpData, type QpView, type Round } from "@/lib/commission/quote-plan";
/* สรุปความต้องการสินค้าจากใบเสนอราคา — โหลดข้อมูลตามสิทธิ์ (ตาราง qp_* เข้าถึงผ่าน service role เท่านั้น)
   sales = ใบที่ตัวเองรับผิดชอบ ; coach / re / area / area_head = ร้านที่ดูแล ; admin = ทุกใบ (รวมใบที่ไม่รู้ร้าน) */
type Sb = ReturnType<typeof createServiceClient>;

export function qpView(ctx: AuthContext): QpView | null {
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "sales") return ctx.repCode ? "se" : null;
  if (ctx.role === "coach" || ctx.role === "re") return "coach";
  if (ctx.role === "area") return "area";
  if (ctx.role === "area_head") return "head";
  return null;
}

interface QRow {
  id: string; base: string | null; n_ver: number | null; opp: string | null; rd: string | null; kind: "A" | "B" | "C"; state: string | null; alt: boolean; part: string | null;
  modified: string; created: string | null; need: string | null; need_month: string | null; store: string | null; dealer_code: string | null; model: string | null; region: string | null;
  owner_rep: string | null; owner_role: string | null; coach_rep: string | null; area_rep: string | null; cust: string | null; amount: number | null; tiles: number | null; status: string | null;
  items: [string, number][]; sol: string | null; pkg: string | null; prov: string | null; dist: string | null; dep_sys: { at: string | null; amount: number | null } | null; synced_at: string;
}
const toQ = (r: QRow): Q => ({
  id: r.id, base: r.base ?? r.id, nVer: r.n_ver ?? 1, opp: r.opp, rd: r.rd, kind: r.kind, state: r.state ?? "", alt: r.alt, part: r.part,
  modified: r.modified, created: r.created, need: r.need, needMonth: r.need_month, store: r.store, code: r.dealer_code, model: r.model, region: r.region,
  owner: r.owner_rep, ownerRole: r.owner_role, coach: r.coach_rep, area: r.area_rep, cust: r.cust ?? "ไม่ระบุชื่อ", amount: r.amount == null ? null : Number(r.amount), tiles: r.tiles ?? 0, status: r.status,
  items: r.items ?? [], sol: r.sol, pkg: r.pkg, prov: r.prov, dist: r.dist, depSys: r.dep_sys,
});

async function pageAll<T>(fetchPage: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function scopedQuotes(sb: Sb, ctx: AuthContext, view: QpView): Promise<{ quotes: Q[]; syncedAt: string | null }> {
  const rows: QRow[] = [];
  for (let last = ""; ; ) {
    let qq = sb.from("qp_quotes").select("*").eq("active", true).gt("id", last).order("id").limit(1000);
    if (view === "se") qq = qq.eq("owner_rep", ctx.repCode!);
    else if (ctx.allowedDealerCodes !== "all") qq = qq.in("dealer_code", ctx.allowedDealerCodes.length ? ctx.allowedDealerCodes : ["__none__"]);
    const { data, error } = await qq;
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as QRow[]));
    if (!data || data.length < 1000) break;
    last = (data[data.length - 1] as QRow).id;
  }
  const syncedAt = rows.reduce<string | null>((m, r) => (!m || r.synced_at > m ? r.synced_at : m), null);
  return { quotes: rows.map(toQ), syncedAt };
}

interface ARow { quote_id: string; month: string | null; result: string | null; reason: string | null; stale: boolean; reopened_from: string | null; answered_at: string; by_rep: string | null; by_name: string | null }
const toAns = (r: ARow, modified?: string): Ans => ({
  month: r.month ?? undefined, result: (r.result ?? undefined) as Ans["result"], reason: r.reason ?? undefined,
  at: r.answered_at.slice(0, 10), by: r.by_rep, byName: r.by_name,
  // ใบถูกแก้ใน Speedy หลังตอบ = ต้องยืนยันใหม่
  stale: r.stale || (!!modified && bangkokDate(r.answered_at) < modified),
});
const bangkokDate = (iso: string) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);

/** โหลดทุกอย่างของหน้า (ตามสิทธิ์) */
export async function loadQuotePlan(sb: Sb, ctx: AuthContext, view: QpView): Promise<QpData> {
  const { quotes, syncedAt } = await scopedQuotes(sb, ctx, view);
  const ids = new Set(quotes.map((q) => q.id));
  const modOf = new Map(quotes.map((q) => [q.id, q.modified]));
  const [aRows, dRows, rRows, iRows, pRows] = await Promise.all([
    pageAll<ARow>((f) => sb.from("qp_answers").select("quote_id, month, result, reason, stale, reopened_from, answered_at, by_rep, by_name").order("quote_id").range(f, f + 999)),
    pageAll<{ quote_id: string; paid: boolean; at: string; by_name: string | null }>((f) => sb.from("qp_deposits").select("quote_id, paid, at, by_name").order("quote_id").range(f, f + 999)),
    pageAll<{ month: string; confirmed_at: string; by_name: string | null }>((f) => sb.from("qp_rounds").select("month, confirmed_at, by_name").order("month").range(f, f + 999)),
    pageAll<{ month: string; quote_id: string; answer: Ans | null; reopened_from: string | null }>((f) => sb.from("qp_round_items").select("month, quote_id, answer, reopened_from").order("month").order("quote_id").range(f, f + 999)),
    pageAll<{ mat: string; name: string | null; unit: string | null; cat: string | null; mto: boolean; fam: string | null; color: string | null }>((f) => sb.from("qp_products").select("mat, name, unit, cat, mto, fam, color").order("mat").range(f, f + 999)),
  ]);
  const answers: Record<string, Ans> = {}, reopened: Record<string, string> = {};
  for (const r of aRows) if (ids.has(r.quote_id)) { answers[r.quote_id] = toAns(r, modOf.get(r.quote_id)); if (r.reopened_from) reopened[r.quote_id] = r.reopened_from; }
  const deps: Record<string, Dep> = {};
  for (const r of dRows) if (ids.has(r.quote_id) && r.paid) deps[r.quote_id] = { paid: true, at: r.at.slice(0, 10), by: r.by_name, src: "store" };
  const rounds: Round[] = rRows.map((r) => {
    const items = iRows.filter((i) => i.month === r.month && ids.has(i.quote_id));
    return {
      month: r.month, at: bangkokIso(r.confirmed_at), by: r.by_name ?? "Admin", ids: items.map((i) => i.quote_id),
      snap: Object.fromEntries(items.filter((i) => i.answer).map((i) => [i.quote_id, i.answer!])),
      reo: Object.fromEntries(items.filter((i) => i.reopened_from).map((i) => [i.quote_id, i.reopened_from!])),
    };
  });
  const used = new Set(quotes.flatMap((q) => q.items.map(([m]) => m)));
  const prods: Record<string, Prod> = {};
  for (const p of pRows) if (used.has(p.mat)) prods[p.mat] = { n: p.name ?? p.mat, u: p.unit ?? "", cat: p.cat ?? "", mto: !!p.mto, fam: p.fam ?? undefined, color: p.color ?? undefined };
  const reps = [...new Set(quotes.flatMap((q) => [q.owner, q.coach, q.area]).filter(Boolean) as string[])];
  const people: QpData["people"] = {};
  for (let i = 0; i < reps.length; i += 300) {
    const { data } = await sb.from("sale_reps").select("rep_code, name, nickname, position").in("rep_code", reps.slice(i, i + 300));
    for (const r of data ?? []) people[r.rep_code as string] = { n: repLabel(r.name as string | null, r.nickname as string | null) ?? (r.rep_code as string), pos: (r.position as string | null) ?? null };
  }
  return { ok: true, today: bangkokToday(), syncedAt, me: { view, rep: ctx.repCode, name: await actorName(sb, ctx) }, quotes, answers, deps, reopened, rounds, people, prods };
}
const bangkokIso = (iso: string) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16);
const repLabel = (name: string | null, nick: string | null) => (name ? (nick ? `${name} (${nick})` : name) : null);

export async function actorName(sb: Sb, ctx: AuthContext): Promise<string> {
  if (ctx.repCode) {
    const { data } = await sb.from("sale_reps").select("name, nickname").eq("rep_code", ctx.repCode).maybeSingle();
    const l = repLabel((data?.name as string | null) ?? null, (data?.nickname as string | null) ?? null);
    if (l) return l;
  }
  const { data: p } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  return (p?.full_name as string | null) ?? ctx.email ?? "ผู้ใช้";
}

/** เดือนรอบที่ใบถูกแจ้งผลิตแล้ว (ล่าสุด) — ถ้าขอแจ้งซ้ำจากรอบนั้น = ยังไม่แจ้ง */
export function sentMap(d: Pick<QpData, "rounds" | "reopened">): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of [...d.rounds].sort((a, b) => a.month.localeCompare(b.month))) for (const id of r.ids) m.set(id, r.month);
  for (const [id, mo] of Object.entries(d.reopened)) if (m.get(id) === mo) m.delete(id);
  return m;
}

/** สรุปสั้นสำหรับการ์ด / งานในหน้าติดตามงาน */
export function quotePlanCard(d: QpData) {
  const sent = sentMap(d);
  const todo = todoQuotes(d.quotes, d.answers, (id) => sent.has(id));
  const round = currentRound(d.rounds.map((r) => r.month));
  return { todo: todo.length, need: d.quotes.filter((q) => q.kind !== "A" && !sent.has(q.id)).length, round, close: `${round}-10`, send: `${round}-11` };
}
