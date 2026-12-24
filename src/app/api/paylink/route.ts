import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import {
  addPaylinkEvent, instAmounts, nextRefId, notifyPaylink, paylinkAllowed, paylinkEnabled, paylinkRoleOf, validatePaylink,
  SALE_TYPE_LABEL, type PaylinkInput, type PaylinkRow, type SaleType,
} from "@/lib/server/paylink";
const H = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: H });
const COLS = "id, req_no, is_test, status, requester_id, rep_code, dealer_code, requester_name, admin_id, project_no, so_no, sale_type, cust_name, total, wht, pcts, cur_inst, due_date, created_at, updated_at, closed_at";

/** รายการตามบทบาท : SE = ของตัวเอง ; Sale Admin / admin = ทั้งหมด ; ร้านค้า / Area = ร้านในขอบเขต (อ่านอย่างเดียว) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const role = paylinkRoleOf(ctx);
  if (role === "none") return bad("forbidden", 403);
  if (!paylinkAllowed(ctx)) return NextResponse.json({ ok: true, role, me: ctx.userId, enabled: false, items: [] }, { headers: H });
  const sb = createServiceClient();
  let q = sb.from("paylink_requests").select(COLS).order("updated_at", { ascending: false }).limit(500);
  if (role !== "admin") q = q.eq("is_test", ctx.isTest);
  if (role === "sales") q = q.eq("requester_id", ctx.userId);
  else if (role === "viewer") {
    const scope = ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
    if (scope) { if (!scope.length) return NextResponse.json({ ok: true, role, me: ctx.userId, enabled: true, items: [] }, { headers: H }); q = q.in("dealer_code", scope); }
  }
  const { data, error } = await q;
  if (error) return bad(error.message, 500);
  const rows = (data ?? []) as unknown as (PaylinkRow & Record<string, unknown>)[];
  const ids = [...new Set(rows.map((r) => r.admin_id).filter(Boolean))] as string[];
  const { data: ppl } = ids.length ? await sb.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nameOf = new Map((ppl ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? "-"]));
  const dls = [...new Set(rows.map((r) => r.dealer_code).filter(Boolean))] as string[];
  const { data: dd } = dls.length ? await sb.from("dealers").select("code, name").in("code", dls) : { data: [] };
  const dealerName = new Map((dd ?? []).map((d) => [d.code as string, d.name as string]));
  // ลิงก์ล่าสุดของแต่ละคำขอ (วันหมดอายุ / ขอใหม่หรือไม่)
  const reqIds = rows.map((r) => r.id);
  const last = new Map<number, { kind: string; round_no: number; expires_at: string | null; reason: string | null }>();
  for (let i = 0; i < reqIds.length; i += 200) {
    const { data: ls } = await sb.from("paylink_links").select("request_id, kind, round_no, expires_at, reason").in("request_id", reqIds.slice(i, i + 200));
    for (const l of ls ?? []) { const cur = last.get(l.request_id as number); if (!cur || (l.round_no as number) > cur.round_no) last.set(l.request_id as number, l as never); }
  }
  return NextResponse.json({
    ok: true, role, me: ctx.userId, enabled: paylinkEnabled() || ctx.isTest || role === "admin",
    items: rows.map((r) => {
      const l = last.get(r.id);
      const amts = instAmounts(Number(r.total), r.wht, r.pcts);
      return {
        id: r.id, reqNo: r.req_no, isTest: !!r.is_test, status: r.status, soNo: r.so_no, projectNo: r.project_no,
        saleType: SALE_TYPE_LABEL[r.sale_type as SaleType], custName: r.cust_name, amount: amts[r.cur_inst] ?? 0, total: Number(r.total),
        inst: r.cur_inst, insts: r.pcts.length, dueDate: r.due_date,
        requesterId: r.requester_id, requesterName: r.requester_name ?? "-", dealerName: r.dealer_code ? dealerName.get(r.dealer_code) ?? r.dealer_code : null,
        adminId: r.admin_id, adminName: r.admin_id ? nameOf.get(r.admin_id) ?? "-" : null,
        lastKind: l?.kind ?? null, lastRound: l?.round_no ?? null, lastReason: l?.reason ?? null, expiresAt: l?.expires_at ?? null,
        createdAt: r.created_at, updatedAt: r.updated_at,
      };
    }),
  }, { headers: H });
}

/** สร้างคำขอ (SE ในร้านตัวแทนเท่านั้น) */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (paylinkRoleOf(ctx) !== "sales" || !ctx.repCode || !ctx.dealerCode) return bad("เฉพาะพนักงานขายในร้านตัวแทนขอลิงก์ได้", 403);
  if (!paylinkAllowed(ctx)) return bad("ระบบขอลิงก์ชำระเงินยังไม่เปิดใช้งาน", 403);
  const b = (await req.json().catch(() => null)) as PaylinkInput | null;
  if (!b) return bad("ข้อมูลไม่ถูกต้อง");
  const v = validatePaylink(b);
  if (!v.ok) return bad(v.error);
  const sb = createServiceClient();
  // SO ที่ยังมีคำขอเปิดอยู่ = ห้ามขอซ้ำ (กันออกลิงก์ซ้อน)
  const { data: open } = await sb.from("paylink_requests").select("req_no").eq("so_no", v.row.so_no as string).eq("is_test", ctx.isTest).not("status", "in", "(closed,cancelled)").limit(1);
  if (open?.length) return bad(`SO นี้มีคำขอที่ยังไม่จบอยู่แล้ว (${open[0].req_no}) · เปิดคำขอเดิมเพื่อขอลิงก์ใหม่`, 409);
  const { data: rep } = await sb.from("sale_reps").select("name, nickname, phone, email").eq("rep_code", ctx.repCode).maybeSingle();
  const { data: no, error: noErr } = await sb.rpc("paylink_next_no");
  if (noErr || !no) return bad(noErr?.message ?? "ออกเลขที่คำขอไม่สำเร็จ", 500);
  const name = rep?.name ? (rep.nickname ? `${rep.name} (${rep.nickname})` : (rep.name as string)) : ctx.email ?? "-";
  const { data: created, error } = await sb.from("paylink_requests").insert({
    ...v.row, req_no: no as string, is_test: ctx.isTest, status: "waiting", requester_id: ctx.userId,
    rep_code: ctx.repCode, dealer_code: ctx.dealerCode, requester_name: name,
    requester_phone: ((rep?.phone as string | null) ?? "").replace(/\D/g, "") || null, requester_email: (rep?.email as string | null) ?? ctx.email,
  }).select(COLS).single();
  if (error || !created) return bad(error?.message ?? "บันทึกไม่สำเร็จ", 500);
  const r = created as unknown as PaylinkRow & { requester_name: string };
  const amts = instAmounts(Number(r.total), r.wht, r.pcts);
  const ref = await nextRefId(sb, r.so_no);
  const { error: lErr } = await sb.from("paylink_links").insert({ request_id: r.id, round_no: 1, inst: 0, kind: "first", ref_id: ref, amount: amts[0] });
  if (lErr) { await sb.from("paylink_requests").delete().eq("id", r.id); return bad(lErr.message, 500); }
  await addPaylinkEvent(sb, r.id, ctx, name, "created", `ส่งคำขอลิงก์ชำระเงิน ${SALE_TYPE_LABEL[v.row.sale_type as SaleType]}${r.pcts.length > 1 ? ` · ${r.pcts.length} งวด (${r.pcts.join("/")}%)` : ""} · ยอดรวม ฿${Number(r.total).toLocaleString("th-TH", { minimumFractionDigits: 2 })}`);
  await notifyPaylink(sb, r, "new");
  return NextResponse.json({ ok: true, id: r.id, reqNo: no }, { headers: H });
}
