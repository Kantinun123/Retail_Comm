import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { leaderAccess, leaderMayViewAs } from "@/lib/server/store-access";
import { AREA_VIEW_AS_ROLES, VIEW_AS_COOKIE, areaMayViewAs, canUseViewAs, decodeViewAs, encodeViewAs, viewAsCookieOptions } from "@/lib/server/view-as";

/**
 * ดูในฐานะผู้ใช้ (อ่านอย่างเดียว) — ใช้ได้เฉพาะ admin ที่อยู่ใน VIEW_AS_EMAILS
 * - GET            : { allowed, active } ; ?list=1 = รายชื่อผู้ใช้ที่เลือกดูได้
 * - POST {userId}  : เริ่มดูในฐานะผู้ใช้ (ตั้ง cookie + บันทึกประวัติ)
 * - DELETE         : ออกจากโหมด (ลบ cookie + ปิดประวัติ) — ผู้ใช้ทุกคนเรียกได้ (แค่ลบ cookie ของตัวเอง)
 * ใช้ getRealAuthContext() เสมอ (ตัวตนจริงของ admin ไม่ใช่ผู้ใช้ที่กำลังดู)
 */
async function guard() {
  const real = await getRealAuthContext();
  if (!real) return { error: NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 }) };
  const isAdminViewer = real.role === "admin" && canUseViewAs(real.email);
  // ผู้ดูแลร้าน = พนักงานขายที่ Admin เปิดสิทธิ์ดูข้อมูลร้าน (ระดับ 1 หรือ 2)
  const leader = real.role === "sales" ? await leaderAccess(real.repCode) : { level: 0 as const, dealerCode: null };
  if (!isAdminViewer && !AREA_VIEW_AS_ROLES.has(real.role) && leader.level === 0) return { error: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 }) };
  return { real, isAdminViewer, leader };
}

interface UserRow { id: string; name: string | null; email: string | null; role: string; dealerCode: string | null; dealerName: string | null; repCode: string | null; position: string | null; isTest: boolean }

async function activeOf(adminId: string) {
  const p = decodeViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value);
  if (!p || p.a !== adminId) return null;
  const { data } = await createServiceClient().from("profiles").select("id, full_name, email, role, dealer_code").eq("id", p.t).maybeSingle();
  return data ? { userId: data.id as string, name: (data.full_name as string | null) ?? null, email: (data.email as string | null) ?? null, role: data.role as string, startedAt: new Date(p.s).toISOString() } : null;
}

