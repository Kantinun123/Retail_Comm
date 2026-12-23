import { NextRequest, NextResponse } from "next/server";
import { canAccessDealer, getAuthContext, type AuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { cleanChanges, EDIT_LABEL, showEditValue, type EditField, type EditValues } from "@/lib/commission/employee-edit-shared";
import { pushToUser } from "@/lib/server/push";

/**
 * คำขอแก้ไขข้อมูลพนักงาน (employee_requests.kind = 'edit') — Admin อนุมัติที่ /api/admin/employee-edits
 * ผู้ขอ: Area / Coach / RE / หัวหน้า Area (ร้านที่ดูแล) และบัญชีร้าน (ร้านตัวเอง ; ย้ายร้านไม่ได้)
 * - GET ?rep=SR####   -> ค่าปัจจุบัน + คำขอที่รออยู่ + ร้านที่ย้ายไปได้ (ใช้เปิดฟอร์ม)
 * - GET ?dealer=CODE  -> รหัสพนักงานที่มีคำขอรออยู่ (ป้ายบนการ์ด)
 * - GET               -> รายการคำขอ (admin ทุกร้าน ; คนอื่นตามขอบเขต) ?status=
 * - POST  { repCode, changes, reason }  -> ส่งคำขอ
 * - PATCH { id, action: 'cancel' }      -> ยกเลิกคำขอของตัวเองที่ยังรอ
 */
type Sb = ReturnType<typeof createServiceClient>;
const AREA_ROLES = new Set(["area", "coach", "re", "area_head"]);
const REQUEST_ROLES = new Set([...AREA_ROLES, "dealer"]);
const ROLE_LABEL: Record<string, string> = { area: "Area", coach: "Coach", re: "Coach", area_head: "หัวหน้า Area", admin: "Admin", dealer: "ร้านค้า" };
const SUPERVISOR = new Set(["area_mng", "coach"]);
const REP_COLS = "rep_code, name, nickname, position, phone, phone2, line_id, email, birth_date, start_date, photo_url, dealer_code, is_active";

type RepRow = { rep_code: string; name: string | null; nickname: string | null; position: string | null; phone: string | null; phone2: string | null; line_id: string | null; email: string | null; birth_date: string | null; start_date: string | null; photo_url: string | null; dealer_code: string | null; is_active: boolean | null };
function repValues(r: RepRow): EditValues {
  return { name: r.name, nickname: r.nickname, position: r.position, phone: r.phone, phone2: r.phone2, lineId: r.line_id, email: r.email, birthDate: r.birth_date, startDate: r.start_date, photoUrl: r.photo_url, dealerCode: r.dealer_code, isActive: r.is_active !== false };
}

/** ใครขอแก้คนนี้ได้: ต้องเป็นพนักงานในร้าน (ไม่ใช่ Area/Coach) ที่อยู่ในขอบเขต */
function mayRequest(ctx: AuthContext, rep: RepRow): string | null {
  if (!REQUEST_ROLES.has(ctx.role)) return "ขอแก้ไขได้เฉพาะร้านค้า / Area / Coach / หัวหน้า Area";
  if (!rep.dealer_code || SUPERVISOR.has(rep.position ?? "")) return "ขอแก้ไขได้เฉพาะพนักงานในร้าน (Area / Coach แจ้ง Admin โดยตรง)";
  if (!canAccessDealer(ctx, rep.dealer_code)) return "พนักงานคนนี้ไม่อยู่ในร้านที่คุณดูแล";
  return null;
}

async function requesterName(sb: Sb, ctx: AuthContext): Promise<string> {
  if (ctx.repCode) {
    const { data } = await sb.from("sale_reps").select("name, nickname").eq("rep_code", ctx.repCode).maybeSingle();
    if (data?.name) return data.nickname ? `${data.name} (${data.nickname})` : (data.name as string);
  }
  const { data } = await sb.from("profiles").select("full_name, email").eq("id", ctx.userId).maybeSingle();
  return (data?.full_name as string | null) ?? (data?.email as string | null) ?? "";
}

/** ร้านที่ย้ายไปได้ = ร้านในขอบเขตที่ยังเปิด (บัญชีร้าน = ย้ายไม่ได้) */
async function movableStores(sb: Sb, ctx: AuthContext): Promise<{ code: string; name: string }[]> {
  if (!AREA_ROLES.has(ctx.role) || ctx.allowedDealerCodes === "all") return [];
  if (!ctx.allowedDealerCodes.length) return [];
  const { data } = await sb.from("dealers").select("code, name, is_active").in("code", ctx.allowedDealerCodes).order("name");
  return (data ?? []).filter((d) => d.is_active !== false).map((d) => ({ code: d.code as string, name: d.name as string }));
}

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const isAdmin = ctx.role === "admin";
  if (!isAdmin && !REQUEST_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sb = createServiceClient();
  const sp = req.nextUrl.searchParams;

  const rep = sp.get("rep");
  if (rep) {
    const { data } = await sb.from("sale_reps").select(REP_COLS).eq("rep_code", rep).maybeSingle();
    if (!data) return NextResponse.json({ ok: false, error: "ไม่พบพนักงาน" }, { status: 404 });
    const r = data as RepRow;
    const deny = isAdmin ? null : mayRequest(ctx, r);
    if (deny) return NextResponse.json({ ok: false, error: deny }, { status: 403 });
    const { data: pend } = await sb.from("employee_requests").select("id, requester_name, created_at").eq("kind", "edit").eq("status", "pending").eq("target_rep_code", rep).maybeSingle();
    return NextResponse.json({ ok: true, current: repValues(r), repCode: r.rep_code, pending: pend ? { id: pend.id, by: pend.requester_name, at: pend.created_at } : null, canMove: AREA_ROLES.has(ctx.role), stores: await movableStores(sb, ctx) });
  }

  const dealer = sp.get("dealer");
  if (dealer) {
    if (!isAdmin && !canAccessDealer(ctx, dealer)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    const { data } = await sb.from("employee_requests").select("target_rep_code").eq("kind", "edit").eq("status", "pending").eq("dealer_code", dealer);
    return NextResponse.json({ ok: true, pendingReps: (data ?? []).map((x) => x.target_rep_code as string) });
  }

  let q = sb.from("employee_requests")
    .select("id, status, dealer_code, payload, target_rep_code, requested_by, requester_name, requester_role, created_at, reviewed_at, reject_reason")
    .eq("kind", "edit").order("created_at", { ascending: false }).limit(300);
  const status = sp.get("status");
  if (status) q = q.eq("status", status);
  if (!isAdmin) {
    if (ctx.allowedDealerCodes !== "all") {
      if (!ctx.allowedDealerCodes.length) return NextResponse.json({ ok: true, requests: [] });
      q = q.in("dealer_code", ctx.allowedDealerCodes);
    }
  }
  const { data, error } = await q;
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const reps = [...new Set((data ?? []).map((r) => r.target_rep_code as string).filter(Boolean))];
  const { data: repRows } = reps.length ? await sb.from("sale_reps").select(REP_COLS).in("rep_code", reps) : { data: [] as RepRow[] };
  const repBy = new Map(((repRows ?? []) as RepRow[]).map((r) => [r.rep_code, r]));
  const codes = new Set<string>();
  for (const r of data ?? []) {
    codes.add(r.dealer_code as string);
    const ch = ((r.payload as { changes?: EditValues })?.changes ?? {}) as EditValues;
    if (typeof ch.dealerCode === "string") codes.add(ch.dealerCode);
  }
  const { data: ds } = codes.size ? await sb.from("dealers").select("code, name").in("code", [...codes]) : { data: [] as { code: string; name: string }[] };
  const dn = Object.fromEntries((ds ?? []).map((d) => [d.code as string, d.name as string]));
  const requests = (data ?? []).map((r) => {
    const p = (r.payload ?? {}) as { changes?: EditValues; base?: EditValues; reason?: string; approvedFields?: EditField[] };
    const cur = repBy.get(r.target_rep_code as string);
    return {
      id: r.id, status: r.status, dealerCode: r.dealer_code, dealerName: dn[r.dealer_code as string] ?? null,
      repCode: r.target_rep_code, repName: cur?.name ?? null, repNickname: cur?.nickname ?? null, repPhoto: cur?.photo_url ?? null,
      changes: p.changes ?? {}, base: p.base ?? {}, current: cur ? repValues(cur) : {}, reason: p.reason ?? "", approvedFields: p.approvedFields ?? null,
      requesterName: r.requester_name, requesterRole: r.requester_role, mine: r.requested_by === ctx.userId,
      createdAt: r.created_at, reviewedAt: r.reviewed_at, rejectReason: r.reject_reason,
    };
  });
  return NextResponse.json({ ok: true, requests, dealerNames: dn });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 }); }
  const sb = createServiceClient();
  const repCode = String(body.repCode ?? "").trim();
  const { data } = await sb.from("sale_reps").select(REP_COLS).eq("rep_code", repCode).maybeSingle();
  if (!data) return NextResponse.json({ ok: false, error: "ไม่พบพนักงาน" }, { status: 404 });
  const rep = data as RepRow;
  const deny = mayRequest(ctx, rep);
  if (deny) return NextResponse.json({ ok: false, error: deny }, { status: 403 });
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  if (!reason) return NextResponse.json({ ok: false, error: "กรุณาใส่เหตุผล" }, { status: 400 });
  const current = repValues(rep);
  const v = cleanChanges(body.changes, current);
  if (!v.ok) return NextResponse.json({ ok: false, error: v.error }, { status: 400 });
  const ch = v.changes;
  if (typeof ch.photoUrl === "string" && !ch.photoUrl.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/employee-photos/requests/`)) return NextResponse.json({ ok: false, error: "รูปต้องอัปโหลดผ่านแอป" }, { status: 400 });
  if ("dealerCode" in ch) {
    if (!AREA_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "บัญชีร้านขอย้ายร้านไม่ได้" }, { status: 403 });
    const to = String(ch.dealerCode);
    if (!canAccessDealer(ctx, to)) return NextResponse.json({ ok: false, error: "ย้ายได้เฉพาะร้านที่คุณดูแล" }, { status: 403 });
    const { data: d } = await sb.from("dealers").select("is_active").eq("code", to).maybeSingle();
    if (!d || d.is_active === false) return NextResponse.json({ ok: false, error: "ร้านปลายทางปิดใช้งานแล้ว" }, { status: 400 });
  }
  const base = Object.fromEntries((Object.keys(ch) as EditField[]).map((k) => [k, current[k] ?? null]));
  const by = `${ctx.isTest ? "[ทดสอบ] " : ""}${await requesterName(sb, ctx)}`;
  const { data: ins, error } = await sb.from("employee_requests").insert({
    kind: "edit", target_rep_code: repCode, dealer_code: rep.dealer_code, payload: { changes: ch, base, reason },
    requested_by: ctx.userId, requester_name: by, requester_role: ROLE_LABEL[ctx.role] ?? ctx.role, requester_rep: ctx.repCode,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ ok: false, error: "พนักงานคนนี้มีคำขอแก้ไขรออนุมัติอยู่แล้ว" }, { status: 409 });
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  // แจ้ง Admin (คำขอของบัญชีทดสอบ -> แจ้งเฉพาะ Admin ที่เป็นบัญชีทดสอบ)
  try {
    const { data: admins } = await sb.from("profiles").select("id, is_test").eq("role", "admin").eq("status", "approved");
    const fields = (Object.keys(ch) as EditField[]).map((k) => `${EDIT_LABEL[k]}: ${showEditValue(k, ch[k])}`).join(" · ");
    await Promise.all((admins ?? []).filter((a) => !!a.is_test === ctx.isTest).map((a) => pushToUser(sb, a.id as string, { title: `ขอแก้ไขข้อมูลพนักงาน · ${rep.name ?? repCode}`, body: `${by} (${ROLE_LABEL[ctx.role] ?? ctx.role}) · ${fields}`.slice(0, 180), url: "/app/employee-requests?tab=edit", tag: `emp-edit-${ins.id}` }).catch(() => 0)));
  } catch { /* แจ้งไม่ได้ไม่กระทบคำขอ */ }
  return NextResponse.json({ ok: true, id: ins.id });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 }); }
  if (body.action !== "cancel") return NextResponse.json({ ok: false, error: "invalid action" }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from("employee_requests").update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", Number(body.id)).eq("kind", "edit").eq("status", "pending").eq("requested_by", ctx.userId).select("id");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ ok: false, error: "ไม่พบคำขอของคุณที่ยังรออยู่" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

