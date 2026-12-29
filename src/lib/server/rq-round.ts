/* รอบสั่งเสื้อประจำปี : SE ตอบไซส์ -> โค้ชอนุมัติรายคน -> Admin ตัดรอบสั่ง -> Excel โรงงาน -> สร้างใบจัดส่ง */
import * as XLSX from "xlsx";
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { rqEnabled, rqPeople, rqRoleOf, type RqPerson } from "@/lib/server/rq";

type Sb = ReturnType<typeof createServiceClient>;
export type RoundStatus = "answered" | "approved" | "later" | "skipped" | "ordered" | "distributed";
export interface SizeQty { sku: string; qty: number }
export interface RoundRow { id: number; title: string; year: number; status: "open" | "closed"; is_test: boolean; final_cutoff: string | null; created_at: string }
export interface AnswerRow {
  id: number; round_id: number; rep_code: string; dealer_code: string | null; name: string | null; nickname: string | null; sizes: SizeQty[];
  status: RoundStatus; note: string | null; answered_by_coach: boolean; answered_at: string; decided_at: string | null; batch_no: number | null; request_id: number | null;
}
export type RoundRole = "admin" | "coach" | "area" | "se" | "none";

export function roundRoleOf(ctx: AuthContext): RoundRole {
  const r = rqRoleOf(ctx);
  if (r === "admin" || r === "coach" || r === "area") return r;
  if (ctx.role === "sales" && ctx.repCode && ctx.dealerCode && !ctx.leader) return "se";
  return "none";
}
export const roundAllowed = (ctx: AuthContext, role: RoundRole) => role !== "none" && (rqEnabled() || ctx.isTest || role === "admin");

export async function currentRound(sb: Sb, isTest: boolean): Promise<RoundRow | null> {
  const { data } = await sb.from("rq_rounds").select("*").eq("is_test", isTest).order("id", { ascending: false }).limit(1).maybeSingle();
  return (data as RoundRow | null) ?? null;
}
const inScope = (ctx: AuthContext, dealer: string | null) => ctx.allowedDealerCodes === "all" || (!!dealer && ctx.allowedDealerCodes.includes(dealer));
export const dealerInScope = inScope;

/** ตรวจไซส์ที่ตอบ : ต้องเป็นเสื้อ, รวมไม่เกินโควตาที่เหลือ (ไม่นับคำตอบของตัวเองเดิม) */
export function checkSizes(sizes: unknown, person: RqPerson, skuOk: (s: string) => boolean): { ok: true; sizes: SizeQty[] } | { ok: false; error: string } {
  if (!Array.isArray(sizes)) return { ok: false, error: "กรุณาเลือกไซส์" };
  const m = new Map<string, number>();
  for (const x of sizes as { sku?: unknown; qty?: unknown }[]) {
    const sku = typeof x?.sku === "string" ? x.sku.trim().slice(0, 30) : "";
    const qty = Math.floor(Number(x?.qty));
    if (!sku || !(qty > 0)) continue;
    if (!skuOk(sku)) return { ok: false, error: `ไซส์ ${sku} ใช้ไม่ได้` };
    m.set(sku, (m.get(sku) ?? 0) + qty);
  }
  const total = [...m.values()].reduce((a, b) => a + b, 0);
  if (!total) return { ok: false, error: "กรุณาเลือกเสื้ออย่างน้อย 1 ตัว" };
  if (total > person.remaining) return { ok: false, error: `เกินโควตาฟรี (เหลือ ${person.remaining} ตัว)` };
  return { ok: true, sizes: [...m.entries()].map(([sku, qty]) => ({ sku, qty })) };
}

/** โควตาของคนนี้ โดยไม่นับคำตอบรอบนี้ของตัวเอง (กันนับซ้ำเมื่อแก้คำตอบ) */
export async function personFor(sb: Sb, dealer: string, repCode: string, isTest: boolean, roundId: number): Promise<RqPerson | null> {
  const people = await rqPeople(sb, dealer, isTest);
  const p = people.find((x) => x.repCode === repCode);
  if (!p) return null;
  const { data: mine } = await sb.from("rq_round_answers").select("sizes, status, request_id").eq("round_id", roundId).eq("rep_code", repCode).maybeSingle();
  if (mine && ["answered", "approved", "ordered"].includes(mine.status as string) && !mine.request_id) {
    const n = ((mine.sizes as SizeQty[]) ?? []).reduce((a, s) => a + s.qty, 0);
    return { ...p, used: Math.max(0, p.used - n), remaining: Math.min(p.quota, p.remaining + n) };
  }
  return p;
}

