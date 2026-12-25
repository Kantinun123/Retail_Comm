import { createServiceClient } from "@/lib/supabase/service";
import type { AuthContext } from "@/lib/supabase/auth-context";
import { feedbackGroup, type FeedbackGroup } from "@/lib/commission/feedback-shared";

type Sb = ReturnType<typeof createServiceClient>;

export interface OpenRound { id: number; title: string; starts_on: string; ends_on: string; audience: "all" | "test" }

/** วันที่ปัจจุบัน (เวลาไทย) รูปแบบ YYYY-MM-DD */
export const bkkToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** เงื่อนไขพื้นฐาน: มี session จริง ไม่ใช่โหมดดูในฐานะผู้ใช้ และเปลี่ยนรหัสผ่านแล้ว */
export function feedbackEligible(ctx: AuthContext | null): ctx is AuthContext {
  return !!ctx && !ctx.viewAs && !ctx.mustChangePassword;
}
/** รอบจริง (all) = ไม่ถาม/ไม่นับบัญชีทดสอบ ; รอบซ้อม (test) = ถามเฉพาะบัญชีทดสอบ */
export const roundAudienceOk = (ctx: AuthContext, round: OpenRound) => (round.audience === "test" ? ctx.isTest : !ctx.isTest);

/** รอบที่เปิดอยู่ ณ วันนี้ (มีรอบเดียวที่เปิดได้พร้อมกัน) */
export async function getOpenRound(sb: Sb): Promise<OpenRound | null> {
  const today = bkkToday();
  const { data } = await sb
    .from("feedback_rounds")
    .select("id, title, starts_on, ends_on, audience")
    .eq("status", "open")
    .lte("starts_on", today)
    .gte("ends_on", today)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as OpenRound | null) ?? null;
}

export const groupOf = (ctx: AuthContext): FeedbackGroup => feedbackGroup(ctx.role);

/** ชื่อผู้ตอบ + ขอบเขตร้านสำหรับบันทึกพร้อมคำตอบ */
export async function whoIs(sb: Sb, ctx: AuthContext): Promise<{ name: string | null; store: string | null }> {
  const { data: p } = await sb.from("profiles").select("full_name, nickname").eq("id", ctx.userId).maybeSingle();
  const full = (p?.full_name as string | null)?.trim() || null;
  const nick = (p?.nickname as string | null)?.trim() || null;
  const name = full ? (nick ? `${full} (${nick})` : full) : nick;
  let store: string | null = null;
  if (ctx.allowedDealerCodes === "all") store = "ทุกร้าน";
  else if (ctx.dealerCode) {
    const { data: d } = await sb.from("dealers").select("name").eq("code", ctx.dealerCode).maybeSingle();
    store = (d?.name as string | null) ?? ctx.dealerCode;
  } else if (Array.isArray(ctx.allowedDealerCodes) && ctx.allowedDealerCodes.length) store = `${ctx.allowedDealerCodes.length} ร้าน`;
  return { name, store };
}
