/* ช่องทางออนไลน์ของร้าน : สิทธิ์ + แจ้งเตือน
   - ดู: ทุกคนที่เห็นร้านนี้ (canAccessDealer)
   - Admin: เพิ่ม/แก้/ลบ/เรียงลำดับ มีผลทันที + อนุมัติคำขอ
   - บัญชีร้าน (role dealer) ของร้านนั้น: ส่งคำขอ เพิ่ม/แก้/ลบ (รออนุมัติ)
   - Area / Coach / RE / หัวหน้า Area ที่ดูแลร้าน: อนุมัติ / ไม่อนุมัติคำขอ
   โหมดดูในฐานะผู้ใช้ = อ่านอย่างเดียว */
import { canAccessDealer, type AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { storeUsers } from "@/lib/server/store-users";

type Sb = ReturnType<typeof createServiceClient>;
export const REVIEW_ROLES = new Set(["area", "coach", "re", "area_head"]);

export function linkCaps(ctx: AuthContext, code: string) {
  const view = ctx.role === "admin" || canAccessDealer(ctx, code);
  const ro = !!ctx.viewAs;
  return {
    view,
    edit: !ro && ctx.role === "admin",
    request: !ro && ctx.role === "dealer" && ctx.dealerCode === code,
    review: !ro && (ctx.role === "admin" || (REVIEW_ROLES.has(ctx.role) && canAccessDealer(ctx, code))),
  };
}

export async function actorName(sb: Sb, ctx: AuthContext): Promise<string> {
  const { data } = await sb.from("profiles").select("full_name, role").eq("id", ctx.userId).maybeSingle();
  const n = (data?.full_name as string | null)?.trim();
  if (ctx.leader) return `${ctx.leader.position === "store_mgr" ? "ผู้จัดการร้าน" : "ผู้บริหารร้าน"} ${n ?? ""}`.trim();
  if (ctx.role === "dealer") return n ? `ร้าน (${n})` : "บัญชีร้าน";
  const label = ctx.role === "admin" ? "Admin" : ctx.role === "coach" || ctx.role === "re" ? "Coach" : ctx.role === "area_head" ? "หัวหน้า Area" : "Area";
  return n ? `${label} ${n}` : label;
}

/** ผู้รับแจ้งเตือน : isTest = เรื่องของบัญชีทดสอบ -> ส่งเฉพาะบัญชีทดสอบ */
async function send(sb: Sb, ids: string[], title: string, body: string, url: string, isTest: boolean) {
  let list = [...new Set(ids)];
  if (!list.length) return;
  const { data } = await sb.from("profiles").select("id, is_test").in("id", list);
  const testBy = new Map((data ?? []).map((p) => [p.id as string, !!p.is_test]));
  list = list.filter((id) => (testBy.get(id) ?? false) === isTest);
  await Promise.all(list.map((id) => pushToUser(sb, id, { title, body, url, tag: `store-links-${url}` }).catch(() => 0)));
}

/** ร้านส่งคำขอ -> Admin ทุกคน + Area/Coach ที่ดูแลร้าน */
export async function notifyReviewers(sb: Sb, code: string, title: string, body: string, isTest: boolean) {
  const { data: admins } = await sb.from("profiles").select("id").eq("role", "admin").eq("status", "approved");
  const { data: asg } = await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", code);
  const reps = [...new Set((asg ?? []).map((a) => a.rep_code as string))];
  const { data: sup } = reps.length ? await sb.from("profiles").select("id").in("rep_code", reps).in("role", [...REVIEW_ROLES]).eq("status", "approved") : { data: [] as { id: string }[] };
  await send(sb, [...(admins ?? []), ...(sup ?? [])].map((p) => p.id as string), title, body, `/app/store/${code}?links=1`, isTest);
}

/** ตรวจแล้ว -> บัญชีร้าน + ผู้บริหาร/ผู้จัดการของร้านนั้น */
export async function notifyStore(sb: Sb, code: string, title: string, body: string, isTest: boolean) {
  const users = await storeUsers(sb, code);
  await send(sb, users.map((p) => p.id), title, body, `/app/store/${code}?links=1`, isTest);
}
