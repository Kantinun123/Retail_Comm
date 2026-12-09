/* ห้องคุยงาน BOQ (1 คำขอ = 1 ห้อง) — สมาชิก / สิทธิ์ / แจ้งเตือน
   สมาชิกอัตโนมัติ: พนักงานขายเจ้าของคำขอ, ห้องแบบที่รับงาน, Area / Coach ของร้าน, Marketing (อ่านอย่างเดียว)
   เชิญเพิ่ม: ร้านค้า (บัญชีร้านนั้น), พนักงานขายในร้าน, ห้องแบบคนอื่น, หัวหน้า Area, admin
   ทุกการอ่าน/เขียนผ่าน API (service role) — ตาราง boq_messages / boq_members / boq_reads / boq_share_links ไม่มี policy */
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { pushToUser } from "@/lib/server/push";
import { canViewRequest, marketingIds, salesUserIds } from "@/lib/server/boq";

type Sb = ReturnType<typeof createServiceClient>;
export const CLOSED_STATUSES = ["win", "loss", "cancelled"];
export interface ChatReq { id: number; req_no: string; customer_name: string; status: string; dealer_code: string; rep_code: string; designer_id: string | null; is_test: boolean }
export interface ChatMember { userId: string; name: string; role: string; label: string; auto: boolean; readOnly: boolean }

const ROLE_LABEL: Record<string, string> = { sales: "พนักงานขาย", designer: "ห้องแบบ", area: "Area", coach: "Coach", re: "RE", area_head: "หัวหน้า Area", marketing: "Marketing", dealer: "ร้านค้า", admin: "Admin" };

export async function loadChatReq(sb: Sb, id: number): Promise<ChatReq | null> {
  const { data } = await sb.from("boq_requests").select("id, req_no, customer_name, status, dealer_code, rep_code, designer_id, is_test").eq("id", id).maybeSingle();
  return (data as ChatReq | null) ?? null;
}

/** Area / Coach ของร้าน (บัญชีที่ผูก rep_code กับ rep_store_assignments ของร้านนี้) */
async function storeSupervisorIds(sb: Sb, dealerCode: string, isTest: boolean): Promise<string[]> {
  const { data: asg } = await sb.from("rep_store_assignments").select("rep_code").eq("dealer_code", dealerCode).in("role_in_store", ["manager", "coach"]);
  const reps = [...new Set((asg ?? []).map((a) => a.rep_code as string))];
  if (!reps.length) return [];
  const { data } = await sb.from("profiles").select("id").in("role", ["area", "coach", "re"]).in("rep_code", reps).eq("status", "approved").eq("is_test", isTest);
  return (data ?? []).map((r) => r.id as string);
}

/** สมาชิกทั้งหมด (อัตโนมัติ + ถูกเชิญ) พร้อมชื่อ */
export async function chatMembers(sb: Sb, r: ChatReq): Promise<ChatMember[]> {
  const [sales, sup, mk, inv] = await Promise.all([
    salesUserIds(sb, r.rep_code, r.is_test),
    storeSupervisorIds(sb, r.dealer_code, r.is_test),
    marketingIds(sb, r.is_test),
    sb.from("boq_members").select("user_id").eq("request_id", r.id),
  ]);
  const auto = new Set([...sales, ...(r.designer_id ? [r.designer_id] : []), ...sup, ...mk]);
  const invited = (inv.data ?? []).map((m) => m.user_id as string).filter((u) => !auto.has(u));
  const ids = [...auto, ...invited];
  if (!ids.length) return [];
  const { data: profs } = await sb.from("profiles").select("id, full_name, role, rep_code, email").in("id", ids);
  const reps = [...new Set((profs ?? []).map((p) => p.rep_code as string | null).filter(Boolean))] as string[];
  const { data: rn } = reps.length ? await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", reps) : { data: [] };
  const repName = new Map((rn ?? []).map((x) => [x.rep_code as string, x.nickname ? `${x.name} (${x.nickname})` : (x.name as string)]));
  const order = (m: ChatMember) => ["sales", "designer", "area", "coach", "re", "marketing"].indexOf(m.role) + (m.auto ? 0 : 10);
  return (profs ?? [])
    .map((p) => {
      const role = (p.role as string) ?? "";
      return {
        userId: p.id as string,
        name: (p.rep_code ? repName.get(p.rep_code as string) : null) ?? (p.full_name as string | null) ?? (p.email as string | null) ?? "ผู้ใช้",
        role,
        label: ROLE_LABEL[role] ?? role,
        auto: auto.has(p.id as string),
        readOnly: role === "marketing",
      };
    })
    .sort((a, b) => order(a) - order(b));
}

