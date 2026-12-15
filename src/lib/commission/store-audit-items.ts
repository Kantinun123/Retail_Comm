/* แบบประเมินร้านค้า 2027 (Store Standard): ข้อตรวจ + ตัวคำนวณคะแนน — ใช้ร่วมกันทั้ง server และ client */
export type GroupKey = "out" | "booth" | "counter" | "ready" | "est" | "sales";
export type Ans = "p" | "f" | undefined;

export interface Item {
  id: string;
  g: GroupKey;
  text: string;
  pts: number;
  pass: string;
  fail: string;
  /** ข้อพฤติกรรม แก้ด้วยรูปไม่ได้ */
  behavior?: boolean;
  /** ระบบมีข้อมูลช่วยตัดสิน */
  auto?: string;
  /** อยู่ในแบบของคนนอก */
  third?: boolean;
  /** ข้อที่เห็นด้วยตาได้: ต้องแนบรูปหลักฐานทั้งผ่านและไม่ผ่าน (ข้อความ = สิ่งที่ต้องถ่าย) */
  photo?: string;
  /** ข้อความถ่ายรูปสำหรับคนนอก (ถ้าต่างจากของ Area/ร้าน ; ว่าง = ใช้ photo) */
  photoThird?: string | null;
  /** ข้อย่อยที่ต้องดู (ติ๊กสุ่มเช็คได้) */
  guide?: { title: string; points: string[] }[];
  /** ให้ระบบสุ่มจุดที่ต้องตรวจ */
  spot?: { title: string; pool: string[]; pick: number };
  /** คลังคำถามสุ่มสำหรับข้อทักษะ (ร่างจากคู่มือ รอทีมยืนยันเฉลย) */
  quiz?: { q: string; keys: string[] }[];
  /** ให้ระบบสุ่มหยิบงานจริงของพนักงานมาเป็นโจทย์ถาม */
  sample?: { title: string; list: string[] };
}

export const GROUPS: { key: GroupKey; label: string; side: "store" | "staff"; icon: string; who: string }[] = [
  { key: "out", label: "นอกร้าน", side: "store", icon: "storefront", who: "ร้าน + Area/Coach + คนนอก" },
  { key: "booth", label: "ในร้าน · Booth & Display", side: "store", icon: "view_in_ar", who: "ร้าน + Area/Coach + คนนอก" },
  { key: "counter", label: "ในร้าน · เคาน์เตอร์รับลูกค้า", side: "store", icon: "desk", who: "ร้าน + Area/Coach + คนนอก" },
  { key: "ready", label: "ความพร้อมพนักงานหน้าเคาน์เตอร์", side: "staff", icon: "badge", who: "Area/Coach + คนนอก" },
  { key: "est", label: "ทักษะผู้ออกแบบประมาณการ", side: "staff", icon: "calculate", who: "Area/Coach" },
  { key: "sales", label: "ทักษะพนักงานขาย", side: "staff", icon: "support_agent", who: "Area/Coach + คนนอก (3 ข้อ)" },
];

