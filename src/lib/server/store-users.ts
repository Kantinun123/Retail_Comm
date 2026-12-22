/* ผู้ใช้ที่ "ทำงานในนามร้าน" : บัญชีร้าน (role dealer) + ผู้บริหารร้าน / ผู้จัดการร้านที่มีบัญชีและยังเปิดสิทธิ์เข้าหน้าร้านค้า
   ใช้เป็นผู้รับแจ้งเตือนของร้าน (ตรวจลิงก์ ตรวจมาตรฐาน คำขอสิทธิ์ ฯลฯ) */
import type { createServiceClient } from "@/lib/supabase/service";
type Sb = ReturnType<typeof createServiceClient>;
export interface StoreUser { id: string; dealer_code: string; rep_code: string | null; is_test: boolean; leader: boolean }

/** ผู้บริหาร/ผู้จัดการร้านที่เข้าหน้าร้านค้าได้ (เฉพาะที่มีบัญชีอนุมัติแล้ว) ; dealerCodes ว่าง = ทุกร้าน */
export async function leaderUsers(sb: Sb, dealerCodes?: string[]): Promise<StoreUser[]> {
  let q = sb.from("sale_reps").select("rep_code, dealer_code").in("position", ["store_exec", "store_mgr"]).eq("is_active", true).neq("leader_dealer_access", false).not("dealer_code", "is", null).limit(3000);
  if (dealerCodes?.length) q = q.in("dealer_code", dealerCodes);
  const { data: reps } = await q;
  const list = reps ?? [];
  if (!list.length) return [];
  const { data: profs } = await sb.from("profiles").select("id, rep_code, is_test").eq("role", "sales").eq("status", "approved").in("rep_code", list.map((r) => r.rep_code as string));
  const dealerOf = new Map(list.map((r) => [r.rep_code as string, r.dealer_code as string]));
  return (profs ?? []).map((p) => ({ id: p.id as string, dealer_code: dealerOf.get(p.rep_code as string) ?? "", rep_code: p.rep_code as string, is_test: !!p.is_test, leader: true })).filter((p) => p.dealer_code);
}

/** บัญชีร้าน + ผู้บริหาร/ผู้จัดการ ของร้านนั้น (ผู้รับแจ้งเตือนของร้าน) */
export async function storeUsers(sb: Sb, dealerCode: string): Promise<StoreUser[]> {
  const { data } = await sb.from("profiles").select("id, is_test").eq("role", "dealer").eq("dealer_code", dealerCode).eq("status", "approved");
  const dealers: StoreUser[] = (data ?? []).map((p) => ({ id: p.id as string, dealer_code: dealerCode, rep_code: null, is_test: !!p.is_test, leader: false }));
  return [...dealers, ...(await leaderUsers(sb, [dealerCode]))];
}