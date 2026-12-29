/* ข้อมูลสมมติสำหรับ Mock แบบฟอร์มแจ้งขอคืนเงิน (ไม่บันทึกลงระบบจริง) */

export type RefundType = "wht" | "full" | "partial";
export type CustType = "company" | "person";
export type JobGroup = "roof" | "metal" | "smart";
export type Status =
  | "pending_approval" // รอผู้อนุมัติ
  | "returned" // ตีกลับให้แก้
  | "pending_finance" // รอ Finance รับงาน
  | "finance_working" // Finance กำลังตรวจเอกสาร
  | "finance_returned" // Finance แจ้งกลับให้ทีมขายแก้ (แก้แล้วต้องให้ผู้อนุมัติอนุมัติใหม่)
  | "pending_transfer" // รอบัญชีโอนเงิน
  | "transferred" // โอนแล้ว รอแจ้งลูกค้า
  | "closed" // ปิดงาน
  | "rejected" // ไม่อนุมัติ (ปิดคำขอ)
  | "cancelled";

export const REFUND_TYPES: { key: RefundType; label: string; desc: string; icon: string }[] = [
  { key: "wht", label: "คืนภาษีหัก ณ ที่จ่าย", desc: "ลูกค้าชำระเต็มจำนวน แล้วส่งหนังสือรับรองหัก ณ ที่จ่ายมาภายหลัง", icon: "receipt_long" },
  { key: "full", label: "คืนเต็มจำนวน", desc: "ลูกค้ายกเลิกงานทั้งหมด", icon: "cancel" },
  { key: "partial", label: "คืนบางส่วน", desc: "ลูกค้ายกเลิกงานบางส่วน / ลดขอบเขตงาน", icon: "content_cut" },
];
export const JOB_GROUPS: { key: JobGroup; label: string }[] = [
  { key: "roof", label: "Roof Installation" },
  { key: "metal", label: "Metal Roof" },
  { key: "smart", label: "Smart Solution" },
];
export const CUST_TYPES: { key: CustType; label: string }[] = [
  { key: "company", label: "นิติบุคคล" },
  { key: "person", label: "บุคคลธรรมดา" },
];
export const BANKS = ["กสิกรไทย", "ไทยพาณิชย์", "กรุงเทพ", "กรุงไทย", "กรุงศรีอยุธยา", "ทหารไทยธนชาต", "ออมสิน", "ธ.ก.ส.", "ยูโอบี", "ซีไอเอ็มบี ไทย", "เกียรตินาคินภัทร", "แลนด์ แอนด์ เฮ้าส์", "อื่นๆ"];

/** เอกสารแนบ: key, ชื่อ, คำอธิบาย ; ตัวจริง = ต้องส่งทางพัสดุด้วย */
export type DocKey = "wht_cert" | "company_cert" | "id_card" | "bookbank" | "slip" | "receipt";
export const DOC_META: Record<DocKey, { label: string; hint: string }> = {
  wht_cert: { label: "หนังสือรับรองการหักภาษี ณ ที่จ่าย (ฉบับจริง)", hint: "ระบุยอดถูกต้อง พร้อมประทับตราบริษัท" },
  company_cert: { label: "สำเนาหนังสือรับรองบริษัท / ภ.พ.20", hint: "เซ็นรับรองสำเนาถูกต้อง พร้อมลงลายมือชื่อ" },
  id_card: { label: "สำเนาบัตรประจำตัวประชาชน", hint: "เซ็นรับรองสำเนาถูกต้อง พร้อมลงลายมือชื่อ" },
  bookbank: { label: "สำเนา Book bank", hint: "เซ็นรับรองสำเนาถูกต้อง ชื่อบัญชีตรงกับชื่อลูกค้า" },
  slip: { label: "สลิปโอนเงินที่ลูกค้าชำระ", hint: "หลักฐานการชำระเงินของลูกค้า" },
  receipt: { label: "ใบเสร็จรับเงิน (CSD)", hint: "ใบเสร็จที่ออกให้ลูกค้า" },
};
/** เอกสารที่ต้องใช้ตามประเภทคำขอ (ตามที่ผู้ใช้กำหนด 20 พ.ย. 69) */
/** คำอธิบายใต้ชื่อเอกสาร (บางรายการต่างกันตามประเภทคำขอ) */
export function docHint(key: DocKey, type: RefundType | ""): string {
  if (key === "bookbank" && type === "wht") return "เซ็นรับรองสำเนาถูกต้อง ใช้ชื่อเดียวกันที่ระบุในเอกสารหักภาษี ณ ที่จ่าย";
  return DOC_META[key].hint;
}
export function requiredDocs(type: RefundType, cust: CustType): DocKey[] {
  if (type === "wht") return ["wht_cert", "company_cert", "bookbank", "slip", "receipt"];
  return cust === "company" ? ["company_cert", "bookbank", "slip", "receipt"] : ["id_card", "bookbank", "slip", "receipt"];
}