export async function GET(req: NextRequest) {
  const real = await getRealAuthContext();
  const isAdminViewer = !!real && real.role === "admin" && canUseViewAs(real.email);
  const leader = real && real.role === "sales" ? await leaderAccess(real.repCode) : { level: 0 as const, dealerCode: null };
  const allowed = isAdminViewer || (!!real && AREA_VIEW_AS_ROLES.has(real.role)) || leader.level > 0;
  if (!allowed) return NextResponse.json({ ok: true, allowed: false, active: null });
  const active = await activeOf(real!.userId);
  // ผู้ดูแลร้าน: ?staff=1 -> รายชื่อพนักงานของร้านตัวเองที่มีบัญชี (ระดับ 2 เท่านั้น)
  if (leader.level > 0 && !isAdminViewer && !AREA_VIEW_AS_ROLES.has(real!.role)) {
    let staff: { repCode: string; name: string; nickname: string | null; position: string | null }[] = [];
    if (leader.level === 2 && leader.dealerCode && req.nextUrl.searchParams.get("staff") === "1") {
      const sbl = createServiceClient();
      const { data: reps } = await sbl.from("sale_reps").select("rep_code, name, nickname, position").eq("dealer_code", leader.dealerCode).eq("is_active", true).neq("rep_code", real!.repCode ?? "");
      const codes = (reps ?? []).map((r) => r.rep_code as string);
      const { data: profs } = codes.length ? await sbl.from("profiles").select("rep_code").eq("role", "sales").eq("status", "approved").eq("is_test", false).in("rep_code", codes) : { data: [] };
      const has = new Set((profs ?? []).map((x) => x.rep_code as string));
      staff = (reps ?? []).filter((r) => has.has(r.rep_code as string)).map((r) => ({ repCode: r.rep_code as string, name: r.name as string, nickname: (r.nickname as string | null) ?? null, position: (r.position as string | null) ?? null }));
    }
    return NextResponse.json({ ok: true, allowed, active, leader: { level: leader.level, dealerCode: leader.dealerCode }, staff, users: [] });
  }
  if (req.nextUrl.searchParams.get("list") !== "1") return NextResponse.json({ ok: true, allowed, active });
  // Area/Coach/หัวหน้า Area: ไม่ส่งรายชื่อผู้ใช้ทั้งหมด (เริ่มจากปุ่มในหน้าผลงาน/หน้าร้านเท่านั้น)
  if (!isAdminViewer) return NextResponse.json({ ok: true, allowed, active, users: [] });

  const sb = createServiceClient();
  const { data: profiles, error } = await sb
    .from("profiles")
    .select("id, full_name, email, role, dealer_code, rep_code, is_test")
    .eq("status", "approved")
    .not("role", "is", null)
    .neq("id", real!.userId)
    .limit(2000);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const reps = [...new Set((profiles ?? []).map((p) => p.rep_code as string | null).filter(Boolean))] as string[];
  const { data: repRows } = reps.length ? await sb.from("sale_reps").select("rep_code, name, nickname, dealer_code, position").in("rep_code", reps) : { data: [] };
  const repBy = new Map((repRows ?? []).map((r) => [r.rep_code as string, r]));
  const dealerCodes = [...new Set([...(profiles ?? []).map((p) => p.dealer_code as string | null), ...(repRows ?? []).map((r) => r.dealer_code as string | null)].filter(Boolean))] as string[];
  const { data: dealers } = dealerCodes.length ? await sb.from("dealers").select("code, name").in("code", dealerCodes) : { data: [] };
  const dealerBy = new Map((dealers ?? []).map((d) => [d.code as string, d.name as string]));
  const users: UserRow[] = (profiles ?? []).map((p) => {
    const rep = p.rep_code ? repBy.get(p.rep_code as string) : undefined;
    const dc = (p.dealer_code as string | null) ?? (rep?.dealer_code as string | null) ?? null;
    const repName = rep ? `${rep.name}${rep.nickname ? ` (${rep.nickname})` : ""}` : null;
    return {
      id: p.id as string,
      name: (p.full_name as string | null) || repName,
      email: (p.email as string | null) ?? null,
      role: p.role as string,
      dealerCode: dc,
      dealerName: dc ? dealerBy.get(dc) ?? null : null,
      repCode: (p.rep_code as string | null) ?? null,
      position: (rep?.position as string | null | undefined) ?? null,
      isTest: p.is_test === true,
    };
  });
  users.sort((a, b) => a.role.localeCompare(b.role) || (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "", "th"));
  return NextResponse.json({ ok: true, allowed, active, users });
}

