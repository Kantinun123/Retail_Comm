/* สรุปความต้องการสินค้าจากใบเสนอราคา — ชนิดข้อมูล + กติกาที่ใช้ร่วมกันทั้งหน้าจอและ API
   A = Win + มีวันส่งของ (NEO) · B = Win ไม่มีวันส่งของ (ทีมขายระบุเดือน) · C = ยังไม่ Win (เลือกใบหลักต่อ Opp + ส่วนงาน แล้วบอกผล) */
export type Kind = "A" | "B" | "C";
export type Result = "win" | "unsure" | "loss" | "alt";
export interface Ans { month?: string; result?: Result; reason?: string; at: string; by: string | null; byName?: string | null; stale?: boolean }
export interface Dep { paid: boolean; at: string | null; amount?: number | null; by: string | null; src: "sys" | "store" | "win" }
export interface Q {
  id: string; base: string; nVer: number; opp: string | null; rd: string | null; kind: Kind; state: string; alt: boolean; part: string | null;
  modified: string; created: string | null; need: string | null; needMonth: string | null; store: string | null; code: string | null; model: string | null; region: string | null;
  owner: string | null; ownerRole: string | null; coach: string | null; area: string | null; cust: string; amount: number | null; tiles: number; status: string | null;
  items: [string, number][]; sol: string | null; pkg: string | null; prov: string | null; dist: string | null; depSys: { at: string | null; amount: number | null } | null;
}
/** cat = กลุ่ม (tile / ridge / acc) ; fam = รุ่น ; color = สี (ว่าง / "–" ในฐานข้อมูล -> แกะจากชื่อสินค้า ดู colorOf) */
export interface Prod { n: string; u: string; cat: string; mto: boolean; fam?: string; color?: string }
export const CAT_T: Record<string, string> = { tile: "กระเบื้อง", ridge: "ครอบ", acc: "อุปกรณ์" };
/** เกณฑ์สถานะใบที่ยังไม่ปิดขาย (อายุเวอร์ชันล่าสุด) : <= OPEN = กำลังเสนอ, <= QUIET = เงียบ, เกิน = ถือว่าไม่ปิด
    ใช้ทั้งใน scripts/sync-production-plan.mjs (ตัดสินสถานะ) และหน้าจอ (คำอธิบาย) — แก้ที่นี่ที่เดียว */
export const QP_OPEN_DAYS = 45;
export const QP_QUIET_DAYS = 90;
export const NO_COLOR = "ไม่ระบุสี";
/** สีของสินค้า: ใช้ค่าในฐานข้อมูลก่อน ; ไม่มี -> แกะจากชื่อ "...สี<ชื่อสี> XS / HB / *P ..."
    ชื่อที่ไม่มีคำว่า "สี" (เช่น "กระเบื้องเพรสทีจ มิสที เกรย์*P") -> ใช้ข้อความหลังชื่อรุ่น */
