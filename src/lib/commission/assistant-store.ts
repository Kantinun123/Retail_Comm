/* น้องเลขา (แทนหน้าสอบถาม) — types + client data layer
   - สรุปงานเช้านี้ / ค้นลูกค้า / FAQ / บันทึกคำถามที่ตอบไม่ได้ : /api/assistant/*
   - คำตอบตัวเลข (ผลประโยชน์ ยอดขาย เป้า) ใช้ API เดิมของแต่ละหน้า (ฝั่ง client) */

export type BriefTone = "red" | "amber" | "blue" | "violet" | "emerald" | "slate";
export interface BriefItem {
  key: string;
  icon: string;
  tone: BriefTone;
  title: string;
  sub: string;
  count: string | number;
  href: string;
  /** เรื่องด่วน (นับใน push 08:30 และตัวเลข "ด่วน") */
  urgent: boolean;
}
export interface Brief {
  ok: true;
  today: string;
  items: BriefItem[];
}
export interface Contact {
  name: string;
  role: string;
  phone: string;
  email: string;
}
export interface Faq {
  q: string;
  keywords: string[];
  a: string;
  roles: string[] | null; // null = ทุกบทบาท
  href: string | null;
  cta: string | null;
}
export interface CustomerRow {
  kind: "lead" | "boq" | "refund" | "line" | "win";
  icon: string;
  tone: BriefTone;
  label: string;
  detail: string;
  status: string;
  href: string | null;
}
export interface CustomerHit {
  name: string;
  phone: string | null;
  area: string | null;
  store: string | null;
  topic: string | null;
  rows: CustomerRow[];
}
export interface UnansweredRow {
  q: string;
  n: number;
  roles: string[];
  last: string;
  sent: number;
}

export const TONE_CLS: Record<BriefTone, string> = {
  red: "bg-red-50 text-red-700",
  amber: "bg-amber-50 text-amber-800",
  blue: "bg-sky-50 text-sky-700",
  violet: "bg-violet-50 text-violet-700",
  emerald: "bg-emerald-50 text-emerald-700",
  slate: "bg-slate-100 text-slate-700",
};

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    const j = await res.json().catch(() => null);
    return res.ok && j?.ok ? (j as T) : null;
  } catch {
    return null;
  }
}
export const fetchBrief = () => getJson<Brief>("/api/assistant/brief");
export const fetchAssistantInfo = () => getJson<{ ok: true; contact: Contact; faqs: Faq[]; faqSheetUrl: string | null }>("/api/assistant/faq");
export const searchCustomers = (q: string) => getJson<{ ok: true; hits: CustomerHit[]; truncated: boolean }>(`/api/assistant/customer?q=${encodeURIComponent(q)}`);
export const fetchUnanswered = () => getJson<{ ok: true; rows: UnansweredRow[]; days: number }>("/api/assistant/question");
export async function logQuestion(question: string, sendToAdmin: boolean): Promise<boolean> {
  try {
    const res = await fetch("/api/assistant/question", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, sendToAdmin }) });
    return res.ok;
  } catch {
    return false;
  }
}

/** จับคู่ FAQ จากคำที่พิมพ์ (คำค้นตรงบางส่วน หรือพิมพ์ตรงกับคำถาม) */
export function matchFaq(faqs: Faq[], text: string, role: string): Faq | null {
  const t = text.toLowerCase().replace(/\s+/g, "");
  const list = faqs.filter((f) => !f.roles || f.roles.includes(role));
  return (
    list.find((f) => f.q.toLowerCase().replace(/\s+/g, "") === t) ??
    list.find((f) => f.keywords.some((k) => k && t.includes(k.toLowerCase().replace(/\s+/g, "")))) ??
    null
  );
}
