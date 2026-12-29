/* ข้อมูลสมมติสำหรับ Mock แบบประเมินความพึงพอใจลูกค้า (ไม่บันทึกลงระบบจริง) */
export const BASE_URL = "https://retail-comm.vercel.app/s/";

export interface MockStore { code: string; name: string; model: "Housing Expert" | "SCG Home" | "GT"; token: string; region: string }
export const STORES: MockStore[] = [
  { code: "5100001", name: "บ.ตัวอย่างวัสดุก่อสร้าง จก.", model: "Housing Expert", token: "K7Q2MX", region: "ภาคนครหลวง" },
  { code: "5102001", name: "ร้านตัวอย่างโฮม (GT)", model: "GT", token: "T9R4WB", region: "ภาคเหนือ" },
  { code: "5102002", name: "ตัวอย่าง SCG Home สาขาตัวอย่าง", model: "SCG Home", token: "H3N8ZD", region: "ภาคอีสาน 1" },
];
export interface MockStaff { rep: string; name: string; storeCode: string }
export const STAFF: MockStaff[] = [
  { rep: "SR0001", name: "Alice (อลิส)", storeCode: "5100001" },
  { rep: "SR0002", name: "John (จอห์น)", storeCode: "5100001" },
  { rep: "SR0003", name: "Bob (บ๊อบ)", storeCode: "5102001" },
];

/** คำถามตามฟอร์ม Google เดิม (คงข้อความเดิมทุกข้อเพื่อเทียบข้อมูลเก่าได้) */
export const PURPOSES = ["ซื้อสินค้าอย่างเดียว", "ซื้อสินค้าพร้อมติดตั้ง", "ออกแบบ", "ถอดแบบประมาณการ", "สอบถามข้อมูล"];
export const PRODUCTS = ["หลังคา (Roof)", "ฝ้า (Ceiling)", "ผนัง (Wall)", "ภูมิทัศน์ภายนอก (Landscape)"];
export const RATING_QS = [
  { key: "welcome", text: "พนักงานขาย ต้อนรับดูแลอย่างสุภาพ เอาใจใส่ และพร้อมให้บริการ" },
  { key: "recommend", text: "พนักงานขาย แนะนำสินค้า/บริการ ได้ตรงตามความต้องการ และงบประมาณของท่าน" },
  { key: "inform", text: "พนักงานขาย แจ้งระยะเวลา, ขั้นตอน และสิ่งที่ท่านต้องดำเนินการอย่างชัดเจน" },
  { key: "ontime", text: "ท่านได้รับบริการภายใน ระยะเวลา ที่แจ้งไว้" },
] as const;
export const ESTIMATE_Q = "ระยะเวลา ถอดแบบ/ประมาณการ มีความเหมาะสม และช่วยให้ท่านตัดสินใจได้ง่ายขึ้น";
export const OVERALL_Q = "ความพึงพอใจโดยรวมในการใช้บริการ";
export const REFER_Q = "หากมีโอกาสจะแนะนำบุคคลอื่นใช้บริการต่อ";

