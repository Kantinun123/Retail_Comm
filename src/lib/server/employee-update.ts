/* บันทึกข้อมูลพนักงาน (sale_reps) ฝั่ง server — ใช้ร่วมระหว่าง
   - PATCH /api/employees/admin (Admin แก้เอง)
   - อนุมัติคำขอแก้ไขข้อมูลพนักงาน (/api/admin/employee-edits)
   กติกาเดียวกัน: Area/Coach ไม่มีร้านสังกัดเดียว ; พักงาน/ย้ายร้าน -> งานปิด User ; กลับมาทำงาน -> ยกเลิกงานปิดที่ค้าง */
import type { createServiceClient } from "@/lib/supabase/service";
import { offboardApps, reactivateApps, repInfo } from "@/lib/server/app-accounts";

type Sb = ReturnType<typeof createServiceClient>;
const POSITIONS = new Set(["store_exec", "store_mgr", "area_mng", "coach", "se", "sale_floor"]);
const LEVELS = new Set(["B", "S", "A"]);

/** map ฟิลด์จาก body (camel) -> คอลัมน์ DB (snake); คืน {} ถ้าไม่มีฟิลด์ไหนให้แก้ */
export function buildRepRow(body: Record<string, unknown>, forUpdate: boolean) {
  const row: Record<string, unknown> = {};
  const setStr = (dbKey: string, bodyKey: string) => {
    if (bodyKey in body) {
      const v = body[bodyKey];
      row[dbKey] = v === "" || v === undefined ? null : v;
    }
  };
  if ("name" in body) row.name = String(body.name ?? "").trim();
  setStr("nickname", "nickname");
  if ("dealerCode" in body) row.dealer_code = body.dealerCode ? String(body.dealerCode) : null;
  if ("position" in body) {
    const p = body.position ? String(body.position) : null;
    row.position = p && POSITIONS.has(p) ? p : null;
  }
  // Area/Coach ผูกร้านผ่าน rep_store_assignments (หลายร้าน) ไม่ใช่ dealer_code เดียว
  // -> บังคับ dealer_code = null กันฟอร์มส่งค่าเก่ากลับมาทำให้ไปโผล่เป็น "พนักงานในร้าน"
  if (row.position === "area_mng" || row.position === "coach") row.dealer_code = null;
  if ("level" in body) {
    const l = body.level ? String(body.level) : null;
    row.level = l && LEVELS.has(l) ? l : null;
  }
  setStr("phone", "phone");
  setStr("phone2", "phone2");
  setStr("email", "email");
  setStr("line_id", "lineId");
  setStr("birth_date", "birthDate");
  setStr("start_date", "startDate");
  setStr("notes", "notes");
  setStr("photo_url", "photoUrl");
  setStr("education", "education");
  setStr("major", "major");
  if ("skills" in body) row.skills = Array.isArray(body.skills) ? (body.skills as unknown[]).map(String).filter(Boolean) : [];
  if ("isActive" in body) row.is_active = Boolean(body.isActive);
  if (!forUpdate) {
    if (row.is_active === undefined) row.is_active = true;
    if (row.skills === undefined) row.skills = [];
  }
  return row;
}

/** แก้พนักงาน + งานปิด/เปิด User ตามสถานะ ; actor = ผู้ทำ (แสดงในงานปิด User) */
export async function updateRep(sb: Sb, repCode: string, body: Record<string, unknown>, actor: { userId: string; name: string }): Promise<{ ok: true; closeTasks: number } | { ok: false; error: string; status: number }> {
  const row = buildRepRow(body, true);
  if (Object.keys(row).length === 0) return { ok: false, error: "ไม่มีข้อมูลให้แก้ไข", status: 400 };
  // ย้ายร้าน: เก็บชื่อ/โมเดลร้านให้ตรงกับร้านใหม่ (คอลัมน์ที่หน้าอื่นอ่าน)
  if (typeof row.dealer_code === "string") {
    const { data: d } = await sb.from("dealers").select("name, model").eq("code", row.dealer_code).maybeSingle();
    if (!d) return { ok: false, error: "ไม่พบร้านปลายทาง", status: 400 };
    row.dealer_name = d.name;
    row.dealer_model = d.model;
  }
  const { data: before } = await sb.from("sale_reps").select("is_active, dealer_code").eq("rep_code", repCode).maybeSingle();
  if (!before) return { ok: false, error: "ไม่พบพนักงาน", status: 404 };
  const { error } = await sb.from("sale_reps").update(row).eq("rep_code", repCode);
  if (error) return { ok: false, error: error.message, status: 500 };
  // พักงาน / ย้ายร้าน -> งานปิด User ให้ทีมผู้ดูแลแอป ; กลับมาทำงาน -> ยกเลิกงานปิดที่ยังค้าง (ล้มเหลวไม่ทำให้การบันทึกล้ม)
  let closeTasks = 0;
  try {
    const was = before.is_active !== false;
    const now = row.is_active === undefined ? was : row.is_active !== false;
    const moved = "dealer_code" in row && (before.dealer_code ?? null) !== (row.dealer_code ?? null);
    const rep = await repInfo(sb, repCode);
    if (rep) {
      if (was && !now) closeTasks = await offboardApps(sb, rep, "พักงาน", actor);
      else if (!was && now) await reactivateApps(sb, rep, actor);
      else if (now && moved) closeTasks = await offboardApps(sb, rep, "ย้ายร้าน", actor);
    }
  } catch { /* ไม่กระทบการบันทึกพนักงาน */ }
  return { ok: true, closeTasks };
}