export interface ChatAccess { read: boolean; write: boolean; invite: boolean; share: boolean; member: ChatMember | null }
/** สิทธิ์ในห้อง: admin อ่าน/เขียนได้ทุกห้อง ; สมาชิกอ่านได้ ; เขียนได้ถ้าไม่ใช่ Marketing และงานยังไม่ปิด */
export function chatAccess(ctx: AuthContext, r: ChatReq, members: ChatMember[]): ChatAccess {
  const admin = ctx.role === "admin";
  if (!admin && !!r.is_test !== ctx.isTest) return { read: false, write: false, invite: false, share: false, member: null };
  const member = members.find((m) => m.userId === ctx.userId) ?? null;
  const read = admin || !!member;
  const open = !CLOSED_STATUSES.includes(r.status);
  const write = read && open && !(member?.readOnly && !admin);
  // ลิงก์ดูอย่างเดียว: พนักงานขายเจ้าของงาน + Area / Coach ของร้าน (+ admin)
  const share = open && (admin || (!!member && member.auto && ["sales", "area", "coach", "re"].includes(member.role)));
  return { read, write, invite: write, share, member };
}

/** เปิดหน้าคำขอได้ไหม: สิทธิ์เดิม หรือเป็นสมาชิกที่ถูกเชิญ */
export async function canViewOrInvited(sb: Sb, ctx: AuthContext, r: { id: number; rep_code: string; dealer_code: string; is_test?: boolean | null }): Promise<boolean> {
  if (canViewRequest(ctx, r)) return true;
  if (!!r.is_test !== ctx.isTest) return false;
  const { data } = await sb.from("boq_members").select("user_id").eq("request_id", r.id).eq("user_id", ctx.userId).maybeSingle();
  return !!data;
}

/** คนที่เชิญได้: ร้านค้านี้ / พนักงานขายในร้าน / ห้องแบบ / หัวหน้า Area / admin (ยังไม่อยู่ในห้อง) */
export async function invitable(sb: Sb, r: ChatReq, members: ChatMember[]): Promise<{ userId: string; name: string; label: string }[]> {
  const inRoom = new Set(members.map((m) => m.userId));
  const { data: storeReps } = await sb.from("sale_reps").select("rep_code, name, nickname").eq("dealer_code", r.dealer_code).neq("is_active", false);
  const repCodes = (storeReps ?? []).map((x) => x.rep_code as string);
  const repName = new Map((storeReps ?? []).map((x) => [x.rep_code as string, x.nickname ? `${x.name} (${x.nickname})` : (x.name as string)]));
  const base = () => sb.from("profiles").select("id, full_name, role, rep_code, email, dealer_code").eq("status", "approved").eq("is_test", r.is_test);
  const [dealer, sales, others] = await Promise.all([
    base().eq("role", "dealer").eq("dealer_code", r.dealer_code),
    repCodes.length ? base().eq("role", "sales").in("rep_code", repCodes) : Promise.resolve({ data: [] }),
    base().in("role", ["designer", "area_head", "admin"]),
  ]);
  return [...(dealer.data ?? []), ...(sales.data ?? []), ...(others.data ?? [])]
    .filter((p) => !inRoom.has(p.id as string))
    .map((p) => ({
      userId: p.id as string,
      name: (p.rep_code ? repName.get(p.rep_code as string) : null) ?? (p.full_name as string | null) ?? (p.email as string | null) ?? "ผู้ใช้",
      label: (ROLE_LABEL[p.role as string] ?? (p.role as string)) + (p.role === "dealer" ? " · เชิญเท่านั้น" : ""),
    }));
}

/** แจ้งเตือนข้อความใหม่: คนที่ถูก @ + คู่งาน (พนักงานขาย <-> ห้องแบบ) ; ไม่แจ้งตัวเอง / Marketing ที่ไม่ถูก @ */
export async function notifyChat(sb: Sb, r: ChatReq, members: ChatMember[], authorId: string, authorName: string, text: string, mentions: string[]) {
  const ids = new Set(mentions.filter((m) => members.some((x) => x.userId === m)));
  const author = members.find((m) => m.userId === authorId);
  if (author?.role === "sales" && r.designer_id) ids.add(r.designer_id);
  if (author?.role === "designer") members.filter((m) => m.role === "sales" && m.auto).forEach((m) => ids.add(m.userId));
  ids.delete(authorId);
  const url = `/app/boq/${r.id}?chat=1`;
  const title = mentions.length ? `${authorName} กล่าวถึงคุณ · ${r.req_no}` : `ข้อความใหม่ · ${r.req_no} ${r.customer_name}`;
  await Promise.all([...ids].map((u) => pushToUser(sb, u, { title, body: `${authorName}: ${text.slice(0, 120)}`, url, tag: `boq-chat-${r.id}` }).catch(() => 0)));
}

/** ผู้ใช้นับป้ายยังไม่อ่านในงานนี้ไหม (คนที่ทำงานจริง ไม่ใช่ Marketing / admin) */
export const countsUnread = (role: string) => ["sales", "designer", "area", "coach", "re", "dealer", "area_head"].includes(role);
