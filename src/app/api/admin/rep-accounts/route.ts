import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { generateTempPassword } from "@/lib/supabase/temp-password";

/**
 * สร้างบัญชีเข้าแอปให้พนักงาน (Admin เท่านั้น, ต้องเป็น session จริง)
 * - GET  -> { pending[], total, withAccount }  พนักงานที่ทำงานอยู่ (ไม่ใช่ Area/Coach) และยังไม่มีบัญชี
 * - POST { repCodes: string[] } -> สร้างบัญชี (username = รหัสพนักงาน, อีเมลภายใน srXXXX@retail-comm.local, role sales, บังคับเปลี่ยนรหัส)
 *   คืนรหัสชั่วคราวครั้งเดียวใน response ; ไม่เก็บ ไม่ log
 */
const H = { "Cache-Control": "no-store" };
const DOMAIN = "retail-comm.local";
const MAX_BATCH = 60;
type Sb = ReturnType<typeof createServiceClient>;

async function requireAdmin() {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false as const, status: 401, error: "unauthenticated" };
  if (ctx.role !== "admin" || ctx.viewAs) return { ok: false as const, status: 403, error: "forbidden" };
  return { ok: true as const, ctx };
}

const nick = (r: { name: string; nickname: string | null } | undefined) => (r ? r.nickname ?? r.name : null);

async function eligibleReps(sb: Sb) {
  const { data: dealers } = await sb.from("dealers").select("code, name, model, region").eq("is_active", true);
  const dealerBy = new Map((dealers ?? []).map((d) => [d.code as string, d]));
  const { data: reps, error } = await sb
    .from("sale_reps")
    .select("rep_code, name, nickname, position, dealer_code, phone, email, is_active")
    .eq("is_active", true)
    .not("dealer_code", "is", null)
    .or("position.is.null,position.not.in.(area_mng,coach)")
    .order("rep_code", { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  const list = (reps ?? []).filter((r) => dealerBy.has(r.dealer_code as string));
  const { data: profs } = await sb.from("profiles").select("rep_code").eq("is_test", false).not("rep_code", "is", null).limit(5000);
  const has = new Set((profs ?? []).map((p) => p.rep_code as string));
  return { list, dealerBy, has };
}

export async function GET() {
  const adm = await requireAdmin();
  if (!adm.ok) return NextResponse.json({ ok: false, error: adm.error }, { status: adm.status, headers: H });
  const sb = createServiceClient();
  try {
    const { list, dealerBy, has } = await eligibleReps(sb);
    const pend = list.filter((r) => !has.has(r.rep_code as string));
    const codes = [...new Set(pend.map((r) => r.dealer_code as string))];
    const { data: asg } = codes.length ? await sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store").in("dealer_code", codes) : { data: [] as { rep_code: string; dealer_code: string; role_in_store: string }[] };
    const sup = [...new Set((asg ?? []).map((a) => a.rep_code))];
    const { data: supReps } = sup.length ? await sb.from("sale_reps").select("rep_code, name, nickname, position").in("rep_code", sup) : { data: [] as { rep_code: string; name: string; nickname: string | null; position: string | null }[] };
    const supBy = new Map((supReps ?? []).map((s) => [s.rep_code as string, s]));
    const coachOf = (d: string) => (asg ?? []).filter((a) => a.dealer_code === d && supBy.get(a.rep_code)?.position === "coach").map((a) => nick(supBy.get(a.rep_code))).filter(Boolean).join(", ");
    const areaOf = (d: string) => (asg ?? []).filter((a) => a.dealer_code === d && supBy.get(a.rep_code)?.position === "area_mng").map((a) => nick(supBy.get(a.rep_code))).filter(Boolean).join(", ");
    const pending = pend.map((r) => {
      const d = dealerBy.get(r.dealer_code as string)!;
      return { repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, dealerCode: r.dealer_code, store: d.name, model: d.model, region: d.region, coach: coachOf(r.dealer_code as string), area: areaOf(r.dealer_code as string) };
    });
    return NextResponse.json({ ok: true, pending, total: list.length, withAccount: list.length - pend.length }, { headers: H });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500, headers: H });
  }
}

export async function POST(req: NextRequest) {
  const adm = await requireAdmin();
  if (!adm.ok) return NextResponse.json({ ok: false, error: adm.error }, { status: adm.status, headers: H });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const repCodes = Array.isArray(body.repCodes) ? [...new Set(body.repCodes.map((x) => String(x).trim()).filter(Boolean))] : [];
  if (!repCodes.length) return NextResponse.json({ ok: false, error: "ยังไม่ได้เลือกพนักงาน" }, { status: 400, headers: H });
  if (repCodes.length > MAX_BATCH) return NextResponse.json({ ok: false, error: `สร้างได้ครั้งละไม่เกิน ${MAX_BATCH} คน` }, { status: 400, headers: H });

  const sb = createServiceClient();
  const { list, has } = await eligibleReps(sb);
  const by = new Map(list.map((r) => [r.rep_code as string, r]));
  const now = new Date().toISOString();
  const created: { repCode: string; name: string; nickname: string | null; store: string; dealerCode: string; username: string; password: string }[] = [];
  const failed: { repCode: string; error: string }[] = [];
  const { data: dealers } = await sb.from("dealers").select("code, name");
  const dn = new Map((dealers ?? []).map((d) => [d.code as string, d.name as string]));

  for (const code of repCodes) {
    const r = by.get(code);
    if (!r) { failed.push({ repCode: code, error: "ไม่อยู่ในรายชื่อที่สร้างบัญชีได้" }); continue; }
    if (has.has(code)) { failed.push({ repCode: code, error: "มีบัญชีอยู่แล้ว" }); continue; }
    const email = `${code.toLowerCase()}@${DOMAIN}`;
    const password = generateTempPassword();
    const fullName = r.nickname ? `${r.name} (${r.nickname})` : (r.name as string);
    const { data: u, error: cErr } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (cErr || !u.user) { failed.push({ repCode: code, error: cErr?.message ?? "สร้างบัญชีไม่สำเร็จ" }); continue; }
    const { error: pErr } = await sb
      .from("profiles")
      .update({ role: "sales", rep_code: code, dealer_code: r.dealer_code, full_name: fullName, status: "approved", must_change_password: true, approved_by: adm.ctx.userId, approved_at: now })
      .eq("id", u.user.id);
    if (pErr) {
      await sb.auth.admin.deleteUser(u.user.id); // ไม่ให้เหลือ auth user ค้าง
      failed.push({ repCode: code, error: pErr.message });
      continue;
    }
    created.push({ repCode: code, name: r.name as string, nickname: (r.nickname as string | null) ?? null, store: dn.get(r.dealer_code as string) ?? "", dealerCode: r.dealer_code as string, username: code.toUpperCase(), password });
  }
  return NextResponse.json({ ok: true, created, failed }, { headers: H });
}
