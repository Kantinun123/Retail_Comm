/* ปฏิทินวันจ่ายเงิน BA (ba_pay_calendar) -> เติม pay_date ให้แต่ละเดือนในผลสรุปของ /api/ba-incentive และ /api/ba-profit-share
   ไม่แก้ RPC (DB ใช้ร่วมกับ production) ; ตารางว่าง / อ่านไม่ได้ = ส่งผลสรุปเดิม (client ใช้ paid_date เดิม) */
import type { createServiceClient } from "@/lib/supabase/service";

type Sb = ReturnType<typeof createServiceClient>;
type Summary = { months?: { period: string }[] } & Record<string, unknown>;

export async function withPayDates(sb: Sb, summary: unknown, kind: "profit_share" | "incentive"): Promise<unknown> {
  const s = summary as Summary | null;
  if (!s || !Array.isArray(s.months) || !s.months.length) return summary;
  const col = kind === "profit_share" ? "profit_share_pay" : "incentive_pay";
  const { data, error } = await sb.from("ba_pay_calendar").select(`period, ${col}`).in("period", s.months.map((m) => m.period));
  if (error || !data?.length) return summary;
  const by = new Map((data as unknown as Record<string, string | null>[]).map((r) => [r.period as string, r[col] ?? null]));
  return { ...s, months: s.months.map((m) => (by.has(m.period) ? { ...m, pay_date: by.get(m.period) } : m)) };
}
