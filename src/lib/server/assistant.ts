/* น้องเลขา — ฝั่ง server: สรุปงานเช้านี้ตามบทบาท + FAQ (Google Sheet) + ผู้ติดต่อ
   ใช้ทั้ง /api/assistant/brief และ cron แจ้งเตือน 08:30 (/api/cron/assistant-brief) */
import type { AuthContext } from "@/lib/supabase/auth-context";
import type { createServiceClient } from "@/lib/supabase/service";
import { buildTracking, bangkokToday } from "@/lib/server/eval-tracking";
import { activeTopics, examEnabled, isExaminee } from "@/lib/server/exam";
import { isInUse, parseCsv, safeUrl } from "@/lib/server/sales-tools";
import type { BriefItem, Contact, Faq } from "@/lib/commission/assistant-store";

type Sb = ReturnType<typeof createServiceClient>;
export type AssistantRole = "sales" | "dealer" | "area" | "admin" | "other";
const AREA_ROLES = new Set(["area", "coach", "re", "area_head"]);
/** รายการในสรุปงานที่ซ่อนไว้ก่อน (ผู้ใช้สั่ง 29 พ.ย. 69) */
const SHOW_EXAM = false;
const SHOW_DEALER_BOQ = false;
export function assistantRole(ctx: AuthContext): AssistantRole {
  if (ctx.role === "admin") return "admin";
  if (ctx.role === "sales") return "sales";
  if (AREA_ROLES.has(ctx.role)) return "area";
  if (ctx.role === "dealer") return "dealer";
  return "other";
}

/** ผู้ติดต่อเมื่อน้องเลขาตอบไม่ได้ (ผู้ใช้กำหนด 29 พ.ย. 69: admin กันตินันท์) — เปลี่ยนได้ด้วย env ASSISTANT_CONTACT_* */
export function assistantContact(): Contact {
  return {
    name: process.env.ASSISTANT_CONTACT_NAME?.trim() || "กันตินันท์ โค้วบุญญะราศรี",
    role: process.env.ASSISTANT_CONTACT_ROLE?.trim() || "ผู้ดูแลระบบ Retail Comm",
    phone: process.env.ASSISTANT_CONTACT_PHONE?.trim() || "065-984-4173",
    email: process.env.ASSISTANT_CONTACT_EMAIL?.trim() || "kantinkn@scg.com",
  };
}

const daysAgo = (today: string, n: number) => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dTh = (d: string) => `${Number(d.slice(8, 10))} ${TH_M[Number(d.slice(5, 7)) - 1]} ${(Number(d.slice(0, 4)) + 543) % 100}`;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });

/* ---------- Lead (ปีนี้) ---------- */
async function leadItems(sb: Sb, today: string, scope: { rep?: string; dealers?: string[] | null }, mine: boolean): Promise<BriefItem[]> {
  const year = today.slice(0, 4);
  const base = () => {
    let q = sb.from("lead_tracking_lines").select("lead_id", { count: "exact", head: true }).gte("period", `${year}-01`);
    if (scope.rep) q = q.eq("rep_code", scope.rep);
    else if (scope.dealers) q = q.in("dealer_code", scope.dealers.length ? scope.dealers : ["__none__"]);
    else q = q.not("dealer_code", "is", null);
    return q;
  };
  const [late, allNew, stale] = await Promise.all([
    base().eq("status", "New").lte("created_date", daysAgo(today, 5)),
    base().eq("status", "New"),
    base().eq("status", "Follow-up").lt("updated_date", daysAgo(today, 7)),
  ]);
  const items: BriefItem[] = [];
  const who = mine ? "ของคุณ" : "ของร้าน";
  if ((allNew.count ?? 0) > 0)
    items.push({
      key: "lead-new", icon: "contact_phone", tone: (late.count ?? 0) > 0 ? "red" : "amber",
      title: `Lead ${who} ยังเป็น New`, sub: (late.count ?? 0) > 0 ? `เกิน SLA (> 4 วัน) ${late.count} ราย · โทรหาลูกค้าแล้วอัปเดตใน CRM` : "ยังอยู่ใน SLA · ติดต่อลูกค้าภายใน 2 วัน",
      count: allNew.count ?? 0, href: "/app/leads", urgent: (late.count ?? 0) > 0,
    });
  if ((stale.count ?? 0) > 0)
    items.push({ key: "lead-stale", icon: "update", tone: "amber", title: "Lead ไม่อัปเดตเกิน 7 วัน", sub: "สถานะกำลังติดตาม · อัปเดตความคืบหน้าใน CRM", count: stale.count ?? 0, href: "/app/leads", urgent: false });
  return items;
}

