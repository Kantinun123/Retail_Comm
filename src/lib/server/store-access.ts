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

export const BENEFITS_HIDDEN_MESSAGE = "ร้านนี้ไม่แสดงผลประโยชน์ในแอป สอบถามผู้ดูแลร้าน";
