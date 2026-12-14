/* Project Timeline ของแอป (หน้า /app/roadmap) — ค่าคงที่ใช้ร่วม client / server / สคริปต์ seed
   SEED_ITEMS / SEED_IDEAS = แผนตั้งต้นปี 2027 (11 ธ.ค. 69) ใส่ลง DB แล้วด้วย scripts/seed-roadmap.mjs
   HISTORY_2026 = งานปี 2026 ที่ขึ้นจริงแล้ว ใส่ด้วย scripts/seed-roadmap-2026.mjs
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

/** start / end = วันที่ ISO "YYYY-MM-DD" (รวมวันจบ) */
export interface Item {
  id: string; title: string; detail?: string; kind: Kind; stream: StreamKey; roles: RoleKey[]; pillar?: Pillar;
  start: string; end: string; status: Status; progress: number; slips: number; link?: string;
}
export interface Idea { id: string; text: string; from: string; role: RoleKey | "team"; votes: number; createdAt: string; state: "new" | "accepted" | "rejected"; itemId?: string; voted?: boolean }
export const KINDS = Object.keys(KIND) as Kind[];
export const STATUSES = STATUS.map((s) => s.key);
export const ROLE_KEYS = ROLES.map((r) => r.key);

export const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** ปีที่เลือกดูได้ (ค.ศ.) ; ใส่วันที่ได้ในช่วง DATE_MIN – DATE_MAX */
export const YEARS = [2026, 2027];
export const DATE_MIN = "2025-01-01";
export const DATE_MAX = "2028-12-31";
export const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- วันที่ ---------- */
const p2 = (n: number) => String(n).padStart(2, "0");
export const isoOf = (y: number, m: number, d: number) => `${y}-${p2(m)}-${p2(d)}`;
export const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthStart = (y: number, m: number) => isoOf(y, m, 1);
export const monthEnd = (y: number, m: number) => isoOf(y, m, daysIn(y, m));
export const ymOf = (iso: string) => ({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)), d: Number(iso.slice(8, 10)) });
/** ตำแหน่งแบบเดือน (ทศนิยม) นับจาก ม.ค. ของปี y0 ; end=true = สิ้นวันนั้น */
export function monthPos(iso: string, y0: number, end = false): number {
  const { y, m, d } = ymOf(iso);
  return (y - y0) * 12 + (m - 1) + (d - (end ? 0 : 1)) / daysIn(y, m);
}
/** วันที่แบบไทยสั้น เช่น 3 พ.ย. 69 */
export const thDate = (iso: string) => { const { y, m, d } = ymOf(iso); return `${d} ${TH_MONTH[m - 1]} ${String(y + 543).slice(2)}`; };
export const thMonth = (y: number, m: number) => `${TH_MONTH[m - 1]} ${String(y + 543).slice(2)}`;
export const spanText = (i: Pick<Item, "start" | "end">) => (i.start === i.end ? thDate(i.start) : `${thDate(i.start)} – ${thDate(i.end)}`);
/** วันนี้ (เวลาไทย) — เรียกใน event / callback เท่านั้น ห้ามเรียกระหว่าง render */
export const todayIso = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
/** งานทับช่วงวันที่ [a, b] ไหม */
export const overlaps = (i: Pick<Item, "start" | "end">, a: string, b: string) => i.start <= b && i.end >= a;

let n = 0;
/** แผน 2027 ระบุเป็นเดือน -> แปลงเป็นวันที่ 1 ของเดือนเริ่ม ถึงวันสุดท้ายของเดือนจบ */
const it = (p: Omit<Item, "id" | "slips" | "progress" | "status" | "start" | "end"> & { start: number; end: number } & Partial<Pick<Item, "status" | "progress">>): Item =>
  ({ slips: 0, status: "planned", progress: 0, ...p, id: `R${String(++n).padStart(3, "0")}`, start: monthStart(2027, p.start), end: monthEnd(2027, p.end) });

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

