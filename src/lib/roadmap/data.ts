/* Project Timeline ของแอป (หน้า /app/roadmap) — ค่าคงที่ใช้ร่วม client / server / สคริปต์ seed
   SEED_ITEMS / SEED_IDEAS = แผนตั้งต้นปี 2027 (11 ธ.ค. 69) ใส่ลง DB ครั้งเดียวด้วย scripts/seed-roadmap.mjs
   ไฟล์นี้ต้องไม่ import อะไรจาก "@/" (สคริปต์ node import ตรง) */

export type StreamKey = 1 | 2 | 3 | 4 | 5;
export const STREAMS: Record<StreamKey, { name: string; owner: string; color: string; short: string }> = {
  1: { name: "การวิเคราะห์เชิงกลยุทธ์และข้อมูลเชิงธุรกิจ", short: "วิเคราะห์ & กลยุทธ์", owner: "พี่ต่าย", color: "#38bdf8" },
  2: { name: "ระบบงานขายและเครื่องมือปฏิบัติการ", short: "ระบบงานขาย & ปฏิบัติการ", owner: "โจ", color: "#a78bfa" },
  3: { name: "การสนับสนุนการขายและการเติบโตของ Solution", short: "สนับสนุนการขาย & Solution", owner: "พี่แนน", color: "#34d399" },
  4: { name: "การบริหารผลประโยชน์และแรงจูงใจ", short: "ผลประโยชน์ & แรงจูงใจ", owner: "น้องเพลง", color: "#fbbf24" },
  5: { name: "การพัฒนาบุคลากรและฐานข้อมูลกลาง", short: "บุคลากร & ฐานข้อมูลกลาง", owner: "พี่กิ๊ฟ", color: "#f472b6" },
};

export type Kind = "add" | "improve" | "reduce" | "fix";
export const KIND: Record<Kind, { label: string; cls: string }> = {
  add: { label: "เพิ่ม", cls: "bg-emerald-400/15 text-emerald-300 ring-emerald-400/30" },
  improve: { label: "ปรับปรุง", cls: "bg-sky-400/15 text-sky-300 ring-sky-400/30" },
  reduce: { label: "ลด / ยุบ", cls: "bg-slate-400/15 text-slate-300 ring-slate-400/30" },
  fix: { label: "แก้ปัญหา", cls: "bg-rose-400/15 text-rose-300 ring-rose-400/30" },
};

export type Status = "idea" | "planned" | "doing" | "live" | "paused";
export const STATUS: { key: Status; label: string; color: string }[] = [
  { key: "idea", label: "ไอเดีย", color: "#94a3b8" },
  { key: "planned", label: "วางแผนแล้ว", color: "#38bdf8" },
  { key: "doing", label: "กำลังทำ", color: "#a78bfa" },
  { key: "live", label: "ขึ้นจริงแล้ว", color: "#34d399" },
  { key: "paused", label: "พัก / ยกเลิก", color: "#f87171" },
];

export type RoleKey = "dealer" | "sales" | "area" | "head" | "admin" | "marketing" | "designer" | "finance" | "production";
export const ROLES: { key: RoleKey; label: string; icon: string }[] = [
  { key: "dealer", label: "ร้านค้า", icon: "storefront" },
  { key: "sales", label: "พนักงานขาย", icon: "badge" },
  { key: "area", label: "Area / Coach", icon: "route" },
  { key: "head", label: "หัวหน้า Area", icon: "military_tech" },
  { key: "admin", label: "Admin", icon: "admin_panel_settings" },
  { key: "marketing", label: "Marketing", icon: "campaign" },
  { key: "designer", label: "ห้องแบบ", icon: "architecture" },
  { key: "finance", label: "Finance / บัญชี", icon: "account_balance" },
  { key: "production", label: "ทีมวางแผนผลิต", icon: "factory" },
];
/** โครง 4 ข้อเดียวกับสไลด์ร้านค้า / พนักงานขาย */
export const PILLARS = ["ตัวเลข / ยอดขายและผลประโยชน์", "กระดานติดตามงาน", "เครื่องมือช่วยงาน", "พัฒนา / สุขภาพ / การเรียนรู้"] as const;
export type Pillar = 1 | 2 | 3 | 4;

export interface Item {
  id: string; title: string; detail?: string; kind: Kind; stream: StreamKey; roles: RoleKey[]; pillar?: Pillar;
  start: number; end: number; status: Status; progress: number; slips: number; link?: string;
}
export interface Idea { id: string; text: string; from: string; role: RoleKey | "team"; votes: number; month: number; state: "new" | "accepted" | "rejected"; itemId?: string; voted?: boolean }
export const KINDS = Object.keys(KIND) as Kind[];
export const STATUSES = STATUS.map((s) => s.key);
export const ROLE_KEYS = ROLES.map((r) => r.key);

