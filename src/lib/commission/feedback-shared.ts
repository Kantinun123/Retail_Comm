/* ขอความเห็นจากผู้ใช้ (pop up) — ค่ากลางที่ใช้ทั้ง client และ server (ไม่ import อะไรจาก DB) */

export const FEEDBACK_QUESTION = {
  main: "แอปนี้ช่วยให้งานของคุณง่ายขึ้นแค่ไหน?",
  sub: "ตอบแค่ 1 คลิก ใช้เวลาไม่ถึง 10 วินาที",
};
export const FEEDBACK_RATE = [
  { v: 1, e: "😞", t: "ไม่ช่วยเลย" },
  { v: 2, e: "😐", t: "ช่วยบ้าง" },
  { v: 3, e: "🙂", t: "ช่วยได้ดี" },
  { v: 4, e: "😍", t: "ช่วยมาก" },
] as const;

export type FeedbackGroup = "dealer" | "sales" | "area" | "coach" | "head" | "designer" | "marketing" | "finance" | "admin" | "other";

/** จัดกลุ่ม role ในระบบ -> กลุ่มที่ใช้รายงาน */
export function feedbackGroup(role: string | null | undefined): FeedbackGroup {
  switch (role) {
    case "dealer": return "dealer";
    case "sales": case "sales_central": return "sales";
    case "area": case "re": return "area";
    case "coach": return "coach";
    case "area_head": return "head";
    case "designer": return "designer";
    case "marketing": return "marketing";
    case "finance": case "accounting": case "refund_approver": return "finance";
    case "admin": case "app_owner": case "sale_admin": return "admin";
    default: return "other";
  }
}
export const FEEDBACK_GROUP_LABEL: Record<FeedbackGroup, string> = {
  dealer: "ร้านค้า", sales: "พนักงานขาย (SE)", area: "Area", coach: "Coach", head: "หัวหน้า Area",
  designer: "ห้องแบบ", marketing: "Marketing", finance: "Finance / บัญชี", admin: "Admin", other: "อื่นๆ",
};
export const FEEDBACK_GROUP_ORDER: FeedbackGroup[] = ["dealer", "sales", "area", "coach", "head", "designer", "marketing", "finance", "admin", "other"];

/** หัวข้อให้เลือกเสริมต่อกลุ่ม (ไม่บังคับ — ช่องพิมพ์อิสระคือคำตอบหลัก) */
export const FEEDBACK_TOPICS: Record<FeedbackGroup, string[]> = {
  dealer: ["ผลประโยชน์ / ค่าคอม", "ยอดขายและเป้า", "ผลตรวจประเมิน", "ข้อมูลทีมงาน", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  sales: ["ฟอร์ม BOQ", "ติดตามลูกค้า / Lead", "ยอดขาย-ค่าตอบแทน", "ข้อสอบ / การเรียนรู้", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  area: ["ตรวจประเมินร้าน", "เป้าและยอดรายร้าน", "ติดตามงานของ SE", "รายงานที่ใช้ประชุม", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  coach: ["ข้อสอบ Competency", "ติดตามงานของ SE", "ตรวจประเมินร้าน", "รายงานที่ใช้ประชุม", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  head: ["เทียบ Area ต่อ Area", "ยอดขายและเป้า", "รายงานนำเสนอ", "สุขภาพร้าน", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  designer: ["ข้อมูลที่ทีมขายส่งมา", "ห้องคุยงาน", "แจ้งเตือน / SLA", "ไฟล์แนบ", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  marketing: ["สรุป BOQ / Win-Loss", "ยอดขายสินค้า", "วัดผลโปรแกรม", "ดาวน์โหลดข้อมูล", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  finance: ["เอกสารแนบ", "แจ้งเตือน / SLA", "ส่งกลับให้แก้", "รายงาน", "ความเร็ว / ใช้ยาก", "อื่นๆ"],
  admin: ["ศูนย์ข้อมูล", "บัญชีและสิทธิ์", "รายงาน", "ความเร็ว / ใช้ยาก", "ฟีเจอร์ใหม่", "อื่นๆ"],
  other: ["ใช้งานยาก", "ข้อมูลที่ยังไม่มี", "ความเร็ว", "ฟีเจอร์ใหม่", "อื่นๆ"],
};

export const FEEDBACK_STATUS = [
  { key: "new", label: "ใหม่" },
  { key: "considering", label: "กำลังพิจารณา" },
  { key: "done", label: "ทำแล้ว" },
  { key: "rejected", label: "ไม่ทำ" },
] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUS)[number]["key"];

export const FEEDBACK_SNOOZE_DAYS = 3;
export const FEEDBACK_MAX_TEXT = 1000;
export const FEEDBACK_MAX_TOPICS = 6;