export const SEED_IDEAS: Pick<Idea, "text" | "from" | "role">[] = [
  { text: "ให้ร้านเห็นอันดับของตัวเองเทียบร้านในภาคเดียวกัน (ไม่เปิดชื่อร้านอื่น)", from: "ไอเดียตัวอย่าง", role: "area" },
  { text: "แจ้งเตือนวันเกิดพนักงานขายให้ Coach", from: "ไอเดียตัวอย่าง", role: "area" },
  { text: "สรุปยอดรายสัปดาห์ส่งเข้า LINE กลุ่มร้านอัตโนมัติ", from: "ไอเดียตัวอย่าง", role: "dealer" },
];

/** ประวัติปี 2026 (งานที่ขึ้นจริงแล้ว) จากบันทึกโปรเจกต์ (lessons-learned / product-vision) — ใส่ครั้งเดียวด้วย scripts/seed-roadmap-2026.mjs
    วันที่ที่ไม่มีบันทึกชัดเจนใส่หมายเหตุ "วันที่โดยประมาณ" ไว้ในรายละเอียด */
type H = Omit<Item, "id" | "slips" | "progress" | "status"> & Partial<Pick<Item, "status" | "progress">>;
const h = (p: H): Omit<Item, "id"> => ({ slips: 0, status: "live", progress: 100, ...p });
const APPROX = "วันที่โดยประมาณ";
export const HISTORY_2026: Omit<Item, "id">[] = [
  h({ title: "Hub ผลประโยชน์ร้านค้า + พนักงานขาย (ข้อ 1 ยอดขายและผลประโยชน์)", detail: `Back Margin, LHS Discount, Commission, BA Profit Share, ยอดขาย, เป้า · ${APPROX}`, kind: "add", stream: 4, roles: ["dealer", "sales"], pillar: 1, start: "2026-10-01", end: "2026-11-15" }),
  h({ title: "Sync ข้อมูลอัตโนมัติ (Google Sheet / SharePoint) + ศูนย์ข้อมูล", detail: "Task Scheduler รอบ gsheet รายชั่วโมง + sharepoint 3 รอบ/วัน", kind: "add", stream: 5, roles: ["admin"], start: "2026-11-08", end: "2026-11-10" }),
  h({ title: "บัญชีจริงร้านค้า / Area / Coach + เปลี่ยนรหัสครั้งแรก", kind: "add", stream: 5, roles: ["dealer", "area", "admin"], start: "2026-11-12", end: "2026-11-12" }),
  h({ title: "บัญชีพนักงานขาย SE รายคน", detail: "ชื่อผู้ใช้ = รหัสพนักงาน · 61 คนแรก", kind: "add", stream: 5, roles: ["sales"], start: "2026-11-18", end: "2026-11-18" }),
  h({ title: "BOQ สินค้า DECAAR (ฟอร์ม + Flow ห้องแบบ + ใบเสนอราคา / Win-Loss)", kind: "add", stream: 3, roles: ["sales", "designer", "marketing"], pillar: 3, start: "2026-11-18", end: "2026-11-20" }),
  h({ title: "ระบบขอคืนเงินลูกค้า (WHT / เต็มจำนวน / บางส่วน)", detail: "SE → ผู้อนุมัติ → Finance → บัญชี · เปิดใช้จริง 23 พ.ย. 69", kind: "add", stream: 2, roles: ["sales", "area", "finance"], pillar: 3, start: "2026-11-20", end: "2026-11-23" }),
  h({ title: "ข้อสอบ Competency SE (ระบบสอบ + ความคืบหน้า + Top Rank)", detail: "รอเติมข้อที่ขาด แล้วเปิดใช้จริงในแผน 2027", kind: "add", stream: 5, roles: ["sales", "area"], pillar: 4, start: "2026-11-23", end: "2026-11-24", status: "doing", progress: 90 }),
  h({ title: "ติดตามการตรวจประเมินร้าน: Coach / Area กดไม่ตรวจร้านพร้อมสาเหตุ", kind: "improve", stream: 1, roles: ["area"], pillar: 2, start: "2026-11-24", end: "2026-11-24" }),
  h({ title: "เครื่องมือช่วยขาย (การ์ดหน้าหลัก จาก Google Sheet)", kind: "add", stream: 3, roles: ["sales", "area", "dealer"], pillar: 3, start: "2026-11-27", end: "2026-11-27" }),
  h({ title: "ติดตาม Lead Online (CRM)", kind: "add", stream: 2, roles: ["dealer", "sales", "area"], pillar: 2, start: "2026-11-29", end: "2026-11-29" }),
  h({ title: "น้องเลขา (สรุปงานเช้านี้ + FAQ + ถามผู้ดูแล)", kind: "add", stream: 2, roles: ["dealer", "sales", "area", "admin"], pillar: 3, start: "2026-11-29", end: "2026-11-29" }),
  h({ title: "Timeline ลูกค้า (Rudy / BA / NEO)", kind: "add", stream: 2, roles: ["dealer", "sales", "area"], pillar: 2, start: "2026-11-29", end: "2026-12-02" }),
  h({ title: "ดูในฐานะผู้ใช้ (Admin view-as)", kind: "add", stream: 2, roles: ["admin"], start: "2026-12-01", end: "2026-12-01" }),
  h({ title: "สัดส่วนผู้ประเมิน Cust Sat (HE / SCG Home)", kind: "add", stream: 1, roles: ["dealer", "area"], pillar: 4, start: "2026-12-02", end: "2026-12-02" }),
  h({ title: "HSE Rewarding H2/2026 (คำนวณ + รอบตรวจสอบ)", detail: "ร้านค้ายังไม่เห็น รอเผยแพร่ในแผน 2027", kind: "add", stream: 4, roles: ["admin", "area"], pillar: 1, start: "2026-12-02", end: "2026-12-03", status: "doing", progress: 80 }),
  h({ title: "ที่อยู่ + แผนที่ร้าน", kind: "add", stream: 1, roles: ["admin", "head", "area"], pillar: 1, start: "2026-12-03", end: "2026-12-03" }),
  h({ title: "วางแผนการผลิตจากใบเสนอราคา Speedy (ทดลอง)", kind: "add", stream: 1, roles: ["production", "admin"], pillar: 1, start: "2026-12-05", end: "2026-12-08", status: "doing", progress: 60 }),
  h({ title: "ยอดขายและเป้า (Admin / หัวหน้า Area / Area / Coach)", kind: "add", stream: 1, roles: ["admin", "head", "area"], pillar: 1, start: "2026-12-08", end: "2026-12-08" }),
  h({ title: "ห้องคุยงาน BOQ (1 งาน = 1 ห้อง)", kind: "add", stream: 3, roles: ["sales", "designer", "marketing"], pillar: 2, start: "2026-12-09", end: "2026-12-09" }),
  h({ title: "กระดิ่งแจ้งเตือนในแอป (บันทึกทุก push)", kind: "add", stream: 2, roles: ["dealer", "sales", "area", "admin"], pillar: 2, start: "2026-12-09", end: "2026-12-09" }),
  h({ title: "กระดาน / ออฟฟิศ ของคืนเงินและ BOQ", kind: "add", stream: 2, roles: ["area", "finance", "designer", "admin"], pillar: 2, start: "2026-12-10", end: "2026-12-11" }),
  h({ title: "ใบเสนอราคาแจ้งแผนผลิต (ใบเสนอราคา Speedy · ทีมขายแจ้งผลิต)", kind: "add", stream: 1, roles: ["sales", "area", "production"], pillar: 2, start: "2026-12-11", end: "2026-12-11" }),
  h({ title: "คืนเงิน: สาเหตุแบบเลือก + ใบส่งมอบงาน + ปุ่มติดตามพัสดุ", kind: "improve", stream: 2, roles: ["sales", "finance"], pillar: 3, start: "2026-12-11", end: "2026-12-11" }),
  h({ title: "Project Timeline (หน้านี้)", kind: "add", stream: 2, roles: ["admin"], start: "2026-12-14", end: "2026-12-14" }),
];
