import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEM_BY_ID, todayTH } from "@/lib/commission/store-audit-items";
import { sideOf } from "@/lib/server/store-audit";
import { notifyStore } from "@/lib/server/store-audit-third";

/**
 * ข้อที่คนนอกพบไม่ผ่าน -> ร้านแก้ไข + ส่งหลักฐาน -> Area/Admin อนุมัติ (คืนคะแนนข้อนั้น) หรือตีกลับ
 * POST { id, action: evidence | approve | reject, note? }
 */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { id?: number; action?: string; note?: string } | null;
  const sb = createServiceClient();
  const { data: f } = await sb.from("sa_findings").select("id, dealer_code, item_id, status, due_on, is_trial").eq("id", Number(b?.id)).maybeSingle();
  if (!f) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const side = sideOf(ctx, f.dealer_code as string);
  const note = b?.note ? String(b.note).slice(0, 300) : null;
  const itemName = ITEM_BY_ID[f.item_id as string]?.text.slice(0, 40) ?? "";
  const { data: prof } = await sb.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
  const name = (prof?.full_name as string | null) ?? ctx.email;

  if (b?.action === "evidence") {
    if (side !== "dealer" && side !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    if (f.status !== "open") return NextResponse.json({ ok: false, error: "รายการนี้ปิดรับหลักฐานแล้ว" }, { status: 409 });
    if ((f.due_on as string) < todayTH()) return NextResponse.json({ ok: false, error: "เลยกำหนดแล้ว" }, { status: 409 });
    const { count } = await sb.from("sa_photos").select("id", { count: "exact", head: true }).eq("finding_id", f.id);
    if (!count) return NextResponse.json({ ok: false, error: "ต้องแนบรูปหลักฐานอย่างน้อย 1 รูป" }, { status: 422 });
    await sb.from("sa_findings").update({ status: "evidence", store_note: note, evidence_at: new Date().toISOString(), decision_note: null }).eq("id", f.id);
    await notifyStore(sb, f.dealer_code as string, !!f.is_trial, { title: "ร้านส่งหลักฐานการแก้ไขแล้ว", body: `${itemName} · รอตรวจอนุมัติ`, url: `/app/store-audit/${f.dealer_code}`, tag: `sa-evidence-${f.id}` });
    return NextResponse.json({ ok: true, status: "evidence" });
  }
  if (b?.action === "approve" || b?.action === "reject") {
    if (side !== "area" && side !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    if (f.status !== "evidence") return NextResponse.json({ ok: false, error: "ยังไม่มีหลักฐานให้ตรวจ" }, { status: 409 });
    if (b.action === "reject" && !note) return NextResponse.json({ ok: false, error: "ตีกลับต้องระบุเหตุผล" }, { status: 422 });
    const status = b.action === "approve" ? "approved" : (f.due_on as string) < todayTH() ? "expired" : "open";
    await sb.from("sa_findings").update({ status, decided_by: ctx.userId, decided_name: name, decided_at: new Date().toISOString(), decision_note: note }).eq("id", f.id);
    await notifyStore(sb, f.dealer_code as string, !!f.is_trial, { title: b.action === "approve" ? "อนุมัติหลักฐานแล้ว คืนคะแนนข้อนี้" : "ตีกลับหลักฐาน ให้แก้ไขเพิ่ม", body: `${itemName}${note ? ` · ${note}` : ""}`, url: `/app/store-audit/${f.dealer_code}`, tag: `sa-decision-${f.id}` });
    return NextResponse.json({ ok: true, status });
  }
  return NextResponse.json({ ok: false, error: "bad action" }, { status: 400 });
}