export const ITEMS: Item[] = [
  { id: "out1", g: "out", pts: 3, third: true, text: "ป้าย Logo Housing Expert / SCG Home หน้ากากร้านและเสา Highway Signs ไม่ชำรุดฉีกขาด สีไม่ซีด", pass: "ไม่ชำรุด ไม่ฉีกขาด (หรือชำรุดแต่แจ้งโค้ชแล้ว/อยู่ระหว่างแก้)", fail: "ชำรุด ฉีกขาด และยังไม่แจ้งโค้ช" },
  { id: "booth1", g: "booth", pts: 3, third: true, text: "Display และสินค้าตัวอย่างสะอาด ไม่มีฝุ่น (ใช้มือลูบสุ่ม 3 จุด)", pass: "ไม่มีฝุ่นติดมือ", fail: "มีฝุ่นติดมือ" },
  { id: "booth2", g: "booth", pts: 3, third: true, text: "สินค้าตัวอย่างวางตรงจุดที่กำหนดและเป็นระเบียบ (หลังคา ฝา ฝ้า)", pass: "วางตามจุดและเป็นระเบียบ", fail: "ไม่เป็นระเบียบ หรือไม่วางตามจุด" },
  { id: "booth3", g: "booth", pts: 3, third: true, text: "หลอดไฟบริเวณ Display หลังคา สว่าง ไม่ดับ ไม่กระพริบ", pass: "สว่าง ไม่ดับ ไม่กระพริบ", fail: "ไม่สว่าง ดับ หรือกระพริบ" },
  { id: "booth4", g: "booth", pts: 3, third: true, text: "มี TV และเปิดโฆษณา Solution ให้ลูกค้าชมตลอดวัน", pass: "มี TV เปิด และเนื้อหาตรง", fail: "ไม่มี TV / ไม่เปิด / เปิดไม่ตรง" },
  { id: "booth5", g: "booth", pts: 3, third: true, text: "ป้าย Banner และ Promotion เรียบร้อย ไม่บดบังเคาน์เตอร์/ทางเดิน ไม่หมดอายุ ไม่ฉีกขาด (ต้อง 100%)", pass: "ครบเงื่อนไขทุกป้าย", fail: "มีป้ายบดบัง หมดอายุ หรือฉีกขาด" },
  { id: "booth6", g: "booth", pts: 3, third: true, text: "ป้ายราคาที่สินค้าโชว์ครบทุกรายการ ตรงกับสินค้าที่วางโชว์", pass: "ป้ายราคาครบและตรง", fail: "ไม่มี / ไม่ครบ / ข้อมูลไม่ตรง" },
  { id: "booth7", g: "booth", pts: 3, third: true, text: "มีจุดแสดงสินค้าใหม่/โปรโมชั่น และนำสินค้ามาวางจริง", pass: "มีจุดและวางสินค้า", fail: "มีแต่ไม่วางสินค้า / ไม่มีจุด" },
  { id: "counter1", g: "counter", pts: 3, third: true, text: "ป้าย Logo บริเวณหน้าเคาน์เตอร์ให้บริการ ไม่ชำรุดฉีกขาด สีไม่ซีด", pass: "ไม่ชำรุด (หรือแจ้งโค้ชแล้ว)", fail: "ชำรุดและยังไม่แจ้งโค้ช" },
  { id: "counter2", g: "counter", pts: 3, third: true, text: "อุปกรณ์จุดบริการพร้อม: คอม โต๊ะ เก้าอี้ ป้ายแจ้งรับแบบ ป้ายสแกนประเมิน ป้ายสแกนจ่ายเงิน ป้ายสมัคร SCG Family เก้าอี้ลูกค้า", pass: "ครบทั้งของพนักงานและลูกค้า ไม่ชำรุด", fail: "ไม่ครบ หรือชำรุด" },
  { id: "counter3", g: "counter", pts: 3, third: true, text: "โต๊ะทำงานเป็นระเบียบ ตู้เอกสารสะอาด เก็บสายไฟเรียบร้อย", pass: "เป็นระเบียบเรียบร้อย", fail: "วางเกะกะ / มีอาหารบนโต๊ะ" },
  { id: "ready1", g: "ready", pts: 2, third: true, behavior: true, text: "แต่งกายเหมาะสม พร้อมต้อนรับลูกค้า (เสื้อ กางเกง รองเท้า)", pass: "ตามมาตรฐานยูนิฟอร์ม", fail: "ไม่ตามมาตรฐาน หรือไม่มีพนักงาน" },
  { id: "ready2", g: "ready", pts: 2, third: true, behavior: true, text: "ดูแลบุคลิกภาพ ทรงผม ใบหน้า เล็บ เครื่องประดับ เหมาะสม", pass: "เรียบร้อยตามเกณฑ์", fail: "ไม่เรียบร้อย หรือไม่มีพนักงาน" },
  { id: "ready3", g: "ready", pts: 3, third: true, behavior: true, text: "แสดงความพร้อมต้อนรับลูกค้า กระตือรือร้น ใช้ Smart Script ทักทายภายใน 3 นาที", pass: "ลุกต้อนรับ ทักทาย แนะนำตัว ขอบคุณ", fail: "ไม่ลุก ไม่ทักทาย หรือไม่มีพนักงาน" },
  { id: "est1", g: "est", pts: 5, text: "ขอข้อมูลเพื่อออกแบบประมาณการจากลูกค้าได้ครบ (แปลนหลังคา แปลนพื้น รูปด้าน รูปตัด ฯลฯ)", pass: "สุ่มถามแล้วถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100% หรือไม่มีพนักงาน" },
  { id: "est2", g: "est", pts: 5, auto: "รวมทั้งร้าน: Opp 18 · Job 17 · ไม่ตรง 1 (ดูรายคนด้านล่าง)", text: "ใช้โปรแกรมออกแบบ/ประมาณการถูกขั้นตอน และอัปเดตสถานะใน CRM (จำนวน Opp เท่ากับ Job)", pass: "รายงาน BI = 100%", fail: "รายงาน BI ต่ำกว่า 100%" },
  { id: "est3", g: "est", pts: 5, text: "ออกแบบประมาณการถูกต้องตามข้อกฎหมายและวิธีของบริษัท", pass: "สุ่มถามแล้วถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100%" },
  { id: "est4", g: "est", pts: 5, text: "อธิบายแบบประมาณการให้พนักงานขาย/ลูกค้าที่ไม่มีความรู้เชิงเทคนิคเข้าใจง่าย", pass: "สุ่มถามแล้วถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100%" },
  { id: "est5", g: "est", pts: 5, text: "สรุปจำนวนลูกค้าที่ดูแลและอธิบายสถานะของแต่ละคนได้", pass: "ตรวจใน CRM แล้วตอบถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100%" },
  { id: "sales1", g: "sales", pts: 5, third: true, behavior: true, text: "นำเสนอสินค้าและบริการ: สอบถามความต้องการ ชี้แจงเงื่อนไข อธิบายขั้นตอน และโปรโมชั่นประจำเดือน", pass: "อธิบายได้ทันที", fail: "ไม่สามารถอธิบายได้ทันที" },
  { id: "sales2", g: "sales", pts: 5, third: true, behavior: true, text: "นำเสนอด้วยเครื่องมือ เช่น Display, Catalog, Smart TV ที่จุดให้คำปรึกษา", pass: "ใช้อุปกรณ์ช่วยให้เห็นภาพ", fail: "ไม่ได้ใช้อุปกรณ์" },
  { id: "sales3", g: "sales", pts: 5, third: true, behavior: true, text: "ให้คำแนะนำเชิงที่ปรึกษา ตอบคำถามเทคนิคเบื้องต้น เปรียบเทียบแต่ละวิธีได้", pass: "อธิบายความแตกต่างได้ง่าย", fail: "อธิบายไม่ได้" },
  { id: "sales4", g: "sales", pts: 5, text: "ขั้นตอนเสนอราคา: อธิบายสินค้า จำนวน ราคา ขอบเขต เงื่อนไขการบริการ", pass: "ทดสอบนำเสนอได้", fail: "นำเสนอไม่ได้" },
  { id: "sales5", g: "sales", pts: 5, text: "ช่วงปิดการขาย: อธิบายขั้นตอนปิดขาย วิธีรับชำระ เอกสารที่เกี่ยวข้อง", pass: "สุ่มถามแล้วถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100%" },
  { id: "sales6", g: "sales", pts: 5, text: "บริหารงานลูกค้าที่ดูแล: อธิบายสถานะลูกค้าแต่ละคนตั้งแต่รับลูกค้าจนส่งมอบ", pass: "ตรวจกระดานติดตามงานแล้วถูกต้อง 100%", fail: "ตอบไม่ถูกต้อง 100%" },
  { id: "sales7", g: "sales", pts: 5, auto: "รวมทั้งร้าน: งานส่งมอบ 12 · พบกลุ่ม Line 11 · ขาด 1 (ดูรายคนด้านล่าง)", text: "สื่อสารกับลูกค้าผ่านกลุ่ม Line ตามมาตรฐาน (เพิ่มบอท) ตั้งแต่ปิดสำรวจจนหลังส่งมอบ แล้วปิดกลุ่ม", pass: "กลุ่ม Line ตรงกับรายงานส่งงานจาก BI 100%", fail: "ไม่ตรงกัน 100%" },
];