export const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const YEAR = 2027;

let n = 0;
const it = (p: Omit<Item, "id" | "slips" | "progress" | "status"> & Partial<Pick<Item, "status" | "progress">>): Item => ({ id: `R${String(++n).padStart(3, "0")}`, slips: 0, status: "planned", progress: 0, ...p });

export const SEED_ITEMS: Item[] = [
  // ม.ค. เปิดใช้จริง + เก็บกวาด
  it({ title: "กระดานติดตามงาน ร้านค้า + พนักงานขาย ขึ้นจริง", detail: "ข้อ 2 ของสไลด์ร้านค้า / พนักงานขาย : งานค้างรายวัน Lead, BOQ, คืนเงิน, Timeline ลูกค้า", kind: "add", stream: 2, roles: ["dealer", "sales"], pillar: 2, start: 1, end: 2, status: "doing", progress: 40 }),
  it({ title: "ลบข้อมูลตัวอย่าง (RF-DEMO / BOQ-DEMO) และหน้า Mock ที่ทำจริงแล้ว", kind: "reduce", stream: 2, roles: ["admin"], start: 1, end: 1 }),
  it({ title: "ย้าย Google Sheet ที่แชร์สาธารณะไปอ่านด้วย service account", detail: "Sheet BA, Cust Sat, App Script มีชื่อลูกค้า", kind: "fix", stream: 5, roles: ["admin"], start: 1, end: 2 }),
  it({ title: "ปิดการอ่านข้อมูลแบบนิรนามของโหมดเดโม + เปิด Leaked password protection", kind: "fix", stream: 5, roles: ["admin"], start: 1, end: 3 }),
  // ก.พ.
  it({ title: "หน้าเครื่องมือช่วยขาย + แบบฟอร์มดิจิทัล", detail: "ข้อ 3 ของสไลด์ : คู่มือ, ฟอร์ม BOQ / คืนเงิน, ระบบที่ใช้ร่วม", kind: "add", stream: 3, roles: ["dealer", "sales"], pillar: 3, start: 2, end: 3 }),
  it({ title: "ข้อสอบ Competency รอบแรกใช้จริง", detail: "เติมข้อที่ขาด 20 ข้อก่อนเปิด", kind: "add", stream: 5, roles: ["sales", "area"], pillar: 4, start: 2, end: 3 }),
  it({ title: "HSE Rewarding H2/2026 เผยแพร่ให้ร้าน", kind: "add", stream: 4, roles: ["dealer"], pillar: 1, start: 2, end: 2 }),
  // มี.ค.
  it({ title: "ผลตรวจสุขภาพร้าน (Dealer Health) ให้ร้านเห็นของตัวเอง", detail: "ข้อ 4 ของสไลด์ร้านค้า : 5 มิติ, เกรด, สิ่งที่ควรทำต่อ", kind: "add", stream: 1, roles: ["dealer", "area"], pillar: 4, start: 3, end: 4 }),
  it({ title: "กิจกรรมและการเรียนรู้ของพนักงานขาย", detail: "ข้อ 4 ของสไลด์ SE : แจ้งเตือนกิจกรรม การสอบ การอบรม", kind: "add", stream: 5, roles: ["sales"], pillar: 4, start: 3, end: 4 }),
  it({ title: "ลดการ์ดที่ซ้ำกันระหว่างหน้าหลักกับหน้าติดตามงาน", kind: "reduce", stream: 2, roles: ["dealer", "sales"], start: 3, end: 3 }),
  // เม.ย.
  it({ title: "แผนเข้าร้าน + เช็คอิน GPS", detail: "Coach วางแผนเยี่ยมร้าน, บันทึกการเยี่ยม, ใช้ตอนตรวจประเมินร้าน", kind: "add", stream: 2, roles: ["area"], pillar: 3, start: 4, end: 5 }),
  it({ title: "ร้านที่ต้องช่วยก่อน (จัดลำดับจากยอด / งานค้าง / สุขภาพร้าน)", kind: "add", stream: 1, roles: ["area", "head"], pillar: 1, start: 4, end: 4 }),
  it({ title: "เร่งความเร็วหน้า ยอดขายรายพนักงาน และ Timeline ทุกร้าน", kind: "improve", stream: 2, roles: ["sales", "admin"], start: 4, end: 5 }),
  // พ.ค.
  it({ title: "สรุป ROI ร้านค้า : ลงทุนเท่าไร ได้คืนเท่าไร", kind: "add", stream: 4, roles: ["dealer"], pillar: 1, start: 5, end: 6 }),
  it({ title: "ประวัติผลประโยชน์ย้อนหลังรายคนของพนักงานขาย", kind: "add", stream: 4, roles: ["sales"], pillar: 1, start: 5, end: 5 }),
  it({ title: "ผูกชื่อพนักงานในไฟล์ DI / Odoo ให้ได้ rep_code มากขึ้น", kind: "fix", stream: 5, roles: ["sales"], start: 5, end: 6 }),
  // มิ.ย.
  it({ title: "เทียบ Area ต่อ Area + รายงานประชุมกดทีเดียวได้สไลด์", kind: "add", stream: 1, roles: ["head"], pillar: 1, start: 6, end: 7 }),
  it({ title: "ทบทวนแผนครึ่งปี ทุกสายงาน", kind: "improve", stream: 1, roles: ["admin"], start: 6, end: 6 }),
  // ก.ค.
  it({ title: "ทะเบียนโปรแกรม Incentive + วัดผลก่อน / ระหว่าง / หลัง (เทียบกลุ่มที่ไม่ได้เข้าโปรแกรม)", kind: "add", stream: 3, roles: ["marketing"], pillar: 1, start: 7, end: 8 }),
  it({ title: "HSE Rewarding H1/2027", kind: "add", stream: 4, roles: ["dealer", "area"], pillar: 1, start: 7, end: 8 }),
  // ส.ค.
  it({ title: "เส้นทางไต่ Level B → S → A ผูกกับข้อสอบและการอบรม", kind: "add", stream: 5, roles: ["sales", "area"], pillar: 4, start: 8, end: 9 }),
  it({ title: "เป้ารายคนของพนักงานขาย", kind: "add", stream: 1, roles: ["sales"], pillar: 1, start: 8, end: 8 }),
  // ก.ย.
  it({ title: "Onboarding พนักงานใหม่ 15 ขั้น + อุปกรณ์", kind: "add", stream: 5, roles: ["admin", "sales"], pillar: 4, start: 9, end: 10 }),
  it({ title: "ย้าย sync ไฟล์จากเครื่องส่วนตัวขึ้นระบบกลาง", detail: "ตอนนี้ Task Scheduler รันบนเครื่องผู้ดูแล ถ้าเครื่องปิด ข้อมูลไม่อัปเดต", kind: "fix", stream: 2, roles: ["admin"], start: 9, end: 10 }),
  // ต.ค.
  it({ title: "สถานะพัสดุอัตโนมัติ (คืนเงิน)", detail: "ต่อจากปุ่มติดตามพัสดุ : ถึงแล้วแจ้งบัญชี ค้างเกิน 3 วันเตือน SE", kind: "improve", stream: 2, roles: ["finance", "sales"], pillar: 2, start: 10, end: 10 }),
  it({ title: "ความแม่นของทีมขายในแผนผลิต (คาดการณ์เทียบยอดจริง)", kind: "add", stream: 1, roles: ["production", "area"], pillar: 1, start: 10, end: 11 }),
  it({ title: "คลังแบบ / Template ของห้องแบบ", kind: "add", stream: 3, roles: ["designer"], pillar: 3, start: 10, end: 11 }),
  // พ.ย.
  it({ title: "แต้ม / Badge / Leaderboard ข้ามโมดูล", kind: "add", stream: 5, roles: ["sales", "dealer"], pillar: 4, start: 11, end: 12 }),
  it({ title: "ยุบหน้าเดิมที่ถูกรวมแล้ว (dashboard เก่า, store-roster, employee-admin)", kind: "reduce", stream: 2, roles: ["admin"], start: 11, end: 11 }),
  // ธ.ค.
  it({ title: "รายงานผลทั้งปีต่อสายงาน + วางแผน 2028", kind: "add", stream: 1, roles: ["admin", "head"], start: 12, end: 12 }),
];

