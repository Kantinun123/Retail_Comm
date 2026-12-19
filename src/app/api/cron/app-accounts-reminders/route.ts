import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { pushConfigError, pushConfigured, pushToUser } from "@/lib/server/push";
import { loadHolidays } from "@/lib/server/boq";
import { accountMail, appOf, ownerIds, repUserIds, SSS_APPS, type TeamKey } from "@/lib/server/app-accounts";
import { emailUsers } from "@/lib/server/email";

/**
 * เตือนงานบัญชีแอปค้าง — Vercel Cron 09:00 และ 14:00 (เวลาไทย) วันทำการ ; วันละครั้งต่อคนต่อเรื่อง (reminder_log)
 * - SSS: งานใหม่ไม่มีใครรับเกิน 4 ชม. -> ทีม SSS + Admin
 * - ผู้รับงาน SSS: งานที่รับแล้วแต่ยังไม่เปิด User เกิน 3 วัน -> ผู้รับงาน
 * - ทีมโย/Admin: คำขอเปิด User เกิน 3 วัน -> ทีมนั้น
 * - ขอปิด User ค้างเกิน 3 วัน -> ทีมของแอป
 * - SE: ยังไม่ส่งข้อมูลรับค่า Incentive / ต้องแก้ เกิน 3 วัน -> SE (เกิน 7 วัน แจ้ง Admin ด้วย)
 * - SSS: ข้อมูล Incentive รอตรวจเกิน 2 วัน -> ผู้รับงานของพนักงานคนนั้น (ไม่มี = ทีม SSS)
 * ข้ามแถวของบัญชีทดสอบ ; ป้องกันด้วย CRON_SECRET ; ?dry=1 = ดูแผนอย่างเดียว
 */