export const AREAS = [
  { id: "a1", name: "ธรรมนูญ แสงพุ่มพงษ์ (หน่อง)", title: "ผจก.HSE_N" },
  { id: "a2", name: "สมภพ เนติชนารัตน์ (ภพ)", title: "ผจก.HSE_NE" },
  { id: "a3", name: "อนุชิต แย้มขำ (แดง)", title: "ผจก.HSE_M" },
  { id: "a4", name: "มนัสชัย บุญฑาทิพย์ (นัส)", title: "ผจก.HSE_W&E" },
  { id: "a5", name: "ภิญญดา บุญเลิศ (แอ๋ม)", title: "ผจก.SH_E" },
  { id: "a6", name: "ชุลีพร ทรัพย์เพิ่ม (อาร์มี่)", title: "ผจก.HSE_S1" },
  { id: "a7", name: "ชาญณรงค์ วงค์พรหมสาย (บุ๋ม)", title: "ผจก.HSE_S2" },
];
/** งาน Metal Roof อนุมัติโดยผู้อนุมัติคนเดียวเสมอ (ผู้ใช้กำหนด 20 พ.ย. 69) */
export const METAL_AREA = { id: "metal", name: "นวพล ศิริสรรหิรัญ (แบงค์)", title: "Area Metal Roof", email: "approver.metal@example.com", phone: "08X-XXX-XXXX" };
export const SMART_HEAD = { id: "smart", name: "ภควันต์ ประคงบุญ (แบค)", title: "Head of Smart Solutions Business" };
export const FINANCE = [
  { id: "f1", name: "พัสกร บุญญานุวัตร (แซม)" },
  { id: "f2", name: "จรรย์จุฑา พันธนิตย์ (แก่น)" },
  { id: "f3", name: "อณัญญา ปาติสัตย์ (หญิง)" },
];
export const ACCOUNTING = { name: "บุษบาศ ซื่อสัตย์", email: "accounting@example.com" };
export const DOC_ADDRESS = [
  "คุณบุษบาศ ซื่อสัตย์ (บัญชี LHS) โทร. 02-XXX-XXXX",
  "อาคาร 17 ชั้น 2 สำนักงานใหญ่บางซื่อ บริษัท เอสซีจี ลิฟวิ่ง แอนด์ เฮ้าส์ซิ่ง โซลูชั่น จำกัด",
  "1 ถนนปูนซิเมนต์ไทย แขวงบางซื่อ เขตบางซื่อ กรุงเทพมหานคร 10800",
];
export const CARRIERS = ["ไปรษณีย์ไทย (EMS)", "Kerry Express", "Flash Express", "J&T Express", "แมสเซนเจอร์ภายใน", "อื่นๆ"];

/** ผู้ขอสมมติ: SE ร้านตัวแทน (มี Area อัตโนมัติ) / พนักงานขายหน่วยงานอื่น (เลือกผู้อนุมัติเอง) */
export const MOCK_REQUESTERS = {
  dealer: { name: "สมชาย ใจดี", email: "somchai@example.com", phone: "081-111-2222", unit: "บ.ตัวอย่างวัสดุก่อสร้าง จก. (ร้านตัวแทน HE)", areaId: "a1" },
  other: { name: "อลิสา มีสุข", email: "alisa@example.com", phone: "082-333-4444", unit: "ทีมขาย Roof Installation B2B ภาคตะวันออก", areaId: null as string | null },
};