const PHOTO_HINT: Record<string, string> = {
  out1: "ถ่ายป้าย Logo หน้ากากร้านและเสา Highway Signs",
  booth1: "ถ่ายมือลูบชั้นวาง/สินค้าตัวอย่าง (สุ่ม 3 จุด)",
  booth2: "ถ่ายภาพรวมจุดวางสินค้าตัวอย่าง หลังคา และ ฝา ฝ้า",
  booth3: "ถ่ายหลอดไฟบริเวณ Display หลังคาตอนเปิดไฟ",
  booth4: "ถ่าย TV ที่เปิดอยู่ ให้เห็นเนื้อหาที่เปิด",
  booth5: "ถ่ายป้าย Banner และ Promotion ทุกจุด",
  booth6: "ถ่ายป้ายราคาที่สินค้าโชว์ ให้เห็นชื่อและราคา",
  booth7: "ถ่ายจุดแสดงสินค้าใหม่/โปรโมชั่น",
  counter1: "ถ่ายป้าย Logo หน้าเคาน์เตอร์",
  counter2: "ถ่ายจุดบริการ ให้เห็นคอม โต๊ะ เก้าอี้ และป้ายต่างๆ",
  counter3: "ถ่ายโต๊ะทำงานและตู้เอกสาร",
};
PHOTO_HINT.ready1 = "ถ่ายให้เห็นเสื้อ กางเกง รองเท้า ของพนักงานหน้าเคาน์เตอร์ (ไม่จำเป็นต้องเห็นใบหน้า · แจ้งพนักงานก่อนถ่าย)";
PHOTO_HINT.ready2 = "ถ่ายให้เห็นทรงผม เล็บ เครื่องประดับ (แจ้งพนักงานก่อนถ่าย)";
ITEMS.forEach((i) => { if (PHOTO_HINT[i.id]) i.photo = PHOTO_HINT[i.id]; });
// คนนอก: ไม่ถ่ายใบหน้าพนักงาน -> ข้อความพร้อมถ่ายเฉพาะชุด (คอลงมา) ส่วนทรงผม/เล็บไม่ต้องแนบรูป ใช้ความคิดเห็นแทน
(ITEMS.find((i) => i.id === "ready1") as Item).photoThird = "ถ่ายตั้งแต่คอลงมา เห็นเสื้อ กางเกง รองเท้า (ไม่ถ่ายใบหน้า)";
(ITEMS.find((i) => i.id === "ready2") as Item).photoThird = null;