/* ---------- พนักงานขาย ---------- */
async function salesItems(sb: Sb, ctx: AuthContext, today: string): Promise<BriefItem[]> {
  const items: BriefItem[] = [];
  if (!ctx.repCode) return items;
  items.push(...(await leadItems(sb, today, { rep: ctx.repCode }, true)));
  // BOQ ที่ต้องทำต่อ
  if (process.env.BOQ_ENABLED === "1" || ctx.isTest) {
    const { data: boq } = await sb.from("boq_requests").select("id, req_no, customer_name, status").eq("rep_code", ctx.repCode).eq("is_test", ctx.isTest).in("status", ["need_info", "submitted", "boq_ok", "quoted"]).limit(200);
    const by = (s: string) => (boq ?? []).filter((b) => b.status === s);
    const first = (s: string) => by(s)[0];
    if (by("need_info").length) items.push({ key: "boq-info", icon: "help", tone: "red", title: "ห้องแบบขอข้อมูลเพิ่ม (BOQ)", sub: `${first("need_info")!.req_no} ${first("need_info")!.customer_name}`, count: by("need_info").length, href: by("need_info").length === 1 ? `/app/boq/${first("need_info")!.id}` : "/app/boq", urgent: true });
    if (by("submitted").length) items.push({ key: "boq-review", icon: "architecture", tone: "blue", title: "ห้องแบบส่ง BOQ แล้ว รอคุณตรวจ", sub: `${first("submitted")!.req_no} ${first("submitted")!.customer_name}`, count: by("submitted").length, href: by("submitted").length === 1 ? `/app/boq/${first("submitted")!.id}` : "/app/boq", urgent: true });
    if (by("boq_ok").length) items.push({ key: "boq-quote", icon: "request_quote", tone: "violet", title: "BOQ ผ่านแล้ว รอเสนอราคาลูกค้า", sub: "ใส่เลขใบเสนอราคาเมื่อเสนอแล้ว", count: by("boq_ok").length, href: "/app/boq", urgent: false });
    if (by("quoted").length) items.push({ key: "boq-result", icon: "flag", tone: "slate", title: "เสนอราคาแล้ว รอผล Win / Loss", sub: "แจ้งผลเมื่อลูกค้าตัดสินใจ", count: by("quoted").length, href: "/app/boq", urgent: false });
  }
  // คำขอคืนเงิน
  if (process.env.REFUND_ENABLED === "1" || ctx.isTest) {
    const { data: rf } = await sb.from("refund_requests").select("id, req_no, cust_name, status, transfer_date").eq("requester_id", ctx.userId).eq("is_test", ctx.isTest).in("status", ["returned", "finance_returned", "transferred"]).limit(100);
    const fix = (rf ?? []).filter((r) => r.status !== "transferred");
    const inform = (rf ?? []).filter((r) => r.status === "transferred");
    if (fix.length) items.push({ key: "refund-fix", icon: "currency_exchange", tone: "red", title: "คำขอคืนเงิน ต้องแก้ไข", sub: `${fix[0].req_no} ${fix[0].cust_name} · ${fix[0].status === "finance_returned" ? "Finance แจ้งแก้" : "ผู้อนุมัติตีกลับ"}`, count: fix.length, href: fix.length === 1 ? `/app/refund/${fix[0].id}` : "/app/refund", urgent: true });
    if (inform.length) items.push({ key: "refund-inform", icon: "campaign", tone: "emerald", title: "โอนเงินคืนแล้ว รอแจ้งลูกค้า", sub: `${inform[0].req_no} ${inform[0].cust_name}${inform[0].transfer_date ? ` · โอน ${dTh(inform[0].transfer_date as string)}` : ""}`, count: inform.length, href: inform.length === 1 ? `/app/refund/${inform[0].id}` : "/app/refund", urgent: true });
  }
  // ข้อสอบ Competency — ผู้ใช้ให้ซ่อนไว้ก่อน (29 พ.ย. 69) ; เปิดคืนด้วย SHOW_EXAM = true
  if (SHOW_EXAM && examEnabled(ctx) && isExaminee(ctx)) {
    const { data: rounds } = await sb.from("exam_rounds").select("id, deadline_on").eq("status", "open").lte("starts_on", today).order("deadline_on").limit(1);
    const r = rounds?.[0];
    if (r) {
      const [topics, { data: att }] = await Promise.all([
        activeTopics(sb),
        sb.from("exam_attempts").select("topic_id").eq("round_id", r.id).eq("rep_code", ctx.repCode).eq("is_test", ctx.isTest).eq("status", "submitted").eq("passed", true).limit(1000),
      ]);
      const done = new Set((att ?? []).map((a) => a.topic_id as number)).size;
      const left = Math.round((Date.parse(r.deadline_on as string) - Date.parse(today)) / 864e5);
      if (topics.length && done < topics.length)
        items.push({ key: "exam", icon: "quiz", tone: left <= 7 ? "red" : "slate", title: "ข้อสอบ Competency", sub: `ผ่านแล้ว ${done}/${topics.length} หัวข้อ · เดดไลน์ ${dTh(r.deadline_on as string)}${left >= 0 ? ` (อีก ${left} วัน)` : " (เลยกำหนด)"}`, count: `${done}/${topics.length}`, href: "/app/exam", urgent: left <= 7 });
    }
  }
  return items;
}