export interface Doc { key: DocKey; file: string | null }
export interface EventItem { at: string; by: string; text: string; tone?: "ok" | "warn" | "bad" }
export interface Refund {
  id: string;
  createdAt: string;
  requester: { name: string; email: string; phone: string; unit: string; dealer: boolean };
  group: JobGroup;
  type: RefundType;
  projectNo: string;
  soNo: string;
  receiptNo: string;
  projectName: string;
  cust: { type: CustType; name: string; taxId: string; branch: string; phone: string };
  paidAmount: number;
  whtBase: number | null;
  whtRate: number | null;
  refundAmount: number;
  cancelDetail: string;
  reason: string;
  bank: { bank: string; accountNo: string; accountName: string };
  docs: Doc[];
  customerSendsDirect: boolean;
  parcel: { carrier: string; tracking: string; sentAt: string; by: "se" | "customer" } | null;
  approver: { id: string; name: string; title: string };
  approvedAt: string | null;
  financeBy: string | null;
  financeDoneAt: string | null;
  financeRef: string;
  /** Finance แจ้งกลับครั้งล่าสุด (รายการที่ผิด/ขาด + ข้อความ) ; null = ยังไม่เคย */
  financeIssue: { items: string[]; text: string; at: string } | null;
  /** รอบของคำขอ (เพิ่มทุกครั้งที่ทีมขายแก้แล้วส่งใหม่หลัง Finance แจ้งกลับ) */
  round: number;
  docsReceivedAt: string | null;
  transferDate: string | null;
  /** ใบเสร็จ/ใบกำกับภาษีฉบับแก้ไขที่บัญชีแนบ (เฉพาะคืนภาษีหัก ณ ที่จ่าย, ไม่บังคับ) */
  revisedReceipt: string | null;
  customerInformedAt: string | null;
  status: Status;
  events: EventItem[];
}

export const STATUS_META: Record<Status, { label: string; cls: string }> = {
  pending_approval: { label: "รออนุมัติ", cls: "bg-amber-100 text-amber-800" },
  returned: { label: "ตีกลับให้แก้", cls: "bg-orange-100 text-orange-800" },
  pending_finance: { label: "รอ Finance รับงาน", cls: "bg-sky-100 text-sky-800" },
  finance_working: { label: "Finance กำลังตรวจ", cls: "bg-indigo-100 text-indigo-800" },
  finance_returned: { label: "Finance แจ้งแก้ไข", cls: "bg-rose-100 text-rose-800" },
  pending_transfer: { label: "รอบัญชีโอนเงิน", cls: "bg-violet-100 text-violet-800" },
  transferred: { label: "โอนแล้ว · รอแจ้งลูกค้า", cls: "bg-emerald-100 text-emerald-800" },
  closed: { label: "ปิดงาน", cls: "bg-slate-200 text-slate-700" },
  rejected: { label: "ไม่อนุมัติ", cls: "bg-red-100 text-red-700" },
  cancelled: { label: "ยกเลิก", cls: "bg-slate-100 text-slate-500" },
};
export const STEPS = ["ส่งคำขอ", "อนุมัติ", "Finance", "บัญชีโอนเงิน", "แจ้งลูกค้า"];
export function stepIndex(s: Status): number {
  return { pending_approval: 1, returned: 0, finance_returned: 0, pending_finance: 2, finance_working: 2, pending_transfer: 3, transferred: 4, closed: 5, rejected: 1, cancelled: 0 }[s];
}
/** รายการที่ Finance ตรวจ (ใช้เป็นตัวเลือกตอนแจ้งกลับ) — เอกสารตามประเภทคำขอ + ข้อมูลในฟอร์ม */
export const FINANCE_CHECKS: { key: string; label: string }[] = [
  { key: "amount", label: "ยอดเงินที่ขอคืนไม่ถูกต้อง / ไม่ตรงกับเอกสาร" },
  { key: "bank", label: "บัญชีรับเงินคืน (ชื่อ / เลขบัญชี) ไม่ตรงกับ Book bank" },
  { key: "customer", label: "ข้อมูลลูกค้า / เลขผู้เสียภาษีไม่ถูกต้อง" },
  { key: "project", label: "เลข Project / SO / ใบเสร็จไม่ถูกต้อง" },
  { key: "reason", label: "สาเหตุการคืนเงินไม่ชัดเจน" },
];
/** SLA ตามภาพ Flow (วันทำการ) */
export const SLA = { approval: 0, finance: 3, accounting: 7 };

