import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { pushConfigError, pushConfigured, pushToUser } from "@/lib/server/push";
import { loadHolidays } from "@/lib/server/boq";
import { emailEnabled, emailUsers } from "@/lib/server/email";
import { REMIND, businessHoursBetween, instAmounts, saleAdminIds } from "@/lib/server/paylink";
/**
 * เตือนคำขอลิงก์ชำระเงินที่ค้าง — Vercel Cron 09:30 / 13:30 / 16:30 (เวลาไทย) จ.–ศ.
 * - ยังไม่มีคนรับงาน เกิน 2 ชม.ทำการ                    -> Sale Admin ทุกคน        (ครั้งเดียวต่อรอบลิงก์)
 * - Sale Admin รับแล้ว / SE ขอใหม่ ยังไม่ส่งลิงก์ เกิน 4 ชม.ทำการ -> Sale Admin ที่รับงาน (วันละครั้ง)
 * - ลิงก์เหลืออายุไม่ถึง 24 ชม. ยังไม่ชำระ                -> SE                     (ครั้งเดียวต่อลิงก์)
 * - ลิงก์หมดอายุ ยังไม่ชำระ                               -> SE                     (ครั้งเดียวต่อลิงก์)
 * - งวดก่อนชำระแล้ว ยังไม่ขอลิงก์งวดถัดไป เกิน 3 วัน          -> SE                     (วันละครั้ง)
 * ชั่วโมงทำการ = 08:30–17:30 จ.–ศ. ไม่นับวันหยุด ; คำขอทดสอบเตือนเฉพาะบัญชีทดสอบ
 * ป้องกันด้วย CRON_SECRET ; กันส่งซ้ำด้วย reminder_log ; ?dry=1 = ดูแผนอย่างเดียว
 * ช่องทาง: push + กระดิ่งเสมอ ; อีเมล **ปิดเป็นค่าเริ่มต้น** (อีเมลส่งเฉพาะตามขั้นตอนใน notifyPaylink) — เปิดกลับด้วย env PAYLINK_REMINDER_EMAIL=1 แล้ว Redeploy
 */
