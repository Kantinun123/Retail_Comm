/* รายละเอียดสัดส่วนผู้ประเมิน (ฝั่ง server) — ใช้ร่วมระหว่าง API รายละเอียดเดือน และ Excel
   กติกาเดียวกับ eval_response_rate / HSE KPI2:
   - Housing Expert: ผู้ตอบ = cust_sat_lines ; ลูกค้าใหม่ = Opp (design_intake_lines) ตัดซ้ำด้วยรหัสบัญชีภายในครึ่งปี นับที่เดือนแรก
   - SCG Home: ผู้ตอบ = scghome_sat_lines ; ตัวหาร = จำนวน Job Odoo (มีเฉพาะจำนวน ไม่มีรายการ)
   - ร้าน 5100761 รวมเข้า 5100676 */
import * as XLSX from "xlsx";
import type { createServiceClient } from "@/lib/supabase/service";

type Sb = ReturnType<typeof createServiceClient>;
const MERGE: Record<string, string> = { "5100761": "5100676" };
const canon = (c: string) => MERGE[c] ?? c;
const sources = (code: string) => [code, ...Object.entries(MERGE).filter(([, to]) => to === code).map(([from]) => from)];
export const halfOf = (p: string) => p.slice(0, 4) + (Number(p.slice(5, 7)) <= 6 ? "A" : "B");
const TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const monthLabel = (p: string) => `${TH[Number(p.slice(5, 7))]} ${Number(p.slice(0, 4)) + 543}`;

/* ---------- ช่วงข้อมูล ---------- */
export type Scope = { kind: "month"; p: string } | { kind: "round"; h: string } | { kind: "year"; y: string };
export function parseScope(s: string | null): Scope | null {
  if (!s) return null;
  let m = /^month:(\d{4}-\d{2})$/.exec(s); if (m) return { kind: "month", p: m[1] };
  m = /^round:(\d{4}[AB])$/.exec(s); if (m) return { kind: "round", h: m[1] };
  m = /^year:(\d{4})$/.exec(s); if (m) return { kind: "year", y: m[1] };
  return null;
}
export function scopeLabel(s: Scope) {
  if (s.kind === "month") return monthLabel(s.p);
  const y = Number((s.kind === "round" ? s.h : s.y).slice(0, 4)) + 543;
  return s.kind === "round" ? (s.h.endsWith("B") ? `รอบ ก.ค.–ธ.ค. ${y}` : `รอบ ม.ค.–มิ.ย. ${y}`) : `ทั้งปี ${y}`;
}
export const inScope = (s: Scope, p: string) => (s.kind === "month" ? p === s.p : s.kind === "round" ? halfOf(p) === s.h : p.startsWith(s.y + "-"));
/** ช่วงเดือนที่ต้องโหลด = ครึ่งปีเต็มที่ครอบช่วงข้อมูล (ตัดลูกค้าซ้ำต้องเห็นทั้งครึ่งปี) */
function loadRange(s: Scope): [string, string] {
  const y = s.kind === "month" ? s.p.slice(0, 4) : s.kind === "round" ? s.h.slice(0, 4) : s.y;
  if (s.kind === "year") return [`${y}-01`, `${y}-12`];
  const h = s.kind === "month" ? halfOf(s.p) : s.h;
  return h.endsWith("A") ? [`${y}-01`, `${y}-06`] : [`${y}-07`, `${y}-12`];
}

/* ---------- เบอร์ ---------- */
const fmtPhone = (d: string) => (d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : d);
/** full = Area / Coach / Admin ; ร้านค้า = ซ่อนกลาง */
export function showPhone(d: string | null | undefined, full: boolean): string | null {
  if (!d) return null;
  if (full) return fmtPhone(d);
  return `${d.slice(0, 3)}-xxx-${d.slice(-4)}`;
}

