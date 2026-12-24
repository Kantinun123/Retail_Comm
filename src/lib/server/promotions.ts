/* โปรโมชั่น (หน้าเครื่องมือ)
   - รายการหลัก "รวมโปรโมชั่น" (storemate) อยู่ในโค้ดเสมอ
   - เพิ่มเองได้ใน Google Sheet คู่มือช่วยขาย: แถวที่ หมวดงาน = "โปรโมชั่น" (และ การใช้งาน = ใช้) จะมาอยู่หัวข้อนี้แทนคู่มือ
   - ทุกลิงก์เปิดผ่าน /api/promo/go?k=<key> เพื่อนับการกด ; key ต้องอยู่ในรายการนี้เท่านั้น (กัน open redirect) */
import { loadSalesTools, type SalesTool } from "@/lib/server/sales-tools";

export interface Promotion {
  key: string;
  title: string;
  subtitle: string;
  url: string;
  /** ทีมขายคัดลอก / ส่ง LINE ให้ลูกค้าได้ (ลิงก์สาธารณะ) + ข้อความพร้อมส่ง */
  share?: string;
}
/** บทบาทที่เห็นโปรโมชั่น (พนักงานขายส่วนกลางยังไม่เห็น — คนละทีมขาย ผู้ใช้สั่ง 23 ธ.ค. 69) */
export const PROMO_ROLES = new Set(["admin", "area", "coach", "re", "area_head", "sales", "dealer", "marketing"]);
/** บทบาทที่เห็นสถิติการกด */
export const PROMO_STATS_ROLES = new Set(["admin", "marketing"]);

const DEFAULT_PROMOS: Promotion[] = [
  { key: "storemate", title: "รวมโปรโมชั่น", subtitle: "storemate.cbmai.app", url: "https://storemate.cbmai.app/" },
  {
    key: "scgfamily", title: "สมัคร SCG Family", subtitle: "scgfamily.com · ส่งให้ลูกค้าสมัครสมาชิก", url: "https://www.scgfamily.com/home",
    share: "สมัครสมาชิก SCG Family Plus+ ฟรี สะสมคะแนน แลกของรางวัล และรับสิทธิพิเศษจาก SCG\nสมัครได้ที่ https://www.scgfamily.com/home",
  },
];

export const isPromoCategory = (c: string) => c.replace(/\s+/g, "").toLowerCase() === "โปรโมชั่น" || /^promo(tion)?s?$/i.test(c.trim());

function fromSheet(t: SalesTool, i: number): Promotion | null {
  if (!t.url) return null;
  let host = "";
  try { host = new URL(t.url).host; } catch { return null; }
  return { key: `sheet-${t.no ?? `r${i}`}`, title: t.title, subtitle: t.description[0] || host, url: t.url };
}

export async function loadPromotions(): Promise<Promotion[]> {
  let sheet: Promotion[] = [];
  try {
    const { items } = await loadSalesTools();
    sheet = items.filter((t) => isPromoCategory(t.category)).map(fromSheet).filter((x): x is Promotion => !!x);
  } catch {
    // Sheet โหลดไม่ได้ = ยังแสดงรายการหลักได้
  }
  const out = [...DEFAULT_PROMOS];
  for (const p of sheet) if (!out.some((o) => o.url === p.url)) out.push(p);
  return out;
}
