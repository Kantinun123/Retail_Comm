/* แจ้งทำแบบประมาณการ Model GT — ค่าคงที่ที่ใช้ร่วม client + server (ย้ายมาจาก Mock) */
export const FEE = 2500; // ค่าทำแบบมาตรฐาน (รวม VAT)
export const SLA_DAYS = 5; // ประมาณการไม่เกิน 5 วันทำการ


export type Status = "draft" | "pending_shop" | "waiting" | "working" | "returned" | "rejected" | "sa_wait" | "sa_doing" | "closed" | "billed" | "cancelled";
export const STATUS_META: Record<Status, { label: string; cls: string }> = {
  draft: { label: "ผู้บริหารร้านตีกลับ รอพนักงานแก้ไข", cls: "bg-orange-100 text-orange-800" },
  pending_shop: { label: "รอผู้บริหารร้านอนุมัติ", cls: "bg-yellow-100 text-yellow-800" },
  waiting: { label: "รอ SE รับงาน", cls: "bg-amber-100 text-amber-800" },
  working: { label: "SE กำลังทำแบบ", cls: "bg-sky-100 text-sky-800" },
  rejected: { label: "SE ปฏิเสธ", cls: "bg-rose-100 text-rose-700" },
  sa_wait: { label: "รอ Sale Admin ตรวจเอกสาร", cls: "bg-violet-100 text-violet-800" },
  sa_doing: { label: "ดาวน์โหลดแล้ว · กำลังทำใน Rudy", cls: "bg-fuchsia-100 text-fuchsia-800" },
  closed: { label: "จบงาน · รอวางบิล", cls: "bg-emerald-100 text-emerald-800" },
  billed: { label: "วางบิลแล้ว", cls: "bg-slate-200 text-slate-600" },
  returned: { label: "ตีกลับ รอร้านแก้ไข", cls: "bg-orange-100 text-orange-800" },
  cancelled: { label: "ยกเลิก", cls: "bg-slate-200 text-slate-500" },
};


export const HBF = [
  "บริษัท มาสเตอร์ แปลน 101 จำกัด", "บริษัท ดับบลิวเฮ้าส์ จำกัด", "บริษัท อาร์ต เทค โฮม จำกัด", "บริษัท พีดี สยามซัพพลาย แอนด์ เซอร์วิส จำกัด",
  "บริษัท แอดวานซ์ โฮม จำกัด", "บริษัท ดิเอ็มเพอร์เรอร์ จำกัด", "บริษัท ไวด์เฮ้าส์ ดีไซน์ แอนด์ บิลด์ จำกัด", "บริษัท ช.ฤกษ์ โฮม บิวเดอร์ จำกัด",
  "บริษัท บีเฮ้าส์ จำกัด", "บริษัท โอดีไซน์ สไตล์ ดีดี จำกัด", "บริษัท เค โฮม คอนสตรัคชั่น จำกัด", "บริษัท เอ็น เอส - แปลน อาร์คิเทคท์ ดีไซน์ 1999 จำกัด",
  "บริษัท บ้านรักษ์ คอนสตรัคชั่น จำกัด", "บริษัท ช่างเบลก่อสร้าง จำกัด", "บริษัท คำแสน คอนสตรัคชั่น เชียงใหม่ จำกัด", "บริษัท สตรองแลนด์ จำกัด",
  "บริษัท โชคสัมฤทธิ์ ยอดการก่อสร้าง จำกัด", "บริษัท ธาริณี ปาร์ค จำกัด", "บริษัท สินจรูญ ก่อสร้าง จำกัด",
];
export const SEA_OPTS = ["น้อยกว่า 2 กม.", "2 - 5 กม.", "มากกว่า 5 กม."];
export const TERRAINS = ["A หลังคาทั่วไป พื้นที่ทั่วไป", "B หลังคาซับซ้อน / อาคารใหญ่ / โค้งโอบลม", "C สันหลังคาเกิน 18 ม. / หน้าผา เนินเขา", "D อาคารไม่มีฝ้าเพดาน"];
/** บริการที่เลือกไว้ (เลือกได้หลายข้อ) */
export const SERVICES = ["ประมาณการเฉพาะสินค้า", "ประมาณการ (เหมามุง)", "ประมาณการ Solution", "Truss"] as const;
export const SVC_PRODUCT = ["อื่นๆ... (เฉพาะรายการสินค้า กระเบื้อง+อุปกรณ์)", "เฉพาะค่าแรงติดตั้ง กระเบื้องหลังคา", "เฉพาะค่าแรงติดตั้ง โครงหลังคาสำเร็จรูป"];
export const SVC_LUMP = ["Standard Roof ประกัน ติดตั้ง 2-5 ปี (เหมามุง)"];
export const SVC_LUMP_SUB = ["มุง+ติดตั้งแป+เชิงชาย", "มุง+ไม่ติดตั้งแป", "Truss+แป+ไม้เชิงชาย", "อะเสเหล็กกัลวาไนซ์SCG", "อะเสเหล็กดำ"];
export const SVC_SOLUTION = ["Complete Roof ประกัน ติดตั้ง 5 ปี (โครงทรัส+ มุง) อุปกรณ์ SCG", "Value Roof ประกันติดตั้ง 2 ปี (โครงทรัส+ มุง)อุปกรณ์ C-Co", "Marine Grade ประกันติดตั้ง 10 ปี (อุปกรณ์หลังคาสแตนเลส )"];
export const SOLAR_OPTS = ["ไม่มี", "มี"];
export const HEAT_OPTS = ["ไม่ใช้", "แผ่นสะท้อนความร้อน", "Ultra Cool InnoGreen"];
export const FASCIA_OPTS = ["6\"&8\"", "ซีชาแนล 150 มม", "ซีชาแนล 220 มม", "Prompt", "Onepiece", "รุ่นชัวร์"];