async function pushMany(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string) {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: `rq-round-${url}` }).catch(() => 0)));
}
/** โค้ชของร้านในรายการ (rep_store_assignments -> profiles) ; ใบทดสอบ = โค้ชทดสอบ */
export async function coachIdsFor(sb: Sb, dealers: string[], isTest: boolean): Promise<string[]> {
  if (isTest) {
    const { data } = await sb.from("profiles").select("id").eq("role", "coach").eq("status", "approved").eq("is_test", true);
    return (data ?? []).map((x) => x.id as string);
  }
  if (!dealers.length) return [];
  const { data: asg } = await sb.from("rep_store_assignments").select("rep_code").in("dealer_code", dealers).eq("role_in_store", "coach");
  const reps = [...new Set((asg ?? []).map((a) => a.rep_code as string))];
  if (!reps.length) return [];
  const { data } = await sb.from("profiles").select("id").eq("role", "coach").eq("status", "approved").eq("is_test", false).in("rep_code", reps);
  return (data ?? []).map((x) => x.id as string);
}
export async function notifyRoundOpen(sb: Sb, r: RoundRow) {
  const { data: coaches } = await sb.from("profiles").select("id").eq("role", "coach").eq("status", "approved").eq("is_test", r.is_test);
  const { data: ses } = await sb.from("profiles").select("id").eq("role", "sales").eq("status", "approved").eq("is_test", r.is_test).not("rep_code", "is", null);
  const cut = r.final_cutoff ? ` · ตอบภายใน ${r.final_cutoff}` : "";
  await pushMany(sb, [...(coaches ?? []), ...(ses ?? [])].map((x) => x.id as string), "เปิดรอบสั่งเสื้อโปโลประจำปี", `${r.title}${cut}`, "/app/rq/round");
}
export async function notifyCoaches(sb: Sb, dealers: string[], isTest: boolean, title: string, body: string) {
  await pushMany(sb, await coachIdsFor(sb, dealers, isTest), title, body, "/app/rq/round");
}
export async function notifyAdmins(sb: Sb, isTest: boolean, title: string, body: string) {
  const { data } = await sb.from("profiles").select("id").eq("role", "admin").eq("status", "approved").eq("is_test", isTest);
  await pushMany(sb, (data ?? []).map((x) => x.id as string), title, body, "/app/rq/round");
}

/** Excel ส่งโรงงาน : สรุปยอดรวมต่อไซส์ + รายชื่อแพ็กตามร้าน (batch > 1 = มัดเสริม) */
export async function batchWorkbook(sb: Sb, round: RoundRow, batchNo: number): Promise<Buffer> {
  const { data: ans } = await sb.from("rq_round_answers").select("*").eq("round_id", round.id).eq("batch_no", batchNo).order("dealer_code").order("name");
  const rows = (ans ?? []) as unknown as AnswerRow[];
  const { data: skus } = await sb.from("rq_skus").select("id, grp, size, sort").like("grp", "เสื้อ%").order("sort");
  const sk = new Map((skus ?? []).map((s) => [s.id as string, s]));
  const { data: dl } = await sb.from("dealers").select("code, name").in("code", [...new Set(rows.map((r) => r.dealer_code).filter(Boolean) as string[])]);
  const dn = new Map((dl ?? []).map((d) => [d.code as string, d.name as string]));
  const tot = new Map<string, number>();
  for (const r of rows) for (const s of r.sizes) tot.set(s.sku, (tot.get(s.sku) ?? 0) + s.qty);
  const sum = [["ชนิด", "ไซส์", "จำนวน (ตัว)"], ...(skus ?? []).filter((s) => tot.has(s.id as string)).map((s) => [s.grp as string, s.size as string, tot.get(s.id as string)!]), ["", "รวม", [...tot.values()].reduce((a, b) => a + b, 0)]];
  const list: (string | number)[][] = [["ร้าน", "ชื่อร้าน", "ชื่อ", "ชื่อเล่น", "ชนิด", "ไซส์", "จำนวน", "หมายเหตุ"]];
  for (const r of rows) for (const s of r.sizes) list.push([r.dealer_code ?? "", dn.get(r.dealer_code ?? "") ?? "", r.name ?? "", r.nickname ?? "", (sk.get(s.sku)?.grp as string) ?? "", (sk.get(s.sku)?.size as string) ?? s.sku, s.qty, batchNo > 1 ? `มัดเสริม รอบที่ ${batchNo}` : ""]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), "สรุปยอด");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(list), "รายชื่อตามร้าน");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
