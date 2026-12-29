import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import {
  EXCHANGE_WHY, KINDS_LIVE, rqPrice, rqStockEnough, addRqEvent, canViewRq, cleanLines, cleanPersonLines, notifyRq, rqActorName, rqAllowed, rqCaps, rqPeople, rqRoleOf, rqSkusWithStock, txt,
  type RqKind, type RqRow,
} from "@/lib/server/rq";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/** GET ?mode=skus = รายการสินค้า+คงเหลือ ; ไม่ระบุ = รายการใบเบิกตามบทบาท */
export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const sb = createServiceClient();
  const role = rqRoleOf(ctx);
  if (role === "none") return NextResponse.json({ ok: true, role, enabled: false, show: false, items: [], skus: [] });
  const enabled = rqAllowed(ctx, role);
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode");
  if (!enabled) return NextResponse.json({ ok: true, role, enabled, show: mode === "card" ? false : true, items: [], skus: [] });
  if (mode === "people") {
    const dealer = txt(url.searchParams.get("dealer"), 20);
    if (!dealer || role === "area") return bad("forbidden", 403);
    if (role === "coach" && !(ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(dealer))) return bad("forbidden", 403);
    return NextResponse.json({ ok: true, role, enabled, people: await rqPeople(sb, dealer, ctx.isTest) });
  }
  if (mode === "skus") return NextResponse.json({ ok: true, role, enabled, skus: await rqSkusWithStock(sb, ctx.isTest) });
  let q = sb.from("rq_requests").select("*").order("created_at", { ascending: false }).limit(300);
  if (role !== "admin") q = q.eq("is_test", ctx.isTest);
  const { data, error } = await q;
  if (error) return bad(error.message, 500);
  const rows = ((data ?? []) as unknown as RqRow[]).filter((r) => canViewRq(ctx, role, r));
  const ids = rows.map((r) => r.id);
  const { data: lines } = ids.length ? await sb.from("rq_lines").select("id, request_id, sku_id, qty, sent, who_name").in("request_id", ids) : { data: [] };
  const byReq = new Map<number, { id: number; sku: string; qty: number; sent: number; who: string | null }[]>();
  for (const l of lines ?? []) {
    const k = l.request_id as number;
    byReq.set(k, [...(byReq.get(k) ?? []), { id: l.id as number, sku: l.sku_id as string, qty: l.qty as number, sent: l.sent as number, who: (l.who_name as string | null) ?? null }]);
  }
  return NextResponse.json({
    ok: true, role, enabled, show: true, me: ctx.userId,
    items: rows.map((r) => {
      const ls = byReq.get(r.id) ?? [];
      const sentTotal = ls.reduce((a, l) => a + l.sent, 0);
      return { ...r, lines: ls, qtyTotal: ls.reduce((a, l) => a + l.qty, 0), sentTotal, caps: rqCaps(ctx, role, r, sentTotal) };
    }),
  });
}

interface CreateBody { buyerRep?: string; buyerName?: string; kind?: string; dealerCode?: string; shipMethod?: string; purpose?: string; centralName?: string; centralUnit?: string; lines?: unknown }

