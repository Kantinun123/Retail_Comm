import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEM_BY_ID, periodOf, todayTH } from "@/lib/commission/store-audit-items";
import { getMode, validateThirdSubmit } from "@/lib/server/store-audit";
import { RADIUS_M, THIRD_ITEMS, checkPass, createFindings, distanceM, getPass, makeToken, noteFail, throttled, verifyToken } from "@/lib/server/store-audit-third";

const ip = (req: NextRequest) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "x";

/** ทีมส่วนกลาง (ไม่ต้อง login) : GET ?token = รายชื่อร้าน */
export async function GET(req: NextRequest) {
  const sb = createServiceClient();
  if (!(await verifyToken(sb, req.nextUrl.searchParams.get("token")))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const { data: ds } = await sb.from("dealers").select("code, name, model, region").eq("is_active", true).order("name");
  const mode = await getMode(sb);
  const trial = mode === "trial";
  const [y, m] = periodOf().split("-").map(Number), qStart = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  const { data: subs } = await sb.from("sa_submissions").select("dealer_code").eq("source", "third").eq("status", "submitted").eq("is_trial", trial).gte("submitted_at", `${qStart}T00:00:00+07:00`);
  const cnt = new Map<string, number>();
  for (const s of subs ?? []) cnt.set(s.dealer_code as string, (cnt.get(s.dealer_code as string) ?? 0) + 1);
  return NextResponse.json({ ok: true, trial, stores: (ds ?? []).map((d) => ({ code: d.code, name: d.name, model: d.model, region: d.region, visits: cnt.get(d.code as string) ?? 0 })).sort((a, b) => a.visits - b.visits || String(a.name).localeCompare(String(b.name), "th")) });
}

interface Body { action?: string; pass?: string; token?: string; dealer?: string; lat?: number; lng?: number; inspector?: string; id?: number; answers?: { item: string; ans?: "p" | "f" | null; comment?: string | null }[] }
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  const sb = createServiceClient();
  if (b.action === "login") {
    const who = ip(req);
    if (throttled(who)) return NextResponse.json({ ok: false, error: "ลองผิดหลายครั้ง กรุณารอ 15 นาที" }, { status: 429 });
    const pass = await getPass(sb);
    if (!checkPass(String(b.pass ?? ""), pass)) { noteFail(who); return NextResponse.json({ ok: false, error: "รหัสไม่ถูกต้อง" }, { status: 401 }); }
    return NextResponse.json({ ok: true, token: makeToken(pass) });
  }
  if (!(await verifyToken(sb, b.token))) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const mode = await getMode(sb);
  const trial = mode === "trial";
  if (b.action === "start") {
    const dealer = String(b.dealer ?? "");
    const { data: d } = await sb.from("dealers").select("code, lat, lng").eq("code", dealer).eq("is_active", true).maybeSingle();
    if (!d) return NextResponse.json({ ok: false, error: "ไม่พบร้าน" }, { status: 404 });
    const lat = Number(b.lat), lng = Number(b.lng);
    const hasPos = Number.isFinite(lat) && Number.isFinite(lng) && b.lat != null;
    let dist: number | null = null;
    if (d.lat != null && d.lng != null) {
      if (!hasPos) return NextResponse.json({ ok: false, error: "ต้องเปิดตำแหน่ง (GPS) เพื่อยืนยันว่าอยู่ที่ร้าน" }, { status: 400 });
      dist = distanceM(lat, lng, d.lat as number, d.lng as number);
      if (dist > RADIUS_M) return NextResponse.json({ ok: false, error: `ตำแหน่งห่างจากร้าน ${dist} ม. (ต้องอยู่ในรัศมี ${RADIUS_M} ม.)` }, { status: 403 });
    }
    // ใช้ฉบับร่างเดิมของร้านเดียวกันที่ยังไม่ส่ง (ในวันเดียวกัน) ก่อน
    const { data: old } = await sb.from("sa_submissions").select("id").eq("dealer_code", dealer).eq("source", "third").eq("status", "draft").eq("is_trial", trial).eq("inspector_code", String(b.inspector ?? "").slice(0, 30) || "").gte("created_at", `${todayTH()}T00:00:00+07:00`).maybeSingle();
    if (old) return NextResponse.json({ ok: true, id: old.id });
    const { data, error } = await sb.from("sa_submissions").insert({ period: periodOf(), dealer_code: dealer, source: "third", status: "draft", inspector_code: String(b.inspector ?? "").slice(0, 30) || "", is_trial: trial, lat: hasPos ? lat : null, lng: hasPos ? lng : null, distance_m: dist }).select("id").single();
    if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "เริ่มไม่ได้" }, { status: 500 });
    return NextResponse.json({ ok: true, id: data.id });
  }
  if (b.action === "submit") {
    const { data: sub } = await sb.from("sa_submissions").select("id, dealer_code, period, status, is_trial, source").eq("id", Number(b.id)).maybeSingle();
    if (!sub || sub.source !== "third") return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
    if (sub.status === "submitted") return NextResponse.json({ ok: false, error: "ส่งแล้ว" }, { status: 409 });
    const rows = (b.answers ?? []).filter((a) => ITEM_BY_ID[a.item]?.third).map((a) => ({ submission_id: sub.id as number, item_id: a.item, emp_rep: "", ans: a.ans === "p" || a.ans === "f" ? a.ans : null, comment: a.comment ? String(a.comment).slice(0, 300) : null, updated_at: new Date().toISOString() })).filter((r) => r.ans || r.comment);
    if (rows.length) await sb.from("sa_answers").upsert(rows, { onConflict: "submission_id,item_id,emp_rep" });
    const errors = await validateThirdSubmit(sb, sub.id as number);
    if (errors.length) return NextResponse.json({ ok: false, error: "ยังกรอกไม่ครบ", errors: errors.slice(0, 20) }, { status: 422 });
    await sb.from("sa_submissions").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", sub.id);
    const fails = rows.filter((r) => r.ans === "f").map((r) => r.item_id);
    const made = await createFindings(sb, { id: sub.id as number, dealer_code: sub.dealer_code as string, period: sub.period as string, is_trial: !!sub.is_trial }, fails);
    return NextResponse.json({ ok: true, fails: fails.length, findings: made.length });
  }
  return NextResponse.json({ ok: false, error: "bad action" }, { status: 400 });
}
export const THIRD_COUNT = THIRD_ITEMS.length;