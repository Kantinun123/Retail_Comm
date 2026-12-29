import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { HOLD_DAYS, RQ_BUCKET, addRqEvent, bankReady, canViewRq, notifyRq, rqActorName, rqAllowed, rqBank, rqCaps, rqRoleOf, rqStockEnough, txt, type RqRow } from "@/lib/server/rq";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

async function load(id: number) {
  const ctx = await getAuthContext();
  if (!ctx) return { err: bad("unauthenticated", 401) } as const;
  const sb = createServiceClient();
  const role = rqRoleOf(ctx);
  const { data } = await sb.from("rq_requests").select("*").eq("id", id).maybeSingle();
  if (!data || role === "none" || !rqAllowed(ctx, role) || !canViewRq(ctx, role, data as unknown as RqRow)) return { err: bad("not found", 404) } as const;
  return { ctx, sb, role, row: data as unknown as RqRow } as const;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isFinite(id)) return bad("bad id");
  const l = await load(id);
  if ("err" in l) return l.err;
  const { ctx, sb, role, row } = l;
  const [{ data: lines }, { data: events }, { data: files }, { data: skus }] = await Promise.all([
    sb.from("rq_lines").select("id, sku_id, qty, sent, who_name").eq("request_id", id).order("id"),
    sb.from("rq_events").select("id, at, actor_name, kind, text, tone, tracking").eq("request_id", id).order("at"),
    sb.from("rq_files").select("id, event_id, kind, name, size, created_at").eq("request_id", id).order("id"),
    sb.from("rq_skus").select("id, name, unit"),
  ]);
  const nameOf = new Map((skus ?? []).map((s) => [s.id as string, s]));
  const ls = (lines ?? []).map((x) => ({ id: x.id as number, sku: x.sku_id as string, name: (nameOf.get(x.sku_id as string)?.name as string) ?? (x.sku_id as string), unit: (nameOf.get(x.sku_id as string)?.unit as string) ?? "", qty: x.qty as number, sent: x.sent as number, who: (x.who_name as string | null) ?? null }));
  const sentTotal = ls.reduce((a, x) => a + x.sent, 0);
  return NextResponse.json({ ok: true, role, me: ctx.userId, item: row, lines: ls, events: events ?? [], files: files ?? [], caps: rqCaps(ctx, role, row, sentTotal) });
}

