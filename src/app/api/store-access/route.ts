import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { expireStoreAccessRequests, notifyProfiles } from "@/lib/server/store-access";

/**
 * ร้านค้า (role dealer) อนุมัติ/ไม่อนุมัติ/ยกเลิก สิทธิ์ดูข้อมูลร้านของพนักงานในร้านตัวเอง
 * GET  -> { pending[], active[], history[] }
 * POST { action: "approve", id, approverName, approverPosition: "store_mgr"|"store_exec", note? }
 * POST { action: "reject", id, note? }
 * POST { action: "revoke", repCode }
 * โหมด "ดูในฐานะ" เขียนไม่ได้ (proxy ปฏิเสธ) ; ต้องเป็นบัญชีร้านค้าของร้านนั้นเท่านั้น
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });
const LEVEL_TH = ["", "ระดับร้าน", "ร้าน+พนักงาน"];
const POS_TH: Record<string, string> = { store_mgr: "ผู้จัดการร้าน", store_exec: "ผู้บริหารร้าน" };

async function guard() {
  const ctx = await getAuthContext();
  if (!ctx) return { error: fail(401, "unauthenticated") };
  if (ctx.role !== "dealer" || !ctx.dealerCode) return { error: fail(403, "forbidden") };
  return { ctx, dealer: ctx.dealerCode };
}

export async function GET() {
  const g = await guard();
  if (g.error) return g.error;
  const sb = createServiceClient();
  try {
    await expireStoreAccessRequests();
    const [{ data: reqs }, { data: reps }] = await Promise.all([
      sb.from("store_access_requests").select("id, rep_code, level, status, requested_at, requested_note, expires_at, decided_at, approver_name, approver_position, decision_note").eq("dealer_code", g.dealer).order("requested_at", { ascending: false }).limit(80),
      sb.from("sale_reps").select("rep_code, name, nickname, position, is_active, store_view_access, store_view_dealer").eq("dealer_code", g.dealer).limit(500),
    ]);
    const repBy = new Map((reps ?? []).map((r) => [r.rep_code as string, r]));
    const who = (code: string) => { const r = repBy.get(code); return { repCode: code, name: (r?.name as string | undefined) ?? code, nickname: (r?.nickname as string | null | undefined) ?? null, position: (r?.position as string | null | undefined) ?? null }; };
    const list = reqs ?? [];
    return NextResponse.json({
      ok: true,
      pending: list.filter((q) => q.status === "pending").map((q) => ({ id: q.id, ...who(q.rep_code as string), level: q.level, requestedAt: q.requested_at, expiresAt: q.expires_at, note: q.requested_note })),
      active: (reps ?? []).filter((r) => r.is_active !== false && r.store_view_dealer === g.dealer && Number(r.store_view_access) > 0).map((r) => ({ ...who(r.rep_code as string), level: Number(r.store_view_access) })),
      history: list.filter((q) => q.status !== "pending").slice(0, 20).map((q) => ({ id: q.id, ...who(q.rep_code as string), level: q.level, status: q.status, at: q.decided_at ?? q.requested_at, approverName: q.approver_name, approverPosition: q.approver_position, note: q.decision_note })),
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
  const now = new Date().toISOString();
  const actor = { actor_id: g.ctx!.userId, actor_email: g.ctx!.email };
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
  try {
    if (body.action === "approve" || body.action === "reject") {
      const id = Number(body.id);
      if (!Number.isInteger(id)) return fail(400, "ข้อมูลไม่ครบ");
      let approverName: string | null = null;
      let approverPosition: string | null = null;
      if (body.action === "approve") {
        approverName = typeof body.approverName === "string" ? body.approverName.trim().slice(0, 100) : "";
        approverPosition = typeof body.approverPosition === "string" ? body.approverPosition : "";
        if (approverName.length < 2) return fail(400, "กรุณากรอกชื่อผู้อนุมัติ");
        if (!POS_TH[approverPosition]) return fail(400, "กรุณาเลือกตำแหน่งผู้อนุมัติ");
      }
      await expireStoreAccessRequests();
      // อัปเดตแบบ atomic: ต้องยังรออยู่ + เป็นของร้านนี้ (กันกดซ้ำ/ข้ามร้าน)
      const { data: q } = await sb.from("store_access_requests")
        .update({ status: body.action === "approve" ? "approved" : "rejected", decided_at: now, decided_by: actor.actor_id, approver_name: approverName, approver_position: approverPosition, decision_note: note })
        .eq("id", id).eq("dealer_code", g.dealer).eq("status", "pending")
        .select("rep_code, level").maybeSingle();
      if (!q) return fail(409, "คำขอนี้ไม่อยู่ในสถานะรออนุมัติแล้ว (อาจหมดอายุหรือถูกยกเลิก)");
      const repCode = q.rep_code as string;
      if (body.action === "approve") {
        const { data: rep } = await sb.from("sale_reps").select("dealer_code, is_active, store_view_access").eq("rep_code", repCode).maybeSingle();
        if (!rep || rep.is_active === false || rep.dealer_code !== g.dealer) {
          await sb.from("store_access_requests").update({ status: "cancelled" }).eq("id", id);
          return fail(409, "พนักงานคนนี้ไม่ได้อยู่ในร้านนี้แล้ว");
        }
        await sb.from("sale_reps").update({ store_view_access: q.level, store_view_dealer: g.dealer }).eq("rep_code", repCode);
        await sb.from("store_access_log").insert({ ...actor, kind: "access_approved", dealer_code: g.dealer, rep_code: repCode, old_value: String(rep.store_view_access ?? 0), new_value: String(q.level), note: `${approverName} (${POS_TH[approverPosition!]})${note ? ` · ${note}` : ""}` });
        await notifyProfiles({ role: "sales", repCode }, { title: "ร้านอนุมัติสิทธิ์ดูข้อมูลร้านแล้ว", body: `คุณดูข้อมูลร้านได้ (${LEVEL_TH[q.level as number]}) · ไปที่เมนูเครื่องมือ`, url: "/app/tools", tag: `store-access-${repCode}` });
      } else {
        await sb.from("store_access_log").insert({ ...actor, kind: "access_rejected", dealer_code: g.dealer, rep_code: repCode, old_value: "pending", new_value: "rejected", note });
      }
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (body.action === "revoke") {
      const repCode = typeof body.repCode === "string" ? body.repCode.trim() : "";
      if (!repCode) return fail(400, "ข้อมูลไม่ครบ");
      const { data: rep } = await sb.from("sale_reps").select("store_view_access, store_view_dealer").eq("rep_code", repCode).maybeSingle();
      if (!rep || rep.store_view_dealer !== g.dealer || Number(rep.store_view_access) === 0) return fail(404, "ไม่พบสิทธิ์ที่เปิดอยู่");
      await sb.from("sale_reps").update({ store_view_access: 0, store_view_dealer: null }).eq("rep_code", repCode);
      await sb.from("store_access_requests").update({ status: "revoked", decided_at: now }).eq("rep_code", repCode).eq("dealer_code", g.dealer).eq("status", "approved");
      await sb.from("store_access_log").insert({ ...actor, kind: "access_revoked", dealer_code: g.dealer, rep_code: repCode, old_value: String(rep.store_view_access), new_value: "0", note: "ร้านยกเลิกสิทธิ์" });
      return NextResponse.json({ ok: true }, { headers: H });
    }
    return fail(400, "ไม่รู้จักคำสั่ง");
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : "server error");
  }
}
