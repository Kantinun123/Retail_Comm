import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { pushConfigured, pushToUser } from "@/lib/server/push";
import { businessDaysBetween, loadHolidays } from "@/lib/server/boq";
import { codeApproverIds, gtEnabled, idsByRole, refreshGtRudy } from "@/lib/server/gt";
import { dueFrom } from "@/lib/commission/gt-shared";
import { storeUsers } from "@/lib/server/store-users";
/**
 * เตือนงานแจ้งทำแบบประมาณการ GT ที่ค้าง — Vercel Cron 09:00 (เวลาไทย) จ.–ศ. ไม่นับวันหยุด
 * - ยังไม่มีใครรับงาน > 1 วันทำการ                 -> SE ณุ
 * - เลยกำหนด SLA 5 วันทำการ (รอรับ / กำลังทำ)       -> SE ณุ + Area ผู้อนุมัติ (เพื่อทราบ)
 * - ส่งให้ Sale Admin แล้วยังไม่ตรวจ > 1 วันทำการ    -> Sale Admin
 * - ดาวน์โหลดเอกสารแล้วยังไม่ปิดงาน > 2 วันทำการ     -> Sale Admin + Area (เพื่อทราบ)
 * - ตีกลับให้ร้านแล้วร้านยังไม่ส่งกลับ > 2 วันทำการ   -> ร้าน + พนักงานที่คีย์
 * - พนักงานส่งแล้วรอผู้บริหารร้านอนุมัติ > 1 วันทำการ -> user ร้าน + ผู้บริหาร/ผู้จัดการร้าน
 * - ผู้บริหารร้านตีกลับ พนักงานยังไม่แก้ > 2 วันทำการ  -> พนักงานที่คีย์
 * - คำขอโค้ดรออนุมัติ > 1 วันทำการ                  -> ผู้อนุมัติ
 * - โค้ดหมดอายุภายใน 3 วัน / เหลือสิทธิ์ครั้งสุดท้าย   -> ร้าน (ครั้งเดียวต่อโค้ด)
 * ข้อมูลจริงเตือนเมื่อ GT_ENABLED=1 ; ข้อมูลทดสอบเตือนเฉพาะบัญชีทดสอบ ; กันซ้ำด้วย reminder_log (วันละครั้งต่อรายการ) ; ?dry=1 = ดูแผนอย่างเดียว
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const sb = createServiceClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const bkk = new Date(now.getTime() + 7 * 3600000);
  const today = bkk.toISOString().slice(0, 10);
  const holidays = await loadHolidays(sb);
  const dow = bkk.getUTCDay();
  if ((dow === 0 || dow === 6 || holidays.has(today)) && !dry) return NextResponse.json({ ok: true, today, skipped: "holiday" });
  const rudy = await refreshGtRudy(sb).catch(() => ({ checked: 0, updated: 0 }));
  const live = gtEnabled();
  type Msg = { kind: string; to: string; ref: string; title: string; body: string; url: string };
  const plan: Msg[] = [];
  const cache = new Map<string, string[]>();
  const role = async (r: string, t: boolean) => { const k = `${r}:${t}`; if (!cache.has(k)) cache.set(k, await idsByRole(sb, r, t)); return cache.get(k)!; };
  const approvers = async (t: boolean) => { const k = `approver:${t}`; if (!cache.has(k)) cache.set(k, await codeApproverIds(sb, t)); return cache.get(k)!; };
  const shopUsers = async (dealer: string, t: boolean) => {
    const { data } = await sb.from("profiles").select("id").eq("role", "dealer").eq("dealer_code", dealer).eq("status", "approved").eq("is_test", t);
    return (data ?? []).map((x) => x.id as string);
  };
  const add = (kind: string, to: string[], ref: string, title: string, body: string, url: string) => to.forEach((u) => plan.push({ kind, to: u, ref: `${ref}:${today}`, title, body, url }));
  const { data: reqs } = await sb.from("gt_requests")
    .select("id, req_no, status, customer_name, dealer_code, is_test, created_at, sla_from, updated_at, dl_at, requester_id")
    .in("status", ["pending_shop", "draft", "waiting", "working", "returned", "sa_wait", "sa_doing"]);
  for (const r of reqs ?? []) {
    const t = !!r.is_test;
    if (!t && !live) continue;
    const id = r.id as number, url = `/app/gt/${id}`, who = `${r.req_no} · ${r.customer_name}`;
    const since = (iso: string | null) => businessDaysBetween(iso, nowIso, holidays) ?? 0;
    const st = r.status as string;
    if (st === "waiting" && since((r.sla_from ?? r.created_at) as string) > 1) add("gt-wait", await role("gt_se", t), `${id}`, "งานแจ้งทำแบบยังไม่มีคนรับ", `${who} · เกิน 1 วันทำการ`, url);
    if ((st === "waiting" || st === "working") && now > dueFrom((r.sla_from ?? r.created_at) as string)) {
      add("gt-sla", [...(await role("gt_se", t)), ...(await approvers(t))], `${id}`, "งานแจ้งทำแบบเลยกำหนด SLA 5 วันทำการ", who, url);
    }
    if (st === "sa_wait" && since(r.updated_at as string) > 1) add("gt-sa-wait", await role("sale_admin", t), `${id}`, "งาน GT รอตรวจเอกสาร", `${who} · เกิน 1 วันทำการ`, url);
    if (st === "sa_doing" && since((r.dl_at ?? r.updated_at) as string) > 2) add("gt-sa-doing", [...(await role("sale_admin", t)), ...(await approvers(t))], `${id}`, "ดาวน์โหลดเอกสารแล้วแต่ยังไม่ปิดงาน", `${who} · เกิน 2 วันทำการ`, url);
    if (st === "returned" && since(r.updated_at as string) > 2) add("gt-returned", [...new Set([...(await shopUsers(r.dealer_code as string, t)), r.requester_id as string])], `${id}`, "งานที่ตีกลับรอร้านแก้ไข", `${who} · เกิน 2 วันทำการ`, url);
    if (st === "pending_shop" && since(r.updated_at as string) > 1) {
      const us = (await storeUsers(sb, r.dealer_code as string)).filter((u) => u.is_test === t && u.id !== r.requester_id).map((u) => u.id);
      add("gt-pending-shop", us, `${id}`, "ใบแจ้งทำแบบรอคุณอนุมัติ", `${who} · เกิน 1 วันทำการ`, url);
    }
    if (st === "draft" && since(r.updated_at as string) > 2) add("gt-draft", [r.requester_id as string], `${id}`, "ผู้บริหารร้านตีกลับ · รอคุณแก้ไข", `${who} · เกิน 2 วันทำการ`, url);
  }
  const { data: codes } = await sb.from("gt_codes").select("id, status, is_test, dealer_code, code, uses, expires_at, requested_at, org").in("status", ["pending", "active"]);
  const ids = (codes ?? []).filter((c) => c.status === "active").map((c) => c.id as number);
  const used = new Map<number, number>();
  if (ids.length) {
    const { data: us } = await sb.from("gt_requests").select("code_id, status").in("code_id", ids);
    for (const x of us ?? []) if (x.status !== "rejected" && x.status !== "cancelled") used.set(x.code_id as number, (used.get(x.code_id as number) ?? 0) + 1);
  }
  for (const c of codes ?? []) {
    const t = !!c.is_test;
    if (!t && !live) continue;
    if (c.status === "pending" && (businessDaysBetween(c.requested_at as string, nowIso, holidays) ?? 0) > 1) {
      add("gt-code-pending", await approvers(t), `${c.id}`, "คำขอโค้ดส่วนลดรออนุมัติ", `${c.org} · เกิน 1 วันทำการ`, "/app/gt/codes");
    }
    if (c.status === "active" && c.code) {
      const left = (c.uses as number) - (used.get(c.id as number) ?? 0);
      const exp = c.expires_at ? new Date(c.expires_at as string).getTime() - now.getTime() : null;
      const shop = await shopUsers(c.dealer_code as string, t);
      if (exp !== null && exp > 0 && exp <= 3 * 86400000 && left > 0) add("gt-code-exp", shop, `${c.id}:exp`, "โค้ดส่วนลดใกล้หมดอายุ", `${c.code} · เหลือ ${left} ครั้ง · หมดอายุภายใน 3 วัน`, "/app/gt/codes");
      if (left === 1 && (c.uses as number) > 1) add("gt-code-last", shop, `${c.id}:last`, "โค้ดส่วนลดเหลือสิทธิ์ครั้งสุดท้าย", `${c.code}`, "/app/gt/codes");
    }
  }
  const pushReady = pushConfigured();
  if (dry) return NextResponse.json({ ok: true, dry: true, today, live, pushReady, rudy, plan });
  let sent = 0, skipped = 0;
  for (const m of plan) {
    const { data: seen } = await sb.from("reminder_log").select("id").eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).limit(1);
    if (seen?.length) { skipped++; continue; }
    const { error } = await sb.from("reminder_log").insert({ kind: m.kind, user_id: m.to, ref: m.ref, sent_on: today });
    if (error) { skipped++; continue; }
    const n = await pushToUser(sb, m.to, { title: m.title, body: m.body, url: m.url, tag: `${m.kind}-${m.ref}` });
    await sb.from("reminder_log").update({ devices: n }).eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).eq("sent_on", today);
    sent += n;
  }
  return NextResponse.json({ ok: true, today, planned: plan.length, devicesSent: sent, skipped, rudy });
}
