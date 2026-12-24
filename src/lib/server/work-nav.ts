import type { createServiceClient } from "@/lib/supabase/service";
import type { AuthContext } from "@/lib/supabase/auth-context";
import { buildWorklist, type WorkItem } from "@/lib/server/sales-home";
import { loadQuotePlan, quotePlanCard } from "@/lib/server/quote-plan";
import { paylinkAllowed } from "@/lib/server/paylink";
/* เมนูย่อยใต้ "ติดตามงาน" (พนักงานขาย): ตัวเลข = งานที่รอคุณ ; สี = ความเร่ง ; ใช้กติกาเดียวกับกระดานติดตามงาน + การ์ดใบเสนอราคา */
type Sb = ReturnType<typeof createServiceClient>;
export type NavTone = "red" | "amber" | "grey";
export interface NavItem { k: string; icon: string; t: string; n: number; tone: NavTone; hint: string; href: string }

const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thD = (s: string) => `${+s.slice(8, 10)} ${TH_M[+s.slice(5, 7) - 1]}`;
/** แถวรวม ("อีก N ราย", "N งาน") นับตามตัวเลขในหัวข้อ ; แถวปกติ = 1 */
const AGG = /-(more|quiet|group)\b|^tl-mine$/;
const weight = (it: WorkItem) => (AGG.test(it.id) ? Number((it.title.match(/(\d[\d,]*)\s*(ราย|งาน|รายการ)/)?.[1] ?? "1").replace(/,/g, "")) : 1);
const sumW = (xs: WorkItem[]) => xs.reduce((s, x) => s + weight(x), 0);

export async function buildWorkNav(sb: Sb, ctx: AuthContext): Promise<NavItem[]> {
  const [w, qp] = await Promise.all([buildWorklist(sb, ctx), loadQuotePlan(sb, ctx, "se").catch(() => null)]);
  const out: NavItem[] = [];
  const byType = (t: WorkItem["type"]) => w.items.filter((x) => x.type === t);
  const mine = (xs: WorkItem[]) => xs.filter((x) => x.col === "today" || x.col === "week");
  const tone = (xs: WorkItem[]): NavTone => (xs.some((x) => x.col === "today") ? "red" : xs.length ? "amber" : "grey");
  const parts = (pairs: [number, string][]) => pairs.filter(([n]) => n > 0).map(([n, t]) => `${t} ${n}`).join(" · ");

  // 1) อัปเดตใบเสนอราคา (รอบแจ้งผลิต)
  if (qp && qp.quotes.length) {
    const c = quotePlanCard(qp);
    const daysLeft = Math.round((Date.parse(c.close) - Date.parse(qp.today)) / 864e5);
    const t: NavTone = !c.todo ? "grey" : daysLeft <= 2 ? "red" : "amber";
    out.push({ k: "quote", icon: "request_quote", t: "ใบเสนอราคาแจ้งแผนผลิต", n: c.todo, tone: t, href: "/app/quote-plan",
      hint: !c.todo ? "อัปเดตครบแล้ว" : daysLeft >= 0 ? `ปิดรับอีก ${daysLeft} วัน · ส่งทีมผลิต ${thD(c.send)}` : "เปิดรับจนกว่า Admin ยืนยันยอด" });
  }
  // 2) คำขอ BOQ
  if (w.flags.boq) {
    const all = byType("boq"), m = mine(all), has = (s: string) => m.filter((x) => x.sub.includes(s)).length;
    out.push({ k: "boq", icon: "architecture", t: "คำขอ BOQ ของฉัน", n: m.length, tone: tone(m), href: "/app/boq",
      hint: m.length ? parts([[has("ขอข้อมูล"), "ห้องแบบขอข้อมูล"], [has("รอคุณตรวจ"), "BOQ ส่งกลับ"], [has("รอเสนอราคา"), "รอเสนอราคา"], [has("รอผล"), "รอผล Win/Loss"]]) : all.some((x) => x.col === "wait") ? `ห้องแบบกำลังทำ ${all.filter((x) => x.col === "wait").length} งาน` : "ไม่มีงานรอคุณ" });
  }
  // 3) คืนเงินลูกค้า
  if (w.flags.refund) {
    const all = byType("refund"), m = mine(all), has = (s: string) => m.filter((x) => x.sub.includes(s)).length;
    out.push({ k: "refund", icon: "currency_exchange", t: "ขอคืนเงินลูกค้า", n: m.length, tone: tone(m), href: "/app/refund",
      hint: m.length ? parts([[has("แจ้งแก้ไข") + has("ตีกลับ"), "ถูกตีกลับ"], [has("รอแจ้งลูกค้า"), "โอนแล้ว รอแจ้งลูกค้า"]]) : all.some((x) => x.col === "wait") ? `รอทีมอื่น ${all.filter((x) => x.col === "wait").length} คำขอ` : "ไม่มีงานรอคุณ" });
  }
  // 3b) ลิงก์ชำระเงิน Sfinpay (แสดงเมื่อเปิดใช้ หรือเคยมีคำขอ)
  if (paylinkAllowed(ctx)) {
    const { data } = await sb.from("paylink_requests").select("status, cur_inst, pcts, updated_at").eq("requester_id", ctx.userId).eq("is_test", ctx.isTest).not("status", "in", "(closed,cancelled)");
    const rows = data ?? [];
    const { data: lk } = rows.length ? await sb.from("paylink_links").select("expires_at, paid_at, link, request_id, paylink_requests!inner(requester_id, status)").eq("paylink_requests.requester_id", ctx.userId).eq("paylink_requests.status", "link_sent").is("paid_at", null).not("link", "is", null) : { data: [] };
    const sent = rows.filter((r) => r.status === "link_sent").length, next = rows.filter((r) => r.status === "next").length;
    const waitAdmin = rows.filter((r) => r.status === "waiting" || r.status === "working").length;
    const soon = (lk ?? []).filter((l) => l.expires_at && Date.parse(l.expires_at as string) - Date.now() < 864e5).length;
    const n = sent + next;
    out.push({ k: "paylink", icon: "add_link", t: "ลิงก์ชำระเงิน", n, tone: soon ? "red" : n ? "amber" : "grey", href: "/app/paylink",
      hint: n ? parts([[sent, "รอลูกค้าชำระ"], [next, "ขอลิงก์งวดถัดไป"], [soon, "ลิงก์ใกล้หมดอายุ"]]) : waitAdmin ? `รอ Sale Admin ${waitAdmin} คำขอ` : "ไม่มีงานรอคุณ" });
  }
  // 4) Lead Online
  {
    const m = mine(byType("lead")), late = m.filter((x) => x.col === "today");
    out.push({ k: "lead", icon: "contact_phone", t: "Lead Online", n: sumW(m), tone: tone(m), href: "/app/leads",
      hint: m.length ? parts([[sumW(late), "เกินกำหนด"], [sumW(m.filter((x) => x.col === "week")), "ต้องติดตาม"]]) : "ไม่มี Lead ค้าง" });
  }
  // 5) Timeline ลูกค้า
  {
    const all = byType("sla"), m = mine(all), late = m.filter((x) => x.col === "today"), wait = all.filter((x) => x.col === "wait");
    out.push({ k: "timeline", icon: "timeline", t: "Timeline ลูกค้า", n: sumW(m), tone: tone(m), href: "/app/timeline",
      hint: m.length ? parts([[sumW(late), "ค้างนาน"], [sumW(m.filter((x) => x.col === "week")), "ถึงคิวคุณ"]]) : wait.length ? `รอทีมอื่น ${sumW(wait)} งาน` : "ไม่มีงานค้างที่คุณ" });
  }
  return out;
}