export interface MockJobMatch { type: "Opp" | "Rudy" | "BA" | "DI" | "Odoo" | "BOQ" | "ลิงก์ชำระเงิน"; id: string; label: string; basis: string; conf: "สูง" | "กลาง" | "ต่ำ"; amount?: number }
export interface MockResponse {
  id: string; storeCode: string; rep?: string; at: string; source: "QR ป้ายตั้งโต๊ะ" | "LINE" | "ลิงก์รายงาน";
  purposes: string[]; products: string[]; ratings: Record<string, number>; estimate?: number; overall: number; refer: number;
  impress: string; improve: string; contactOk: boolean; name?: string; phone?: string; jobRef?: string;
  matches: MockJobMatch[];
  vocCase?: { status: "open" | "called" | "closed"; note: string };
}
export const RESPONSES: MockResponse[] = [
  { id: "SV-0007", storeCode: "5100001", rep: "SR0001", at: "27 ธ.ค. 69 10:12", source: "QR ป้ายตั้งโต๊ะ", purposes: ["ซื้อสินค้าพร้อมติดตั้ง"], products: ["หลังคา (Roof)"],
    ratings: { welcome: 5, recommend: 5, inform: 4, ontime: 5 }, estimate: 5, overall: 5, refer: 10, impress: "พนักงานอธิบายละเอียด ช่างมาตรงเวลา", improve: "", contactOk: true, name: "คุณมานะ รักบ้าน", phone: "08X-XXX-1234",
    matches: [
      { type: "Opp", id: "OP202612xxxx01", label: "ติดตั้งหลังคาบ้านใหม่ · ปิดขายแล้ว", basis: "เบอร์ตรงกับ Lead ของร้านนี้ (3 ธ.ค.)", conf: "สูง", amount: 142125 },
      { type: "Rudy", id: "RD2569120xxxxx", label: "ค่าบริการติดตั้ง SCG LHS", basis: "ผูกจาก Opp", conf: "สูง", amount: 142125 },
      { type: "DI", id: "DI-2612-xxxx", label: "กระเบื้องหลังคา + อุปกรณ์ 38 รายการ", basis: "ใบสั่งซื้อวันที่ใกล้เคียง ร้านเดียวกัน", conf: "กลาง", amount: 96400 },
    ] },
  { id: "SV-0006", storeCode: "5100001", rep: "SR0002", at: "26 ธ.ค. 69 16:40", source: "LINE", purposes: ["ถอดแบบประมาณการ"], products: ["ฝ้า (Ceiling)", "ผนัง (Wall)"],
    ratings: { welcome: 4, recommend: 4, inform: 3, ontime: 4 }, estimate: 4, overall: 4, refer: 8, impress: "สุภาพ ตอบเร็ว", improve: "อยากให้แจ้งขั้นตอนหลังได้ใบเสนอราคาให้ชัดกว่านี้", contactOk: false,
    matches: [{ type: "BOQ", id: "BOQ-2612-0003", label: "ถอดแบบฝ้า-ผนัง · ส่ง BOQ แล้ว", basis: "ผูกจากลิงก์รายงาน", conf: "สูง" }], jobRef: "BOQ-2612-0003" },
  { id: "SV-0005", storeCode: "5100001", at: "24 ธ.ค. 69 09:05", source: "QR ป้ายตั้งโต๊ะ", purposes: ["ซื้อสินค้าอย่างเดียว"], products: ["ภูมิทัศน์ภายนอก (Landscape)"],
    ratings: { welcome: 2, recommend: 3, inform: 2, ontime: 2 }, overall: 2, refer: 3, impress: "", improve: "รอสินค้านานเกินที่บอก โทรถามก็ไม่มีใครตอบชัดเจน", contactOk: true, name: "คุณวิไล มีสุข", phone: "08X-XXX-5678",
    matches: [{ type: "Odoo", id: "SO-2612-xxxx", label: "ใบสั่งขาย 6 รายการ (Landscape)", basis: "วันที่ + ร้านตรงกัน · ยืนยันด้วยเลขใบสั่งซื้อที่ลูกค้ากรอก", conf: "กลาง", amount: 18250 }],
    vocCase: { status: "open", note: "" } },
  { id: "SV-0004", storeCode: "5100001", rep: "SR0001", at: "22 ธ.ค. 69 14:30", source: "ลิงก์รายงาน", purposes: ["ซื้อสินค้าพร้อมติดตั้ง"], products: ["หลังคา (Roof)"],
    ratings: { welcome: 5, recommend: 5, inform: 5, ontime: 5 }, estimate: 5, overall: 5, refer: 9, impress: "ประทับใจ Alice มาก ดูแลดีตั้งแต่ต้นจนจบ", improve: "", contactOk: true, name: "คุณสมชาย ตัวอย่าง", phone: "08X-XXX-9012", jobRef: "OP202612xxxx07",
    matches: [{ type: "Opp", id: "OP202612xxxx07", label: "รีโนเวทหลังคา · ปิดขายแล้ว", basis: "ผูกจากลิงก์รายงาน (ไม่ต้องเดา)", conf: "สูง", amount: 210500 }, { type: "BA", id: "BA-Q-26120012", label: "งานติดตั้ง Q-Chang", basis: "ผูกจาก Opp", conf: "สูง", amount: 210500 }] },
  { id: "SV-0003", storeCode: "5102001", rep: "SR0003", at: "21 ธ.ค. 69 11:20", source: "QR ป้ายตั้งโต๊ะ", purposes: ["ซื้อสินค้าอย่างเดียว"], products: ["หลังคา (Roof)", "ผนัง (Wall)"],
    ratings: { welcome: 5, recommend: 4, inform: 4, ontime: 5 }, overall: 5, refer: 9, impress: "ของครบ ราคาดี", improve: "", contactOk: false, matches: [] },
];
export const PURCHASES = [
  { date: "ธ.ค. 69", item: "กระเบื้องหลังคา (ROOF) + อุปกรณ์ติดตั้ง", src: "DI", amount: 96400 },
  { date: "ธ.ค. 69", item: "ค่าบริการติดตั้ง SCG LHS", src: "Rudy", amount: 142125 },
  { date: "ก.ย. 69", item: "ฝ้าและผนัง (CW) 12 รายการ", src: "Odoo", amount: 31800 },
];
export const JOBS_FOR_LINK = [
  { ref: "OP202612xxxx01", kind: "Opp", title: "ติดตั้งหลังคาบ้านใหม่", customer: "คุณมานะ รักบ้าน", state: "ปิดงานแล้ว 3 วัน · ยังไม่ได้ส่งแบบประเมิน" },
  { ref: "BOQ-2612-0003", kind: "BOQ", title: "ถอดแบบฝ้า-ผนัง", customer: "คุณวิไล มีสุข", state: "ส่ง BOQ แล้ว · ยังไม่ได้ส่งแบบประเมิน" },
  { ref: "PL-2612-0004", kind: "ลิงก์ชำระเงิน", title: "ค่าบริการติดตั้ง SCG LHS", customer: "บริษัท ตัวอย่าง จำกัด", state: "ลูกค้าชำระครบ · ปิดงาน" },
];
export const baht = (n: number) => `฿${n.toLocaleString("th-TH", { minimumFractionDigits: 0 })}`;
export const pct = (n: number, max: number) => Math.round((n / max) * 100);
export const surveyUrl = (token: string, opts?: { rep?: string; job?: string; src?: string }) => {
  const q = new URLSearchParams();
  if (opts?.rep) q.set("r", opts.rep);
  if (opts?.job) q.set("j", opts.job);
  if (opts?.src) q.set("s", opts.src);
  const s = q.toString();
  return `${BASE_URL}${token}${s ? `?${s}` : ""}`;
};
