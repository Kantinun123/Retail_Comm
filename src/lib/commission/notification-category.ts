/* หมวดของแจ้งเตือนในแอป — แยกจากลิงก์ปลายทาง (ไม่ต้องเก็บคอลัมน์เพิ่ม ; ใช้ทั้งฝั่ง server และ client) */
export type NotifCat = "boq" | "refund" | "quote" | "lead" | "exam" | "eval" | "chat" | "other";

export const NOTIF_CATS: { key: NotifCat; label: string; icon: string }[] = [
  { key: "boq", label: "BOQ", icon: "architecture" },
  { key: "refund", label: "ขอคืนเงิน", icon: "currency_exchange" },
  { key: "quote", label: "ใบเสนอราคา", icon: "request_quote" },
  { key: "lead", label: "Lead", icon: "contacts" },
  { key: "exam", label: "ข้อสอบ", icon: "quiz" },
  { key: "eval", label: "ตรวจร้าน", icon: "fact_check" },
  { key: "chat", label: "น้องเลขา", icon: "smart_toy" },
  { key: "other", label: "ระบบและอื่นๆ", icon: "notifications" },
];

const PREFIX: [string, NotifCat][] = [
  ["/app/boq", "boq"],
  ["/app/refund", "refund"],
  ["/app/quote-plan", "quote"],
  ["/app/leads", "lead"],
  ["/app/exam", "exam"],
  ["/app/eval", "eval"],
  ["/app/store-eval", "eval"],
  ["/app/chat", "chat"],
];

export function notifCategory(url: string | null | undefined, tag?: string | null): NotifCat {
  if (tag?.startsWith("boq-chat")) return "boq";
  if (tag === "quote-plan") return "quote";
  if (tag?.startsWith("assistant")) return "chat";
  const u = url ?? "";
  for (const [p, c] of PREFIX) if (u === p || u.startsWith(p + "/") || u.startsWith(p + "?")) return c;
  return "other";
}