export function colorOf(p: Pick<Prod, "n" | "color" | "fam"> | undefined): string {
  if (!p) return NO_COLOR;
  if (p.color && p.color !== "–" && p.color !== "-") return p.color.trim();
  const clean = (s: string | undefined) => {
    const c = s?.replace(/\s+/g, " ").trim();
    return c && c.length >= 2 && /^[\p{L}\p{M} ]+$/u.test(c) ? c : null;
  };
  const m = p.n.match(/สี\s*([^*()\d]+?)(?=\s+(?:XS|HB|TPT|ทน|ลอน|แบบ)\b|\s*\*|\s*\(|\s*\d|$)/);
  const a = clean(m?.[1]);
  if (a) return a;
  const fam = p.fam && p.fam !== "อื่น ๆ" ? p.fam.split(/[ /]/)[0] : null;
  const at = fam ? p.n.indexOf(fam) : -1;
  if (at >= 0) {
    const rest = p.n.slice(at + fam!.length).replace(/^\s*(?:สลิม|Slim|รุ่น)\s*/i, "").split(/\*|\(|\d| XS\b| HB\b/)[0];
    const b = clean(rest);
    if (b) return b;
  }
  return NO_COLOR;
}
export interface Round { month: string; at: string; by: string; ids: string[]; snap: Record<string, Ans>; reo: Record<string, string> }
export type QpView = "se" | "coach" | "area" | "head" | "admin";
export interface QpData {
  ok: true; today: string; syncedAt: string | null; me: { view: QpView; rep: string | null; name: string | null };
  quotes: Q[]; answers: Record<string, Ans>; deps: Record<string, Dep>; reopened: Record<string, string>; rounds: Round[];
  people: Record<string, { n: string; pos: string | null }>; prods: Record<string, Prod>;
}

/** รอบแรกที่ใช้จริง ; รอบปัจจุบัน = เดือนแรกตั้งแต่นี้ที่ยังไม่ยืนยันสรุป */
export const FIRST_ROUND = "2026-12";
export const addM = (p: string, n: number) => { const d = new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export function currentRound(confirmedMonths: string[]): string {
  const s = new Set(confirmedMonths);
  let m = FIRST_ROUND;
  while (s.has(m)) m = addM(m, 1);
  return m;
}

export const needsAnswer = (q: Q) => q.kind !== "A";
export const answered = (q: Q, a?: Ans) => !!a && !a.stale && (q.kind === "B" ? !!a.month : !!a.result && (a.result !== "win" || !!a.month));
export function demandOf(q: Q, a?: Ans): { month: string | null; layer: "A" | "B" | "C" | "pending" | "out" } {
  if (q.kind === "A") return { month: q.needMonth, layer: "A" };
  if (!answered(q, a)) return { month: null, layer: q.kind === "C" && q.alt ? "out" : "pending" };
  if (q.kind === "B") return { month: a!.month!, layer: "B" };
  if (a!.result === "win") return { month: a!.month!, layer: "C" };
  return { month: null, layer: a!.result === "unsure" ? "pending" : "out" };
}
/** ใบนี้ถูกนับ (และถูกตัดยอดเมื่อยืนยันรอบ) ไหม — เดือนส่งของตั้งแต่เดือนปัจจุบัน */
export const counted = (q: Q, a: Ans | undefined, cur: string) => { const d = demandOf(q, a); return (d.layer === "A" || d.layer === "B" || d.layer === "C") && !!d.month && d.month >= cur; };

/** กลุ่มเลือกใบหลัก = Opp (หรือ Rudy / เลขใบ) + ส่วนงาน ; "roof" = ช่องแบบบ้านว่าง */
export const oppKey = (q: Q) => q.opp ?? q.rd ?? q.base;
export const gKey = (q: Q) => `${oppKey(q)}|${q.part ?? "roof"}`;
const PART_T: Record<string, string> = { upper: "รอบบน", lower: "รอบล่าง", truss: "Truss", roof: "ไม่ระบุส่วนงาน" };
export const partT = (p: string | null) => PART_T[p ?? "roof"] ?? p ?? "ไม่ระบุส่วนงาน";

/** ค่ามัดจำ/ค่าเตรียมการ: Win = ผ่านขั้นแล้ว (ล็อก) ; ยังไม่ Win = ไฟล์มัดจำ (ล็อก) หรือร้านติ๊กเอง */
export function effDep(q: Q, store?: Dep): Dep | undefined {
  const sys = q.depSys;
  if (q.kind !== "C") return { paid: true, src: "win", by: null, at: sys?.at ?? null, amount: sys?.amount ?? null };
  if (sys) return { paid: true, src: "sys", by: null, at: sys.at, amount: sys.amount };
  return store;
}

/** ใบที่ทีมขายยังต้องอัปเดต (ใช้นับในการ์ด / แจ้งเตือน) — C ตัดสินทั้งกลุ่ม */
export function todoQuotes(quotes: Q[], ans: Record<string, Ans>, sent: (id: string) => boolean): Q[] {
  const byG = new Map<string, Q[]>();
  quotes.filter((q) => q.kind === "C" && !sent(q.id)).forEach((q) => byG.set(gKey(q), [...(byG.get(gKey(q)) ?? []), q]));
  const gDone = (k: string) => (byG.get(k) ?? []).some((x) => { const a = ans[x.id]; return !!a && !a.stale && !!a.result && a.result !== "alt" && answered(x, a); });
  return quotes.filter((q) => !sent(q.id) && needsAnswer(q) && (q.kind === "C" ? !gDone(gKey(q)) : !answered(q, ans[q.id])));
}