async function pages<T>(run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await run(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/* ---------- โหลดรายการ ---------- */
export interface OppRow { code: string; p: string; date: string | null; opp: string; acc: string | null; name: string | null; kind: string | null; phone: string | null; staff: string | null; ok: boolean; why: string | null }
export interface RespRow { code: string; p: string; date: string | null; overall: number | null; top2: boolean; purpose: string | null; product: string | null; impress: string | null; improve: string | null; scores: Record<string, number | null> }

/** dealers = รหัสร้าน (ปลายทาง) ; คืนรายการเฉพาะเดือนในช่วงข้อมูล */
export async function loadDetail(sb: Sb, dealers: string[], scope: Scope) {
  const [from, to] = loadRange(scope);
  const srcCodes = [...new Set(dealers.flatMap(sources))];
  const { data: ds } = await sb.from("dealers").select("code, name, model").in("code", dealers);
  const model = new Map((ds ?? []).map((d) => [d.code as string, d.model as string]));
  const heCodes = srcCodes.filter((c) => model.get(canon(c)) === "Housing Expert");
  const scgCodes = srcCodes.filter((c) => model.get(canon(c)) === "SCG Home");

  // Opp (HE): ตัดซ้ำต่อร้าน x ครึ่งปี x ลูกค้า นับที่เดือนแรก
  type I = { id: number; opp_id: string; dealer_code: string; period: string; created_date: string | null; account_id: string | null; rep_code: string | null; creator: string | null };
  const intake = heCodes.length ? await pages<I>((a, b) => sb.from("design_intake_lines").select("id, opp_id, dealer_code, period, created_date, account_id, rep_code, creator").in("dealer_code", heCodes).gte("period", from).lte("period", to).order("id").range(a, b)) : [];
  intake.sort((x, y) => (x.period + (x.created_date ?? "") + x.opp_id).localeCompare(y.period + (y.created_date ?? "") + y.opp_id));
  const first = new Map<string, I>();
  for (const r of intake) { const k = `${canon(r.dealer_code)}|${halfOf(r.period)}|${r.account_id || r.opp_id}`; if (!first.has(k)) first.set(k, r); }
  const shown = intake.filter((r) => inScope(scope, r.period));
  const accIds = [...new Set(shown.map((r) => r.account_id).filter((x): x is string => !!x))];
  const accs = new Map<string, { name: string | null; kind: string | null; phone: string | null }>();
  for (let i = 0; i < accIds.length; i += 300) {
    const { data } = await sb.from("crm_accounts").select("account_id, name, kind, phone").in("account_id", accIds.slice(i, i + 300));
    for (const a of data ?? []) accs.set(a.account_id as string, { name: a.name as string | null, kind: a.kind as string | null, phone: a.phone as string | null });
  }
  const repIds = [...new Set(shown.map((r) => r.rep_code).filter((x): x is string => !!x))];
  const { data: reps } = repIds.length ? await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", repIds) : { data: [] as { rep_code: string; name: string; nickname: string | null }[] };
  const repName = new Map((reps ?? []).map((r) => [r.rep_code as string, r.nickname ? `${r.name} (${r.nickname})` : (r.name as string)]));
  const opps: OppRow[] = shown.map((r) => {
    const f = first.get(`${canon(r.dealer_code)}|${halfOf(r.period)}|${r.account_id || r.opp_id}`)!;
    const ok = f === r;
    const a = r.account_id ? accs.get(r.account_id) : undefined;
    return {
      code: canon(r.dealer_code), p: r.period, date: r.created_date ? String(r.created_date).slice(0, 10) : null, opp: r.opp_id, acc: r.account_id,
      name: a?.name ?? null, kind: a?.kind ?? null, phone: a?.phone ?? null,
      staff: (r.rep_code && repName.get(r.rep_code)) || (r.creator ? `ผู้ใช้ CRM ${r.creator}` : null),
      ok, why: ok ? null : `ลูกค้าซ้ำในรอบ (นับแล้วที่ ${f.opp_id} ${monthLabel(f.period)})`,
    };
  });

  // ผู้ตอบ
  type C = { id: number; dealer_code: string; period: string; eval_date: string | null; overall: number | null; purpose: string | null; product: string | null; impress_text: string | null; improve_text: string | null; q_welcome: number | null; q_recommend: number | null; q_inform: number | null; q_ontime: number | null; q_estimate: number | null; q_refer: number | null };
  const [sf, st] = scope.kind === "month" ? [scope.p, scope.p] : [from, to];
  const cs = heCodes.length ? await pages<C>((a, b) => sb.from("cust_sat_lines").select("id, dealer_code, period, eval_date, overall, purpose, product, impress_text, improve_text, q_welcome, q_recommend, q_inform, q_ontime, q_estimate, q_refer").in("dealer_code", heCodes).gte("period", sf).lte("period", st).order("id").range(a, b)) : [];
  type S = { id: number; dealer_code: string; period: string; eval_date: string | null; overall: number | null; reason: string | null; product_group: string | null; impress_text: string | null; improve_text: string | null; q_staff: number | null; q_price: number | null; q_quality: number | null };
  const ss = scgCodes.length ? await pages<S>((a, b) => sb.from("scghome_sat_lines").select("id, dealer_code, period, eval_date, overall, reason, product_group, impress_text, improve_text, q_staff, q_price, q_quality").in("dealer_code", scgCodes).gte("period", sf).lte("period", st).order("id").range(a, b)) : [];
  const resp: RespRow[] = [
    ...cs.filter((r) => inScope(scope, r.period)).map((r) => ({ code: canon(r.dealer_code), p: r.period, date: r.eval_date, overall: r.overall === null ? null : Number(r.overall), top2: Number(r.overall) >= 9, purpose: r.purpose, product: r.product, impress: r.impress_text, improve: r.improve_text,
      scores: { ต้อนรับ: r.q_welcome, แนะนำสินค้า: r.q_recommend, แจ้งขั้นตอน: r.q_inform, ตรงเวลา: r.q_ontime, ถอดแบบ: r.q_estimate, แนะนำต่อ: r.q_refer } })),
    ...ss.filter((r) => inScope(scope, r.period)).map((r) => ({ code: r.dealer_code, p: r.period, date: r.eval_date, overall: r.overall === null ? null : Number(r.overall), top2: Number(r.overall) >= 9, purpose: r.reason, product: r.product_group, impress: r.impress_text, improve: r.improve_text,
      scores: { พนักงาน: r.q_staff, ราคา: r.q_price, คุณภาพ: r.q_quality } })),
  ].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  return { opps, resp, names: new Map((ds ?? []).map((d) => [d.code as string, d.name as string])), model };
}

/* ---------- Excel ---------- */
export interface MonthCount { code: string; name: string; model: string; p: string; r: number; o: number }
export function buildExcel(opts: { scope: Scope; full: boolean; who: string; counts: MonthCount[]; opps: OppRow[]; resp: RespRow[]; names: Map<string, string>; multi: boolean }) {
  const { scope, full, counts, opps, resp, names, multi } = opts;
  const wb = XLSX.utils.book_new();
  const storeCols = (code: string) => (multi ? { ร้าน: names.get(code) ?? code, รหัสร้าน: code } : {});
  const add = (name: string, rows: Record<string, unknown>[], pctCol?: string) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ หมายเหตุ: "ไม่มีรายการในช่วงนี้" }]);
    const keys = Object.keys(rows[0] ?? { หมายเหตุ: 1 });
    ws["!cols"] = keys.map((k) => ({ wch: Math.min(48, Math.max(9, k.length + 2, ...rows.slice(0, 300).map((r) => String(r[k] ?? "").length))) }));
    if (rows.length) ws["!autofilter"] = { ref: `A1:${XLSX.utils.encode_col(keys.length - 1)}${rows.length + 1}` };
    if (pctCol) { const ci = keys.indexOf(pctCol); for (let r = 1; r <= rows.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: ci })]; if (c && typeof c.v === "number") c.z = "0.0%"; } }
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  // สรุป: สะสมในครึ่งปีต่อร้าน (เหมือนในแอป)
  const sum: Record<string, unknown>[] = [];
  const acc = new Map<string, { r: number; o: number }>();
  for (const c of [...counts].sort((a, b) => (a.code + a.p).localeCompare(b.code + b.p))) {
    const k = `${c.code}|${halfOf(c.p)}`; const a = acc.get(k) ?? { r: 0, o: 0 }; a.r += c.r; a.o += c.o; acc.set(k, a);
    if (!inScope(scope, c.p)) continue;
    const short = Math.max(0, Math.ceil(a.o * 0.5) - a.r);
    sum.push({ ...storeCols(c.code), ...(multi ? { โมเดล: c.model } : {}), เดือน: monthLabel(c.p), รอบ: halfOf(c.p).endsWith("A") ? "ม.ค.–มิ.ย." : "ก.ค.–ธ.ค.", "ผู้ตอบเดือนนี้": c.r, [c.model === "SCG Home" ? "Job ใหม่เดือนนี้" : "ลูกค้าใหม่เดือนนี้"]: c.o, "ผู้ตอบสะสมในรอบ": a.r, "ตัวหารสะสมในรอบ": a.o, "% สะสม": a.o ? a.r / a.o : 0, "เทียบเกณฑ์ 50%": short ? `ขาดอีก ${short} คน` : "ผ่าน" });
  }
  add("สรุป", sum, "% สะสม");
  const oppRows = opps.map((x) => ({ ...storeCols(x.code), เดือน: monthLabel(x.p), "เลข Opp": x.opp, วันที่: x.date ?? "", ลูกค้า: x.name ?? "", ประเภท: x.kind ?? "", เบอร์: showPhone(x.phone, full) ?? "ไม่มีเบอร์", รหัสบัญชี: x.acc ?? "", พนักงาน: x.staff ?? "ไม่ระบุ", นับ: x.ok ? "นับ" : "ซ้ำ", เหตุผล: x.why ?? "" }));
  add("ลูกค้าใหม่ (Opp)", oppRows);
  const sm = new Map<string, { code: string; s: string; ok: number; dup: number; byM: Record<string, number> }>();
  for (const x of opps) { const k = `${x.code}|${x.staff ?? "ไม่ระบุ"}`; const v = sm.get(k) ?? { code: x.code, s: x.staff ?? "ไม่ระบุ", ok: 0, dup: 0, byM: {} }; if (x.ok) { v.ok++; v.byM[monthLabel(x.p)] = (v.byM[monthLabel(x.p)] ?? 0) + 1; } else v.dup++; sm.set(k, v); }
  const mcols = [...new Set(opps.map((x) => x.p))].sort().map(monthLabel);
  add("รายพนักงาน", [...sm.values()].sort((a, b) => a.code.localeCompare(b.code) || b.ok - a.ok).map((v) => ({ ...storeCols(v.code), พนักงาน: v.s, "ลูกค้าใหม่ (นับ)": v.ok, "Opp ที่ซ้ำ": v.dup, ...Object.fromEntries(mcols.map((m) => [m, v.byM[m] ?? 0])) })));
  add("ผู้ตอบแบบประเมิน", resp.map((x) => ({ ...storeCols(x.code), เดือน: monthLabel(x.p), วันที่: x.date ?? "", คะแนนรวม: x.overall ?? "", "Top 2 Box": x.top2 ? "ใช่" : "", วัตถุประสงค์: x.purpose ?? "", สินค้า: x.product ?? "", ...Object.fromEntries(Object.entries(x.scores).map(([k, v]) => [k, v ?? ""])), ประทับใจ: x.impress ?? "", ควรปรับปรุง: x.improve ?? "" })));
  const note = [
    ["หมายเหตุ"],
    [`ช่วงข้อมูล: ${scopeLabel(scope)} · ดาวน์โหลดโดย ${opts.who} · ${new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}`],
    [full ? "ฉบับ Area / Coach / Admin (เบอร์ลูกค้าเต็ม)" : "ฉบับร้านค้า (เบอร์ลูกค้าซ่อนบางส่วน)"],
    ["ข้อมูลลูกค้า ใช้ภายในเพื่อตรวจสอบเท่านั้น ห้ามส่งต่อ / เผยแพร่ · ระบบบันทึกผู้ดาวน์โหลด"],
    ["Housing Expert: สัดส่วนผู้ประเมิน = ผู้ตอบแบบประเมิน ÷ ลูกค้าที่เปิด Opp (ตัดลูกค้าซ้ำด้วยรหัสบัญชีภายในรอบ ม.ค.–มิ.ย. / ก.ค.–ธ.ค.) · ไม่รวมงานสำรวจ BA · ตรงกับ KPI2 ของ HSE"],
    ["SCG Home: ตัวหาร = จำนวน Job ที่ขายได้ใน Odoo (มีเฉพาะจำนวน ไม่มีรายการ Job)"],
    ["ลูกค้ามักตอบหลังเดือนที่มาใช้บริการ จึงดู % เฉพาะยอดสะสม · แบบประเมินไม่มีชื่อผู้ตอบและชื่อพนักงาน"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(note); ws["!cols"] = [{ wch: 130 }];
  XLSX.utils.book_append_sheet(wb, ws, "หมายเหตุ");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
