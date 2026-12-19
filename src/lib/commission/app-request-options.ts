/* รายการแอปที่ขอเปิด User ได้ (ฝั่งหน้าจอ) — ต้องตรงกับ APP_CATALOG ใน src/lib/server/app-accounts.ts (ไม่รวม Retail Comm ที่สร้างอัตโนมัติ) */
export const REQUESTABLE_APPS: { k: string; t: string; s: string }[] = [
  { k: "crm", t: "CRM", s: "Lead / Opportunity · ทีมโย" },
  { k: "rudy", t: "Rudy", s: "โครงการหลังคา · ทีมโย" },
  { k: "speedy", t: "Speedy", s: "ใบเสนอราคา · ทีมโย" },
  { k: "rsd", t: "Roof Smart Design", s: "ประมาณการ · ทีมโย" },
  { k: "script", t: "App Script", s: "แจ้งขีดแนวอะเส / สำรวจ · Admin" },
  { k: "qcb", t: "Q-Chang จองสำรวจ", s: "ทีม SSS" },
  { k: "qcp", t: "Q-Chang เช็คสถานะงาน", s: "ทีม SSS · ต้องลงทะเบียนข้อมูลรับค่า Incentive" },
];
/** ตำแหน่งที่ให้ขอ User ได้ตอนเพิ่มพนักงาน (SE / Area / Coach) — ตำแหน่งอื่นได้เฉพาะ Retail Comm อัตโนมัติ */
export const canRequestApps = (position: string | null | undefined) => position === "se" || position === "area_mng" || position === "coach";
export const ALL_REQUESTABLE_KEYS = REQUESTABLE_APPS.map((a) => a.k);