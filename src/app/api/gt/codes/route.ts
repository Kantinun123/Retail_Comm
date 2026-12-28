import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { actorName } from "@/lib/server/boq";
import { canApproveCodes, codeUsedMap, genCode, gtAllowed, gtRoleOf, isGtDealer, notifyGtCode, validateCodeFor, type CodeRow } from "@/lib/server/gt";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const clampN = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || lo));
const DAYS = [14, 30, 60, 90];

/** รายการโค้ดส่วนลดตามบทบาท (ร้าน = โค้ดของร้านที่ใช้งานได้/เคยได้รับ ; SE / Area / Admin = ทั้งหมด) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  if (role === "none" || !gtAllowed(ctx, role)) return NextResponse.json({ ok: true, role, items: [], shops: [] });
  let q = sb.from("gt_codes").select("*").order("id", { ascending: false }).limit(500);
  if (role !== "admin") q = q.eq("is_test", ctx.isTest);
  if (role === "shop") q = q.eq("dealer_code", ctx.dealerCode ?? "-").in("status", ["active", "cancelled"]);
  else if (role === "sa" || role === "bill" || role === "staff") return NextResponse.json({ ok: true, role, items: [], shops: [] });
  const { data, error } = await q;
  if (error) return bad(error.message, 500);
  const rows = (data ?? []) as unknown as CodeRow[];
  const used = await codeUsedMap(sb, rows.map((r) => r.id));
  const dls = [...new Set(rows.map((r) => r.dealer_code))];
  const { data: dd } = dls.length ? await sb.from("dealers").select("code, name").in("code", dls) : { data: [] };
  const dn = new Map((dd ?? []).map((d) => [d.code as string, d.name as string]));
  const { data: shops } = role === "se" || role === "admin" ? await sb.from("dealers").select("code, name").eq("model", "GT").eq("is_active", true).order("code") : { data: [] };
  return NextResponse.json({
    ok: true, role, canApprove: canApproveCodes(role),
    items: rows.map((r) => ({
      id: r.id, dealerCode: r.dealer_code, dealerName: dn.get(r.dealer_code) ?? r.dealer_code, org: r.org, reason: r.reason, uses: r.uses, days: r.days, status: r.status,
      code: r.code, expiresAt: r.expires_at, system: r.system, requestedByName: r.requested_by_name, requestedAt: r.requested_at,
      decidedByName: r.decided_by_name, decidedAt: r.decided_at, note: r.note, isTest: r.is_test, used: used.get(r.id) ?? 0,
    })),
    shops: (shops ?? []).map((s) => ({ code: s.code as string, name: s.name as string })),
  });
}

type Body = { action?: string; id?: number; dealerCode?: string; org?: string; reason?: string; uses?: number; days?: number; note?: string; code?: string };

export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.action) return bad("ข้อมูลไม่ถูกต้อง");
  const sb = createServiceClient();
  const role = await gtRoleOf(sb, ctx);
  if (!gtAllowed(ctx, role)) return bad("forbidden", 403);
  const name = await actorName(sb, ctx);
  const shopNameOf = async (code: string) => ((await sb.from("dealers").select("name").eq("code", code).maybeSingle()).data?.name as string | undefined) ?? code;
  const load = async () => {
    const { data } = await sb.from("gt_codes").select("*").eq("id", b.id ?? -1).maybeSingle();
    const c = data as unknown as CodeRow | null;
    return c && (role === "admin" || !!c.is_test === ctx.isTest) ? c : null;
  };

  switch (b.action) {
    case "validate": {
      if (role !== "shop" || !ctx.dealerCode) return bad("forbidden", 403);
      const v = await validateCodeFor(sb, ctx, ctx.dealerCode, txt(b.code, 40));
      if (!v.ok) return bad(v.error);
      return NextResponse.json({ ok: true, code: { code: v.code.code, left: v.left, expiresAt: v.code.expires_at, system: v.code.system, org: v.code.org, decidedBy: v.code.decided_by_name } });
    }
    case "request": {
      if (role !== "se") return bad("forbidden", 403);
      const dealerCode = txt(b.dealerCode, 20);
      if (!(await isGtDealer(sb, dealerCode))) return bad("เลือกร้าน GT ไม่ถูกต้อง");
      const org = txt(b.org, 200), reason = txt(b.reason, 500);
      if (!org || !reason) return bad("กรุณาระบุหน่วยงานที่ขอ และเหตุผล");
      const days = DAYS.includes(Number(b.days)) ? Number(b.days) : 30;
      const { data, error } = await sb.from("gt_codes").insert({
        is_test: ctx.isTest, dealer_code: dealerCode, org, reason, uses: clampN(b.uses, 1, 20), days, status: "pending", requested_by: ctx.userId, requested_by_name: name,
      }).select("*").single();
      if (error || !data) return bad(error?.message ?? "บันทึกไม่สำเร็จ", 500);
      await notifyGtCode(sb, "requested", data as unknown as CodeRow, await shopNameOf(dealerCode));
      return NextResponse.json({ ok: true, id: data.id });
    }
    case "cancel_request": {
      const c = await load();
      if (!c || role !== "se" || c.status !== "pending") return bad("forbidden", 403);
      await sb.from("gt_codes").update({ status: "cancelled" }).eq("id", c.id).eq("status", "pending");
      return NextResponse.json({ ok: true });
    }
    case "approve": {
      if (!canApproveCodes(role)) return bad("forbidden", 403);
      const c = await load();
      if (!c || c.status !== "pending") return bad("คำขอนี้ถูกดำเนินการแล้ว", 409);
      const uses = clampN(b.uses ?? c.uses, 1, 20);
      for (let i = 0; i < 5; i++) {
        const code = genCode();
        const { data, error } = await sb.from("gt_codes").update({
          status: "active", code, uses, expires_at: new Date(Date.now() + c.days * 86400000).toISOString(), decided_by: ctx.userId, decided_by_name: name, decided_at: new Date().toISOString(),
        }).eq("id", c.id).eq("status", "pending").select("*");
        if (error && /duplicate|unique/i.test(error.message)) continue;
        if (error) return bad(error.message, 500);
        if (!data?.length) return bad("คำขอนี้ถูกดำเนินการแล้ว", 409);
        await notifyGtCode(sb, "approved", data[0] as unknown as CodeRow, await shopNameOf(c.dealer_code));
        return NextResponse.json({ ok: true, code });
      }
      return bad("สร้างโค้ดไม่สำเร็จ ลองใหม่", 500);
    }
    case "reject": {
      if (!canApproveCodes(role)) return bad("forbidden", 403);
      const c = await load();
      const note = txt(b.note, 500);
      if (!c || c.status !== "pending") return bad("คำขอนี้ถูกดำเนินการแล้ว", 409);
      if (!note) return bad("กรุณาระบุเหตุผลที่ไม่อนุมัติ");
      await sb.from("gt_codes").update({ status: "rejected", note, decided_by: ctx.userId, decided_by_name: name, decided_at: new Date().toISOString() }).eq("id", c.id).eq("status", "pending");
      await notifyGtCode(sb, "rejected", c, await shopNameOf(c.dealer_code), note);
      return NextResponse.json({ ok: true });
    }
    case "issue": {
      if (role !== "admin") return bad("forbidden", 403);
      const dealerCode = txt(b.dealerCode, 20);
      if (!(await isGtDealer(sb, dealerCode))) return bad("เลือกร้าน GT ไม่ถูกต้อง");
      const days = clampN(b.days, 1, 365);
      for (let i = 0; i < 5; i++) {
        const code = genCode();
        const { data, error } = await sb.from("gt_codes").insert({
          is_test: ctx.isTest, dealer_code: dealerCode, org: "ร้านใหม่ (Admin ออกให้)", reason: "โค้ดตั้งต้นเมื่อเปิดบัญชี GT", uses: clampN(b.uses, 1, 20), days, status: "active", code,
          expires_at: new Date(Date.now() + days * 86400000).toISOString(), system: true, requested_by: ctx.userId, requested_by_name: name, decided_by: ctx.userId, decided_by_name: name, decided_at: new Date().toISOString(),
        }).select("*").single();
        if (error && /duplicate|unique/i.test(error.message)) continue;
        if (error || !data) return bad(error?.message ?? "บันทึกไม่สำเร็จ", 500);
        await notifyGtCode(sb, "issued", data as unknown as CodeRow, await shopNameOf(dealerCode));
        return NextResponse.json({ ok: true, code });
      }
      return bad("สร้างโค้ดไม่สำเร็จ ลองใหม่", 500);
    }
    case "cancel": {
      if (role !== "admin") return bad("forbidden", 403);
      const c = await load();
      if (!c || c.status !== "active") return bad("ยกเลิกไม่ได้", 409);
      await sb.from("gt_codes").update({ status: "cancelled", note: txt(b.note, 300) || null }).eq("id", c.id).eq("status", "active");
      return NextResponse.json({ ok: true });
    }
    case "resend": {
      const c = await load();
      if (!c || role !== "se" || c.status !== "active") return bad("forbidden", 403);
      await notifyGtCode(sb, "issued", c, await shopNameOf(c.dealer_code));
      return NextResponse.json({ ok: true });
    }
  }
  return bad("unknown action");
}
