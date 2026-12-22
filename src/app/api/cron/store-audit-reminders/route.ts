import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { pushConfigured, pushToUser } from "@/lib/server/push";
import { closesOn, periodOf, todayTH } from "@/lib/commission/store-audit-items";
import { getMode, prevPeriod } from "@/lib/server/store-audit";
import { addDays } from "@/lib/server/store-audit-third";

/**
 * เตือนตรวจมาตรฐานร้าน — Vercel Cron 09:00 (เวลาไทย) ทุกวัน ; วันละครั้งต่อเรื่องต่อคน (reminder_log)
 * - วันที่ 1                  : เปิดรอบเดือนนี้ -> ร้าน + Area/Coach
 * - 5 วันสุดท้ายของเดือน ถึงวันที่ 3 : ยังไม่ส่ง -> ร้าน (ร้านตัวเอง) / Area-Coach (จำนวนร้านที่ยังไม่ตรวจ)
 * - วันที่ 4                  : ผลเดือนก่อนออกแล้ว -> ร้าน
 * - ข้อที่ต้องแก้ไข เหลือ ≤ 3 วัน : ร้าน · หลักฐานรออนุมัติเกิน 1 วัน : Area/Coach
 * โหมดทดลอง = ส่งเฉพาะบัญชีทดสอบ ; ป้องกันด้วย CRON_SECRET ; ?dry=1 = ดูแผนอย่างเดียว
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const sb = createServiceClient();
  const today = req.nextUrl.searchParams.get("today") && dry ? (req.nextUrl.searchParams.get("today") as string) : todayTH();
  const day = Number(today.slice(8, 10));
  const cur = today.slice(0, 7);
  const trial = (await getMode(sb)) === "trial";
  const lastDay = new Date(Date.UTC(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)), 0)).getUTCDate();
  const open = day <= 3 ? prevPeriod(cur) : cur;

  const { data: profs } = await sb.from("profiles").select("id, role, dealer_code, rep_code, is_test").eq("status", "approved").in("role", ["dealer", "area", "coach", "re"]);
  // ผู้บริหาร/ผู้จัดการร้านทำงานในนามร้าน -> นับเป็นฝั่งร้านด้วย (ได้รับแจ้งเตือนเหมือนบัญชีร้าน)
  const { leaderUsers } = await import("@/lib/server/store-users");
  const leaders = (await leaderUsers(sb)).map((l) => ({ id: l.id, role: "dealer", dealer_code: l.dealer_code, rep_code: null, is_test: l.is_test }));
  const people = [...(profs ?? []), ...leaders].filter((p) => !trial || p.is_test);
  const dealers = people.filter((p) => p.role === "dealer" && p.dealer_code);
  const areas = people.filter((p) => p.role !== "dealer" && p.rep_code);
  const { data: act } = await sb.from("dealers").select("code").eq("is_active", true);
  const active = new Set((act ?? []).map((d) => d.code as string));
  const { data: asg } = areas.length ? await sb.from("rep_store_assignments").select("rep_code, dealer_code").in("rep_code", areas.map((a) => a.rep_code as string)) : { data: [] as { rep_code: string; dealer_code: string }[] };
  const storesOf = (rep: string) => [...new Set((asg ?? []).filter((a) => a.rep_code === rep && active.has(a.dealer_code as string)).map((a) => a.dealer_code as string))];

  type Msg = { kind: string; to: string; ref: string; title: string; body: string; url: string };
  const plan: Msg[] = [];
  const dmy = (d: string) => d.split("-").reverse().join("/");

  if (day === 1) {
    for (const p of dealers) plan.push({ kind: "sa-open", to: p.id as string, ref: cur, title: "เปิดรอบตรวจมาตรฐานร้านเดือนนี้", body: `ตรวจร้านด้วยตัวเองให้เสร็จภายใน ${dmy(closesOn(cur))}`, url: `/app/store-audit/${p.dealer_code}` });
    for (const p of areas) { const n = storesOf(p.rep_code as string).length; if (n) plan.push({ kind: "sa-open", to: p.id as string, ref: cur, title: "เปิดรอบตรวจมาตรฐานร้านเดือนนี้", body: `ร้านที่ดูแล ${n} ร้าน · ปิดรับ ${dmy(closesOn(cur))}`, url: "/app/store-audit" }); }
  }
  if (day >= lastDay - 4 || day <= 3) {
    const { data: subs } = await sb.from("sa_submissions").select("dealer_code, source, status").eq("period", open).eq("is_trial", trial).in("source", ["dealer", "area"]);
    const done = new Set((subs ?? []).filter((s) => s.status === "submitted").map((s) => `${s.source}:${s.dealer_code}`));
    const left = Math.round((new Date(`${closesOn(open)}T00:00:00+07:00`).getTime() - new Date(`${today}T00:00:00+07:00`).getTime()) / 864e5);
    for (const p of dealers) if (active.has(p.dealer_code as string) && !done.has(`dealer:${p.dealer_code}`)) plan.push({ kind: "sa-due", to: p.id as string, ref: `${open}:${today}`, title: "ยังไม่ได้ตรวจมาตรฐานร้าน", body: `ปิดรับ ${dmy(closesOn(open))} (อีก ${left} วัน) · ไม่ส่ง = ส่วนของร้านเป็น 0 คะแนน`, url: `/app/store-audit/${p.dealer_code}` });
    for (const p of areas) { const todo = storesOf(p.rep_code as string).filter((c) => !done.has(`area:${c}`)); if (todo.length) plan.push({ kind: "sa-due", to: p.id as string, ref: `${open}:${today}`, title: `ยังไม่ได้ตรวจ ${todo.length} ร้าน`, body: `ปิดรับ ${dmy(closesOn(open))} (อีก ${left} วัน)`, url: "/app/store-audit" }); }
  }
  if (day === 4) {
    const prev = prevPeriod(cur);
    for (const p of dealers) plan.push({ kind: "sa-result", to: p.id as string, ref: prev, title: "ผลตรวจมาตรฐานร้านออกแล้ว", body: "ดูคะแนนและข้อที่ควรปรับปรุง", url: `/app/store-audit/${p.dealer_code}` });
  }
  const { data: fs } = await sb.from("sa_findings").select("id, dealer_code, status, due_on, evidence_at").eq("is_trial", trial).in("status", ["open", "evidence"]);
  for (const f of fs ?? []) {
    if (f.status === "open" && (f.due_on as string) <= addDays(today, 3) && (f.due_on as string) >= today) for (const p of dealers.filter((d) => d.dealer_code === f.dealer_code)) plan.push({ kind: "sa-fix", to: p.id as string, ref: `${f.id}:${today}`, title: "ข้อที่ต้องแก้ไขใกล้ครบกำหนด", body: `ส่งรูปหลักฐานภายใน ${dmy(f.due_on as string)}`, url: `/app/store-audit/${f.dealer_code}` });
    if (f.status === "evidence" && f.evidence_at && Date.now() - new Date(f.evidence_at as string).getTime() > 24 * 3600000) for (const p of areas.filter((a) => storesOf(a.rep_code as string).includes(f.dealer_code as string))) plan.push({ kind: "sa-approve", to: p.id as string, ref: `${f.id}:${today}`, title: "หลักฐานการแก้ไขรอคุณอนุมัติ", body: "ร้านส่งรูปหลักฐานแล้ว", url: `/app/store-audit/${f.dealer_code}` });
  }
  if (dry) return NextResponse.json({ ok: true, dry: true, today, trial, open, pushReady: pushConfigured(), plan });
  let sent = 0, skipped = 0;
  for (const m of plan) {
    const { data: seen } = await sb.from("reminder_log").select("id").eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).limit(1);
    if (seen?.length) { skipped++; continue; }
    const { error } = await sb.from("reminder_log").insert({ kind: m.kind, user_id: m.to, ref: m.ref, sent_on: today });
    if (error) { skipped++; continue; }
    sent += await pushToUser(sb, m.to, { title: m.title, body: m.body, url: m.url, tag: `${m.kind}-${m.ref}` });
  }
  return NextResponse.json({ ok: true, today, planned: plan.length, devicesSent: sent, skipped, period: periodOf() });
}