import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { EDIT_FIELDS, EDIT_LABEL, showEditValue, type EditField, type EditValues } from "@/lib/commission/employee-edit-shared";
import { updateRep } from "@/lib/server/employee-update";
import { pushToUser } from "@/lib/server/push";

/**
 * Admin อนุมัติ / ไม่อนุมัติ คำขอแก้ไขข้อมูลพนักงาน (kind = 'edit')
 * - POST { id, action: 'approve', fields?: string[] }  fields = ช่องที่อนุมัติ (ไม่ส่ง = ทุกช่อง) ; ช่องที่ไม่เลือก = ไม่เปลี่ยน
 *     จองคำขอ (pending -> approved) ก่อน แล้วบันทึกผ่าน updateRep (กติกาเดียวกับ Admin แก้เอง) ; บันทึกไม่สำเร็จ = คืน pending
 * - POST { id, action: 'reject', reason }
 * ผลแจ้งผู้ขอทาง push
 */
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 }); }
  const id = Number(body.id);
  if (!Number.isFinite(id)) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });
  const sb = createServiceClient();
  const { data: row } = await sb.from("employee_requests").select("id, kind, status, payload, target_rep_code, requested_by").eq("id", id).maybeSingle();
  if (!row || row.kind !== "edit") return NextResponse.json({ ok: false, error: "ไม่พบคำขอ" }, { status: 404 });
  if (row.status !== "pending") return NextResponse.json({ ok: false, error: "คำขอนี้ดำเนินการไปแล้ว" }, { status: 409 });
  const p = (row.payload ?? {}) as { changes?: EditValues; base?: EditValues; reason?: string };
  const changes = p.changes ?? {};
  const repCode = row.target_rep_code as string;
  const { data: rep } = await sb.from("sale_reps").select("name").eq("rep_code", repCode).maybeSingle();
  const now = new Date().toISOString();
  const notify = async (title: string, text: string) => {
    if (!row.requested_by) return;
    await pushToUser(sb, row.requested_by as string, { title, body: text.slice(0, 180), url: "/app/employee-requests?tab=edit", tag: `emp-edit-${id}` }).catch(() => 0);
  };

  if (body.action === "reject") {
    const reason = String(body.reason ?? "").trim().slice(0, 300);
    if (!reason) return NextResponse.json({ ok: false, error: "กรุณาใส่เหตุผลที่ไม่อนุมัติ" }, { status: 400 });
    const { data: upd, error } = await sb.from("employee_requests").update({ status: "rejected", reject_reason: reason, reviewed_by: ctx.userId, reviewed_at: now, updated_at: now }).eq("id", id).eq("status", "pending").select("id");
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (!upd?.length) return NextResponse.json({ ok: false, error: "คำขอนี้ดำเนินการไปแล้ว" }, { status: 409 });
    await notify(`ไม่อนุมัติคำขอแก้ไข · ${rep?.name ?? repCode}`, `เหตุผล: ${reason}`);
    return NextResponse.json({ ok: true });
  }
  if (body.action !== "approve") return NextResponse.json({ ok: false, error: "invalid action" }, { status: 400 });

  const all = (Object.keys(changes) as EditField[]).filter((k) => (EDIT_FIELDS as readonly string[]).includes(k));
  const fields = Array.isArray(body.fields) ? all.filter((k) => (body.fields as unknown[]).map(String).includes(k)) : all;
  if (!fields.length) return NextResponse.json({ ok: false, error: "เลือกอย่างน้อย 1 ช่อง หรือกดไม่อนุมัติ" }, { status: 400 });

  // จองคำขอก่อน กัน Admin 2 คนกดพร้อมกัน
  const { data: claimed } = await sb.from("employee_requests")
    .update({ status: "approved", reviewed_by: ctx.userId, reviewed_at: now, updated_at: now, payload: { ...p, approvedFields: fields } })
    .eq("id", id).eq("status", "pending").select("id");
  if (!claimed?.length) return NextResponse.json({ ok: false, error: "คำขอนี้ดำเนินการไปแล้ว" }, { status: 409 });

  const upd: Record<string, unknown> = Object.fromEntries(fields.map((k) => [k, changes[k]]));
  const r = await updateRep(sb, repCode, upd, { userId: ctx.userId, name: "Admin (อนุมัติคำขอแก้ไขข้อมูล)" });
  if (!r.ok) {
    await sb.from("employee_requests").update({ status: "pending", reviewed_by: null, reviewed_at: null, updated_at: now, payload: p }).eq("id", id);
    return NextResponse.json({ ok: false, error: `บันทึกไม่สำเร็จ: ${r.error}` }, { status: r.status });
  }
  const skipped = all.filter((k) => !fields.includes(k));
  await notify(
    `${skipped.length ? "อนุมัติบางส่วน" : "อนุมัติแล้ว"} · แก้ไขข้อมูล ${rep?.name ?? repCode}`,
    `${fields.map((k) => `${EDIT_LABEL[k]}: ${showEditValue(k, changes[k])}`).join(" · ")}${skipped.length ? ` · ไม่อนุมัติ: ${skipped.map((k) => EDIT_LABEL[k]).join(", ")}` : ""}`,
  );
  return NextResponse.json({ ok: true, fields, skipped, closeTasks: r.closeTasks });
}