const HOUR = 3600000;
const DAY = 24 * HOUR;
type Msg = { kind: string; to: string; ref: string; title: string; body: string; url: string };

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const sb = createServiceClient();
  const now = Date.now();
  const bkk = new Date(now + 7 * HOUR);
  const today = bkk.toISOString().slice(0, 10);
  const holidays = await loadHolidays(sb);
  const offDay = bkk.getUTCDay() === 0 || bkk.getUTCDay() === 6 || holidays.has(today);
  if (offDay && !dry) return NextResponse.json({ ok: true, today, skipped: "holiday" });

  const age = (iso: string | null) => (iso ? now - new Date(iso).getTime() : 0);
  const plan: Msg[] = [];
  const add = (kind: string, to: string[], ref: string, title: string, body: string, url: string) =>
    [...new Set(to)].forEach((u) => plan.push({ kind, to: u, ref, title, body, url }));
  const ids = new Map<string, string[]>();
  const owners = async (t: TeamKey) => { if (!ids.has(t)) ids.set(t, await ownerIds(sb, t)); return ids.get(t)!; };

  const { data: rows } = await sb
    .from("app_accounts")
    .select("rep_code, app_key, status, requested_at, claimed_by, closed_at, updated_at")
    .eq("is_test", false)
    .in("status", ["req", "close"])
    .limit(5000);
  const reqs = (rows ?? []).filter((r) => r.status === "req");
  const closes = (rows ?? []).filter((r) => r.status === "close");

  // SSS: ไม่มีคนรับเกิน 4 ชม. (นับต่อคน ไม่ใช่ต่อแอป)
  const poolReps = new Set(reqs.filter((r) => SSS_APPS.includes(r.app_key as string) && !r.claimed_by && age(r.requested_at as string) > 4 * HOUR).map((r) => r.rep_code as string));
  if (poolReps.size) add("aa-pool", [...(await owners("sss")), ...(await owners("admin"))], `pool:${today}`, `มีงานเปิด User Q-Chang รอรับเกิน 4 ชั่วโมง (${poolReps.size} คน)`, "ใครกดรับก่อนได้งาน", "/app/accounts/queue");

  // ผู้รับงาน SSS: รับแล้วค้างเกิน 3 วัน
  const claimLate = new Map<string, Set<string>>();
  for (const r of reqs) {
    if (!SSS_APPS.includes(r.app_key as string) || !r.claimed_by || age(r.requested_at as string) <= 3 * DAY) continue;
    const set = claimLate.get(r.claimed_by as string) ?? new Set<string>();
    set.add(r.rep_code as string);
    claimLate.set(r.claimed_by as string, set);
  }
  for (const [uid, set] of claimLate) add("aa-claim-late", [uid], `claim:${today}`, `งานเปิด User Q-Chang ที่คุณรับค้างเกิน 3 วัน (${set.size} คน)`, "เปิด User แล้วส่งให้พนักงานในคิว", "/app/accounts/queue");

  // ทีมโย / Admin: คำขอเปิด User ค้างเกิน 3 วัน
  for (const t of ["yo", "admin"] as TeamKey[]) {
    const late = new Set(reqs.filter((r) => appOf(r.app_key as string)?.team === t && age(r.requested_at as string) > 3 * DAY).map((r) => r.rep_code as string));
    if (late.size) add(`aa-open-${t}`, await owners(t), `open-${t}:${today}`, `คำขอเปิด User ค้างเกิน 3 วัน (${late.size} คน)`, "เปิด User แล้วส่งให้พนักงานในคิว", "/app/accounts/queue");
  }

  // งานปิด User ค้าง
  for (const t of ["yo", "admin", "sss"] as TeamKey[]) {
    const late = new Set(closes.filter((r) => appOf(r.app_key as string)?.team === t && age((r.closed_at ?? r.updated_at) as string | null) > 3 * DAY).map((r) => r.rep_code as string));
    if (late.size) add(`aa-close-${t}`, await owners(t), `close-${t}:${today}`, `มีงานปิด User ค้างเกิน 3 วัน (${late.size} คน)`, "ถอนสิทธิ์พนักงานที่พักงาน/ย้ายร้าน", "/app/accounts/queue");
  }

  // ขั้นลงทะเบียน Incentive
  const { data: regs } = await sb.from("app_incentive_reg").select("rep_code, stage, updated_at").eq("is_test", false).in("stage", ["todo", "fix", "review"]).limit(2000);
  const adminIds = await owners("admin");
  const claimerOf = new Map(reqs.concat(rows ?? []).filter((r) => SSS_APPS.includes(r.app_key as string) && r.claimed_by).map((r) => [r.rep_code as string, r.claimed_by as string]));
  for (const g of regs ?? []) {
    const a = age(g.updated_at as string);
    const rep = g.rep_code as string;
    if ((g.stage === "todo" || g.stage === "fix") && a > 3 * DAY) {
      const se = await repUserIds(sb, rep);
      add("aa-se-reg", se, `se:${rep}:${today}`, g.stage === "fix" ? "ข้อมูลรับค่า Incentive ต้องแก้ไข" : "ยังไม่ได้ลงทะเบียนข้อมูลรับค่า Incentive", "เปิดเช็คลิสต์แล้วทำตามขั้นตอนในหน้า “บัญชีแอปของฉัน”", "/app/accounts");
      if (a > 7 * DAY) add("aa-se-reg-admin", adminIds, `seadm:${rep}:${today}`, `พนักงานค้างลงทะเบียน Incentive เกิน 7 วัน (${rep})`, "ช่วยติดตามพนักงานคนนี้", `/app/accounts?rep=${rep}`);
    }
    if (g.stage === "review" && a > 2 * DAY) {
      const to = claimerOf.get(rep) ? [claimerOf.get(rep)!] : await owners("sss");
      add("aa-review", to, `review:${rep}:${today}`, `ข้อมูลรับค่า Incentive รอตรวจเกิน 2 วัน (${rep})`, "ตรวจในพอร์ทัลแล้วกดผ่าน/ไม่ผ่านรายข้อ", "/app/accounts/queue");
    }
  }

  const pushReady = pushConfigured();
  if (dry) return NextResponse.json({ ok: true, dry: true, today, offDay, pushReady, pushError: pushReady ? null : pushConfigError, planned: plan.length, plan });
  let sent = 0;
  let skipped = 0;
  for (const m of plan) {
    const { data: seen } = await sb.from("reminder_log").select("id").eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).limit(1);
    if (seen?.length) { skipped++; continue; }
    const { error } = await sb.from("reminder_log").insert({ kind: m.kind, user_id: m.to, ref: m.ref, sent_on: today });
    if (error) { skipped++; continue; }
    const n = await pushToUser(sb, m.to, { title: m.title, body: m.body, url: m.url, tag: `${m.kind}-${m.ref}` });
    await sb.from("reminder_log").update({ devices: n }).eq("kind", m.kind).eq("user_id", m.to).eq("ref", m.ref).eq("sent_on", today);
    sent += n;
    await emailUsers(sb, [m.to], accountMail(m.title, m.body, m.url)).catch(() => 0);
  }
  return NextResponse.json({ ok: true, today, planned: plan.length, devicesSent: sent, skipped });
}
