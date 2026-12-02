import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { VIEW_AS_COOKIE, canUseViewAs, decodeViewAs, encodeViewAs, viewAsCookieOptions } from "@/lib/server/view-as";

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
  if (real.role !== "admin" || !canUseViewAs(real.email)) return { error: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 }) };
  return { real };
}

interface UserRow { id: string; name: string | null; email: string | null; role: string; dealerCode: string | null; dealerName: string | null; repCode: string | null; isTest: boolean }

async function activeOf(adminId: string) {
  const p = decodeViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value);
  if (!p || p.a !== adminId) return null;
  const { data } = await createServiceClient().from("profiles").select("id, full_name, email, role, dealer_code").eq("id", p.t).maybeSingle();
  return data ? { userId: data.id as string, name: (data.full_name as string | null) ?? null, email: (data.email as string | null) ?? null, role: data.role as string, startedAt: new Date(p.s).toISOString() } : null;
}

export async function GET(req: NextRequest) {
  const real = await getRealAuthContext();
  const allowed = !!real && real.role === "admin" && canUseViewAs(real.email);
  if (!allowed) return NextResponse.json({ ok: true, allowed: false, active: null });
  const active = await activeOf(real!.userId);
  if (req.nextUrl.searchParams.get("list") !== "1") return NextResponse.json({ ok: true, allowed, active });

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
  const { data: repRows } = reps.length ? await sb.from("sale_reps").select("rep_code, name, nickname, dealer_code").in("rep_code", reps) : { data: [] };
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
  let body: { userId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }
  const userId = String(body.userId ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ ok: false, error: "userId ไม่ถูกต้อง" }, { status: 400 });
  if (userId === real.userId) return NextResponse.json({ ok: false, error: "เลือกบัญชีตัวเองไม่ได้" }, { status: 400 });
  const sb = createServiceClient();
  const { data: t } = await sb.from("profiles").select("id, full_name, email, role, status").eq("id", userId).maybeSingle();
  if (!t) return NextResponse.json({ ok: false, error: "ไม่พบผู้ใช้" }, { status: 404 });
  if (t.status !== "approved" || !t.role) return NextResponse.json({ ok: false, error: "บัญชียังไม่อนุมัติหรือถูกระงับ" }, { status: 400 });

  const jar = await cookies();
  // มีโหมดเดิมค้างอยู่ -> ปิดประวัติเดิมก่อน
  const prev = decodeViewAs(jar.get(VIEW_AS_COOKIE)?.value);
  if (prev?.l && prev.a === real.userId) await sb.from("admin_view_as_log").update({ ended_at: new Date().toISOString(), end_reason: "switch" }).eq("id", prev.l).is("ended_at", null);

  const { data: log } = await sb
    .from("admin_view_as_log")
    .insert({ admin_id: real.userId, admin_email: real.email, target_id: userId, target_email: t.email, target_role: t.role, target_name: t.full_name, user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null })
    .select("id")
    .single();
  const res = NextResponse.json({ ok: true, target: { userId, name: t.full_name ?? null, email: t.email ?? null, role: t.role } });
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