export const SEED_IDEAS: Idea[] = [
  { id: "I001", text: "ให้ร้านเห็นอันดับของตัวเองเทียบร้านในภาคเดียวกัน (ไม่เปิดชื่อร้านอื่น)", from: "ไอเดียตัวอย่าง", role: "area", votes: 0, month: 1, state: "new" },
  { id: "I002", text: "แจ้งเตือนวันเกิดพนักงานขายให้ Coach", from: "ไอเดียตัวอย่าง", role: "area", votes: 0, month: 1, state: "new" },
  { id: "I003", text: "สรุปยอดรายสัปดาห์ส่งเข้า LINE กลุ่มร้านอัตโนมัติ", from: "ไอเดียตัวอย่าง", role: "dealer", votes: 0, month: 1, state: "new" },
];

/** ภาพรวม 4 ข้อของร้านค้า / พนักงานขายที่ขึ้นจริงแล้วตั้งแต่ Q4 2026 (ตามสไลด์) */
export const DONE_2026: Partial<Record<RoleKey, string>> = {
  dealer: "ข้อ 1 ยอดขายและผลประโยชน์ ขึ้นจริงแล้ว Q4 2026",
  sales: "ข้อ 1 ยอดขาย ผลประโยชน์ แต้มกิจกรรม ขึ้นจริงแล้ว Q4 2026",
};