export const RET_DATA = ["ชื่อ / เบอร์ลูกค้า", "ชื่อโครงการ / ที่อยู่หน้างาน", "ลิงค์โลโคชั่น (Google Map)", "ประเภทลูกค้า / Home Builder Focus", "บริการที่ต้องการ / ตัวเลือกย่อย", "กระเบื้อง / รุ่น / สี", "วัสดุกันความร้อน / ไม้เชิงชาย"];
export const RET_DOCS = ["แบบแปลนหลังคา", "แบบแปลนพื้นชั้น 1-2", "แบบรูปด้าน, รูปตัด", "แบบ Detail พิเศษ", "แนบผิดไฟล์ / เปิดไม่ได้"];

/** ช่องแนบแบบแปลน (kind ใน gt_files) */
export const PLAN_SLOTS = [
  { key: "roof", kind: "plan_roof", label: "แบบแปลนหลังคา", req: true },
  { key: "floor", kind: "plan_floor", label: "แบบแปลนพื้นชั้น 1-2", req: true },
  { key: "elev", kind: "plan_elev", label: "แบบรูปด้าน, รูปตัด", req: true },
  { key: "detail", kind: "plan_detail", label: "แบบ Detail พิเศษ", req: false },
] as const;
export const PLAN_KINDS: string[] = PLAN_SLOTS.map((p) => p.kind);
export const RUDY_RE = /^https:\/\/roof\.merudy\.com\/#\/[a-z_]+\/\d+(\/[a-z_]+)?\/?$/i;
export const normRudy = (s: string) => { const v = s.trim(); if (!v) return ""; return /^https?:\/\//i.test(v) ? v.replace(/^http:\/\//i, "https://") : `https://${v}`; };
export const GT_ROLE_LABEL: Record<string, string> = { gt_se: "SE ณุ", sale_admin: "Sale Admin", area: "Area", gt_billing: "วางบิล", admin: "Admin", dealer: "ร้าน" };
/** ยอดตามใบเสนอราคา: ค่าทำแบบรวม VAT -> ก่อน VAT + VAT 7% (ใช้โค้ด = ส่วนลด 100%) */
export function quoteAmounts(fee: number, credit: boolean) {
  const gross = fee || FEE;
  const base = Math.round((gross / 1.07) * 100) / 100;
  const vat = Math.round((gross - base) * 100) / 100;
  return credit ? { base, discount: base, pre: 0, vat: 0, net: 0 } : { base, discount: 0, pre: base, vat, net: Math.round((base + vat) * 100) / 100 };
}
/** วันครบกำหนด = วันที่เริ่มนับ + SLA_DAYS วันทำการ (ไม่นับเสาร์-อาทิตย์ ; ไม่นับวันหยุดราชการ) */
export function dueFrom(iso: string): Date {
  const d = new Date(iso);
  let n = 0;
  while (n < SLA_DAYS) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) n++;
  }
  return d;
}
export const baht = (n: number) => `฿${n.toLocaleString("th-TH")}`;
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const dTh = (iso: string) => { const d = new Date(iso); return `${d.getDate()} ${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`; };
export const dtTh = (iso: string) => { const d = new Date(iso); return `${dTh(iso)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };