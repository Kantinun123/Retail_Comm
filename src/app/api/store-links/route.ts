import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { checkLink, platformOf, PLATFORMS } from "@/lib/commission/store-link-platforms";
import { REVIEW_ROLES, actorName, linkCaps, notifyReviewers, notifyStore } from "@/lib/server/store-links";

/**
 * ช่องทางออนไลน์ของร้าน
 * GET  ?code=XXXX            -> { links[], requests[] (เฉพาะคนที่แก้/ขอ/ตรวจได้), caps }
 * GET  ?mode=summary         -> { links: {code: platform[]}, pending: {code: n} }  (Admin / Area / Coach สำหรับหน้ารายการร้าน)
 * POST Admin   : { action: "add" | "update" | "delete" | "reorder", code, ... }  มีผลทันที
 * POST ร้าน    : { action: "request", code, kind, targetId?, platform, label, url } | { action: "cancel" | "dismiss", id }
 * POST ผู้ตรวจ : { action: "approve", id } | { action: "reject", id, reason }
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });
const KIND_TH = { add: "เพิ่ม", edit: "แก้", delete: "ลบ" } as const;
type Kind = keyof typeof KIND_TH;
const MAX_LINKS = 40;

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  const sb = createServiceClient();
  const sp = req.nextUrl.searchParams;

  if (sp.get("mode") === "summary") {
    if (ctx.role !== "admin" && !REVIEW_ROLES.has(ctx.role)) return fail(403, "forbidden");
    const scope = ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
    let q = sb.from("dealer_links").select("dealer_code, platform").limit(5000);
    let r = sb.from("dealer_link_requests").select("dealer_code, is_test").eq("status", "pending").limit(2000);
    if (scope) { q = q.in("dealer_code", scope); r = r.in("dealer_code", scope); }
    const [{ data: ls }, { data: rs }] = await Promise.all([q, r]);
    const links: Record<string, string[]> = {};
    for (const l of ls ?? []) { const a = (links[l.dealer_code as string] ??= []); if (!a.includes(l.platform as string)) a.push(l.platform as string); }
    const pending: Record<string, number> = {};
    for (const x of rs ?? []) if (ctx.role === "admin" || !!x.is_test === ctx.isTest) pending[x.dealer_code as string] = (pending[x.dealer_code as string] ?? 0) + 1;
    return NextResponse.json({ ok: true, links, pending }, { headers: H });
  }

  const code = (sp.get("code") ?? "").trim();
  if (!code) return fail(400, "missing code");
  const caps = linkCaps(ctx, code);
  if (!caps.view) return fail(403, "forbidden");
  const { data: links, error } = await sb.from("dealer_links").select("id, platform, label, url, sort, created_by_name, approved_by_name, updated_at").eq("dealer_code", code).order("sort").order("id");
  if (error) return fail(500, error.message);
  let requests: unknown[] = [];
  if (caps.edit || caps.request || caps.review) {
    const { data: rq } = await sb.from("dealer_link_requests").select("id, kind, target_id, platform, label, url, status, reason, requested_by_name, reviewed_by_name, reviewed_at, created_at, dismissed, is_test")
      .eq("dealer_code", code).or("status.eq.pending,and(status.eq.rejected,dismissed.eq.false)").order("created_at");
    requests = (rq ?? []).filter((x) => ctx.role === "admin" || !!x.is_test === ctx.isTest).map((x) => ({
      id: x.id, kind: x.kind, targetId: x.target_id, platform: x.platform, label: x.label, url: x.url, status: x.status, reason: x.reason,
      by: x.requested_by_name, reviewer: x.reviewed_by_name, at: x.created_at, reviewedAt: x.reviewed_at,
    }));
  }
  // ข้อมูลร้านสำหรับข้อความแชร์ (ชื่อ / ที่อยู่ / แผนที่) — ข้อมูลเดียวกับการ์ดที่ตั้งร้าน
  const { data: d } = await sb.from("dealers").select("name, address, lat, lng").eq("code", code).maybeSingle();
  const store = d ? { name: d.name as string, address: (d.address as string | null) ?? null, map: d.lat != null && d.lng != null ? `https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lng}` : null } : null;
  return NextResponse.json({
    ok: true, caps, store,
    links: (links ?? []).map((l) => ({ id: l.id, platform: l.platform, label: l.label, url: l.url, by: l.created_by_name, approvedBy: l.approved_by_name, updatedAt: l.updated_at })),
    requests,
  }, { headers: H });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* ว่าง */ }
  const sb = createServiceClient();
  const action = String(b.action ?? "");
  const now = new Date().toISOString();

  /** ตรวจข้อมูลลิงก์ : platform ต้องอยู่ในรายการ ; "อื่นๆ" ต้องมีชื่อ */
  const parse = () => {
    const platform = String(b.platform ?? "");
    if (!PLATFORMS.some((p) => p.k === platform)) return { error: "แพลตฟอร์มไม่ถูกต้อง" } as const;
    const label = String(b.label ?? "").trim().slice(0, 40) || null;
    if (platform === "other" && !label) return { error: "ช่องทาง “อื่นๆ” ต้องตั้งชื่อที่แสดง" } as const;
    const r = checkLink(platform, String(b.url ?? ""));
    if ("error" in r) return { error: r.error } as const;
    return { platform, label, url: r.url } as const;
  };

  // ---------- คำขอเดิม (ยกเลิก / รับทราบ / อนุมัติ / ไม่อนุมัติ) ----------
  if (["cancel", "dismiss", "approve", "reject"].includes(action)) {
    const id = Number(b.id);
    const { data: rq } = await sb.from("dealer_link_requests").select("*").eq("id", id).maybeSingle();
    if (!rq) return fail(404, "ไม่พบคำขอ");
    const code = rq.dealer_code as string;
    const caps = linkCaps(ctx, code);
    const isTest = !!rq.is_test;
    if (action === "cancel" || action === "dismiss") {
      if (!caps.request || (action === "cancel" && rq.requested_by !== ctx.userId)) return fail(403, "forbidden");
      if (action === "cancel") {
        const { data } = await sb.from("dealer_link_requests").update({ status: "cancelled" }).eq("id", id).eq("status", "pending").select("id");
        if (!data?.length) return fail(409, "คำขอนี้ถูกตรวจไปแล้ว");
      } else await sb.from("dealer_link_requests").update({ dismissed: true }).eq("id", id).eq("status", "rejected");
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (!caps.review) return fail(403, "forbidden");
    const name = await actorName(sb, ctx);
    const kind = rq.kind as Kind;
    const what = `${KIND_TH[kind]} ${rq.platform === "other" ? rq.label : platformOf(rq.platform as string).t}`;
    if (action === "reject") {
      const reason = String(b.reason ?? "").trim().slice(0, 300);
      if (!reason) return fail(400, "กรุณาใส่เหตุผลที่ไม่อนุมัติ");
      const { data } = await sb.from("dealer_link_requests").update({ status: "rejected", reason, reviewed_by: ctx.userId, reviewed_by_name: name, reviewed_at: now }).eq("id", id).eq("status", "pending").select("id");
      if (!data?.length) return fail(409, "คำขอนี้ถูกตรวจไปแล้ว");
      await notifyStore(sb, code, `ไม่อนุมัติคำขอ${what}`, `${name}: ${reason}`, isTest);
      return NextResponse.json({ ok: true }, { headers: H });
    }
    // approve : จองคำขอก่อน (กันกดซ้ำ / 2 คนกดพร้อมกัน) แล้วค่อยแก้ลิงก์ ; แก้ไม่สำเร็จ = คืนสถานะรอตรวจ
    const { data: claimed } = await sb.from("dealer_link_requests").update({ status: "approved", reviewed_by: ctx.userId, reviewed_by_name: name, reviewed_at: now }).eq("id", id).eq("status", "pending").select("id");
    if (!claimed?.length) return fail(409, "คำขอนี้ถูกตรวจไปแล้ว");
    let err: string | null = null;
    if (kind === "add") {
      const { count } = await sb.from("dealer_links").select("id", { count: "exact", head: true }).eq("dealer_code", code);
      const { error } = await sb.from("dealer_links").insert({ dealer_code: code, platform: rq.platform, label: rq.label, url: rq.url, sort: (count ?? 0) + 1, created_by: rq.requested_by, created_by_name: rq.requested_by_name, approved_by_name: name });
      if (error) err = error.code === "23505" ? "ร้านนี้มีลิงก์นี้อยู่แล้ว" : error.message;
    } else if (!rq.target_id) err = "ลิงก์เดิมถูกลบไปแล้ว";
    else if (kind === "edit") {
      const { data, error } = await sb.from("dealer_links").update({ platform: rq.platform, label: rq.label, url: rq.url, approved_by_name: name, updated_at: now }).eq("id", rq.target_id).eq("dealer_code", code).select("id");
      if (error) err = error.code === "23505" ? "ร้านนี้มีลิงก์นี้อยู่แล้ว" : error.message;
      else if (!data?.length) err = "ลิงก์เดิมถูกลบไปแล้ว";
    } else {
      await sb.from("dealer_links").delete().eq("id", rq.target_id).eq("dealer_code", code);
    }
    if (err) {
      await sb.from("dealer_link_requests").update({ status: "pending", reviewed_by: null, reviewed_by_name: null, reviewed_at: null }).eq("id", id);
      return fail(409, err);
    }
    await notifyStore(sb, code, `อนุมัติคำขอ${what}แล้ว`, `${name} ตรวจแล้ว · แสดงในหน้าร้าน`, isTest);
    return NextResponse.json({ ok: true }, { headers: H });
  }

  const code = String(b.code ?? "").trim();
  if (!code) return fail(400, "missing code");
  const caps = linkCaps(ctx, code);

  // ---------- ร้านส่งคำขอ ----------
  if (action === "request") {
    if (!caps.request) return fail(403, "forbidden");
    const kind = String(b.kind ?? "") as Kind;
    if (!(kind in KIND_TH)) return fail(400, "ประเภทคำขอไม่ถูกต้อง");
    const targetId = b.targetId ? Number(b.targetId) : null;
    let target: { platform: string; label: string | null; url: string } | null = null;
    if (kind !== "add") {
      const { data } = await sb.from("dealer_links").select("platform, label, url").eq("id", targetId ?? 0).eq("dealer_code", code).maybeSingle();
      if (!data) return fail(404, "ไม่พบลิงก์เดิม");
      target = { platform: data.platform as string, label: (data.label as string | null) ?? null, url: data.url as string };
    }
    const v = kind === "delete" ? { platform: target!.platform, label: target!.label, url: target!.url } : parse();
    if ("error" in v) return fail(400, v.error as string);
    if (kind !== "delete") {
      const { data: dup } = await sb.from("dealer_links").select("id").eq("dealer_code", code).eq("url", v.url).neq("id", targetId ?? 0).limit(1);
      const { data: dupReq } = await sb.from("dealer_link_requests").select("id").eq("dealer_code", code).eq("status", "pending").eq("url", v.url).limit(1);
      if (dup?.length || dupReq?.length) return fail(409, "มีลิงก์นี้อยู่แล้ว หรือส่งคำขอไว้แล้ว");
    }
    const { count: pend } = await sb.from("dealer_link_requests").select("id", { count: "exact", head: true }).eq("dealer_code", code).eq("status", "pending");
    if ((pend ?? 0) >= 20) return fail(429, "มีคำขอรอตรวจเกิน 20 รายการ รอให้ตรวจก่อน");
    const name = await actorName(sb, ctx);
    const { error } = await sb.from("dealer_link_requests").insert({ dealer_code: code, kind, target_id: targetId, platform: v.platform, label: v.label, url: v.url, requested_by: ctx.userId, requested_by_name: name, is_test: ctx.isTest });
    if (error) return fail(error.code === "23505" ? 409 : 500, error.code === "23505" ? "ลิงก์นี้มีคำขอรอตรวจอยู่แล้ว" : error.message);
    const { data: d } = await sb.from("dealers").select("name").eq("code", code).maybeSingle();
    await notifyReviewers(sb, code, `ร้านขอ${KIND_TH[kind]}ช่องทางออนไลน์: ${(d?.name as string | undefined) ?? code}`, `${v.platform === "other" ? v.label : platformOf(v.platform).t} · กดเพื่อตรวจในหน้าร้าน`, ctx.isTest);
    return NextResponse.json({ ok: true }, { headers: H });
  }

  // ---------- Admin แก้ตรง ----------
  if (!caps.edit) return fail(403, "forbidden");
  const name = await actorName(sb, ctx);
  if (action === "add") {
    const v = parse();
    if ("error" in v) return fail(400, v.error as string);
    const { count } = await sb.from("dealer_links").select("id", { count: "exact", head: true }).eq("dealer_code", code);
    if ((count ?? 0) >= MAX_LINKS) return fail(400, `ร้านหนึ่งมีได้ไม่เกิน ${MAX_LINKS} ลิงก์`);
    const { error } = await sb.from("dealer_links").insert({ dealer_code: code, platform: v.platform, label: v.label, url: v.url, sort: (count ?? 0) + 1, created_by: ctx.userId, created_by_name: name });
    if (error) return fail(error.code === "23505" ? 409 : 500, error.code === "23505" ? "ร้านนี้มีลิงก์นี้อยู่แล้ว" : error.message);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  if (action === "update") {
    const v = parse();
    if ("error" in v) return fail(400, v.error as string);
    const { data, error } = await sb.from("dealer_links").update({ platform: v.platform, label: v.label, url: v.url, created_by_name: name, approved_by_name: null, updated_at: now }).eq("id", Number(b.id)).eq("dealer_code", code).select("id");
    if (error) return fail(error.code === "23505" ? 409 : 500, error.code === "23505" ? "ร้านนี้มีลิงก์นี้อยู่แล้ว" : error.message);
    if (!data?.length) return fail(404, "ไม่พบลิงก์");
    return NextResponse.json({ ok: true }, { headers: H });
  }
  if (action === "delete") {
    await sb.from("dealer_links").delete().eq("id", Number(b.id)).eq("dealer_code", code);
    return NextResponse.json({ ok: true }, { headers: H });
  }
  if (action === "reorder") {
    const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isFinite) : [];
    await Promise.all(ids.map((id, i) => sb.from("dealer_links").update({ sort: i + 1 }).eq("id", id).eq("dealer_code", code)));
    return NextResponse.json({ ok: true }, { headers: H });
  }
  return fail(400, "invalid action");
}
