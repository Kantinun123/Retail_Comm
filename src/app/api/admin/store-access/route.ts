import { NextRequest, NextResponse } from "next/server";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * สิทธิ์รายร้าน/รายคน (Admin เท่านั้น ตัวตนจริง)
 * GET  ?dealerCode=XXX -> สวิตช์ซ่อนผลประโยชน์ของร้าน + พนักงาน (override, ระดับสิทธิ์, มีบัญชีไหม) + ประวัติล่าสุด
 * GET  (ไม่ระบุร้าน)   -> สรุปทุกร้าน (จำนวนคนซ่อน / มีสิทธิ์ดูข้อมูลร้าน)
 * POST { action: "store_hide", dealerCode, hide, note? }
 * POST { action: "person", repCode, benefitsOverride?: "hide"|"show"|null, storeViewAccess?: 0|1|2 }
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });

async function guard() {
  const real = await getRealAuthContext();
  if (!real) return { error: fail(401, "unauthenticated") };
  if (real.role !== "admin") return { error: fail(403, "forbidden") };
  return { real };
}

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const sb = createServiceClient();
  const dealerCode = req.nextUrl.searchParams.get("dealerCode")?.trim() || null;
  try {
    if (!dealerCode) {
      const [{ data: dealers }, { data: reps }] = await Promise.all([
        sb.from("dealers").select("code, name, model, hide_staff_benefits").limit(1000),
        sb.from("sale_reps").select("dealer_code, benefits_override, store_view_access, is_active").eq("is_active", true).limit(5000),
      ]);
      const agg = new Map<string, { hide: number; show: number; access: number }>();
      for (const r of reps ?? []) {
        const k = r.dealer_code as string | null;
        if (!k) continue;
        const a = agg.get(k) ?? { hide: 0, show: 0, access: 0 };
        if (r.benefits_override === "hide") a.hide++;
        if (r.benefits_override === "show") a.show++;
        if ((r.store_view_access as number) > 0) a.access++;
        agg.set(k, a);
      }
      return NextResponse.json({
        ok: true,
        stores: (dealers ?? []).map((d) => ({ code: d.code, name: d.name, model: d.model, hideStore: d.hide_staff_benefits === true, ...(agg.get(d.code as string) ?? { hide: 0, show: 0, access: 0 }) })),
      }, { headers: H });
    }
    const [{ data: d }, { data: reps }, { data: log }] = await Promise.all([
      sb.from("dealers").select("code, name, hide_staff_benefits, hide_benefits_note").eq("code", dealerCode).maybeSingle(),
      sb.from("sale_reps").select("rep_code, name, nickname, position, is_active, benefits_override, store_view_access").eq("dealer_code", dealerCode).limit(500),
      sb.from("store_access_log").select("id, at, actor_email, kind, rep_code, old_value, new_value, note").eq("dealer_code", dealerCode).order("at", { ascending: false }).limit(30),
    ]);
    if (!d) return fail(404, "ไม่พบร้าน");
    const codes = (reps ?? []).map((r) => r.rep_code as string);
    const { data: profs } = codes.length
      ? await sb.from("profiles").select("rep_code, status").in("rep_code", codes)
      : { data: [] as { rep_code: string | null; status: string | null }[] };
    const hasAccount = new Set((profs ?? []).filter((p) => p.status === "approved").map((p) => p.rep_code as string));
    return NextResponse.json({
      ok: true,
      store: { code: d.code, name: d.name, hide: d.hide_staff_benefits === true, note: d.hide_benefits_note ?? null },
      reps: (reps ?? []).map((r) => ({
        repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, isActive: r.is_active !== false,
        override: r.benefits_override ?? null, access: (r.store_view_access as number) ?? 0, hasAccount: hasAccount.has(r.rep_code as string),
      })),
      log: log ?? [],
    }, { headers: H });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : "server error");
  }
}

export async function POST(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* ว่าง */ }
  const sb = createServiceClient();
  const actor = { actor_id: g.real!.userId, actor_email: g.real!.email };
  try {
    if (body.action === "store_hide") {
      const dealerCode = typeof body.dealerCode === "string" ? body.dealerCode.trim() : "";
      if (!dealerCode || typeof body.hide !== "boolean") return fail(400, "ข้อมูลไม่ครบ");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
      const { data: d } = await sb.from("dealers").select("hide_staff_benefits").eq("code", dealerCode).maybeSingle();
      if (!d) return fail(404, "ไม่พบร้าน");
      const { error } = await sb.from("dealers").update({ hide_staff_benefits: body.hide, hide_benefits_note: note }).eq("code", dealerCode);
      if (error) return fail(500, error.message);
      await sb.from("store_access_log").insert({ ...actor, kind: "store_hide", dealer_code: dealerCode, old_value: String(d.hide_staff_benefits === true), new_value: String(body.hide), note });
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (body.action === "person") {
      const repCode = typeof body.repCode === "string" ? body.repCode.trim() : "";
      if (!repCode) return fail(400, "ข้อมูลไม่ครบ");
      const { data: rep } = await sb.from("sale_reps").select("dealer_code, benefits_override, store_view_access").eq("rep_code", repCode).maybeSingle();
      if (!rep) return fail(404, "ไม่พบพนักงาน");
      const patch: Record<string, unknown> = {};
      const logs: { kind: string; old_value: string; new_value: string }[] = [];
      if ("benefitsOverride" in body) {
        const v = body.benefitsOverride;
        if (v !== null && v !== "hide" && v !== "show") return fail(400, "ค่าไม่ถูกต้อง");
        patch.benefits_override = v;
        logs.push({ kind: "person_hide", old_value: String(rep.benefits_override ?? "inherit"), new_value: String(v ?? "inherit") });
      }
      if ("storeViewAccess" in body) {
        const v = body.storeViewAccess;
        if (v !== 0 && v !== 1 && v !== 2) return fail(400, "ค่าไม่ถูกต้อง");
        patch.store_view_access = v;
        logs.push({ kind: "person_access", old_value: String(rep.store_view_access ?? 0), new_value: String(v) });
      }
      if (!logs.length) return fail(400, "ไม่มีสิ่งที่ต้องเปลี่ยน");
      const { error } = await sb.from("sale_reps").update(patch).eq("rep_code", repCode);
      if (error) return fail(500, error.message);
      await sb.from("store_access_log").insert(logs.map((l) => ({ ...actor, ...l, dealer_code: rep.dealer_code, rep_code: repCode })));
      return NextResponse.json({ ok: true }, { headers: H });
    }
    return fail(400, "ไม่รู้จักคำสั่ง");
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : "server error");
  }
}