export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const real = g.real!;
  let body: { userId?: string; dealerCode?: string; repCode?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const sb = createServiceClient();
  let userId = String(body.userId ?? "").trim();
  const isAdminViewer = g.isAdminViewer === true;
  const isLeader = !isAdminViewer && g.leader.level > 0 && !AREA_VIEW_AS_ROLES.has(real.role);
  if (isLeader) {
    // ผู้ดูแลร้าน: เลือกดูร้านตัวเอง (dealerCode) หรือพนักงานในร้าน (repCode, ระดับ 2) ; สิทธิ์ตรวจซ้ำด้านล่างด้วย leaderMayViewAs
    const rc = String(body.repCode ?? "").trim();
    if (rc) {
      const { data: pr } = await sb.from("profiles").select("id").eq("role", "sales").eq("status", "approved").eq("rep_code", rc).limit(1).maybeSingle();
      if (!pr) return NextResponse.json({ ok: false, error: "พนักงานคนนี้ยังไม่มีบัญชีใช้งาน" }, { status: 404 });
      userId = pr.id as string;
    } else {
      const { data: cands } = await sb.from("profiles").select("id, is_test").eq("role", "dealer").eq("status", "approved").eq("dealer_code", g.leader.dealerCode ?? "").order("id").limit(10);
      const pick = (cands ?? []).find((x) => x.is_test !== true) ?? (real.isTest ? (cands ?? [])[0] : undefined);
      if (!pick) return NextResponse.json({ ok: false, error: "ร้านนี้ยังไม่มีบัญชีร้านค้าที่ใช้งานอยู่ จึงยังดูในมุมร้านค้าไม่ได้" }, { status: 404 });
      userId = pick.id as string;
    }
  } else if (!isAdminViewer) {
    // Area/Coach/หัวหน้า Area: เลือกด้วยรหัสร้านเท่านั้น -> หาบัญชีร้านค้า (dealer) ของร้านนั้น ; ตรวจสิทธิ์ร้านที่เซิร์ฟเวอร์
    const dc = String(body.dealerCode ?? "").trim();
    if (!/^\d{4,10}$/.test(dc)) return NextResponse.json({ ok: false, error: "รหัสร้านไม่ถูกต้อง" }, { status: 400 });
    if (real.allowedDealerCodes !== "all" && !real.allowedDealerCodes.includes(dc)) return NextResponse.json({ ok: false, error: "ร้านนี้ไม่อยู่ในร้านที่คุณดูแล" }, { status: 403 });
    const { data: cands } = await sb.from("profiles").select("id, is_test").eq("role", "dealer").eq("status", "approved").eq("dealer_code", dc).order("id").limit(10);
    const pick = (cands ?? []).find((x) => x.is_test !== true) ?? (real.isTest ? (cands ?? [])[0] : undefined);
    if (!pick) return NextResponse.json({ ok: false, error: "ร้านนี้ยังไม่มีบัญชีร้านค้าที่ใช้งานอยู่ จึงยังดูในมุมร้านค้าไม่ได้" }, { status: 404 });
    userId = pick.id as string;
  }
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ ok: false, error: "userId ไม่ถูกต้อง" }, { status: 400 });
  if (userId === real.userId) return NextResponse.json({ ok: false, error: "เลือกบัญชีตัวเองไม่ได้" }, { status: 400 });
  const { data: t } = await sb.from("profiles").select("id, full_name, email, role, status, dealer_code, rep_code, is_test").eq("id", userId).maybeSingle();
  if (!t) return NextResponse.json({ ok: false, error: "ไม่พบผู้ใช้" }, { status: 404 });
  if (t.status !== "approved" || !t.role) return NextResponse.json({ ok: false, error: "บัญชียังไม่อนุมัติหรือถูกระงับ" }, { status: 400 });
  if (isLeader ? !(await leaderMayViewAs(real, t)) : !isAdminViewer && !areaMayViewAs(real, t)) return NextResponse.json({ ok: false, error: "ไม่มีสิทธิ์ดูบัญชีนี้" }, { status: 403 });
  // ป้ายชื่อบนแถบเตือน: Area/Coach เห็นเป็นชื่อร้าน (ไม่เปิดเผยชื่อผู้ใช้ของร้าน)
  let label: string | null = (t.full_name as string | null) ?? null;
  if (!isAdminViewer && t.role === "dealer" && t.dealer_code) {
    const { data: dl } = await sb.from("dealers").select("name").eq("code", t.dealer_code as string).maybeSingle();
    label = (dl?.name as string | undefined) ?? label;
  }

  const jar = await cookies();
  // มีโหมดเดิมค้างอยู่ -> ปิดประวัติเดิมก่อน
  const prev = decodeViewAs(jar.get(VIEW_AS_COOKIE)?.value);
  if (prev?.l && prev.a === real.userId) await sb.from("admin_view_as_log").update({ ended_at: new Date().toISOString(), end_reason: "switch" }).eq("id", prev.l).is("ended_at", null);

  const { data: log } = await sb
    .from("admin_view_as_log")
    .insert({ admin_id: real.userId, admin_email: real.email, target_id: userId, target_email: t.email, target_role: t.role, target_name: label, user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null })
    .select("id")
    .single();
  const res = NextResponse.json({ ok: true, target: { userId, name: label, email: isAdminViewer ? (t.email ?? null) : null, role: t.role } });
  res.cookies.set(VIEW_AS_COOKIE, encodeViewAs({ a: real.userId, t: userId, s: Date.now(), l: (log?.id as number | undefined) ?? null }), viewAsCookieOptions);
  return res;
}

export async function DELETE() {
  const jar = await cookies();
  const p = decodeViewAs(jar.get(VIEW_AS_COOKIE)?.value);
  if (p?.l) {
    const real = await getRealAuthContext();
    if (real && real.userId === p.a) {
      await createServiceClient().from("admin_view_as_log").update({ ended_at: new Date().toISOString(), end_reason: "exit" }).eq("id", p.l).is("ended_at", null);
    }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(VIEW_AS_COOKIE, "", { ...viewAsCookieOptions, maxAge: 0 });
  return res;
}
