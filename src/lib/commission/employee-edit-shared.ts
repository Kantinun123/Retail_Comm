/* คำขอแก้ไขข้อมูลพนักงาน — ค่ากลางใช้ทั้ง client และ server (ไม่มี "use client")
   ช่องที่ขอแก้ได้ = ข้อมูลทั่วไปของพนักงานในร้าน ; Level / รหัสระบบ / การผูก Area-Coach / สิทธิ์ = Admin แก้เอง */

export const EDIT_FIELDS = ["name", "nickname", "position", "phone", "phone2", "lineId", "email", "birthDate", "startDate", "photoUrl", "dealerCode", "isActive"] as const;
export type EditField = (typeof EDIT_FIELDS)[number];
export type EditValues = Partial<Record<EditField, string | boolean | null>>;

export const EDIT_LABEL: Record<EditField, string> = {
  name: "ชื่อ-นามสกุล", nickname: "ชื่อเล่น", position: "ตำแหน่ง", phone: "เบอร์ 1", phone2: "เบอร์ 2", lineId: "Line", email: "อีเมล",
  birthDate: "วันเกิด", startDate: "วันเริ่มงาน", photoUrl: "รูป", dealerCode: "ร้านที่สังกัด", isActive: "สถานะ",
};
/** ตำแหน่งที่ขอเปลี่ยนได้ (พนักงานในร้าน) — Area / Coach ไม่อยู่ในคำขอนี้ */
export const EDIT_POSITIONS: { key: string; label: string }[] = [
  { key: "se", label: "Sales Expert (SE)" },
  { key: "sale_floor", label: "Sale floor" },
  { key: "store_mgr", label: "ผู้จัดการร้าน" },
  { key: "store_exec", label: "ผู้บริหารร้าน" },
];
const POS_KEYS = new Set(EDIT_POSITIONS.map((p) => p.key));
const PHONE_RE = /^[0-9+\-\s()]{9,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const s = (v: unknown, max: number): string | null => {
  const t = String(v ?? "").trim().slice(0, max);
  return t || null;
};
/** ค่าเทียบกัน (null = ว่าง) */
export const sameValue = (a: unknown, b: unknown) => (a === "" || a === undefined ? null : a) === (b === "" || b === undefined ? null : b);

/** ตรวจ + ทำความสะอาดช่องที่ขอแก้ ; คืนเฉพาะช่องที่ต่างจากค่าปัจจุบัน */
export function cleanChanges(raw: unknown, current: EditValues): { ok: true; changes: EditValues } | { ok: false; error: string } {
  const b = (raw ?? {}) as Record<string, unknown>;
  const out: EditValues = {};
  for (const f of EDIT_FIELDS) {
    if (!(f in b)) continue;
    let v: string | boolean | null;
    switch (f) {
      case "name": v = s(b[f], 100); if (!v) return { ok: false, error: "ชื่อ-นามสกุลว่างไม่ได้" }; break;
      case "nickname": v = s(b[f], 40); break;
      case "position": v = s(b[f], 20); if (!v || !POS_KEYS.has(v)) return { ok: false, error: "ตำแหน่งไม่ถูกต้อง" }; break;
      case "phone": case "phone2": v = s(b[f], 20); if (v && !PHONE_RE.test(v)) return { ok: false, error: `${EDIT_LABEL[f]}ไม่ถูกต้อง (ตัวเลขอย่างน้อย 9 หลัก)` }; break;
      case "email": v = s(b[f], 120)?.toLowerCase() ?? null; if (v && !EMAIL_RE.test(v)) return { ok: false, error: "อีเมลไม่ถูกต้อง" }; break;
      case "lineId": v = s(b[f], 50); break;
      case "birthDate": case "startDate": v = s(b[f], 10); if (v && !DATE_RE.test(v)) return { ok: false, error: `${EDIT_LABEL[f]}ไม่ถูกต้อง` }; break;
      case "photoUrl": v = s(b[f], 500); break;
      case "dealerCode": v = s(b[f], 20); if (!v) return { ok: false, error: "เลือกร้านที่สังกัด" }; break;
      case "isActive": v = b[f] === true || b[f] === "true"; break;
    }
    if (!sameValue(v, current[f])) out[f] = v;
  }
  if (!Object.keys(out).length) return { ok: false, error: "ยังไม่มีช่องที่แก้ไข" };
  return { ok: true, changes: out };
}

/** คำเตือนที่ผู้ขอ / Admin ต้องเห็น (ช่องนี้มีผลต่อสิทธิ์หรือระบบอื่น) */
export function editWarnings(changes: EditValues): string[] {
  const w: string[] = [];
  if (changes.position === "store_exec" || changes.position === "store_mgr") w.push("ตำแหน่งผู้บริหาร / ผู้จัดการร้าน: ถ้าคนนี้มีบัญชี login จะเข้าหน้าร้านค้าทันทีและแก้ข้อมูลได้เท่าบัญชีร้าน (Admin ปิดสิทธิ์รายคนได้ที่แผงสิทธิ์ข้อมูลของร้าน)");
  if (changes.isActive === false) w.push("พักงาน / ลาออก: ระบบจะเปิดงาน 'ปิด User' ของแอปต่าง ๆ ให้ผู้ดูแลแต่ละแอปอัตโนมัติ และไม่นับเป็นพนักงานของร้าน");
  if (changes.isActive === true) w.push("กลับมาทำงาน: ระบบยกเลิกงานปิด User ที่ยังค้างอยู่");
  if (changes.dealerCode) w.push("ย้ายร้าน: หายจากรายชื่อร้านเดิมทันทีหลังอนุมัติ และเปิดงานปิด User ของร้านเดิม · ยอดขายย้อนหลังไม่เปลี่ยน");
  return w;
}

export const posLabel = (k: unknown) => EDIT_POSITIONS.find((p) => p.key === k)?.label ?? (k === "area_mng" ? "Area Manager" : k === "coach" ? "Coach / RE" : k ? String(k) : "–");
/** แสดงค่าในตารางเปรียบเทียบ */
export function showEditValue(f: EditField, v: unknown, storeName?: (code: string) => string | null): string {
  if (v === null || v === undefined || v === "") return "–";
  if (f === "position") return posLabel(v);
  if (f === "isActive") return v === true || v === "true" ? "ทำงาน" : "พักงาน / ลาออก";
  if (f === "dealerCode") return storeName?.(String(v)) ? `${storeName(String(v))} (${v})` : String(v);
  if (f === "photoUrl") return "รูปใหม่";
  return String(v);
}