/** สร้างใบเบิก : โค้ช/Admin = ป้าย-อุปกรณ์ให้ร้าน (รอ Area) · Admin = ส่วนกลาง (ไม่ต้องอนุมัติ) */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  const sb = createServiceClient();
  const role = rqRoleOf(ctx);
  if (role === "none" || !rqAllowed(ctx, role)) return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as CreateBody | null;
  if (!b) return bad("ข้อมูลไม่ถูกต้อง");
  const kind = b.kind as RqKind;
  if (!KINDS_LIVE.includes(kind)) return bad("ประเภทใบเบิกนี้ยังไม่เปิดใช้งาน");
  if (kind === "central" && role !== "admin") return bad("เฉพาะ Admin คีย์เบิกส่วนกลางได้", 403);
  if (kind !== "central" && role === "area") return bad("Area ไม่ได้เป็นผู้เบิก", 403);
  const personKind = kind === "shirt" || kind === "support";
  const buy = kind === "buy";
  if (buy && role !== "coach" && role !== "admin") return bad("เฉพาะโค้ชและ Admin ออกใบเสนอราคาได้", 403);
  const purpose = txt(b.purpose, 200);
  if (!purpose) return bad("กรุณาเลือกเหตุผลการเบิก");
  const ship = b.shipMethod === "ส่งพัสดุ" ? "ส่งพัสดุ" : "รับเอง";
  const { data: skus } = await sb.from("rq_skus").select("id, grp, active");
  const skuMap = new Map((skus ?? []).map((s) => [s.id as string, s]));
  const isShirtGrp = (g: unknown) => g === "เสื้อชาย" || g === "เสื้อหญิง";
  const skuOk = (sku: string) => { const s = skuMap.get(sku); return !!s && !!s.active && (kind === "central" || (personKind || buy ? isShirtGrp(s.grp) : s.grp === "ป้ายและอุปกรณ์")); };
  type CL = { sku: string; qty: number; repCode?: string; who?: string };
  const cl: { ok: true; lines: CL[] } | { ok: false; error: string } = personKind ? { ok: true, lines: [] } : cleanLines(b.lines, skuOk);
  if (!cl.ok) return bad(cl.error);
  let dealerCode: string | null = null, storeLabel: string | null = null, centralName: string | null = null, centralUnit: string | null = null;
  let buyerName: string | null = null, buyerRep: string | null = null;
  if (kind === "equip" || personKind || buy) {
    dealerCode = txt(b.dealerCode, 20);
    if (!dealerCode) return bad("กรุณาเลือกร้านปลายทาง");
    if (role === "coach" && !(ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(dealerCode))) return bad("ร้านนี้ไม่ได้อยู่ในร้านที่คุณดูแล", 403);
    const { data: d } = await sb.from("dealers").select("code, name").eq("code", dealerCode).maybeSingle();
    if (!d) return bad("ไม่พบร้านนี้");
    storeLabel = `${d.code} ${d.name}`;
    if (personKind) {
      const pl = cleanPersonLines(kind as "shirt" | "support", kind === "shirt" && purpose === EXCHANGE_WHY, b.lines, await rqPeople(sb, dealerCode, ctx.isTest), skuOk);
      if (!pl.ok) return bad(pl.error);
      cl.lines = pl.lines;
    }
    if (buy) {
      buyerRep = txt(b.buyerRep, 30) || null;
      if (buyerRep) {
        const p = (await rqPeople(sb, dealerCode, ctx.isTest)).find((x) => x.repCode === buyerRep);
        if (!p) return bad("ผู้รับเสื้อไม่ได้อยู่ในร้านนี้");
        buyerName = p.nickname ? `${p.name} (${p.nickname})` : p.name;
      } else {
        buyerName = txt(b.buyerName, 120);
        if (!buyerName) return bad("กรุณาระบุผู้รับเสื้อ");
      }
      cl.lines = cl.lines.map((l) => ({ ...l, repCode: buyerRep ?? undefined, who: buyerName ?? undefined }));
    }
  } else {
    centralName = txt(b.centralName, 120);
    centralUnit = txt(b.centralUnit, 120);
    if (!centralName || !centralUnit) return bad("กรุณาระบุชื่อผู้เบิกและหน่วยงาน");
    storeLabel = `ส่วนกลาง · ${centralUnit}`;
  }
  const name = await rqActorName(sb, ctx);
  const { data: no, error: noErr } = await sb.rpc("rq_next_no");
  if (noErr || !no) return bad(noErr?.message ?? "ออกเลขที่ใบเบิกไม่สำเร็จ", 500);
  const enough = buy ? await rqStockEnough(sb, cl.lines, ctx.isTest) : true;
  const status = kind === "central" ? "pending_admin" : buy ? (enough ? "buy_draft" : "buy_stock") : "pending_area";
  const price = buy ? await rqPrice(sb) : null;
  const { data: created, error: cErr } = await sb.from("rq_requests").insert({
    req_no: no as string, kind, status, is_test: ctx.isTest, requester_id: ctx.userId, requester_name: kind === "central" ? centralName : name,
    dealer_code: dealerCode, store_label: storeLabel, purpose, ship_method: ship, central_name: centralName, central_unit: centralUnit, buyer_name: buyerName, buyer_rep: buyerRep, price,
  }).select("*").single();
  if (cErr || !created) return bad(cErr?.message ?? "บันทึกไม่สำเร็จ", 500);
  const id = created.id as number;
  const { error: lErr } = await sb.from("rq_lines").insert(cl.lines.map((l) => ({ request_id: id, sku_id: l.sku, qty: l.qty, rep_code: l.repCode ?? null, who_name: l.who ?? null })));
  if (lErr) { await sb.from("rq_requests").delete().eq("id", id); return bad(lErr.message, 500); }
  if (buy) {
    await addRqEvent(sb, id, ctx, name, "created", enough ? `ออกใบเสนอราคาเสื้อ ${cl.lines.reduce((a, l) => a + l.qty, 0)} ตัว × ${price} บาท · สต็อกพอ พร้อมส่งให้ร้าน` : "ออกใบเสนอราคา · สต็อกไม่พอ รอ Admin ยืนยันสต็อกจริง", enough ? "ok" : "warn");
    if (!enough) await notifyRq(sb, created as unknown as RqRow, "buy_stock");
  } else if (kind === "central") {
    await addRqEvent(sb, id, ctx, name, "created", `Admin คีย์เบิกส่วนกลางให้ ${centralName} (${centralUnit}) · ไม่ต้องอนุมัติ เข้าคิวจัดส่งทันที`, "ok");
    await notifyRq(sb, created as unknown as RqRow, "new_central");
  } else {
    await addRqEvent(sb, id, ctx, name, "created", "ส่งใบเบิก", "ok");
    await notifyRq(sb, created as unknown as RqRow, "new");
  }
  return NextResponse.json({ ok: true, id, reqNo: no });
}
