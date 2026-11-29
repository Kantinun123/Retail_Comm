import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { contextFromProfile } from "@/lib/supabase/auth-context";
import { pushConfigError, pushConfigured, pushToUser } from "@/lib/server/push";
import { loadHolidays } from "@/lib/server/boq";
import { buildBrief } from "@/lib/server/assistant";
/**
 * น้องเลขา: แจ้งเตือนสรุปงานเช้านี้ — Vercel Cron 08:30 (เวลาไทย) วันทำการ
 * ซ่อนไว้ก่อน (ผู้ใช้สั่ง 29 พ.ย. 69): เอาออกจาก vercel.json แล้ว — เปิดคืนโดยเพิ่ม { "path": "/api/cron/assistant-brief", "schedule": "30 1 * * 1-5" }
 * ส่งเฉพาะผู้ที่เปิดแจ้งเตือน (push_subscriptions) และมีเรื่องด่วน (urgent) อย่างน้อย 1 เรื่อง ; วันละครั้งต่อคน (reminder_log)
 * ป้องกันด้วย CRON_SECRET ; ?dry=1 = ดูแผนอย่างเดียว
 */
const ROLES = new Set(["admin", "area_head", "area", "coach", "re", "dealer", "sales"]);
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const sb = createServiceClient();
  const bkk = new Date(Date.now() + 7 * 3600e3);
  const today = bkk.toISOString().slice(0, 10);
  const holidays = await loadHolidays(sb);
  const offDay = bkk.getUTCDay() === 0 || bkk.getUTCDay() === 6 || holidays.has(today);
  if (offDay && !dry) return NextResponse.json({ ok: true, today, skipped: "holiday" });
  const { data: subs } = await sb.from("push_subscriptions").select("user_id").limit(5000);
  const ids = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!ids.length) return NextResponse.json({ ok: true, today, users: 0 });
  const { data: profs } = await sb.from("profiles").select("id, email, role, status, rep_code, dealer_code, must_change_password, is_test").in("id", ids);
  const plan: { to: string; role: string; title: string; body: string }[] = [];
  for (const p of profs ?? []) {
    if (!ROLES.has(p.role as string)) continue;
    const ctx = await contextFromProfile(p.id as string, (p.email as string | null) ?? null, p);
    if (!ctx) continue;
    const items = (await buildBrief(sb, ctx)).filter((i) => i.urgent);
    if (!items.length) continue;
    plan.push({
      to: ctx.userId,
      role: ctx.role,
      title: `น้องเลขา: งานด่วนเช้านี้ ${items.length} เรื่อง`,
      body: items.slice(0, 3).map((i) => `${i.title} (${i.count})`).join(" · "),
    });
  }
  const pushReady = pushConfigured();
  if (dry) return NextResponse.json({ ok: true, dry: true, today, offDay, pushReady, pushError: pushReady ? null : pushConfigError, users: ids.length, plan: plan.map((m) => ({ ...m, to: m.to.slice(0, 8) })) });
  let sent = 0, skipped = 0;
  for (const m of plan) {
    const { data: seen } = await sb.from("reminder_log").select("id").eq("kind", "assistant-brief").eq("user_id", m.to).eq("ref", today).limit(1);
    if (seen?.length) { skipped++; continue; }
    const { error } = await sb.from("reminder_log").insert({ kind: "assistant-brief", user_id: m.to, ref: today, sent_on: today });
    if (error) { skipped++; continue; }
    const n = await pushToUser(sb, m.to, { title: m.title, body: m.body, url: "/app/chat", tag: `assistant-brief-${today}` });
    await sb.from("reminder_log").update({ devices: n }).eq("kind", "assistant-brief").eq("user_id", m.to).eq("ref", today);
    sent += n;
  }
  return NextResponse.json({ ok: true, today, planned: plan.length, devicesSent: sent, skipped });
}