const GUIDE: Record<string, { title: string; points: string[] }[]> = {
  out1: [{ title: "ต้องดูให้ครบ 2 จุด", points: ["หน้ากากร้าน: ไม่ชำรุด ไม่ฉีกขาด", "เสา Highway Signs: ไม่ชำรุด ไม่ฉีกขาด", "สีไม่ซีดจาง"] }],
  booth3: [{ title: "ไฟบริเวณ Display หลังคา", points: ["ทุกดวงสว่าง", "ไม่มีดวงที่ดับ", "ไม่กระพริบ"] }],
  booth4: [{ title: "ต้องครบทั้ง 3 ข้อ", points: ["มี TV ในจุดแสดงสินค้า", "เปิดอยู่ตลอดวัน", "เนื้อหาที่เปิดเป็นโฆษณา Solution ตรงตามที่กำหนด"] }],
  booth5: [{ title: "ป้ายทุกป้าย (ต้อง 100%)", points: ["ติดตั้งเป็นระเบียบ", "ไม่บดบังเคาน์เตอร์บริการ/ทางเดิน/สินค้าตัวอย่าง", "ไม่หมดอายุ", "ไม่ฉีกขาด"] }],
  booth6: [{ title: "ป้ายราคาแต่ละรายการ", points: ["มีป้ายราคาครบทุกรายการ", "ป้ายติดตรงกับสินค้าที่วางโชว์", "ระบุราคาชัดเจน"] }],
  booth7: [{ title: "จุดสินค้าใหม่/โปรโมชั่น", points: ["มีจุดแสดง (ไม่กำหนดขนาด)", "มีสินค้าวางจริงบนจุดนั้น"] }],
  counter1: [{ title: "ป้าย Logo หน้าเคาน์เตอร์", points: ["ไม่ชำรุด ไม่ฉีกขาด", "สีไม่ซีดจาง"] }],
  counter2: [{ title: "อุปกรณ์ต้องครบ (ติ๊กทีละรายการ)", points: ["คอมพิวเตอร์", "โต๊ะ", "เก้าอี้พนักงาน", "ป้ายแจ้งรับแบบ", "ป้ายสแกนประเมินความพึงพอใจ", "ป้ายสแกนจ่ายเงิน", "ป้ายสมัคร SCG Family", "เก้าอี้สำหรับลูกค้า", "ทุกอย่างไม่ชำรุด"] }],
  counter3: [{ title: "บริเวณโต๊ะทำงาน", points: ["อุปกรณ์สำนักงานเป็นระเบียบ", "ตู้เก็บเอกสารสะอาด", "เก็บสายไฟเรียบร้อย", "ไม่มีอาหารวางบนโต๊ะ"] }],
  ready1: [
    { title: "เสื้อ", points: ["เสื้อตามมาตรฐาน Housing Expert (หรือเสื้อฟอร์มร้านตามวันที่กำหนด)", "สะอาด ไม่เปื้อน สีไม่ซีด", "สอดชายเสื้อ (กรณีชายเสื้อยาว)", "ห้อยบัตรพนักงาน"] },
    { title: "กางเกง/กระโปรง", points: ["กางเกงผ้าหรือยีนส์สีเข้ม เรียบ ไม่มีลวดลาย", "ไม่ขาด ไม่ฟอกสี ไม่สั้น/รัดรูป", "เข็มขัดหนังสีดำ ไม่มีลวดลาย (ชาย)"] },
    { title: "รองเท้า", points: ["หุ้มส้น ปิดนิ้วเท้า สีเข้ม ไม่มีลวดลายฉูดฉาด", "ไม่ใช่รองเท้าแตะ/เปิดส้น"] },
  ],
  ready2: [
    { title: "ทรงผมและใบหน้า", points: ["จัดทรงเรียบร้อย ไม่ปกคลุมใบหน้า", "สีผมธรรมชาติหรือสีเรียบ ไม่ฉูดฉาด", "ชาย: โกนหนวดเคราหรือจัดแต่งเป็นระเบียบ", "หญิง: แต่งหน้าโทนอ่อน ไม่จัดจ้าน"] },
    { title: "เล็บและเครื่องประดับ", points: ["เล็บสะอาด ไม่ยาวเกินไป ปลายไม่แหลม", "ทาเล็บ: สีอ่อน/สีเรียบ (หญิง)", "ต่างหูติดหู/ห่วงขนาดพอดี ไม่ห้อยระย้า", "นาฬิกาขนาดพอดีกับข้อมือ"] },
  ],
  ready3: [{ title: "สังเกตให้ครบทุกขั้น (ตั้งแต่ลูกค้าเดินถึงเคาน์เตอร์)", points: ["ลุกขึ้นต้อนรับภายใน 3 นาที ใช้ Smart Script \"Housing Expert สวัสดี ครับ/ค่ะ\"", "ยืนห่างไม่เกิน 1 ก้าว มืออยู่ข้างลำตัว ยิ้ม สบตา", "แนะนำชื่อตัวเอง \"ลูกค้าต้องการให้ (ชื่อ) แนะนำบริการด้านไหนดี\"", "พาเยี่ยมชม ผายมือ หรือเชิญนั่งพร้อมน้ำดื่มและเครื่องมือช่วยขาย", "ระหว่างรอ ไม่คุยเล่น/คุยโทรศัพท์จนลูกค้ารอเกิน 1 นาที", "ขอบคุณและเชิญกลับมาใหม่ พร้อมยกมือไหว้"] }],
  est2: [{ title: "ตรวจจากรายงาน BI ต้อง 100%", points: ["กรณีค่าสินค้า: จำนวน Opp ใน CRM = Job ใน Roof Smart Design", "กรณีค่า Solution: จำนวน Opp ใน CRM = Job ใน Rudy", "อัปเดตสถานะลูกค้า ยอดเสนอราคา วันที่คาดว่าจะปิดขายหลังประมาณการ"] }],
  sales7: [{ title: "กลุ่ม Line ลูกค้า", points: ["เปิดกลุ่มตามมาตรฐาน (เพิ่มบอท)", "เปิดตั้งแต่ปิดสำรวจ ปิดมัดจำ จนถึงหลังส่งมอบ", "ปิดกลุ่มหลังลูกค้าได้รับเอกสารส่งมอบงานและใบรับประกัน", "สุ่มกลุ่มเทียบกับรายงานส่งงานจาก BI ตรงกัน 100%"] }],
};
const SPOT: Record<string, { title: string; pool: string[]; pick: number }> = {
  booth1: { title: "สุ่มจุดที่ต้องใช้มือลูบ", pool: ["ชั้นโชว์หลังคา", "ชั้นโชว์ฝา", "ชั้นโชว์ฝ้า", "สินค้าตัวอย่างหลังคาชิ้นกลาง", "สินค้าตัวอย่างฝา/ฝ้าชิ้นล่าง", "มุมจุดโปรโมชั่น"], pick: 3 },
  booth6: { title: "สุ่มกลุ่มสินค้าที่ต้องเช็คป้ายราคา", pool: ["หลังคา", "ฝา", "ฝ้า", "อุปกรณ์หลังคา", "สินค้าใหม่/โปรโมชั่น", "สินค้าชั้นล่าง"], pick: 3 },
};
const QUIZ: Record<string, { q: string; keys: string[] }[]> = {
  est1: [
    { q: "ลูกค้ามาขอให้ออกแบบประมาณการ ต้องขอเอกสารอะไรจากลูกค้าบ้าง", keys: ["แบบแปลนหลังคา", "แบบแปลนพื้นบ้าน", "รูปด้าน", "รูปตัด", "แบบขยายอื่นๆ"] },
    { q: "ถ้าลูกค้าส่งแบบมาไม่ครบ จะทำอย่างไรก่อนเริ่มประมาณการ", keys: ["บอกได้ว่าขาดเอกสารอะไร", "แจ้งลูกค้าให้ส่งเพิ่ม", "ไม่เริ่มประมาณการจนกว่าข้อมูลครบ"] },
  ],
  est3: [{ q: "(รอทีมกรอกคำถามเรื่องข้อกฎหมายและวิธีของบริษัท)", keys: ["รอทีมกรอกเฉลย"] }],
  est4: [{ q: "ลองอธิบายแบบประมาณการนี้ให้ลูกค้าที่ไม่มีความรู้เชิงเทคนิคฟัง", keys: ["ใช้ภาษาง่าย ไม่ใช้ศัพท์เทคนิค", "อธิบายรายการและจำนวนหลัก", "บอกขอบเขตงาน", "ถามลูกค้าว่าเข้าใจหรือไม่"] }],
  est5: [{ q: "ตอนนี้ดูแลลูกค้ากี่ราย แต่ละรายอยู่สถานะไหน", keys: ["จำนวนลูกค้าตรงกับ CRM", "อธิบายสถานะแต่ละรายได้", "บอกขั้นถัดไปของแต่ละราย"] }],
  sales1: [
    { q: "ลูกค้าถามว่ามีบริการอะไรบ้าง ลองนำเสนอ", keys: ["สอบถามความต้องการลูกค้า", "ชี้แจงเงื่อนไขการให้บริการ", "อธิบายขั้นตอนการให้บริการ", "บอกโปรโมชั่นประจำเดือน"] },
    { q: "โปรโมชั่นประจำเดือนนี้คืออะไร และลูกค้าแบบไหนได้สิทธิ์", keys: ["บอกโปรโมชั่นถูกต้อง", "บอกเงื่อนไขและระยะเวลา"] },
  ],
  sales3: [{ q: "ลูกค้าถามว่างานติดตั้งสองวิธีต่างกันอย่างไร ลองเปรียบเทียบ", keys: ["ตอบคำถามเทคนิคเบื้องต้นได้", "เปรียบเทียบข้อดี-ข้อจำกัดของแต่ละวิธี", "แนะนำวิธีที่เหมาะกับลูกค้า"] }],
  sales4: [
    { q: "ลองอธิบายใบเสนอราคานี้ให้ลูกค้า", keys: ["สินค้า", "จำนวน", "ราคา", "ขอบเขตงาน", "เงื่อนไขการบริการ"] },
    { q: "ลูกค้าถามว่าราคานี้รวมอะไรและไม่รวมอะไร", keys: ["บอกสิ่งที่รวม", "บอกสิ่งที่ไม่รวม", "บอกเงื่อนไขที่อาจทำให้ราคาเปลี่ยน"] },
  ],
  sales5: [{ q: "ลูกค้าตกลงแล้ว ขั้นตอนปิดการขายต่อไปคืออะไร", keys: ["ขั้นตอนการปิดการขาย", "วิธีรับชำระเงิน", "เอกสารที่เกี่ยวข้อง"] }],
  sales6: [{ q: "สรุปลูกค้าที่ดูแลอยู่ และแต่ละรายอยู่ขั้นไหน (ขอเช็คจากกระดานติดตามงาน)", keys: ["จำนวนลูกค้าถูกต้อง", "บอกขั้นของแต่ละราย: รับลูกค้า / ทำแบบ / เสนอราคา / สั่งซื้อ / เติมสต็อก / จัดส่ง / ส่งมอบ"] }],
};
ITEMS.forEach((i) => { i.guide = GUIDE[i.id]; i.spot = SPOT[i.id]; i.quiz = QUIZ[i.id]; });

