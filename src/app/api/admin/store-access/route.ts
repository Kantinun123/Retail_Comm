import { NextRequest, NextResponse } from "next/server";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { expireStoreAccessRequests, notifyProfiles } from "@/lib/server/store-access";

/**
 * สิทธิ์รายร้าน/รายคน (Admin เท่านั้น ตัวตนจริง)
 * GET  ?dealerCode=XXX -> สวิตช์ซ่อนผลประโยชน์ของร้าน + พนักงาน (override, ระดับสิทธิ์, มีบัญชีไหม, คำขอที่รอร้านอนุมัติ) + ประวัติ
 * GET  (ไม่ระบุร้าน)   -> สรุปทุกร้าน (จำนวนคนซ่อน / มีสิทธิ์ดูข้อมูลร้าน / รออนุมัติ)
 * POST { action: "store_hide", dealerCode, hide, note? }
 * POST { action: "person", repCode, benefitsOverride?: "hide"|"show"|null, storeViewAccess?: 0|1|2, note? }
 *      storeViewAccess มากกว่าระดับปัจจุบัน -> สร้างคำขอรอร้านอนุมัติ (สิทธิ์ยังไม่ทำงาน) ; เท่ากับหรือน้อยกว่า -> มีผลทันที
 * POST { action: "cancel_request", id }
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });

async function guard() {
  const real = await getRealAuthContext();
  if (!real) return { error: fail(401, "unauthenticated") };
  if (real.role !== "admin") return { error: fail(403, "forbidden") };
  return { real };
}
const LEVEL_TH = ["ไม่มีสิทธิ์", "ระดับร้าน", "ร้าน+พนักงาน"];

export async function GET(req: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const sb = createServiceClient();
  const dealerCode = req.nextUrl.searchParams.get("dealerCode")?.trim() || null;
  try {
    await expireStoreAccessRequests();
    if (!dealerCode) {
      const [{ data: dealers }, { data: reps }, { data: pend }] = await Promise.all([
        sb.from("dealers").select("code, name, model, hide_staff_benefits").limit(1000),
        sb.from("sale_reps").select("dealer_code, benefits_override, store_view_access, is_active").eq("is_active", true).limit(5000),
        sb.from("store_access_requests").select("dealer_code").eq("status", "pending").limit(2000),
      ]);
      const agg = new Map<string, { hide: number; show: number; access: number; pending: number }>();
      const slot = (k: string) => agg.get(k) ?? { hide: 0, show: 0, access: 0, pending: 0 };
      for (const r of reps ?? []) {
        const k = r.dealer_code as string | null;
        if (!k) continue;
        const a = slot(k);
        if (r.benefits_override === "hide") a.hide++;
        if (r.benefits_override === "show") a.show++;
        if ((r.store_view_access as number) > 0) a.access++;
        agg.set(k, a);
      }
      for (const p of pend ?? []) { const a = slot(p.dealer_code as string); a.pending++; agg.set(p.dealer_code as string, a); }
      return NextResponse.json({
        ok: true,
        stores: (dealers ?? []).map((d) => ({ code: d.code, name: d.name, model: d.model, hideStore: d.hide_staff_benefits === true, ...(agg.get(d.code as string) ?? { hide: 0, show: 0, access: 0, pending: 0 }) })),
      }, { headers: H });
    }
    const [{ data: d }, { data: reps }, { data: log }, { data: reqs }] = await Promise.all([
      sb.from("dealers").select("code, name, hide_staff_benefits, hide_benefits_note").eq("code", dealerCode).maybeSingle(),
      sb.from("sale_reps").select("rep_code, name, nickname, position, is_active, benefits_override, store_view_access, store_view_dealer, leader_dealer_access").eq("dealer_code", dealerCode).limit(500),
      sb.from("store_access_log").select("id, at, actor_email, kind, rep_code, old_value, new_value, note").eq("dealer_code", dealerCode).order("at", { ascending: false }).limit(30),
      sb.from("store_access_requests").select("id, rep_code, level, status, requested_at, expires_at, decided_at, approver_name, approver_position, decision_note").eq("dealer_code", dealerCode).order("requested_at", { ascending: false }).limit(60),
    ]);
    if (!d) return fail(404, "ไม่พบร้าน");
    const codes = (reps ?? []).map((r) => r.rep_code as string);
    const { data: profs } = codes.length
      ? await sb.from("profiles").select("rep_code, status").in("rep_code", codes)
      : { data: [] as { rep_code: string | null; status: string | null }[] };
    const hasAccount = new Set((profs ?? []).filter((p) => p.status === "approved").map((p) => p.rep_code as string));
    const pending = new Map<string, { id: number; level: number; expiresAt: string }>();
    for (const q of reqs ?? []) if (q.status === "pending" && !pending.has(q.rep_code as string)) pending.set(q.rep_code as string, { id: q.id as number, level: q.level as number, expiresAt: q.expires_at as string });
    return NextResponse.json({
      ok: true,
      store: { code: d.code, name: d.name, hide: d.hide_staff_benefits === true, note: d.hide_benefits_note ?? null },
      reps: (reps ?? []).map((r) => ({
        repCode: r.rep_code, name: r.name, nickname: r.nickname, position: r.position, isActive: r.is_active !== false,
        override: r.benefits_override ?? null,
        // ระดับที่ "ทำงานจริง" = ต้องผูกกับร้านปัจจุบัน (ย้ายร้านแล้วสิทธิ์ไม่ทำงาน)
        access: r.store_view_dealer === dealerCode ? ((r.store_view_access as number) ?? 0) : 0,
        leaderDealerAccess: r.leader_dealer_access !== false,
        pending: pending.get(r.rep_code as string) ?? null,
        hasAccount: hasAccount.has(r.rep_code as string),
      })),
      log: log ?? [],
      requests: reqs ?? [],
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
    if (body.action === "cancel_request") {
      const id = Number(body.id);
      if (!Number.isInteger(id)) return fail(400, "ข้อมูลไม่ครบ");
      const { data: q } = await sb.from("store_access_requests").update({ status: "cancelled", decided_at: new Date().toISOString() }).eq("id", id).eq("status", "pending").select("dealer_code, rep_code").maybeSingle();
      if (!q) return fail(404, "ไม่พบคำขอที่รออยู่");
      await sb.from("store_access_log").insert({ ...actor, kind: "access_request_cancel", dealer_code: q.dealer_code, rep_code: q.rep_code, old_value: "pending", new_value: "cancelled" });
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (body.action === "person") {
      const repCode = typeof body.repCode === "string" ? body.repCode.trim() : "";
      if (!repCode) return fail(400, "ข้อมูลไม่ครบ");
      const { data: rep } = await sb.from("sale_reps").select("name, position, dealer_code, is_active, benefits_override, store_view_access, store_view_dealer, leader_dealer_access").eq("rep_code", repCode).maybeSingle();
      if (!rep) return fail(404, "ไม่พบพนักงาน");
      const patch: Record<string, unknown> = {};
      const logs: { kind: string; old_value: string; new_value: string }[] = [];
      let pendingCreated = false;
      if ("benefitsOverride" in body) {
        const v = body.benefitsOverride;
        if (v !== null && v !== "hide" && v !== "show") return fail(400, "ค่าไม่ถูกต้อง");
        patch.benefits_override = v;
        logs.push({ kind: "person_hide", old_value: String(rep.benefits_override ?? "inherit"), new_value: String(v ?? "inherit") });
      }
      if ("leaderDealerAccess" in body) {
        // ผู้บริหาร/ผู้จัดการร้าน: เข้าหน้าร้านค้า (ทำงานในนามร้าน) อัตโนมัติ ; Admin ปิด/เปิดรายคนได้ มีผลทันที
        if (typeof body.leaderDealerAccess !== "boolean") return fail(400, "ค่าไม่ถูกต้อง");
        const pos = (rep as { position?: string | null }).position;
        if (pos !== "store_exec" && pos !== "store_mgr") return fail(400, "ตั้งได้เฉพาะผู้บริหารร้าน / ผู้จัดการร้าน");
        patch.leader_dealer_access = body.leaderDealerAccess;
        logs.push({ kind: "leader_access", old_value: String(rep.leader_dealer_access !== false), new_value: String(body.leaderDealerAccess) });
      }
      if ("storeViewAccess" in body) {
        const v = body.storeViewAccess;
        if (v !== 0 && v !== 1 && v !== 2) return fail(400, "ค่าไม่ถูกต้อง");
        const cur = rep.store_view_dealer === rep.dealer_code ? Number(rep.store_view_access ?? 0) : 0;
        if (v > cur) {
          // เพิ่มสิทธิ์ -> ต้องให้ร้านอนุมัติก่อน (สิทธิ์ยังไม่ทำงาน)
          if (!rep.dealer_code || rep.is_active === false) return fail(400, "พนักงานต้องยังทำงานอยู่และสังกัดร้าน");
          const { data: acc } = await sb.from("profiles").select("id").eq("role", "sales").eq("status", "approved").eq("rep_code", repCode).limit(1).maybeSingle();
          if (!acc) return fail(400, "พนักงานคนนี้ยังไม่มีบัญชี");
          const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
          await sb.from("store_access_requests").update({ status: "cancelled", decided_at: new Date().toISOString() }).eq("rep_code", repCode).eq("status", "pending");
          const { error: e1 } = await sb.from("store_access_requests").insert({ dealer_code: rep.dealer_code, rep_code: repCode, level: v, requested_by: actor.actor_id, requested_by_email: actor.actor_email, requested_note: note });
          if (e1) return fail(500, e1.message);
          logs.push({ kind: "access_request", old_value: String(cur), new_value: String(v) });
          pendingCreated = true;
          await notifyProfiles({ role: "dealer", dealerCode: rep.dealer_code as string }, {
            title: "ขออนุมัติสิทธิ์ดูข้อมูลร้าน",
            body: `${rep.name} ขอสิทธิ์ ${LEVEL_TH[v]} · กดเพื่ออนุมัติหรือไม่อนุมัติ (ภายใน 14 วัน)`,
            url: "/app/store-access",
            tag: `store-access-${repCode}`,
          });
        } else {
          // ลดหรือเท่าเดิม -> มีผลทันที (ไม่ต้องขออนุมัติ)
          patch.store_view_access = v;
          if (v === 0) patch.store_view_dealer = null;
          await sb.from("store_access_requests").update({ status: "cancelled", decided_at: new Date().toISOString() }).eq("rep_code", repCode).eq("status", "pending");
          if (v !== cur) {
            if (v === 0) await sb.from("store_access_requests").update({ status: "revoked", decided_at: new Date().toISOString() }).eq("rep_code", repCode).eq("status", "approved");
            logs.push({ kind: "person_access", old_value: String(cur), new_value: String(v) });
          }
        }
      }
      if (!logs.length && !pendingCreated && !Object.keys(patch).length) return fail(400, "ไม่มีสิ่งที่ต้องเปลี่ยน");
      if (Object.keys(patch).length) {
        const { error } = await sb.from("sale_reps").update(patch).eq("rep_code", repCode);
        if (error) return fail(500, error.message);
      }
      if (logs.length) await sb.from("store_access_log").insert(logs.map((l) => ({ ...actor, ...l, dealer_code: rep.dealer_code, rep_code: repCode })));
      return NextResponse.json({ ok: true, pending: pendingCreated }, { headers: H });
    }
    return fail(400, "ไม่รู้จักคำสั่ง");
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : "server error");
  }
}
