import { createServiceClient } from "@/lib/supabase/service";

/**
 * พนักงานคนนี้ถูกซ่อนผลประโยชน์ในแอปหรือไม่ (ใช้กับพนักงานขายที่ดูของตัวเองเท่านั้น)
 * กติกา: รายคน (benefits_override = hide/show) ชนะสวิตช์ร้าน (dealers.hide_staff_benefits)
 */
export async function benefitsHiddenForRep(repCode: string): Promise<boolean> {
  const sb = createServiceClient();
  const { data: rep } = await sb.from("sale_reps").select("dealer_code, benefits_override").eq("rep_code", repCode).maybeSingle();
  if (!rep) return false;
  if (rep.benefits_override === "hide") return true;
  if (rep.benefits_override === "show") return false;
  if (!rep.dealer_code) return false;
  const { data: d } = await sb.from("dealers").select("hide_staff_benefits").eq("code", rep.dealer_code as string).maybeSingle();
  return d?.hide_staff_benefits === true;
}

/**
 * ซ่อนผลประโยชน์ให้ ctx นี้หรือไม่ : ผู้ดูแลร้านที่เปิด "ดูในฐานะพนักงาน" (viewAs.byLeader) เห็นเสมอ
 * (Admin ที่ดูในฐานะพนักงานเห็นเหมือนที่พนักงานเห็น = ถูกซ่อนตามจริง)
 */
export async function benefitsHiddenFor(ctx: { repCode: string | null; viewAs?: { byLeader?: boolean } }): Promise<boolean> {
  if (!ctx.repCode || ctx.viewAs?.byLeader) return false;
  return benefitsHiddenForRep(ctx.repCode);
}

export const BENEFITS_HIDDEN_MESSAGE = "ร้านนี้ไม่แสดงผลประโยชน์ในแอป สอบถามผู้ดูแลร้าน";

/** สิทธิ์ดูข้อมูลร้านรายคน (Admin เปิดให้) : 0 = ไม่มี, 1 = ระดับร้าน, 2 = ร้าน + พนักงาน ; ต้องยังทำงานอยู่และสังกัดร้านนั้น */
export async function leaderAccess(repCode: string | null | undefined): Promise<{ level: 0 | 1 | 2; dealerCode: string | null }> {
  if (!repCode) return { level: 0, dealerCode: null };
  const { data } = await createServiceClient().from("sale_reps").select("dealer_code, is_active, store_view_access").eq("rep_code", repCode).maybeSingle();
  if (!data || data.is_active === false || !data.dealer_code) return { level: 0, dealerCode: null };
  const lv = Number(data.store_view_access ?? 0);
  return { level: lv >= 2 ? 2 : lv === 1 ? 1 : 0, dealerCode: data.dealer_code as string };
}

/**
 * ผู้ดูแลร้าน (role sales ที่ Admin เปิดสิทธิ์) ดูในฐานะ target ได้หรือไม่ (อ่านอย่างเดียว ตรวจซ้ำทุก request)
 * - ระดับ 1+: บัญชีร้านค้า (dealer) ของร้านตัวเอง
 * - ระดับ 2 : บัญชีพนักงานขาย (sales) ที่ยังทำงานอยู่ในร้านตัวเอง (ไม่ใช่ตัวเอง)
 * บัญชีทดสอบ: ดูได้เฉพาะเมื่อผู้ดูเป็นบัญชีทดสอบ
 */
export async function leaderMayViewAs(
  real: { role: string; repCode: string | null; isTest: boolean },
  target: { role: string | null; dealer_code: string | null; rep_code: string | null; is_test: boolean | null },
): Promise<boolean> {
  if (real.role !== "sales") return false;
  if (target.is_test === true && !real.isTest) return false;
  const acc = await leaderAccess(real.repCode);
  if (acc.level === 0 || !acc.dealerCode) return false;
  if (target.role === "dealer") return target.dealer_code === acc.dealerCode;
  if (acc.level === 2 && target.role === "sales" && target.rep_code && target.rep_code !== real.repCode) {
    const { data } = await createServiceClient().from("sale_reps").select("dealer_code, is_active").eq("rep_code", target.rep_code).maybeSingle();
    return !!data && data.is_active !== false && data.dealer_code === acc.dealerCode;
  }
  return false;
}