export const itemsOf = (g: GroupKey) => ITEMS.filter((i) => i.g === g);
export const STORE_PTS = 33;
export const STAFF_PTS = 67;

/** หน้าที่ในการประเมินของพนักงาน */
export type EvalRole = "sale" | "est" | "both";
export const ROLE_LABEL: Record<EvalRole, string> = { sale: "พนักงานขาย", est: "ออกแบบประมาณการ", both: "ขาย + ประมาณการ" };
export interface AuditEmp { rep: string; name: string; nickname: string | null; role: EvalRole; absent: boolean }

export type StoreAns = Record<string, Ans>;
/** itemId -> repCode -> ผล */
export type Grid = Record<string, Record<string, Ans>>;
export const SIDE_OF = (g: GroupKey) => GROUPS.find((x) => x.key === g)!.side;
export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

/** ข้อหมวดร้าน: ร้าน 50% + Area/Coach 50% ; ข้อที่คนนอกพบว่าไม่ผ่านเป็น 0 จนกว่าร้านจะแก้และอนุมัติหลักฐาน */
export function storeItemScore(it: Item, dealer: Ans, area: Ans, thirdFail: boolean, restored: boolean) {
  if (thirdFail) return restored ? it.pts : 0;
  return ((dealer === "p" ? 0.5 : 0) + (area === "p" ? 0.5 : 0)) * it.pts;
}