export const baht = (n: number) => "฿" + n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const dateTh = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "-");
export const timeTh = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const typeLabel = (t: RefundType) => REFUND_TYPES.find((x) => x.key === t)!.label;
export const groupLabel = (g: JobGroup) => JOB_GROUPS.find((x) => x.key === g)!.label;
export const maskAcc = (s: string) => (s.length > 4 ? "xxx-x-x" + s.slice(-4) : s);

const D = (d: string) => new Date(d + ":00+07:00").toISOString();
const area1 = { ...AREAS[0] };
const fullDocs = (keys: DocKey[]) => keys.map((key) => ({ key, file: `${key}.pdf` }));
const base = MOCK_REQUESTERS.dealer;

export function seedRefunds(): Refund[] {
  return [
    {
      id: "RF-2611-0005", createdAt: D("2026-11-18T10:20"),
      requester: { ...base, dealer: true }, group: "metal", type: "partial",
      projectNo: "RD256910300512", soNo: "", receiptNo: "CSD-LH-BPM-261100180", projectName: "หลังคาเมทัลชีท โกดังคุณ Bob",
      cust: { type: "person", name: "Bob Lee", taxId: "3100500123456", branch: "", phone: "086-222-3344" },
      paidAmount: 156000, whtBase: null, whtRate: null, refundAmount: 39000, cancelDetail: "ยกเลิกส่วนต่อเติมด้านหลัง 1 ช่วง", reason: "ลูกค้าลดขอบเขตงาน",
      bank: { bank: "กรุงศรีอยุธยา", accountNo: "3332221110", accountName: "Bob Lee" },
      docs: fullDocs(requiredDocs("partial", "person")), customerSendsDirect: false,
      parcel: { carrier: "ไปรษณีย์ไทย (EMS)", tracking: "EF987654321TH", sentAt: D("2026-11-18T16:00"), by: "se" },
      approver: { ...METAL_AREA }, approvedAt: D("2026-11-18T11:05"), financeBy: "f1", financeDoneAt: null, financeRef: "", docsReceivedAt: null, transferDate: null, revisedReceipt: null,
      financeIssue: { items: ["bookbank", "amount"], text: "สำเนา Book bank ไม่ได้เซ็นรับรองสำเนา และยอดคืนในฟอร์ม 39,000 ไม่ตรงกับบันทึกที่แนบ (36,500)", at: D("2026-11-19T14:10") },
      round: 1, customerInformedAt: null,
      status: "finance_returned",
      events: [
        { at: D("2026-11-18T10:20"), by: base.name, text: "ส่งคำขอคืนบางส่วน ฿39,000.00" },
        { at: D("2026-11-18T11:05"), by: METAL_AREA.name, text: "อนุมัติ", tone: "ok" },
        { at: D("2026-11-18T16:00"), by: base.name, text: "ส่งเอกสารตัวจริง ไปรษณีย์ไทย (EMS) EF987654321TH" },
        { at: D("2026-11-19T09:30"), by: FINANCE[0].name, text: "รับงาน" },
        { at: D("2026-11-19T14:10"), by: FINANCE[0].name, text: "แจ้งกลับให้แก้ไข: สำเนา Book bank ไม่ได้เซ็นรับรองสำเนา และยอดคืนในฟอร์มไม่ตรงกับบันทึกที่แนบ", tone: "warn" },
      ],
    },
    {
      id: "RF-2611-0004", createdAt: D("2026-11-20T09:15"),
      requester: { ...base, dealer: true }, group: "roof", type: "wht",
      projectNo: "RD256910150321", soNo: "RD256910150321004", receiptNo: "CSD-LH-BPM-261100212", projectName: "โกดังสินค้า บจก.สมมติการค้า",
      cust: { type: "company", name: "บริษัท สมมติการค้า จำกัด", taxId: "0105561234567", branch: "สำนักงานใหญ่", phone: "02-111-2233" },
      paidAmount: 428000, whtBase: 400000, whtRate: 3, refundAmount: 12000, cancelDetail: "", reason: "ลูกค้าชำระเต็มจำนวน แล้วหักภาษี ณ ที่จ่าย 3% ภายหลัง",
      bank: { bank: "กสิกรไทย", accountNo: "1234567890", accountName: "บริษัท สมมติการค้า จำกัด" },
      docs: fullDocs(requiredDocs("wht", "company")), customerSendsDirect: false, parcel: null,
      approver: area1, approvedAt: null, financeBy: null, financeDoneAt: null, financeRef: "", docsReceivedAt: null, transferDate: null, revisedReceipt: null, financeIssue: null, round: 1, customerInformedAt: null,
      status: "pending_approval",
      events: [{ at: D("2026-11-20T09:15"), by: base.name, text: "ส่งคำขอคืนภาษีหัก ณ ที่จ่าย ฿12,000.00" }],
    },
    {
      id: "RF-2611-0003", createdAt: D("2026-11-17T14:02"),
      requester: { ...base, dealer: true }, group: "roof", type: "full",
      projectNo: "RD256910280877", soNo: "RD256910280877002", receiptNo: "CSD-LH-BPM-261100145", projectName: "บ้านคุณ John (มุงหลังคาใหม่)",
      cust: { type: "person", name: "John Smith", taxId: "1100700123456", branch: "", phone: "089-555-6677" },
      paidAmount: 85600, whtBase: null, whtRate: null, refundAmount: 85600, cancelDetail: "ยกเลิกงานทั้งหมด", reason: "ลูกค้าเปลี่ยนแผนก่อสร้าง ยังไม่เริ่มงาน",
      bank: { bank: "ไทยพาณิชย์", accountNo: "4561237890", accountName: "John Smith" },
      docs: fullDocs(requiredDocs("full", "person")), customerSendsDirect: false,
      parcel: { carrier: "ไปรษณีย์ไทย (EMS)", tracking: "EF123456789TH", sentAt: D("2026-11-17T16:30"), by: "se" },
      approver: area1, approvedAt: D("2026-11-17T15:10"), financeBy: "f1", financeDoneAt: null, financeRef: "", docsReceivedAt: D("2026-11-19T10:20"), transferDate: null, revisedReceipt: null, financeIssue: null, round: 1, customerInformedAt: null,
      status: "finance_working",
      events: [
        { at: D("2026-11-17T14:02"), by: base.name, text: "ส่งคำขอคืนเต็มจำนวน ฿85,600.00" },
        { at: D("2026-11-17T15:10"), by: area1.name, text: "อนุมัติ", tone: "ok" },
        { at: D("2026-11-17T16:30"), by: base.name, text: "ส่งเอกสารตัวจริง ไปรษณีย์ไทย (EMS) EF123456789TH" },
        { at: D("2026-11-18T09:05"), by: FINANCE[0].name, text: "รับงาน" },
        { at: D("2026-11-19T10:20"), by: ACCOUNTING.name, text: "ได้รับเอกสารตัวจริงแล้ว", tone: "ok" },
      ],
    },
    {
      id: "RF-2611-0002", createdAt: D("2026-11-12T10:40"),
      requester: { ...MOCK_REQUESTERS.other, dealer: false }, group: "smart", type: "partial",
      projectNo: "RD256909300455", soNo: "", receiptNo: "CSD-LH-261100078", projectName: "ติดตั้งระบบระบายอากาศ อาคารสำนักงาน",
      cust: { type: "company", name: "บริษัท ตัวอย่างพร็อพเพอร์ตี้ จำกัด", taxId: "0105559876543", branch: "สาขาที่ 00002", phone: "02-999-8877" },
      paidAmount: 214000, whtBase: null, whtRate: null, refundAmount: 53500, cancelDetail: "ยกเลิก 1 จาก 4 จุดติดตั้ง (ชั้น 3)", reason: "ลูกค้าลดขอบเขตงาน",
      bank: { bank: "กรุงเทพ", accountNo: "7778889990", accountName: "บริษัท ตัวอย่างพร็อพเพอร์ตี้ จำกัด" },
      docs: fullDocs(requiredDocs("partial", "company")), customerSendsDirect: false,
      parcel: { carrier: "Kerry Express", tracking: "KEX0098765432", sentAt: D("2026-11-12T17:00"), by: "se" },
      approver: { ...SMART_HEAD }, approvedAt: D("2026-11-12T13:20"), financeBy: "f2", financeDoneAt: D("2026-11-14T11:00"), financeRef: "JV-LH-261100512", docsReceivedAt: D("2026-11-14T09:30"), transferDate: null, revisedReceipt: null, financeIssue: null, round: 1, customerInformedAt: null,
      status: "pending_transfer",
      events: [
        { at: D("2026-11-12T10:40"), by: MOCK_REQUESTERS.other.name, text: "ส่งคำขอคืนบางส่วน ฿53,500.00" },
        { at: D("2026-11-12T13:20"), by: SMART_HEAD.name, text: "อนุมัติ", tone: "ok" },
        { at: D("2026-11-12T17:00"), by: MOCK_REQUESTERS.other.name, text: "ส่งเอกสารตัวจริง Kerry Express KEX0098765432" },
        { at: D("2026-11-13T08:45"), by: FINANCE[1].name, text: "รับงาน" },
        { at: D("2026-11-14T09:30"), by: ACCOUNTING.name, text: "ได้รับเอกสารตัวจริงแล้ว", tone: "ok" },
        { at: D("2026-11-14T11:00"), by: FINANCE[1].name, text: "ดำเนินการในระบบแล้ว · JV-LH-261100512", tone: "ok" },
      ],
    },
    {
      id: "RF-2611-0001", createdAt: D("2026-11-05T11:00"),
      requester: { ...base, dealer: true }, group: "roof", type: "wht",
      projectNo: "RD256909120110", soNo: "RD256909120110002", receiptNo: "CSD-LH-BPM-261100031", projectName: "อาคารพาณิชย์ 3 คูหา",
      cust: { type: "company", name: "ห้างหุ้นส่วนจำกัด สมมติก่อสร้าง", taxId: "0103558765432", branch: "สำนักงานใหญ่", phone: "038-123-456" },
      paidAmount: 160500, whtBase: 150000, whtRate: 3, refundAmount: 4500, cancelDetail: "", reason: "ลูกค้าชำระเต็มจำนวน แล้วหักภาษี ณ ที่จ่าย 3% ภายหลัง",
      bank: { bank: "กรุงไทย", accountNo: "9876543210", accountName: "ห้างหุ้นส่วนจำกัด สมมติก่อสร้าง" },
      docs: fullDocs(requiredDocs("wht", "company")), customerSendsDirect: true,
      parcel: { carrier: "Flash Express", tracking: "TH0123456789A", sentAt: D("2026-11-05T15:00"), by: "customer" },
      approver: area1, approvedAt: D("2026-11-05T11:30"), financeBy: "f3", financeDoneAt: D("2026-11-07T10:00"), financeRef: "JV-LH-261100120", docsReceivedAt: D("2026-11-07T09:00"), transferDate: "2026-11-13", revisedReceipt: null, financeIssue: null, round: 1, customerInformedAt: null,
      status: "transferred",
      events: [
        { at: D("2026-11-05T11:00"), by: base.name, text: "ส่งคำขอคืนภาษีหัก ณ ที่จ่าย ฿4,500.00" },
        { at: D("2026-11-05T11:30"), by: area1.name, text: "อนุมัติ", tone: "ok" },
        { at: D("2026-11-05T15:00"), by: base.name, text: "ลูกค้าส่งเอกสารตรงให้บัญชี Flash Express TH0123456789A" },
        { at: D("2026-11-06T09:00"), by: FINANCE[2].name, text: "รับงาน" },
        { at: D("2026-11-07T09:00"), by: ACCOUNTING.name, text: "ได้รับเอกสารตัวจริงแล้ว", tone: "ok" },
        { at: D("2026-11-07T10:00"), by: FINANCE[2].name, text: "ดำเนินการในระบบแล้ว · JV-LH-261100120", tone: "ok" },
        { at: D("2026-11-13T14:00"), by: ACCOUNTING.name, text: "โอนเงินคืนแล้ว วันที่ 13 พ.ย. 69", tone: "ok" },
      ],
    },
  ];
}