interface Body { tax?: { name?: string; id?: string; branch?: string; addr?: string; phone?: string }; action?: string; note?: string; qtys?: Record<string, number>; tracking?: string; files?: { path?: string; name?: string; size?: number; mime?: string }[] }

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isFinite(id)) return bad("bad id");
  const l = await load(id);
  if ("err" in l) return l.err;
  const { ctx, sb, role, row } = l;
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.action) return bad("ข้อมูลไม่ถูกต้อง");
  const { data: lineRows } = await sb.from("rq_lines").select("id, sku_id, qty, sent").eq("request_id", id).order("id");
  const lines = (lineRows ?? []).map((x) => ({ id: x.id as number, sku: x.sku_id as string, qty: x.qty as number, sent: x.sent as number }));
  const sentTotal = lines.reduce((a, x) => a + x.sent, 0);
  const caps = rqCaps(ctx, role, row, sentTotal);
  const name = await rqActorName(sb, ctx);
  const status = row.status;
  const move = async (patch: Record<string, unknown>) => {
    const { data, error } = await sb.from("rq_requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("status", status).select("id");
    if (error) return { ok: false as const, res: bad(error.message, 500) };
    if (!data?.length) return { ok: false as const, res: bad("สถานะใบเบิกเปลี่ยนไปแล้ว กรุณารีเฟรช", 409) };
    return { ok: true as const };
  };
  const done = () => NextResponse.json({ ok: true });

  switch (b.action) {
    case "approve": {
      if (!caps.approve) return bad("forbidden", 403);
      const m = await move({ status: "pending_admin" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "approved", `${role === "admin" ? "Admin" : "Area"} อนุมัติเบิก · ส่งต่อ Admin (กันสต็อกไว้ให้แล้ว)`, "ok");
      await notifyRq(sb, row, "approved");
      return done();
    }
    case "reject": {
      if (!caps.approve) return bad("forbidden", 403);
      const note = txt(b.note, 500);
      if (!note) return bad("กรุณาระบุเหตุผลที่ไม่อนุมัติ");
      const m = await move({ status: "rejected", reject_note: note }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "rejected", `ไม่อนุมัติ · ${note}`, "bad");
      await notifyRq(sb, row, "rejected", note);
      return done();
    }
    case "cancel": {
      if (!caps.cancel) return bad("forbidden", 403);
      const m = await move({ status: "cancelled" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "cancelled", row.kind === "buy" ? "ยกเลิกใบเสนอราคา · คืนสต็อกที่กันไว้" : "ผู้เบิกยกเลิกใบเบิก", "warn");
      await notifyRq(sb, row, row.kind === "buy" ? (status === "buy_sent" ? "buy_cancelled" : "cancelled") : "cancelled");
      return done();
    }
    case "none": {
      if (!caps.none) return bad("forbidden", 403);
      const m = await move({ status: "unavailable" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "unavailable", "สินค้าไม่พอ/ไม่มีสินค้า · จบงาน", "bad");
      await notifyRq(sb, row, "unavailable");
      return done();
    }
    case "ship": {
      if (!caps.ship) return bad("forbidden", 403);
      const q = b.qtys ?? {};
      const send: { line: (typeof lines)[number]; n: number }[] = [];
      for (const ln of lines) {
        const n = Math.floor(Number(q[String(ln.id)] ?? 0));
        if (!(n > 0)) continue;
        if (n > ln.qty - ln.sent) return bad("จำนวนที่ส่งเกินจำนวนที่ค้างส่ง");
        send.push({ line: ln, n });
      }
      if (!send.length) return bad("กรุณาระบุจำนวนที่ส่งอย่างน้อย 1 รายการ");
      const tracking = txt(b.tracking, 60);
      if (row.ship_method === "ส่งพัสดุ" && !tracking) return bad("กรุณากรอกเลขพัสดุ");
      const photos = (b.files ?? []).filter((f) => typeof f.path === "string" && f.path.startsWith(`tmp/${ctx.userId}/`) && !f.path.includes("..")).slice(0, 3);
      // ตัดสต็อก (รวมตามสินค้า) ; ถ้าไม่พอ ย้อนกลับของที่ตัดไปแล้ว
      const bySku = new Map<string, number>();
      for (const s of send) bySku.set(s.line.sku, (bySku.get(s.line.sku) ?? 0) + s.n);
      const applied: [string, number][] = [];
      for (const [sku, n] of bySku) {
        const { error } = await sb.rpc("rq_apply_move", { p_sku: sku, p_delta: -n, p_type: "จ่ายออก", p_ref: row.req_no, p_by: name, p_test: row.is_test });
        if (error) {
          for (const [k, v] of applied) await sb.rpc("rq_apply_move", { p_sku: k, p_delta: v, p_type: "ปรับยอด", p_ref: `ย้อนกลับ ${row.req_no}`, p_by: name, p_test: row.is_test });
          return bad(error.message.includes("stock_insufficient") ? `สต็อกไม่พอ: ${sku} (ตรวจจำนวนคงเหลือแล้วลดจำนวนที่ส่ง)` : error.message, 409);
        }
        applied.push([sku, n]);
      }
      const m = await move({ status: "shipped", ...(tracking ? { tracking } : {}) });
      if (!m.ok) {
        for (const [k, v] of applied) await sb.rpc("rq_apply_move", { p_sku: k, p_delta: v, p_type: "ปรับยอด", p_ref: `ย้อนกลับ ${row.req_no}`, p_by: name, p_test: row.is_test });
        return m.res;
      }
      for (const s of send) await sb.from("rq_lines").update({ sent: s.line.sent + s.n }).eq("id", s.line.id);
      const short = lines.some((ln) => { const n = send.find((s) => s.line.id === ln.id)?.n ?? 0; return ln.qty - ln.sent - n > 0; });
      const evId = await addRqEvent(sb, id, ctx, name, "shipped", `ส่งมอบสินค้า ${send.length} รายการ (${send.reduce((a, s) => a + s.n, 0)} ชิ้น)${short ? " · ยังค้างส่งบางรายการ (backorder)" : ""}${tracking ? ` · เลขพัสดุ ${tracking}` : ""}`, short ? "warn" : "ok", tracking || undefined);
      for (const p of photos) {
        const dest = `req/${id}/ship/${p.path!.split("/").pop()}`;
        const { error } = await sb.storage.from(RQ_BUCKET).move(p.path!, dest);
        if (!error) await sb.from("rq_files").insert({ request_id: id, event_id: evId, kind: "ship_photo", path: dest, name: String(p.name ?? "photo").slice(0, 200), size: Number(p.size) || null, mime: String(p.mime ?? "").slice(0, 100) || null, uploaded_by: ctx.userId });
      }
      await notifyRq(sb, row, "shipped", short ? "ส่งบางส่วน" : undefined);
      return done();
    }
    case "receive": {
      if (!caps.receive) return bad("forbidden", 403);
      const short = lines.some((ln) => ln.qty - ln.sent > 0);
      const m = await move({ status: short ? "backorder" : "received" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "received", short ? "ยืนยันได้รับสินค้า · ยังมีรายการที่ค้างส่ง" : "ยืนยันได้รับสินค้าครบ · จบงาน", short ? "warn" : "ok");
      await notifyRq(sb, row, short ? "backorder" : "received");
      return done();
    }
    case "close_short": {
      if (!caps.closeShort) return bad("forbidden", 403);
      const m = await move({ status: "closed_short" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "closed_short", "ปิดส่วนที่ค้างส่ง · จบงาน", "warn");
      await notifyRq(sb, row, "closed_short");
      return done();
    }
    case "stock_ok": {
      if (!caps.stockOk) return bad("forbidden", 403);
      if (!(await rqStockEnough(sb, lines.map((l) => ({ sku: l.sku, qty: l.qty - l.sent })), row.is_test))) return bad("สต็อกในระบบยังไม่พอ · ให้ “รับเข้า” หรือ “ตั้งยอดนับจริง” ที่หน้าสต็อกก่อน แล้วกดยืนยันอีกครั้ง", 409);
      const m = await move({ status: "buy_draft" }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "stock_ok", "Admin ยืนยันสต็อกจริงแล้ว · ส่งใบเสนอราคาให้ร้านได้", "ok");
      await notifyRq(sb, row, "buy_stock_ok");
      return done();
    }
    case "send_quote": {
      if (!caps.sendQuote) return bad("forbidden", 403);
      const held = status === "buy_sent" && !!row.hold_until && new Date(row.hold_until).getTime() > Date.now();
      if (!(await rqStockEnough(sb, lines.map((l) => ({ sku: l.sku, qty: l.qty })), row.is_test, held ? id : undefined))) return bad("สต็อกไม่พอแล้ว (ถูกเบิก/ขายไปก่อน) · แจ้ง Admin ตรวจสต็อก", 409);
      const bank = await rqBank(sb);
      if (!bankReady(bank)) return bad("Admin ยังไม่ได้ตั้งบัญชีรับเงิน (หน้า ตั้งค่าเบิกเสื้อ)", 409);
      const hold = new Date(Date.now() + HOLD_DAYS * 86400000).toISOString();
      const m = await move({ status: "buy_sent", bank, hold_until: hold }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "quote_sent", `${status === "buy_sent" ? "ส่งใบเสนอราคาอีกครั้ง" : "ส่งใบเสนอราคาให้ร้าน"} · กันสต็อกไว้ ${HOLD_DAYS} วัน`, "ok");
      await notifyRq(sb, row, "buy_sent");
      return done();
    }
    case "pay": {
      if (!caps.pay) return bad("forbidden", 403);
      const t = b.tax ?? {};
      const taxName = txt(t.name, 200), taxId = txt(t.id, 20).replace(/[^0-9]/g, ""), taxAddr = txt(t.addr, 400), taxBranch = txt(t.branch, 60) || "สำนักงานใหญ่", taxPhone = txt(t.phone, 30);
      if (!taxName || !taxAddr) return bad("กรุณากรอกชื่อและที่อยู่สำหรับออกใบกำกับภาษี");
      if (taxId.length !== 13) return bad("เลขประจำตัวผู้เสียภาษีต้องมี 13 หลัก");
      const slips = (b.files ?? []).filter((x) => typeof x.path === "string" && x.path.startsWith(`tmp/${ctx.userId}/`) && !x.path.includes("..")).slice(0, 3);
      if (!slips.length) return bad("กรุณาแนบสลิปการโอนเงิน");
      const m = await move({ status: "buy_paid", tax_name: taxName, tax_id: taxId, tax_addr: taxAddr, tax_branch: taxBranch, tax_phone: taxPhone || null, paid_at: new Date().toISOString(), slip_note: null }); if (!m.ok) return m.res;
      const evId = await addRqEvent(sb, id, ctx, name, "paid", `ร้านแนบสลิปโอนเงิน ${slips.length} ไฟล์ + ข้อมูลใบกำกับภาษี`, "ok");
      for (const p of slips) {
        const dest = `req/${id}/slip/${p.path!.split("/").pop()}`;
        const { error } = await sb.storage.from(RQ_BUCKET).move(p.path!, dest);
        if (!error) await sb.from("rq_files").insert({ request_id: id, event_id: evId, kind: "slip", path: dest, name: String(p.name ?? "slip").slice(0, 200), size: Number(p.size) || null, mime: String(p.mime ?? "").slice(0, 100) || null, uploaded_by: ctx.userId });
      }
      await notifyRq(sb, row, "buy_paid");
      return done();
    }
    case "verify_ok": {
      if (!caps.verify) return bad("forbidden", 403);
      const m = await move({ status: "pending_admin", verified_at: new Date().toISOString(), verified_by: name }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "verified", "บัญชีตรวจสลิปแล้ว ยอดถูกต้อง · ส่งต่อ Admin จัดส่ง", "ok");
      await notifyRq(sb, row, "buy_ok");
      return done();
    }
    case "verify_bad": {
      if (!caps.verify) return bad("forbidden", 403);
      const note = txt(b.note, 500);
      if (!note) return bad("กรุณาระบุเหตุผลที่สลิปไม่ผ่าน");
      const hold = new Date(Date.now() + HOLD_DAYS * 86400000).toISOString();
      const m = await move({ status: "buy_sent", slip_note: note, hold_until: hold }); if (!m.ok) return m.res;
      await addRqEvent(sb, id, ctx, name, "verify_bad", `สลิปไม่ผ่าน · ${note}`, "bad");
      await notifyRq(sb, row, "buy_bad", note);
      return done();
    }
    case "receipt": {
      if (!caps.receipt) return bad("forbidden", 403);
      const fs = (b.files ?? []).filter((x) => typeof x.path === "string" && x.path.startsWith(`tmp/${ctx.userId}/`) && !x.path.includes("..")).slice(0, 3);
      if (!fs.length) return bad("กรุณาแนบใบเสร็จ/ใบกำกับภาษี");
      const { error: ue } = await sb.from("rq_requests").update({ receipt_done: true, updated_at: new Date().toISOString() }).eq("id", id);
      if (ue) return bad(ue.message, 500);
      const evId = await addRqEvent(sb, id, ctx, name, "receipt", "บัญชีแนบใบเสร็จรับเงิน/ใบกำกับภาษีแล้ว", "ok");
      for (const p of fs) {
        const dest = `req/${id}/receipt/${p.path!.split("/").pop()}`;
        const { error } = await sb.storage.from(RQ_BUCKET).move(p.path!, dest);
        if (!error) await sb.from("rq_files").insert({ request_id: id, event_id: evId, kind: "receipt", path: dest, name: String(p.name ?? "receipt").slice(0, 200), size: Number(p.size) || null, mime: String(p.mime ?? "").slice(0, 100) || null, uploaded_by: ctx.userId });
      }
      await notifyRq(sb, row, "buy_receipt");
      return done();
    }
    default:      return bad("ไม่รู้จักคำสั่ง");
  }
}