/* ---------- ร้านค้า ---------- */
async function dealerItems(sb: Sb, ctx: AuthContext, today: string): Promise<BriefItem[]> {
  const code = ctx.dealerCode;
  if (!code) return [];
  const items = await leadItems(sb, today, { dealers: [code] }, false);
  // BOQ ของร้าน — ผู้ใช้ให้ซ่อนไว้ก่อน (29 พ.ย. 69) ; เปิดคืนด้วย SHOW_DEALER_BOQ = true
  if (SHOW_DEALER_BOQ && (process.env.BOQ_ENABLED === "1" || ctx.isTest)) {
    const { count } = await sb.from("boq_requests").select("id", { count: "exact", head: true }).eq("dealer_code", code).eq("is_test", ctx.isTest).in("status", ["waiting", "working", "revise", "need_info", "submitted"]);
    if (count) items.push({ key: "boq-open", icon: "architecture", tone: "blue", title: "BOQ ของร้านที่กำลังดำเนินการ", sub: "พนักงานในร้านขอไว้ · รอห้องแบบ / รอพนักงานตรวจ", count, href: "/app/boq", urgent: false });
  }
  return items;
}

/* ---------- Area / Coach / หัวหน้า Area ---------- */
async function areaItems(sb: Sb, ctx: AuthContext, today: string): Promise<BriefItem[]> {
  const stores = ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
  const items: BriefItem[] = [];
  if (process.env.REFUND_ENABLED === "1" || ctx.isTest) {
    const { data: rf } = await sb.from("refund_requests").select("id, req_no, cust_name, updated_at").eq("approver_id", ctx.userId).eq("status", "pending_approval").eq("is_test", ctx.isTest).order("updated_at").limit(100);
    if (rf?.length) {
      const late = rf.filter((r) => Date.now() - Date.parse(r.updated_at as string) > 20 * 3600e3).length;
      items.push({ key: "refund-approve", icon: "currency_exchange", tone: "red", title: "คำขอคืนเงิน รอคุณอนุมัติ", sub: late ? `ค้างข้ามวัน ${late} รายการ · SLA อนุมัติภายในวัน` : `${rf[0].req_no} ${rf[0].cust_name}`, count: rf.length, href: rf.length === 1 ? `/app/refund/${rf[0].id}` : "/app/refund", urgent: true });
    }
  }
  // ร้านที่ยังไม่ตรวจเดือนนี้ (Coach / RE / Area)
  if (ctx.role !== "area_head" && stores && stores.length) {
    const t = await buildTracking(sb, today.slice(0, 7), stores);
    const seen = new Set<string>();
    const missing = t.coaches.flatMap((c) => c.stores).filter((s) => s.required && s.status === "missing" && !seen.has(s.code) && !!seen.add(s.code));
    const dim = Number(today.slice(8, 10));
    const lastDay = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
    if (missing.length)
      items.push({ key: "eval-missing", icon: "fact_check", tone: lastDay - dim <= 5 ? "red" : "amber", title: `ร้านที่ยังไม่ตรวจ ${TH_M[Number(today.slice(5, 7)) - 1]}`, sub: `${missing.slice(0, 3).map((s) => s.name.replace(/^(บ\.|บจก\.|หจก\.)\s*/, "")).join(" · ")}${missing.length > 3 ? " …" : ""} · เหลือ ${lastDay - dim} วันก่อนปิดเดือน`, count: missing.length, href: "/app/eval-tracking", urgent: lastDay - dim <= 5 });
  }
  // ร้านที่ Lead ค้าง New มากสุด
  const year = today.slice(0, 4);
  let lq = sb.from("lead_tracking_lines").select("dealer_code").eq("status", "New").gte("period", `${year}-01`).not("dealer_code", "is", null).limit(1000);
  if (stores) lq = lq.in("dealer_code", stores.length ? stores : ["__none__"]);
  const { data: nl } = await lq;
  if (nl?.length) {
    const by = new Map<string, number>();
    nl.forEach((r) => by.set(r.dealer_code as string, (by.get(r.dealer_code as string) ?? 0) + 1));
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const { data: ds } = await sb.from("dealers").select("code, name").in("code", top.map((x) => x[0]));
    const nm = new Map((ds ?? []).map((d) => [d.code as string, String(d.name).replace(/^(บ\.|บจก\.|หจก\.)\s*/, "")]));
    items.push({ key: "lead-stores", icon: "contact_phone", tone: "violet", title: "Lead ค้าง New ในร้านที่ดูแล", sub: top.map(([c, n]) => `${nm.get(c) ?? c} ${n}`).join(" · "), count: nl.length, href: "/app/leads", urgent: false });
  }
  return items;
}