/** พนักงานที่นับในหมวดนั้น (ไม่รวมคนที่ไม่อยู่) */
export function applicable(g: GroupKey, emps: AuditEmp[]) {
  return emps.filter((e) => !e.absent && (g === "ready" || (g === "est" ? e.role !== "sale" : e.role !== "est")));
}

/** ข้อหมวดพนักงาน: คะแนนข้อ x (คนที่ผ่าน / คนที่ตรวจ) ; ไม่มีพนักงานในหมวด = 0 */
export function staffItemScore(it: Item, grid: Grid, emps: AuditEmp[]) {
  const ap = applicable(it.g, emps);
  if (ap.length === 0) return { score: 0, pass: 0, n: 0, none: true };
  const ans = ap.map((e) => grid[it.id]?.[e.rep]).filter(Boolean) as ("p" | "f")[];
  const pass = ans.filter((a) => a === "p").length;
  return { score: ans.length ? it.pts * (pass / ans.length) : 0, pass, n: ans.length, none: false };
}

export const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export interface ScoreInput {
  dealer: StoreAns | null;          // null = ร้านไม่ส่ง
  area: StoreAns | null;            // null = Area/Coach ยังไม่ตรวจ
  areaGrid: Grid;
  emps: AuditEmp[];
  thirdFail: Set<string>;           // item ที่คนนอกพบไม่ผ่าน (ที่ยังไม่ได้คืน)
  restored: Set<string>;            // item ที่แก้แล้วและอนุมัติ
}
export interface ScoreResult { storePts: number; staffPts: number; total: number; byItem: Record<string, number>; areaMissing: boolean; dealerMissing: boolean }

export function scoreOf(s: ScoreInput): ScoreResult {
  const byItem: Record<string, number> = {};
  let storePts = 0, staffPts = 0;
  for (const it of ITEMS) {
    let v: number;
    if (SIDE_OF(it.g) === "store") v = storeItemScore(it, s.dealer?.[it.id], s.area?.[it.id], s.thirdFail.has(it.id) || s.restored.has(it.id), s.restored.has(it.id));
    else v = s.area ? staffItemScore(it, s.areaGrid, s.emps).score : 0;
    byItem[it.id] = v;
    if (SIDE_OF(it.g) === "store") storePts += v; else staffPts += v;
  }
  return { storePts, staffPts, total: storePts + staffPts, byItem, areaMissing: !s.area, dealerMissing: !s.dealer };
}

/** เดือนที่ตรวจ -> วันปิดรับ (วันที่ 3 ของเดือนถัดไป) */
export function closesOn(period: string) {
  const [y, m] = period.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-03`;
}
export const periodOf = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);
export const todayTH = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok" }).format(d);