const REMINDER_EMAIL = () => process.env.PAYLINK_REMINDER_EMAIL === "1";
const DAY = 86400000;
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const sb = createServiceClient();
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 3600000);
  const today = bkk.toISOString().slice(0, 10);
  const holidays = await loadHolidays(sb);
  const offDay = bkk.getUTCDay() === 0 || bkk.getUTCDay() === 6 || holidays.has(today);
  if (offDay && !dry) return NextResponse.json({ ok: true, today, skipped: "holiday" });

  const { data: reqs } = await sb.from("paylink_requests")
    .select("id, req_no, status, cust_name, total, wht, pcts, cur_inst, requester_id, admin_id, updated_at, is_test, dealer_code, requester_name")
    .in("status", ["waiting", "working", "link_sent", "next"]);
  const rows = reqs ?? [];
  const ids = rows.map((r) => r.id as number);
  const { data: links } = ids.length ? await sb.from("paylink_links").select("id, request_id, round_no, inst, kind, asked_at, link, sent_at, expires_at, paid_at").in("request_id", ids) : { data: [] };
  const lastOf = new Map<number, Record<string, unknown>>();
  for (const l of links ?? []) { const c = lastOf.get(l.request_id as number); if (!c || (l.round_no as number) > (c.round_no as number)) lastOf.set(l.request_id as number, l); }
  const dls = [...new Set(rows.map((r) => r.dealer_code).filter(Boolean))] as string[];
  const { data: dd } = dls.length ? await sb.from("dealers").select("code, name").in("code", dls) : { data: [] };
  const dealerName = new Map((dd ?? []).map((d) => [d.code as string, d.name as string]));
  const admins = new Map<boolean, string[]>();
  const adminsOf = async (t: boolean) => { if (!admins.has(t)) admins.set(t, await saleAdminIds(sb, t)); return admins.get(t)!; };

  type Msg = { kind: string; to: string; ref: string; title: string; body: string; url: string; isTest: boolean; stage: string; badge: string; tone: "warn" | "bad" };
  const plan: Msg[] = [];
  const add = (kind: string, to: (string | null)[], ref: string, title: string, body: string, url: string, x: Omit<Msg, "kind" | "to" | "ref" | "title" | "body" | "url">) =>
    to.filter((u): u is string => !!u).forEach((u) => plan.push({ kind, to: u, ref, title, body, url, ...x }));
  for (const r of rows) {
    const l = lastOf.get(r.id as number);
    if (!l) continue;
    const t = !!r.is_test;
    const pcts = r.pcts as number[];
    const amt = instAmounts(Number(r.total), !!r.wht, pcts)[r.cur_inst as number] ?? 0;
    const inst = pcts.length > 1 ? ` · งวด ${(r.cur_inst as number) + 1}/${pcts.length}` : "";
    const store = [r.dealer_code ? dealerName.get(r.dealer_code as string) : null, r.requester_name].filter(Boolean).join(" · ");
    const who = `${r.req_no} · ${r.cust_name}${inst} · ฿${amt.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`;
    const url = `/app/paylink/${r.id}`;
    const asked = businessHoursBetween(l.asked_at as string, now, holidays);
    if (r.status === "waiting" && asked > REMIND.waitHours) {
      add("paylink-wait", await adminsOf(t), `${r.id}:r${l.round_no}`, `คำขอลิงก์ชำระเงินยังไม่มีคนรับ · ${Math.floor(asked)} ชม.ทำการ`, `${store ? store + " · " : ""}${who}`, url, { isTest: t, stage: "รอ Sale Admin รับงาน", badge: "ยังไม่มีคนรับ", tone: "warn" });
    }
    if (r.status === "working" && !l.link && asked > REMIND.workHours) {
      add("paylink-work", [r.admin_id as string], `${r.id}:r${l.round_no}:${today}`, `ยังไม่ได้ส่งลิงก์ชำระเงิน · ${Math.floor(asked)} ชม.ทำการ`, `${store ? store + " · " : ""}${who}`, url, { isTest: t, stage: l.kind === "first" ? "กำลังออกลิงก์" : l.kind === "next" ? "ขอลิงก์งวดถัดไป" : "SE ขอลิงก์ใหม่", badge: "เลยกำหนด", tone: "bad" });
    }
    if (r.status === "link_sent" && l.link && !l.paid_at && l.expires_at) {
      const left = new Date(l.expires_at as string).getTime() - now.getTime();
      if (left <= 0) add("paylink-expired", [r.requester_id as string, ...(r.admin_id ? [r.admin_id as string] : [])], `${l.id}`, "ลิงก์ชำระเงินหมดอายุแล้ว · กดขอลิงก์ใหม่", who, url, { isTest: t, stage: "รอลูกค้าชำระ (ลิงก์หมดอายุ)", badge: "ลิงก์หมดอายุ", tone: "bad" });
      else if (left <= REMIND.expireSoonHours * 3600000) add("paylink-expiring", [r.requester_id as string, ...(r.admin_id ? [r.admin_id as string] : [])], `${l.id}`, "ลิงก์ชำระเงินจะหมดอายุภายใน 24 ชม. · ลูกค้ายังไม่ชำระ", who, url, { isTest: t, stage: "รอลูกค้าชำระ", badge: "ใกล้หมดอายุ", tone: "warn" });
    }
    if (r.status === "next" && now.getTime() - new Date(r.updated_at as string).getTime() > REMIND.nextDays * DAY) {
      add("paylink-next", [r.requester_id as string], `${r.id}:i${r.cur_inst}:${today}`, "ยังไม่ได้ขอลิงก์งวดถัดไป", who, url, { isTest: t, stage: "รอขอลิงก์งวดถัดไป", badge: "ค้าง", tone: "warn" });
    }
  }
  const pushReady = pushConfigured();
  if (dry) return NextResponse.json({ ok: true, dry: true, today, offDay, pushReady, pushError: pushReady ? null : pushConfigError, emailReady: emailEnabled(), reminderEmail: REMINDER_EMAIL(), plan });
  let sent = 0, skipped = 0, emails = 0;
  for (const m of plan) {
    const { data: seen } = await sb.from("reminder_log").select("id").eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).limit(1);
    if (seen?.length) { skipped++; continue; }
    const { error } = await sb.from("reminder_log").insert({ kind: m.kind, user_id: m.to, ref: m.ref, sent_on: today });
    if (error) { skipped++; continue; }
    const n = await pushToUser(sb, m.to, { title: m.title, body: m.body, url: m.url, tag: `${m.kind}-${m.ref}` });
    if (REMINDER_EMAIL()) emails += await emailUsers(sb, [m.to], {
      flow: "ลิงก์ชำระเงิน Sfinpay", subject: `[${m.badge}] ${m.body}`, badge: m.badge, tone: m.tone,
      title: m.title, lead: "ระบบเตือนงานค้างอัตโนมัติ (จ.–ศ. 09:30 / 13:30 / 16:30)",
      rows: [["คำขอ", m.body], ["ค้างที่", m.stage]], cta: { label: "เปิดคำขอ", url: m.url },
    }, [], m.isTest);
    await sb.from("reminder_log").update({ devices: n }).eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).eq("sent_on", today);
    sent += n;
  }
  return NextResponse.json({ ok: true, today, planned: plan.length, devicesSent: sent, emailsSent: emails, skipped });
}
