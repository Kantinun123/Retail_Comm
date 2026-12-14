import type { createServiceClient } from "@/lib/supabase/service";
import type { AuthContext } from "@/lib/supabase/auth-context";
/* สิทธิ์ "สร้างคำขอ BOQ DECAAR ใหม่" รายร้าน — Admin เปิด/ปิดที่ /app/boq/stores (dealers.boq_enabled)
   ชั้นนอก = BOQ_ENABLED (สวิตช์รวมทั้งระบบ) ; ชั้นใน = ร้านต้องถูกเปิด ; บัญชีทดสอบข้ามได้
   คำขอที่ส่งแล้วยังเห็นและทำต่อได้เสมอ (ฟังก์ชันนี้ใช้กับ "สร้างใหม่" เท่านั้น) */
type Sb = ReturnType<typeof createServiceClient>;
export const BOQ_STORE_DENIED = "ร้านของคุณยังไม่ได้เปิดสิทธิ์ขอ BOQ DECAAR · ติดต่อ Area / ผู้ดูแลระบบ";

export async function boqCreateAllowed(sb: Sb, ctx: AuthContext): Promise<boolean> {
  if (ctx.role !== "sales" || !ctx.dealerCode) return false;
  if (ctx.isTest) return true;
  if (process.env.BOQ_ENABLED !== "1") return false;
  const { data } = await sb.from("dealers").select("boq_enabled").eq("code", ctx.dealerCode).maybeSingle();
  return !!data?.boq_enabled;
}