/* ---------- Admin ---------- */
async function adminItems(sb: Sb, today: string): Promise<BriefItem[]> {
  const items: BriefItem[] = [];
  const [{ data: runs }, signups, resets, emps, qs] = await Promise.all([
    sb.from("sync_runs").select("job, status, started_at, summary").gte("started_at", new Date(Date.now() - 26 * 3600e3).toISOString()).order("started_at", { ascending: false }).limit(1000),
    sb.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending").not("requested_dealer_code", "is", null),
    sb.from("password_reset_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("employee_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("assistant_questions").select("id", { count: "exact", head: true }).eq("resolved", false).gte("created_at", new Date(Date.now() - 7 * 864e5).toISOString()),
  ]);
  // งาน sync ที่รอบล่าสุดไม่สำเร็จ (failed / guard) ภายใน 26 ชม.
  const latest = new Map<string, { status: string; started_at: string; summary: string | null }>();
  (runs ?? []).forEach((r) => { if (r.status !== "skipped" && !latest.has(r.job as string)) latest.set(r.job as string, r as { status: string; started_at: string; summary: string | null }); });
  const bad = [...latest.entries()].filter(([, r]) => r.status !== "ok");
  if (bad.length)
    items.push({ key: "sync-bad", icon: "sync_problem", tone: "red", title: "Sync ข้อมูลไม่สำเร็จ", sub: bad.slice(0, 2).map(([j, r]) => `${j} (${r.status === "guard" ? "หยุดเพราะข้อมูลลดผิดปกติ" : "ผิดพลาด"} ${fmtTime(r.started_at)})`).join(" · "), count: bad.length, href: "/app/data-center", urgent: true });
  const pend = (signups.count ?? 0) + (resets.count ?? 0);
  if (pend) items.push({ key: "accounts", icon: "manage_accounts", tone: "amber", title: "บัญชีผู้ใช้รอดำเนินการ", sub: [signups.count ? `สมัครใหม่ ${signups.count}` : "", resets.count ? `ขอรีเซ็ตรหัส ${resets.count}` : ""].filter(Boolean).join(" · "), count: pend, href: "/app/admin-users", urgent: true });
  if (emps.count) items.push({ key: "emp-req", icon: "person_add", tone: "blue", title: "คำขอเพิ่มพนักงาน รออนุมัติ", sub: "จาก Area / Coach", count: emps.count, href: "/app/employee-requests", urgent: false });
  if (qs.count) items.push({ key: "unanswered", icon: "help", tone: "slate", title: "คำถามที่น้องเลขาตอบไม่ได้", sub: "7 วันล่าสุด · เพิ่มคำตอบใน Google Sheet", count: qs.count, href: "/app/chat?q=" + encodeURIComponent("คำถามที่น้องเลขาตอบไม่ได้"), urgent: false });
  return items;
}

export async function buildBrief(sb: Sb, ctx: AuthContext): Promise<BriefItem[]> {
  const today = bangkokToday();
  const r = assistantRole(ctx);
  if (r === "sales") return salesItems(sb, ctx, today);
  if (r === "dealer") return dealerItems(sb, ctx, today);
  if (r === "area") return areaItems(sb, ctx, today);
  if (r === "admin") return adminItems(sb, today);
  return [];
}

/* ---------- FAQ: Google Sheet (ทีมแก้เอง) + ชุดเริ่มต้น ----------
   คอลัมน์ (หาจากชื่อหัว): คำถาม | คำค้น (คั่นด้วย ,) | คำตอบ | บทบาท (ว่าง = ทุกคน ; sales,dealer,area,admin) | ลิงก์ | ข้อความปุ่ม | การใช้งาน (ใช้ = แสดง) */
const BUILTIN: Faq[] = [
  { q: "รอบจ่ายผลประโยชน์เมื่อไร", keywords: ["รอบจ่าย", "จ่ายเมื่อไร", "จ่ายวันไหน", "โอนเมื่อไร", "ได้เงินเมื่อไร"], a: "ผลประโยชน์แต่ละประเภทจ่ายตามรอบไฟล์ของเจ้าของข้อมูล (ส่วนใหญ่ช้า 1-2 เดือน) ดูวันที่จ่ายจริงได้ในหน้ารายละเอียดของแต่ละประเภท เดือนที่ไฟล์ยังไม่มาจะแสดง \"รอข้อมูล\" ไม่ใช่ ฿0", roles: null, href: null, cta: null },
  { q: "ทำไมยอดยังไม่ขึ้น", keywords: ["ยอดไม่ขึ้น", "ยังไม่ขึ้น", "ยอดไม่ตรง", "ข้อมูลไม่อัปเดต", "ไม่อัปเดต"], a: "ข้อมูลแต่ละแหล่งอัปเดตตามรอบ sync (ยอดขายหลายรอบต่อวัน, CRM วันละครั้งช่วงเช้า, ไฟล์ผลประโยชน์รายเดือน) ดูวันที่ \"ข้อมูลถึง\" ใต้การ์ดแต่ละใบ ถ้าเลยรอบแล้วยังไม่ขึ้น ส่งคำถามให้ผู้ดูแลได้เลย", roles: null, href: null, cta: null },
  { q: "เปลี่ยนรหัสผ่าน", keywords: ["เปลี่ยนรหัส", "รหัสผ่าน", "password"], a: "เปลี่ยนรหัสผ่านได้ที่เมนู ฉัน → เปลี่ยนรหัสผ่าน ถ้าลืมรหัส กด \"ลืมรหัสผ่าน\" ที่หน้า login แล้ว Admin จะรีเซ็ตให้", roles: null, href: "/app/change-password", cta: "เปลี่ยนรหัสผ่าน" },
  { q: "ติดตั้งแอปบนมือถือ", keywords: ["ติดตั้งแอป", "หน้าจอโฮม", "home screen", "ไอคอน"], a: "เปิดแอปใน Safari (iPhone) หรือ Chrome (Android) แล้วเลือก \"เพิ่มลงหน้าจอโฮม\" (ใน LINE ติดตั้งไม่ได้ ต้องเปิดในเบราว์เซอร์ก่อน) เปิดแจ้งเตือนได้ที่เมนู ฉัน", roles: null, href: null, cta: null },
  { q: "ติดต่อผู้ดูแลระบบ", keywords: ["ติดต่อ", "ผู้ดูแล", "เจ้าหน้าที่", "admin", "แอดมิน"], a: "__contact__", roles: null, href: null, cta: null },
  { q: "โปรโมชั่นเดือนนี้มีอะไร", keywords: ["โปรโมชั่น", "โปรโมชัน", "promotion", "ส่วนลด", "ของแถม"], a: "รวมโปรโมชั่นทั้งหมดอยู่ในลิงก์ด้านล่างค่ะ (อยู่ที่หน้าเครื่องมือ หัวข้อ โปรโมชั่น ด้วย)", roles: ["sales", "dealer", "area", "admin"], href: "/api/promo/go?k=storemate", cta: "เปิดรวมโปรโมชั่น" },
];
let faqCache: { at: number; faqs: Faq[] } | null = null;
const clean = (s: string | undefined) => String(s ?? "").replace(/\s+/g, " ").trim();
export async function loadFaqs(): Promise<{ faqs: Faq[]; sheetUrl: string | null }> {
  const id = process.env.ASSISTANT_FAQ_GSHEET_ID?.trim();
  const gid = process.env.ASSISTANT_FAQ_GSHEET_GID?.trim() || "0";
  const sheetUrl = id ? `https://docs.google.com/spreadsheets/d/${id}/edit#gid=${gid}` : null;
  if (!id) return { faqs: BUILTIN, sheetUrl };
  if (faqCache && Date.now() - faqCache.at < 10 * 60 * 1000) return { faqs: faqCache.faqs, sheetUrl };
  try {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=csv&gid=${encodeURIComponent(gid)}`, { redirect: "follow", cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const rows = parseCsv(await res.text());
    const h = (rows[0] ?? []).map((x) => clean(x));
    const col = (name: string) => h.findIndex((x) => x === name);
    const [cQ, cK, cA, cR, cL, cC, cU] = ["คำถาม", "คำค้น", "คำตอบ", "บทบาท", "ลิงก์", "ข้อความปุ่ม", "การใช้งาน"].map(col);
    if (cQ < 0 || cA < 0) throw new Error("ไม่พบคอลัมน์ คำถาม / คำตอบ");
    const sheet: Faq[] = [];
    for (const r of rows.slice(1)) {
      const q = clean(r[cQ]), a = String(r[cA] ?? "").trim();
      if (!q || !a) continue;
      if (cU >= 0 && !isInUse(r[cU])) continue;
      const roles = cR >= 0 ? clean(r[cR]).toLowerCase().split(/[,\s]+/).filter((x) => ["sales", "dealer", "area", "admin"].includes(x)) : [];
      sheet.push({
        q: q.slice(0, 200), a: a.slice(0, 2000),
        keywords: cK >= 0 ? clean(r[cK]).split(/[,，]/).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 20) : [],
        roles: roles.length ? roles : null,
        href: cL >= 0 ? safeUrl(r[cL]) ?? (/^\/app\//.test(clean(r[cL])) ? clean(r[cL]) : null) : null,
        cta: cC >= 0 ? clean(r[cC]).slice(0, 40) || null : null,
      });
    }
    // คำถามใน Sheet มาก่อน (ทับชุดเริ่มต้นที่คำถามซ้ำ)
    const faqs = [...sheet, ...BUILTIN.filter((b) => !sheet.some((s) => s.q === b.q))];
    faqCache = { at: Date.now(), faqs };
    return { faqs, sheetUrl };
  } catch {
    return { faqs: faqCache?.faqs ?? BUILTIN, sheetUrl };
  }
}
