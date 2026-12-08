/* Mock: CRM (Lead -> Opp -> ปิดขาย -> ติดตามหน่วยงานอื่น) ตาม Project Timeline งาน Roof Installation (01/08/2026)
   ข้อมูลสมมติในหน่วยความจำ — ชื่อลูกค้าเป็นชื่อสมมติทั้งหมด
   หน่วยงานปลายทาง (KIM / SCM / ห้องแบบ) เป็นแอปอื่น: CRM จ่ายข้อมูลออก และรับสถานะ/ไฟล์กลับเข้ามา */

/** เวลา "ตอนนี้" ของ Mock (คงที่ เพื่อให้ SLA/งานค้างแสดงผลเหมือนเดิมทุกครั้ง) — วันอังคาร */
export const NOW = new Date("2026-11-24T10:30:00+07:00");
/** SLA ติดต่อลูกค้าครั้งแรก (ชั่วโมง) ตามช่องทาง — ตามต้นแบบของทีม JV */
export const SLA_BY_CHANNEL: Record<string, number> = { "Home Online": 24, "Contact Center": 4, "Walk-in": 2, "LINE OA": 4, "Dealer Referral": 24 };
export const slaHoursOf = (channel: string) => SLA_BY_CHANNEL[channel] ?? 24;
/** ติดต่อไม่ได้ครบกี่ครั้งถึงนับเป็น Loss */
export const MAX_CONTACT_TRIES = 3;
export const DEPOSIT_PCT = 30;
/** มัดจำคงที่ของโมเดล SCG Home (ร้าน Housing Expert ใช้ 30% ของราคา) */
export const DEPOSIT_SCG = 30000;
const TZ = "Asia/Bangkok";
const BKK = 7 * 3600e3;

const hAgo = (h: number) => new Date(NOW.getTime() - h * 3600e3).toISOString();
export const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const atHour = (ymd: string, hour: number) => new Date(`${ymd}T${String(hour).padStart(2, "0")}:00:00+07:00`).toISOString();
const dFromNow = (d: number, hour = 10) => atHour(dayKey(new Date(NOW.getTime() + d * 86400e3).toISOString()), hour);

/** บวกวันทำการ (ไม่นับเสาร์-อาทิตย์ ; Mock ไม่นับวันหยุดนักขัตฤกษ์) ผลลัพธ์ = 17:00 ของวันนั้น */
export function addWd(iso: string, n: number): string {
  let t = new Date(iso).getTime();
  let left = n;
  while (left > 0) {
    t += 86400e3;
    const dow = new Date(t + BKK).getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return atHour(dayKey(new Date(t).toISOString()), 17);
}
/** จำนวนวันทำการจาก a ไปถึง b (บวก = b อยู่หลัง a) นับระดับวัน */
export function wdBetween(a: string, b: string): number {
  const sign = new Date(b).getTime() >= new Date(a).getTime() ? 1 : -1;
  const [from, to] = sign > 0 ? [a, b] : [b, a];
  let cur = new Date(from).getTime();
  const end = dayKey(to);
  let n = 0;
  while (dayKey(new Date(cur).toISOString()) < end) {
    cur += 86400e3;
    const dow = new Date(cur + BKK).getUTCDay();
    if (dow !== 0 && dow !== 6) n++;
  }
  return sign * n;
}
const subWd = (n: number, hour = 9) => {
  let t = NOW.getTime();
  let left = n;
  while (left > 0) {
    t -= 86400e3;
    const dow = new Date(t + BKK).getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return atHour(dayKey(new Date(t).toISOString()), hour);
};

/* ---------- Lead ---------- */
export type LeadStatus = "waiting" | "contacting" | "qualified" | "converted" | "dealer" | "lost";
export type DealerStep = "sent" | "accepted" | "quoted" | "won" | "lost";
export interface Lead {
  id: string; name: string; phone: string; product: string; channel: string; province: string;
  createdAt: string; firstContactAt?: string; status: LeadStatus; note?: string; lostReason?: string; interest?: string; tries?: number;
  /** สายสินค้า: ส่งให้ร้านทำใบเสนอราคาในระบบร้าน */
  district?: string; /** ร้านที่รับพื้นที่นี้ (คำนวณจากตารางพื้นที่ ไม่เก็บ) */ store?: string; owner?: string;
  visitAt?: string; dealerStore?: string; dealerStep?: DealerStep; dealerAmount?: number; sentAt?: string;
  /** computed at display time: เกิน SLA แล้วเลื่อนไปร้านถัดไป */
  _escalated?: boolean;
  /** ความสนใจ (สินค้า/บริการ เลือกได้หลายรายการ) · source = ใครเป็นคนเลือก */
  interests?: Interest[]; source?: "customer" | "staff";
  /** ทวนความต้องการกับลูกค้าแล้ว (original = สิ่งที่ลูกค้าเลือกเองก่อนแก้ไข) */
  reviewed?: { at: string; by: string; edited: boolean; original?: Interest[] };
  /** บันทึกการติดต่อทุกครั้ง (ลบไม่ได้ แก้โดยเพิ่มรายการใหม่) */
  contacts?: ContactLog[]; nextFollowAt?: string; /** รูปแบบการซื้อ (เมื่อสนใจสินค้า) */ buyMode?: BuyMode; /** ผลของแต่ละรายการที่สนใจ (เปิด Opp / ส่งร้าน / ไม่สนใจ) */ items?: ItemState[]; /** รายการที่กำลังจะเปิด Opp (ใช้ส่งต่อไปฟอร์ม ไม่บันทึกถาวร) */ pick?: ItemPick;
}
export const PRODUCTS = ["Roof Install", "Solar Roof", "Roof Repair", "Ceiling & Insulation", "Home Automation"];

/* ---------- ความสนใจ: สินค้า / บริการ (รายการตัวอย่าง รอรายการจริงจากระบบต้นทาง) ---------- */
export type InterestKind = "service" | "product";
/** รายละเอียดสินค้าที่ใช้ภายใต้บริการ (ไม่บังคับ) เช่น กระเบื้องหลังคา ยี่ห้อ รุ่น สี */
export interface ProductDetail { type?: string; brand?: string; model?: string; color?: string }
export interface Interest { kind: InterestKind; group: string; item: string; detail?: ProductDetail }
/** รูปแบบการซื้อ (ถามเมื่อสนใจสินค้า) : สินค้าอย่างเดียว -> ส่งร้าน ; ออกแบบพร้อมซื้อ -> เปิด Opp */
export type BuyMode = "product" | "design" | "unsure";
export const BUY_LABEL: Record<BuyMode, string> = { product: "ซื้อสินค้าอย่างเดียว", design: "ออกแบบพร้อมซื้อสินค้า", unsure: "ยังไม่แน่ใจ" };
export const detailText = (d?: ProductDetail) => [d?.type, d?.brand, d?.model, d?.color].filter(Boolean).join(" ");
export const hasDetail = (d?: ProductDetail) => !!detailText(d);
/** มีสินค้าแต่ไม่มีบริการ = ต้องถามรูปแบบการซื้อ */
export const needsBuyMode = (xs?: Interest[]) => { const c = (xs ?? []).filter((i) => i.group && i.item); return c.some((i) => i.kind === "product") && !c.some((i) => i.kind === "service"); };
export const SERVICE_CATALOG: Record<string, string[]> = {
  "งานหลังคา": ["ติดตั้งหลังคาใหม่ (Roof Install)", "เปลี่ยนหลังคา (Re-roof)", "ซ่อมหลังคารั่ว (Roof Repair)", "ทาสีหลังคา"],
  "งานโครงสร้างหลังคา": ["โครงทรัส", "อะเสและโครงหลังคา"],
  "พลังงานแสงอาทิตย์": ["Solar Roof", "Solar Roof + แบตเตอรี่"],
  "ฝ้า ผนัง และฉนวน": ["ติดตั้งฝ้าเพดาน", "ติดตั้งฉนวนกันความร้อน"],
  "ระบบอัจฉริยะและแอร์": ["Home Automation", "ระบบแอร์ (Air Solution)"],
  "บริการหลังการขาย": ["ล้างแอร์", "สำรวจต่อเติมโรงจอดรถ", "สำรวจรางน้ำฝน"],
};
export const PRODUCT_CATALOG: Record<string, string[]> = {
  "กระเบื้องหลังคา": ["Prestige (เพรสทีจ)", "Excella", "Neustile", "Cotto Roof"],
  "รางน้ำฝน": ["รางน้ำฝน PVC", "รางน้ำฝนอลูมิเนียม"],
  "ฝ้าและผนัง": ["ฝ้าเพดานไฟเบอร์ซีเมนต์", "ผนังไฟเบอร์ซีเมนต์", "ไม้ฝา"],
  "ฉนวนและแผ่นสะท้อนความร้อน": ["แผ่นสะท้อนความร้อน", "Ultra Cool InnoGreen"],
  "อุปกรณ์หลังคา": ["ครอบสันหลังคา", "สกรูและอุปกรณ์ยึด"],
};
export const catalogOf = (k: InterestKind) => (k === "service" ? SERVICE_CATALOG : PRODUCT_CATALOG);
export const interestGroups = [...Object.keys(SERVICE_CATALOG), ...Object.keys(PRODUCT_CATALOG)];
export const cleanInterests = (xs?: Interest[]) => (xs ?? []).filter((i) => i.group && i.item);
export const interestSummary = (xs?: Interest[]) => {
  const c = cleanInterests(xs);
  return c.length === 0 ? "" : c.length <= 2 ? c.map((i) => i.item).join(", ") : `${c[0].item}, ${c[1].item} +${c.length - 2}`;
};
/** ข้อความความสนใจทั้งหมด ใช้เติมใบเปิดงานตอนเปิด Opp */
export const interestText = (l: { interests?: Interest[]; interest?: string }) => [...cleanInterests(l.interests).map((i) => (hasDetail(i.detail) ? `${i.item} (${detailText(i.detail)})` : i.item)), l.interest].filter(Boolean).join(", ");
/** แนะนำเส้นทาง: มีบริการ = เปิด Opp ; สินค้าอย่างเดียว = ส่งให้ร้าน */
export const suggestRoute = (xs?: Interest[], buy?: BuyMode): "solution" | "product" | "none" => {
  const c = cleanInterests(xs);
  if (c.length === 0) return "none";
  if (c.some((i) => i.kind === "service")) return "solution";
  return buy === "design" ? "solution" : "product";
};

/* ---------- ทำทีละรายการที่ลูกค้าสนใจ ---------- */
export type ItemRoute = "roof" | "solution" | "product";
export type OppPurpose = "product" | "solution";
export interface ItemPick { key: string; item: string; purpose: OppPurpose; solution?: SolutionKind }
export interface ItemState { key: string; item: string; state: "opp" | "dealer" | "closed"; purpose?: OppPurpose; ref?: string; reason?: string; at: string }
export const itemKey = (i: Interest) => `${i.kind}|${i.group}|${i.item}`;
const ROOF_GROUPS = ["งานหลังคา", "งานโครงสร้างหลังคา"];
export const routeOfInterest = (i: Interest): ItemRoute => (i.kind === "product" ? "product" : ROOF_GROUPS.includes(i.group) ? "roof" : "solution");
export const workOfInterest = (i: Interest): Work => (i.item.includes("ทรัส") ? "truss" : i.item.includes("อะเส") ? "ase" : "roof");
/** ฟอร์มเก็บข้อมูลแยกตาม Solution (ร่าง) */
export type SolutionKind = "solar" | "air" | "automation" | "ceiling" | "other";
export const solutionOf = (i: Interest): SolutionKind => (i.group === "พลังงานแสงอาทิตย์" ? "solar" : i.item.includes("แอร์") || i.item.includes("Air") ? "air" : i.item === "Home Automation" ? "automation" : i.group === "ฝ้า ผนัง และฉนวน" ? "ceiling" : "other");
export const SOLUTION_FIELDS: Record<SolutionKind, { title: string; fields: { k: string; label: string; opts?: string[]; ph?: string }[] }> = {
  solar: { title: "Solar Roof", fields: [
    { k: "bill", label: "ค่าไฟต่อเดือน (บาท)", ph: "เช่น 4,500" }, { k: "phase", label: "ระบบไฟ", opts: ["1 เฟส", "3 เฟส", "ไม่ทราบ"] },
    { k: "dir", label: "ทิศหลังคาที่ติดตั้ง", opts: ["ทิศใต้", "ตะวันออก", "ตะวันตก", "ทิศเหนือ", "ไม่ทราบ"] }, { k: "roof", label: "ชนิดหลังคา", opts: ["กระเบื้องคอนกรีต", "เมทัลชีท", "ลอนคู่", "อื่นๆ"] },
    { k: "peak", label: "ช่วงที่ใช้ไฟมากสุด", opts: ["กลางวัน", "กลางคืน", "ทั้งวัน"] }, { k: "battery", label: "ต้องการแบตเตอรี่", opts: ["ต้องการ", "ไม่ต้องการ", "ขอคำแนะนำ"] } ] },
  air: { title: "แอร์ (Air Solution)", fields: [
    { k: "rooms", label: "จำนวนห้อง", ph: "เช่น 3" }, { k: "size", label: "ขนาดห้อง (กว้าง x ยาว ม.)", ph: "เช่น 4x5, 3x4" },
    { k: "sun", label: "ห้องโดนแดด", opts: ["โดนแดดบ่าย", "โดนแดดเช้า", "ไม่โดนแดด"] }, { k: "old", label: "แอร์เดิม", opts: ["ไม่มี ติดใหม่", "เปลี่ยนแอร์เดิม"] } ] },
  automation: { title: "Home Automation", fields: [
    { k: "points", label: "จำนวนจุด", ph: "เช่น 12" }, { k: "control", label: "สิ่งที่อยากควบคุม", ph: "ไฟ ประตู กล้อง ม่าน" }, { k: "wifi", label: "Wi-Fi ในบ้าน", opts: ["มีแล้ว ทั่วบ้าน", "มีบางจุด", "ยังไม่มี"] } ] },
  ceiling: { title: "ฝ้าและฉนวน", fields: [
    { k: "area", label: "พื้นที่ (ตร.ม.)", ph: "เช่น 120" }, { k: "floors", label: "จำนวนชั้น", opts: ["1 ชั้น", "2 ชั้น", "3 ชั้นขึ้นไป"] },
    { k: "oldc", label: "ฝ้าเดิม", opts: ["ไม่มี", "ยิปซัม", "ไฟเบอร์ซีเมนต์", "ไม้"] }, { k: "issue", label: "ปัญหาที่เจอ", opts: ["บ้านร้อน", "ฝ้ารั่วซึม", "ฝ้าชำรุด", "ต่อเติมใหม่"] } ] },
  other: { title: "งานบริการอื่น", fields: [{ k: "detail", label: "รายละเอียดงาน", ph: "เช่น ขนาด จำนวน ตำแหน่ง" }] },
};
/** สรุปสถานะ Lead จากผลของแต่ละรายการ : ยังไม่ครบทุกรายการ = คงสถานะเดิม */
export function applyItem(l: Lead, s: ItemState): Lead {
  const items = [...(l.items ?? []).filter((x) => x.key !== s.key), s];
  const all = cleanInterests(l.interests);
  const doneAll = all.length > 0 && all.every((i) => items.some((x) => x.key === itemKey(i)));
  const base = { ...l, items, pick: undefined, firstContactAt: l.firstContactAt ?? s.at };
  if (!doneAll) return base;
  if (items.some((x) => x.state === "opp")) return { ...base, status: "converted" };
  const d = items.find((x) => x.state === "dealer");
  if (d) return { ...base, status: "dealer", dealerStep: "sent", dealerStore: d.ref, sentAt: s.at };
  return { ...base, status: "lost", lostReason: `ไม่สนใจทุกรายการ (${items.map((x) => x.reason).filter(Boolean).join(", ")})` };
}

/* ---------- บันทึกการติดต่อ ---------- */
export const CONTACT_CHANNELS = ["โทร", "LINE", "เข้าร้าน", "อื่นๆ"] as const;
export const CONTACT_OUTCOMES = ["คุยได้", "ไม่รับสาย", "นัดหมาย", "ขอเวลาคิด", "ปฏิเสธ"] as const;
export interface ContactLog { id: string; at: string; by: string; channel: (typeof CONTACT_CHANNELS)[number]; outcome: (typeof CONTACT_OUTCOMES)[number]; note: string; nextAt?: string }
/** จำนวนครั้งที่ไม่รับสายติดต่อกันล่าสุด */
export const trailingMisses = (cs?: ContactLog[]) => {
  let n = 0;
  for (let i = (cs?.length ?? 0) - 1; i >= 0; i--) { if (cs![i].outcome === "ไม่รับสาย") n++; else break; }
  return n;
};
export const CHANNELS = ["Home Online", "Contact Center", "LINE OA", "Walk-in", "Dealer Referral", "ลูกค้าเดิม"];
export interface SE { nick: string; name: string; store: string; color: string }
export const SE_ROSTER: SE[] = [
  { nick: "ฝน", name: "ฝน ฝนทิพย์", store: "ร้านหาดใหญ่โฮม", color: "#6366f1" },
  { nick: "บอส", name: "บอส บริหาร", store: "ร้านสงขลาวัสดุ", color: "#0891b2" },
  { nick: "มิ้น", name: "มิ้น มินตรา", store: "ร้านภูเก็ตวัสดุ", color: "#d97706" },
  { nick: "นุ้ย", name: "นุ้ย นุชนาฏ", store: "ร้านหาดใหญ่โฮม", color: "#7c3aed" },
  { nick: "โอ", name: "โอ อภิวัฒน์", store: "ร้านขอนแก่นโฮม", color: "#059669" },
  { nick: "แนน", name: "แนน นันทิยา", store: "ร้านกรุงเทพโฮม", color: "#db2777" },
];
export const seOfNick = (nick: string) => SE_ROSTER.find((s) => s.nick === nick);
export const OWNERS = SE_ROSTER.map((s) => s.nick);
export const LEAD_STATUS: Record<LeadStatus, { label: string; cls: string }> = {
  waiting: { label: "รอติดต่อ", cls: "bg-amber-100 text-amber-800" },
  contacting: { label: "กำลังสกรีน", cls: "bg-sky-100 text-sky-800" },
  qualified: { label: "รอเปิด Opp", cls: "bg-violet-100 text-violet-800" },
  converted: { label: "เปิด Opp แล้ว", cls: "bg-emerald-100 text-emerald-800" },
  dealer: { label: "ส่งให้ร้านแล้ว", cls: "bg-fuchsia-100 text-fuchsia-800" },
  lost: { label: "Loss", cls: "bg-rose-100 text-rose-700" },
};
export const DEALER_STEP: Record<DealerStep, { label: string; cls: string }> = {
  sent: { label: "รอร้านรับ", cls: "bg-fuchsia-50 text-fuchsia-700" },
  accepted: { label: "ร้านรับแล้ว", cls: "bg-sky-50 text-sky-700" },
  quoted: { label: "ร้านเสนอราคาแล้ว", cls: "bg-violet-50 text-violet-700" },
  won: { label: "ร้านปิดขาย", cls: "bg-emerald-100 text-emerald-800" },
  lost: { label: "ร้านแจ้ง Loss", cls: "bg-rose-50 text-rose-700" },
};
/* ---------- ตารางพื้นที่รับงานของร้าน (ใช้จ่าย Lead ออนไลน์) ---------- */
export interface Coverage { store: string; province: string; district?: string; priority: number }
export const DEFAULT_COVERAGE: Coverage[] = [
  { store: "ร้านหาดใหญ่โฮม", province: "สงขลา", district: "หาดใหญ่", priority: 1 },
  { store: "ร้านหาดใหญ่โฮม", province: "สงขลา", priority: 1 },
  { store: "ร้านสงขลาวัสดุ", province: "สงขลา", district: "เมืองสงขลา", priority: 1 },
  { store: "ร้านสงขลาวัสดุ", province: "สงขลา", priority: 2 },
  { store: "ร้านภูเก็ตวัสดุ", province: "ภูเก็ต", priority: 1 },
  { store: "ร้านขอนแก่นโฮม", province: "ขอนแก่น", priority: 1 },
  { store: "ร้านโคราชซีเมนต์", province: "นครราชสีมา", priority: 1 },
  { store: "ร้านขอนแก่นโฮม", province: "นครราชสีมา", priority: 2 },
  { store: "ร้านอุดรวัสดุ", province: "อุดรธานี", priority: 1 },
  { store: "ร้านชลบุรีโฮม", province: "ชลบุรี", priority: 1 },
  { store: "ร้านชลบุรีโฮม", province: "ระยอง", priority: 1 },
  { store: "ร้านเชียงใหม่ซีเมนต์", province: "เชียงใหม่", priority: 1 },
  { store: "ร้านกรุงเทพโฮม", province: "กรุงเทพมหานคร", priority: 1 },
  { store: "ร้านกรุงเทพโฮม", province: "นครปฐม", priority: 1 },
  { store: "ร้านนครสวรรค์วัสดุ", province: "นครสวรรค์", priority: 1 },
];
/** ร้านที่รับพื้นที่นี้: ตรงอำเภอก่อน แล้วเรียงตามลำดับ ; candidates = ทุกร้านที่รับพื้นที่ (เรียงตามลำดับจ่ายงาน) */
export function assignStore(cov: Coverage[], province: string, district?: string): { store: string | null; candidates: string[] } {
  const p = province.trim();
  const d = (district ?? "").trim();
  const rows = cov.filter((c) => c.province === p && (!c.district || (d && c.district === d)));
  rows.sort((a, b) => (a.district ? 0 : 1) - (b.district ? 0 : 1) || a.priority - b.priority);
  const candidates = [...new Set(rows.map((r) => r.store))];
  return { store: candidates[0] ?? null, candidates };
}
export const SE_STORES: Record<string, string> = Object.fromEntries(SE_ROSTER.map((s) => [s.nick, s.store]));
export const ROLE_STORES: Record<"coach" | "dealer", string[]> = { coach: ["ร้านหาดใหญ่โฮม", "ร้านสงขลาวัสดุ", "ร้านภูเก็ตวัสดุ"], dealer: ["ร้านหาดใหญ่โฮม"] };
const hashOf = (s: string) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
export const ownerOfLead = (id: string) => OWNERS[hashOf(id) % OWNERS.length];
export const ownerForProv = (prov: string): string => {
  const r = SE_ROSTER.find((s) =>
    (s.store === "ร้านหาดใหญ่โฮม" && (prov === "สงขลา" || prov === "ตรัง")) ||
    (s.store === "ร้านสงขลาวัสดุ" && prov === "สงขลา") ||
    (s.store === "ร้านภูเก็ตวัสดุ" && prov === "ภูเก็ต") ||
    (s.store === "ร้านขอนแก่นโฮม" && (prov === "ขอนแก่น" || prov === "นครราชสีมา")) ||
    (s.store === "ร้านกรุงเทพโฮม" && (prov === "กรุงเทพมหานคร" || prov === "นครปฐม")) ||
    (s.store === "ร้านชลบุรีโฮม" && (prov === "ชลบุรี" || prov === "ระยอง")) ||
    (s.store === "ร้านเชียงใหม่ซีเมนต์" && prov === "เชียงใหม่") ||
    (s.store === "ร้านนครสวรรค์วัสดุ" && prov === "นครสวรรค์")
  );
  return r?.nick ?? OWNERS[0];
};
export const DEALER_STORES = ["ร้านอุดรวัสดุ", "ร้านขอนแก่นโฮม", "ร้านหาดใหญ่โฮม", "ร้านภูเก็ตวัสดุ", "ร้านชลบุรีโฮม", "ร้านเชียงใหม่ซีเมนต์"];
export const DEALER_LOST = ["ลูกค้าต้องการเปรียบเทียบราคาเท่านั้น", "ยังไม่ตัดสินใจ รอพิจารณา", "ยังไม่มีแผนต่อเติมในช่วงนี้", "ราคาสูง ซื้อ SCG ที่ร้านอื่น", "ราคาสูง เปลี่ยนยี่ห้ออื่น", "สินค้าไม่พร้อมขาย ซื้อ SCG ที่ร้านอื่น", "สินค้าไม่พร้อมขาย เปลี่ยนยี่ห้ออื่น", "ไม่ตรงกับความต้องการลูกค้า"];
export const LOST_REASONS = ["งบประมาณไม่ถึง", "ยังไม่พร้อมต่อเติม", "อยู่นอกพื้นที่บริการ", "ติดต่อไม่ได้", "เลือกผู้ให้บริการอื่น"];

/* ---------- หน่วยงาน ---------- */
export type Party = "SE" | "KIM" | "SCM" | "ROOM" | "SURV";
export const PARTY: Record<Party, { label: string; sub: string; cls: string; icon: string }> = {
  SE: { label: "ทีมขาย", sub: "Lead · Opp · ใบเสนอราคา · ปิดขาย", cls: "bg-indigo-100 text-indigo-700", icon: "badge" },
  KIM: { label: "KIM", sub: "สำรวจ · แผนติดตั้ง · ควบคุมงาน · ส่งมอบ", cls: "bg-cyan-100 text-cyan-800", icon: "engineering" },
  SCM: { label: "SCM", sub: "เตรียมสินค้า · สั่งโรงงาน · ขนส่ง", cls: "bg-amber-100 text-amber-800", icon: "inventory_2" },
  ROOM: { label: "ห้องแบบ", sub: "ขีดแนวอะเส · แบบทรัส · Cutting List", cls: "bg-fuchsia-100 text-fuchsia-800", icon: "architecture" },
  SURV: { label: "ทีมสำรวจ", sub: "สำรวจหน้างาน Smart Solution · รายงานสำรวจ · ใบเสนอราคา", cls: "bg-teal-100 text-teal-800", icon: "engineering" },
};

/* ---------- Project Timeline (แม่แบบตามไฟล์ PT) ---------- */
export type Segment = "general" | "hbd";
export type Work = "roof" | "truss" | "ase" | "survey";
/** ค่าสำรวจของงานชนิดสำรวจ (ค่าสมมติ รอยืนยัน) หักจากค่าติดตั้งตอนปิดขาย */
export const SURVEY_FEE = 1500;
export type StepKey = "plan_in" | "ase_mark" | "truss_design" | "estimate_room" | "quote1" | "survey_fee" | "deposit" | "survey" | "quote2" | "close" | "install_plan" | "deliver_frame" | "install_frame" | "deliver" | "install" | "handover";
export interface Send { party: Party; title: string; at: "start" | "done" }
export interface StepDef { key: StepKey; label: string; owner: Party; day: number; post: boolean; hint: string; sends: Send[]; result?: string }

export const SEGMENT_LABEL: Record<Segment, string> = { general: "ลูกค้าทั่วไป", hbd: "HBD Focus (ปิดขายจากแบบ)" };
export const WORK_LABEL: Record<Work, string> = { roof: "มุงหลังคาอย่างเดียว", truss: "โครงทรัส + มุงหลังคา", ase: "อะเส + โครงทรัส + มุงหลังคา", survey: "งานสำรวจ (Smart Solution / BA)" };

const DAYS: Record<Segment, Record<Work, Partial<Record<StepKey, number>>>> = {
  general: {
    roof: { plan_in: 1, quote1: 3, deposit: 4, survey: 9, quote2: 11, close: 12, install_plan: 15, deliver: 23, install: 30, handover: 31 },
    truss: { plan_in: 1, ase_mark: 4, quote1: 6, deposit: 7, survey: 12, truss_design: 16, quote2: 18, close: 19, install_plan: 21, deliver_frame: 28, install_frame: 34, deliver: 36, install: 43, handover: 44 },
    ase: { plan_in: 1, ase_mark: 4, quote1: 6, deposit: 7, survey: 12, truss_design: 16, quote2: 18, close: 19, install_plan: 21, deliver_frame: 29, install_frame: 35, deliver: 37, install: 44, handover: 45 },
    survey: { plan_in: 1, survey_fee: 2, deposit: 3, survey: 7, quote2: 10, close: 12, install_plan: 15, deliver: 23, install: 30, handover: 31 },
  },
  hbd: {
    roof: { plan_in: 1, quote1: 3, close: 4, install_plan: 7, deliver: 15, install: 22, handover: 23 },
    truss: { plan_in: 1, truss_design: 5, quote1: 7, close: 8, install_plan: 11, deliver_frame: 17, install_frame: 23, deliver: 25, install: 32, handover: 33 },
    ase: { plan_in: 1, truss_design: 5, quote1: 7, close: 8, install_plan: 11, deliver_frame: 18, install_frame: 24, deliver: 26, install: 33, handover: 34 },
    survey: { plan_in: 1, survey_fee: 2, deposit: 3, survey: 7, quote2: 10, close: 12, install_plan: 15, deliver: 23, install: 30, handover: 31 },
  },
};
const ORDER: Record<Segment, Record<Work, StepKey[]>> = {
  general: {
    roof: ["plan_in", "quote1", "deposit", "survey", "quote2", "close", "install_plan", "deliver", "install", "handover"],
    truss: ["plan_in", "ase_mark", "quote1", "deposit", "survey", "truss_design", "quote2", "close", "install_plan", "deliver_frame", "install_frame", "deliver", "install", "handover"],
    ase: ["plan_in", "ase_mark", "quote1", "deposit", "survey", "truss_design", "quote2", "close", "install_plan", "deliver_frame", "install_frame", "deliver", "install", "handover"],
    survey: ["plan_in", "survey_fee", "deposit", "survey", "quote2", "close", "install_plan", "deliver", "install", "handover"],
  },
  hbd: {
    roof: ["plan_in", "quote1", "close", "install_plan", "deliver", "install", "handover"],
    truss: ["plan_in", "truss_design", "quote1", "close", "install_plan", "deliver_frame", "install_frame", "deliver", "install", "handover"],
    ase: ["plan_in", "truss_design", "quote1", "close", "install_plan", "deliver_frame", "install_frame", "deliver", "install", "handover"],
    survey: ["plan_in", "survey_fee", "deposit", "survey", "quote2", "close", "install_plan", "deliver", "install", "handover"],
  },
};
const POST: StepKey[] = ["install_plan", "deliver_frame", "install_frame", "deliver", "install", "handover"];
const DELIVER_LABEL: Record<Work, string> = { roof: "ส่งกระเบื้อง", truss: "ส่งกระเบื้อง", ase: "ส่งกระเบื้อง", survey: "ส่งอุปกรณ์เข้าหน้างาน" };
const INSTALL_LABEL: Record<Work, string> = { roof: "ติดตั้งกระเบื้อง", truss: "ติดตั้งกระเบื้อง", ase: "ติดตั้งกระเบื้อง", survey: "ติดตั้งหน้างาน" };

function surveyMeta(key: StepKey): Omit<StepDef, "day" | "post" | "key"> | null {
  switch (key) {
    case "plan_in": return { label: "เปิด Opp รับความต้องการ", owner: "SE", hint: "ทีมขายเปิด Opp และสรุปความต้องการลูกค้า (งานชนิดสำรวจไม่มีขั้นรับแบบ/ถอดแบบ)", sends: [] };
    case "survey_fee": return { label: "ปิดสำรวจ (เก็บค่าสำรวจ)", owner: "SE", hint: "ตกลงให้ลูกค้าจ้างสำรวจ แล้วเก็บค่าสำรวจ (หักจากค่าติดตั้งตอนปิดขาย)", sends: [] };
    case "deposit": return { label: "ล็อกคิว + ส่งงานให้ทีมสำรวจ", owner: "SE", hint: "นัดวันเข้าสำรวจกับลูกค้า แล้วส่งข้อมูลลูกค้า/หน้างานเข้าแอปทีมสำรวจ", sends: [{ party: "SURV", title: "ข้อมูลลูกค้า/หน้างาน + วันนัดสำรวจที่ล็อกคิวแล้ว", at: "done" }] };
    case "survey": return { label: "ลงสำรวจ + ส่งรายงานสำรวจและใบเสนอราคา", owner: "SURV", hint: "ทีมสำรวจเข้าสำรวจหน้างาน แล้วส่งรายงานสำรวจและใบเสนอราคากลับมาให้ทีมขาย", sends: [], result: "รายงานสำรวจ + ใบเสนอราคา (ไฟล์)" };
    case "quote2": return { label: "นำเสนอราคาให้ลูกค้า", owner: "SE", hint: "ทีมขายนำใบเสนอราคาจากทีมสำรวจเสนอลูกค้า ตามผลและต่อรอง", sends: [] };
    case "close": return { label: "ปิดขาย (ลูกค้าชำระงวดแรก)", owner: "SE", hint: "ลูกค้าชำระงวดแรกตามแผนชำระ (หักค่าสำรวจที่จ่ายแล้ว) แล้วส่งข้อมูลปิดขายให้ KIM และรายการสินค้าให้ SCM", sends: [{ party: "KIM", title: "ข้อมูลปิดขาย เพื่อเตรียมแผนติดตั้ง", at: "done" }, { party: "SCM", title: "รายการสินค้า/อุปกรณ์ (เตรียมของ + ขนส่ง)", at: "done" }] };
    default: return null;
  }
}
function meta(key: StepKey, seg: Segment, work: Work): Omit<StepDef, "day" | "post" | "key"> {
  if (work === "survey") { const m = surveyMeta(key); if (m) return m; }
  switch (key) {
    case "plan_in": return { label: "รับแบบ", owner: "SE", hint: "ทีมขายรับแบบจากลูกค้า และเปิด Opp", sends: [] };
    case "estimate_room": return { label: "ห้องแบบทำประมาณการ", owner: "ROOM", hint: "ห้องแบบถอดแบบและทำประมาณการให้ทีมขาย ส่งไฟล์กลับมาเพื่อทำใบเสนอราคา", sends: [{ party: "ROOM", title: "แบบแปลน + ใบเปิดงาน ขอทำประมาณการ", at: "start" }], result: "ประมาณการ (ไฟล์)" };
    case "ase_mark": return { label: "ขีดแนวอะเส", owner: "ROOM", hint: "ห้องแบบขีดแนวอะเส ส่งผลกลับมาให้ทีมขายใช้ทำประมาณการ", sends: [{ party: "ROOM", title: "ข้อมูลลูกค้า + แบบแปลน ขอขีดแนวอะเส", at: "start" }], result: "ผลขีดแนวอะเส (ไฟล์)" };
    case "truss_design":
      return seg === "hbd"
        ? { label: "ขีดแนวอะเส + ทำแบบทรัส + Cutting List", owner: "ROOM", hint: "ลูกค้า HBD ส่งแบบมา ห้องแบบทำแบบทรัสทันที ไม่ต้องรอสำรวจ", sends: [{ party: "ROOM", title: "แบบแปลน ขอขีดแนวอะเส + ทำแบบทรัส", at: "start" }], result: "แบบทรัส + Cutting List (ไฟล์)" }
        : { label: "ทำแบบทรัส + Cutting List", owner: "ROOM", hint: "ส่งรายงานสำรวจจาก KIM ให้ห้องแบบทำแบบทรัสและ Cutting List", sends: [{ party: "ROOM", title: "รายงานสำรวจ + แบบ ขอทำแบบทรัส/Cutting List", at: "start" }], result: "แบบทรัส + Cutting List (ไฟล์)" };
    case "quote1": return { label: "เสนอราคาจากแบบ", owner: "SE", hint: work === "roof" ? "ทีมขายถอดแบบรายหมวด ทำประมาณการ และส่งใบเสนอราคาให้ลูกค้า" : "ทีมขายถอดแบบรายหมวดโดยใช้ผลขีดแนวอะเสจากห้องแบบ ทำประมาณการ แล้วส่งใบเสนอราคาให้ลูกค้า", sends: [] };
    case "deposit": return { label: "ปิดมัดจำ + ล็อกคิวสำรวจ", owner: "SE", hint: "ลูกค้าจ่ายมัดจำบนแอป ล็อกวันเข้าสำรวจ แล้วส่งข้อมูลให้ KIM และรายการจองสินค้าให้ SCM", sends: [{ party: "KIM", title: "ข้อมูลงานสำรวจ + วันนัดสำรวจที่ล็อกคิวแล้ว", at: "done" }, { party: "SCM", title: "รายการสินค้าที่ขอจอง (กันสินค้า)", at: "done" }] };
    case "survey_fee": return { label: "เก็บค่าสำรวจ", owner: "SE", hint: "ใช้เฉพาะงานชนิดสำรวจ", sends: [] };
    case "survey": return { label: "สำรวจหน้างาน + รายงานสำรวจ", owner: "KIM", hint: "KIM เข้าสำรวจตามวันนัด และส่งไฟล์รายงานสำรวจกลับมา", sends: [], result: "รายงานสำรวจ (ไฟล์)" };
    case "quote2": return { label: "เสนอราคาหลังสำรวจ", owner: "SE", hint: work === "roof" ? "ทีมขายถอดแบบละเอียดตามรายงานสำรวจ (Confirm/Revise รายหมวด) แล้วเสนอราคาใหม่" : "ทีมขายถอดแบบละเอียด เช็ครายงานสำรวจ + แบบทรัส/Cutting List จากห้องแบบ แล้วทำใบเสนอราคาฉบับหลังสำรวจ", sends: [] };
    case "close": return { label: "ปิดขาย (ลูกค้าชำระงวดแรก)", owner: "SE", hint: "ลูกค้าชำระงวดแรกตามแผนชำระ (ไม่ต่ำกว่าต้นทุนสินค้า) แล้วส่งข้อมูลปิดขายให้ KIM และใบเสนอราคาฉบับแก้ไขให้ SCM เพื่อสั่งสินค้า", sends: [{ party: "KIM", title: "ข้อมูลปิดขาย เพื่อเตรียมแผนติดตั้ง", at: "done" }, { party: "SCM", title: "ใบเสนอราคาฉบับแก้ไข (Map สินค้า + สั่งโรงงาน)", at: "done" }] };
    case "install_plan": return { label: "แจ้งแผนติดตั้งลูกค้า", owner: "KIM", hint: "KIM วางแผนติดตั้งจากวันที่สินค้าครบ แล้วแจ้งลูกค้าใน Line กลุ่ม", sends: [], result: "แผนติดตั้ง (วันเริ่ม-วันจบ)" };
    case "deliver_frame": return { label: work === "ase" ? "ส่งอะเส + ทรัส เข้าหน้างาน" : "ส่งโครงทรัส เข้าหน้างาน", owner: "SCM", hint: "SCM ส่งทรัส (และอะเส) ที่สั่งตัดเข้าหน้างาน ต้องชำระงวดที่ถึงกำหนดก่อน", sends: [], result: "สถานะจัดส่งโครง" };
    case "install_frame": return { label: work === "ase" ? "ติดตั้งอะเส + ทรัส" : "ติดตั้งโครงทรัส", owner: "KIM", hint: "ช่างติดตั้งโครง เมื่อใกล้เสร็จให้แจ้ง SCM ส่งกระเบื้องเข้าหน้างาน", sends: [], result: "ความคืบหน้าติดตั้งโครง" };
    case "deliver": return { label: DELIVER_LABEL[work], owner: "SCM", hint: work === "roof" || work === "survey" ? "SCM สั่งโรงงานและขนส่งสินค้าเข้าหน้างาน" : "SCM ส่งกระเบื้องเข้าหน้างาน เมื่อติดตั้งโครงใกล้เสร็จ", sends: [], result: "สถานะจัดส่งสินค้า" };
    case "install": return { label: INSTALL_LABEL[work], owner: "KIM", hint: "ช่างเข้าติดตั้ง และ KIM เข้าตรวจงาน", sends: [], result: "ความคืบหน้าติดตั้ง / ผลตรวจงาน" };
    case "handover": return { label: "ส่งมอบงาน + ใบรับประกัน", owner: "KIM", hint: "KIM ส่งมอบงานกับลูกค้า และออกใบรับประกัน", sends: [], result: "ใบส่งมอบงาน + ใบรับประกัน" };
  }
}
/** งานที่เลือก "ส่งห้องแบบทำประมาณการ" เพิ่มขั้นก่อนเสนอราคา และเลื่อนวันของขั้นถัดไป */
export const ROOM_EST_DAYS = 2;
export function template(seg: Segment, work: Work, room = false): StepDef[] {
  const order = ORDER[seg][work];
  const qi = order.indexOf("quote1");
  const withRoom = room && qi >= 0;
  const keys: StepKey[] = withRoom ? [...order.slice(0, qi), "estimate_room", ...order.slice(qi)] : order;
  return keys.map((key, idx) => {
    const days = DAYS[seg][work];
    let day = days[key] ?? 0;
    if (withRoom && key === "estimate_room") day = (days[keys[idx - 1]] ?? 0) + ROOM_EST_DAYS;
    else if (withRoom && idx > qi) day += ROOM_EST_DAYS;
    return { key, day, post: POST.includes(key), ...meta(key, seg, work) };
  });
}
export const planTotals = (steps: StepDef[]) => {
  const close = steps.find((s) => s.key === "close")?.day ?? 0;
  const last = steps[steps.length - 1].day;
  return { total: last, afterClose: last - close };
};

/* ---------- ใบเปิดงาน (Step 1–5 ตามต้นแบบทีม JV) ---------- */
export type ShopType = "GT" | "MT";
export interface Intake {
  email?: string; ctype: string; fam?: string;
  requestDate: string; shop?: string; shopCode?: string; shopType?: ShopType;
  btype: string; bchar: string; district: string; loc?: string; sea: string; terr: string[];
  warrSame: boolean; warrName?: string;
  refJob?: string; svc: string[]; pkgType: "total" | "standard"; pkg: string; det: Cat[]; round: "all" | "top" | "bottom";
  ase: string; chc: string; st2: boolean; truss?: string; muk?: string; rc?: string; eave: number;
  tile: string; tileModel: string; color: string; shape?: string; deg?: string; ins: string;
  files: { name: string; size: string }[];
}
export const CTYPES = ["ลูกค้าทั่วไป", "HBD", "VIP"];
/** GT = ร้านค้าทั่วไป · MT = Modern Trade */
export const SHOPS: Record<string, ShopType> = { "ร้าน สหชัยรุ่งเรือง จำกัด": "GT", "ยงฮวดการค้า": "GT", "ไทวัสดุ หาดใหญ่": "MT", "โฮมโปร หาดใหญ่": "MT", "SCG Home Experience": "MT" };
export const PROV: Record<string, string[]> = {
  "สงขลา": ["หาดใหญ่", "เมืองสงขลา", "สะเดา", "จะนะ"],
  "กรุงเทพมหานคร": ["บางซื่อ", "จตุจักร", "บางนา", "ลาดพร้าว"],
  "เชียงใหม่": ["เมืองเชียงใหม่", "สันทราย", "หางดง"],
  "ภูเก็ต": ["เมืองภูเก็ต", "กะทู้", "ถลาง"],
  "ขอนแก่น": ["เมืองขอนแก่น", "บ้านไผ่"],
};
/** ลูกค้า SCG Family (ข้อมูลสมมติ) */
export const FAMILY = [
  { name: "คุณกวี มิ่งขวัญเจริญ", tel: "062-345-6789", fam: "Fam2026000101", ctype: "ลูกค้าทั่วไป", email: "kawee.m@example.com" },
  { name: "คุณกวีนา ทองดี", tel: "089-555-1212", fam: "Fam2026000345", ctype: "VIP", email: "kaweena.t@example.com" },
  { name: "คุณสมชาย ใจดี", tel: "081-234-5678", fam: "Fam2026000112", ctype: "HBD", email: "somchai.j@example.com" },
  { name: "คุณเยาวลักษณ์ เพชรนิล", tel: "062-555-0077", fam: "Fam2026000077", ctype: "HBD", email: "yaowalak.p@example.com" },
];
export const BTYPES = ["บ้านเดี่ยว/โครงการ/อาคารขนาดใหญ่", "ทาวน์โฮม", "อาคารพาณิชย์", "โรงงาน/โกดัง"];
export const BCHARS = ["ที่พักอาศัย", "โรงพยาบาล/อาคารสำนักงาน", "ร้านค้า", "โรงเรียน"];
export const SEA_OPTS = ["น้อยกว่า 2 กม.", "2 - 5 กม.", "มากกว่า 5 กม."];
export const TERRAIN: Record<string, string> = {
  A: "A : หลังคาทั่วไปที่ตั้งอยู่บนพื้นที่ทั่วไป",
  B: "B : หลังคาซับซ้อน / อาคารขนาดใหญ่ / โค้งโอบลม",
  C: "C : หลังคาที่สันหลังคาเกิน 18 เมตร / อยู่บนเนินเขา หน้าผา ช่องลม หรือที่ตั้งอยู่บริเวณที่เกิด Dramatic Effects",
  D: "D : อาคารที่ไม่มีฝ้าเพดาน",
};
export const SVC_LABEL: Record<string, string> = { prod: "ประมาณการเฉพาะค่าสินค้า", labor: "ประมาณการเฉพาะค่าแรง", sol: "ประมาณการ Solution (ของรวมแรง)" };
export const PKG_OPTS = ["Complete Roof (รับประกัน 5 ปี)", "Basic Roof (รับประกัน 1 ปี)"];
export const ASE_OPTS = ["อะเสกัลวาไนซ์", "อะเสไม้", "อะเสเหล็กกล่อง"];
export const CHC_OPTS = ["6 นิ้ว และ 8 นิ้ว", "6 นิ้ว", "8 นิ้ว"];
export const RC_OPTS = ["ใหม่ (ไม่มีหลังคาเดิม)", "รื้อหลังคาเดิม", "ซ่อมบางส่วน"];
export const TILE_OPTS = ["Prestige (เพรสทีจ)", "Excella", "Neustile", "Cotto Roof"];
export const TILE_MODEL_OPTS = ["Standard (ธรรมดา)", "Cool", "Cool Plus"];
export const COLOR_OPTS = ["มิดไนท์เกรย์", "เทาปีกนก", "โอ๊คแดง", "น้ำตาลช็อกโกแลต"];
export const SHAPE_OPTS = ["ทรงจั่ว", "ทรงปั้นหยา", "ทรงมะนิลา", "ทรงเพิงหมาแหงน"];
export const INS_OPTS = ["ไม่ใช้", "แผ่นสะท้อนความร้อน", "Ultra Cool InnoGreen"];
export const ROUND_LABEL = { all: "รวมรอบ (รอบบน+รอบล่าง)", top: "รอบบน", bottom: "รอบล่าง" } as const;
export const CAT_ORDER: Cat[] = ["ase", "truss", "tile", "fascia"];
/** กลุ่มลูกค้าที่ใช้เลือก Flow: ประเภทลูกค้า HBD = ปิดขายจากแบบ (ไม่มีมัดจำ/สำรวจ) นอกนั้นเป็นลูกค้าทั่วไป */
export const segmentOfCtype = (ctype: string): Segment => (ctype === "HBD" ? "hbd" : "general");
/** ประเภทงานที่ใช้เลือกแม่แบบ PT: เลือกอะเส = อะเส+ทรัส+มุง · เลือกโครงหลังคา = ทรัส+มุง · นอกนั้นมุงอย่างเดียว */
export const workOfDet = (det: Cat[]): Work => (det.includes("ase") ? "ase" : det.includes("truss") ? "truss" : "roof");
/** ข้อมูลที่ยังขาดในใบเปิดงาน (ตามต้นแบบ: Step 4 ต้องมีบริการ/หมวดส่งถอดแบบ/max truss/Roof condition/ทรงหลังคา/องศา, Step 5 ต้องมีไฟล์แนบ) */
export function missingOf(i: Intake): { s4: string[]; s5: boolean; any: boolean } {
  const s4: string[] = [];
  if (!i.svc.length) s4.push("บริการ");
  if (!i.det.length) s4.push("หมวดส่งถอดแบบ");
  if (i.det.includes("truss") && !i.truss) s4.push("ระยะ max truss");
  if (!i.rc) s4.push("Roof condition");
  if (!i.shape) s4.push("ทรงหลังคา");
  if (!i.deg) s4.push("องศา");
  const s5 = i.files.length === 0;
  return { s4, s5, any: s4.length > 0 || s5 };
}
/** ใบเปิดงานตัวอย่างของงานในข้อมูลตั้งต้น */
export function sampleIntake(s: { province: string; segment: Segment; work: Work; requestDate: string }): Intake {
  const det = catsOf(s.work);
  const roofOnly = s.work === "roof";
  return {
    ctype: s.segment === "hbd" ? "HBD" : "ลูกค้าทั่วไป", requestDate: s.requestDate, shop: "ร้าน สหชัยรุ่งเรือง จำกัด", shopType: "GT",
    btype: BTYPES[0], bchar: BCHARS[0], district: (PROV[s.province] ?? [])[0] ?? "-", loc: "https://maps.app.goo.gl/sample", sea: SEA_OPTS[1], terr: ["B"],
    warrSame: true, svc: ["sol"], pkgType: roofOnly ? "standard" : "total", pkg: PKG_OPTS[0], det, round: "all",
    ase: ASE_OPTS[0], chc: CHC_OPTS[0], st2: false, truss: roofOnly ? undefined : "1.20", muk: roofOnly ? undefined : "4", rc: RC_OPTS[0], eave: 2,
    tile: TILE_OPTS[0], tileModel: TILE_MODEL_OPTS[0], color: COLOR_OPTS[0], shape: SHAPE_OPTS[0], deg: "30", ins: INS_OPTS[2],
    files: [{ name: "แบบแปลนหลังคา.pdf", size: "1.2 MB" }],
  };
}

/* ---------- Job ---------- */
/** โมเดลธุรกิจ: Housing Expert (ร้านตัวแทน มัดจำ 30%) / SCG Home (มัดจำคงที่ 30,000 บาท) */
export type Model = "he" | "scg" | "gt";
export const MODEL_LABEL: Record<Model, string> = { he: "Housing Expert", scg: "SCG Home", gt: "GT" };
/** ส่วนลดช่องทางเมื่อร้านเปิด PO ถึง SCG (% จากราคาลูกค้ารวม VAT) : GT 5% / HE 7% / SCG Home ไม่มีส่วนลด แต่ได้คอมมิชชั่นภายหลัง 7% */
export const CHANNEL_DISCOUNT: Record<Model, number> = { gt: 5, he: 7, scg: 0 };
export const SCG_COMMISSION_PCT = 7;
/** รับชำระผ่านระบบ CRM เฉพาะ SCG Home : HE / GT ร้านเก็บเงินลูกค้าเอง แล้วใช้ใบตัวแทนเป็น PO ถึง SCG */
export const collectsInCrm = (m: Model) => m === "scg";
export const channelNet = (gross: number, m: Model) => Math.round(gross * (100 - CHANNEL_DISCOUNT[m])) / 100;
/** GT : ค่าบริการประมาณการ (แจ้งทำประมาณการ / ประมาณการพร้อมค่าบริการ ราคาเท่ากัน) ร้านเซ็น PO ถึง SCG */
export const GT_ESTIMATE_FEE = 2500;
export const poNoOf = (j: { id: string; model: Model }, tag: string) => `PO-${j.model.toUpperCase()}-${j.id.slice(2)}-${tag}`;
export interface StoreLoop { status: "sent" | "quoted" | "won" | "lost"; sentAt: string; quotedAt?: string; amount?: number; items?: number; closedAt?: string; reason?: string }
export interface QuoteVer { v: number; pkg: string; promo: string; prep: number; gross: number; total: number; agentNet?: number; at: string; sent?: boolean }
export interface EstimatePo { no: string; fee: number; approver: string; role: "owner" | "delegate"; at: string }
/** หมวดงานที่ห้องแบบถอดแบบ */
export type Cat = "ase" | "truss" | "tile" | "fascia";
export const CAT_LABEL: Record<Cat, string> = { ase: "อะเส (ขีดแนวอะเส)", truss: "โครงทรัส", tile: "กระเบื้อง", fascia: "เชิงชาย" };
export const catsOf = (w: Work): Cat[] => (w === "survey" ? [] : w === "roof" ? ["tile", "fascia"] : w === "truss" ? ["truss", "tile", "fascia"] : ["ase", "truss", "tile", "fascia"]);
export interface Csat { avg: number; nps: number; comment?: string; at: string }
export interface CsatRound { sentAt?: string; done?: Csat }
export interface Right { id: string; name: string; expiresAt: string; usedAt?: string }
/** ชุดสิทธิพิเศษที่มอบหลังลูกค้าตอบแบบประเมินรอบ 1 (ค่าสมมติ อายุตามจำนวนวัน) */
export const RIGHT_TEMPLATES = [
  { name: "ส่วนลดล้างแอร์ 15%", days: 90 },
  { name: "สำรวจต่อเติมโรงจอดรถ ราคาพิเศษ", days: 60 },
  { name: "สำรวจรางน้ำฝน ราคาพิเศษ", days: 60 },
];
/** คำถาม CSAT ตามต้นแบบ JV (2 รอบ) */
export const CSAT_Q = {
  r1: ["ความรวดเร็วในการติดต่อและนัดหมาย", "ความชัดเจนของใบเสนอราคาและคำแนะนำ", "ความเหมาะสมของราคาและเงื่อนไข"],
  r2: ["คุณภาพงานติดตั้ง", "ความตรงต่อเวลาตามแผนงาน", "ความสะอาดเรียบร้อยหลังติดตั้งและการส่งมอบ"],
};
export const addDays = (iso: string, n: number) => new Date(new Date(iso).getTime() + n * 86400e3).toISOString();
export function rightState(r: Right): "ok" | "soon" | "used" | "expired" {
  if (r.usedAt) return "used";
  const left = (new Date(r.expiresAt).getTime() - NOW.getTime()) / 86400e3;
  return left < 0 ? "expired" : left <= 14 ? "soon" : "ok";
}
/** รายงานสำรวจหน้างาน (กรอกโดย KIM / ทีมสำรวจ) */
export interface SurveyReport { at: string; by: string; area: number; shape: string; slope: number; condition: string; access: string; photos: number; notes: string }
export const ROOM_DESIGNERS = ["ปลา", "อิ้งค์", "แบงค์"];
/** คำเตือนงานค้างจากผู้จัดการถึงพนักงาน (จำลอง) */
export interface Nudge { id: string; se: string; by: string; at: string; text: string; readAt?: string }

/* ---------- คำขอชำระเงิน (ค่าสำรวจ / มัดจำ / ปิดขาย) : จำลองการส่งทาง LINE OA ---------- */
export type PayMethod = "qr" | "card" | "transfer" | "store" | "po";
export const PAY_METHOD: Record<PayMethod, { label: string; icon: string; sub: string }> = {
  qr: { label: "PromptPay QR", icon: "qr_code_2", sub: "สแกนจ่ายผ่านแอปธนาคาร ระบบยืนยันอัตโนมัติ" },
  card: { label: "บัตรเครดิต / เดบิต", icon: "credit_card", sub: "ชำระออนไลน์ ระบบยืนยันอัตโนมัติ" },
  transfer: { label: "โอนเงิน + แนบสลิป", icon: "receipt_long", sub: "ทีมขายตรวจสลิปแล้วยืนยัน" },
  store: { label: "ชำระที่ร้าน / เงินสด", icon: "storefront", sub: "ทีมขายบันทึกรับเงินเอง" },
  po: { label: "เปิด PO / ใบแจ้งหนี้", icon: "description", sub: "ลูกค้าองค์กรส่งเลข PO แล้วชำระตามเครดิตเทอม" },
};
export interface PaymentReq {
  id: string; step: "survey_fee" | "deposit" | "close" | "inst2" | "inst3"; label: string; amount: number; methods: PayMethod[]; dueAt: string;
  /** ผู้รับเงิน: ร้านตัวแทน หรือ ลูกค้าจ่ายตรงเข้า SCG */ payee?: "store" | "scg"; /** เลข PO / เครดิตเทอม (วัน) เมื่อเปิด PO */ po?: string; poTerm?: number; /** วิธีที่ลูกค้าเลือกไว้ตอนส่งสลิป/PO */ pending?: PayMethod; /** เตือนอัตโนมัติที่ส่งแล้ว: t3 = ก่อนครบกำหนด 3 วันทำการ, t0 = วันครบกำหนด, over = เลยกำหนด */ reminders?: ("t3" | "t0" | "over")[];
  status: "requested" | "slip" | "paid"; method?: PayMethod; requestedAt: string; paidAt?: string; surveyAt?: string; receiptNo?: string;
}
export interface JobLog { at: string; text: string }
export interface Job {
  id: string; opsId: string; leadId?: string; customer: string; phone: string; province: string; segment: Segment; work: Work;
  value: number; quote1Value?: number; model: Model; revise?: Cat[]; intake?: Intake; owner: string; startedAt: string; done: Partial<Record<StepKey, string>>; surveyAt?: string;
  /** งานชนิดสำรวจ: รายละเอียดงาน เช่น ติดตั้งแอร์ 3 ห้อง */ scope?: string;
  csat?: { r1?: CsatRound; r2?: CsatRound }; rights?: Right[]; /** ร้านที่รับงาน (คำนวณจากจังหวัด) */ store?: string;
  scm: { ordered?: string; readyEta?: string }; lastTouchAt: string; log: JobLog[]; cancelReason?: string; payments?: PaymentReq[]; plan?: PayPlan;
  /** ใครทำประมาณการ (เฉพาะงาน HBD / ทรัส / อะเส ; GT = ห้องแบบกลางทุกงาน) */ estimateBy?: "self" | "room"; /** GT : วงจรส่งรายการสินค้าให้ร้านเสนอราคาเอง แล้วร้านส่งผลกลับ */ storeLoop?: StoreLoop; /** ใบเสนอราคาที่บันทึกไว้ (หลายเวอร์ชัน) */ quotes?: QuoteVer[]; /** GT : PO ค่าประมาณการที่ร้านอนุมัติแล้ว (CRM รันเลขให้เอง) */ estimatePo?: EstimatePo;
  /** ห้องแบบที่กดรับงานของแต่ละขั้น (คนแรกที่กดรับได้งาน) */ roomClaims?: Partial<Record<StepKey, { by: string; at: string }>>;
  /** รายงานสำรวจจาก KIM / ทีมสำรวจ */ surveyReport?: SurveyReport;
  /** Opp ขายสินค้าอย่างเดียว (ประมาณการสินค้า -> ร้านเสนอราคา) หรือ Solution พร้อมติดตั้ง */ purpose?: OppPurpose; /** ข้อมูลเฉพาะ Solution ที่เก็บตอนเปิด Opp */ solutionInfo?: { kind: SolutionKind; values: Record<string, string> };
}
export const usesRoomEstimate = (j: Pick<Job, "estimateBy" | "segment" | "work" | "model">) => j.estimateBy === "room" && (j.model === "gt" || j.segment === "hbd" || j.work === "truss" || j.work === "ase");
const PRODUCT_STEPS: StepKey[] = ["plan_in", "quote1", "close"];
export const stepsOf = (j: Job) => { const t = template(j.segment, j.work, usesRoomEstimate(j)); return j.purpose === "product" ? t.filter((s) => PRODUCT_STEPS.includes(s.key)) : t; };
export const currentStep = (j: Job): StepDef | null => (j.cancelReason ? null : stepsOf(j).find((s) => !j.done[s.key]) ?? null);
export const isFinished = (j: Job) => !j.cancelReason && stepsOf(j).every((s) => j.done[s.key]);
export const hasDeposit = (j: Job) => j.segment === "general";
export const depositOf = (j: Job) => (!hasDeposit(j) ? 0 : j.work === "survey" ? SURVEY_FEE : j.model === "scg" ? DEPOSIT_SCG : Math.round(((j.quote1Value ?? j.value) * DEPOSIT_PCT) / 100));
export const depositLabel = (j: Job) => (j.work === "survey" ? "ค่าสำรวจ (หักจากค่าติดตั้ง)" : j.model === "scg" ? "มัดจำคงที่ ฿30,000 (SCG Home)" : `มัดจำ 30% (${MODEL_LABEL[j.model]})`);

/* ---------- แผนชำระเงินในใบเสนอราคา (แบ่งงวด) : ผูกกับด่านการชำระก่อนส่งของ/ติดตั้ง ---------- */
export const PLAN_THRESHOLD = 1_000_000; // ตั้งแต่ 1 ล้านบาท (รวม VAT) ขึ้นไป = 3 งวด
export const COST_RATIO = 0.5; // ต้นทุนสินค้าต่อราคาขาย (ตัวอย่าง) ทีมขายเห็นแค่ % ขั้นต่ำของงวดแรก ไม่เห็นต้นทุน
export const minFirstPct = () => Math.max(40, Math.ceil((COST_RATIO * 100) / 5) * 5);
export interface Installment { no: 1 | 2 | 3; pct: number; label: string; when: string; unlocks: string[]; gate: StepKey[] }
export interface PayPlan { tier: "lt1m" | "gte1m"; items: Installment[]; approval?: "pending" | "approved"; sentAt?: string }
export const hasFrame = (j: Pick<Job, "work">) => j.work === "truss" || j.work === "ase";
export const planTier = (value: number): "lt1m" | "gte1m" => (value >= PLAN_THRESHOLD ? "gte1m" : "lt1m");
export function defaultPlan(j: Pick<Job, "value" | "work">): PayPlan {
  const tier = planTier(j.value);
  if (tier === "lt1m") {
    return { tier, items: [
      { no: 1, pct: 50, label: "งวดที่ 1 · ปิดขาย", when: "วันปิดขาย (ก่อนสั่งสินค้า)", unlocks: ["สั่งกระเบื้อง และสั่งตัดโครง/ทรัส"], gate: [] },
      { no: 2, pct: 50, label: "งวดที่ 2 · ก่อนส่งของเข้าหน้างาน", when: "ก่อนส่งของเข้าหน้างาน 5 วันทำการ", unlocks: ["ส่งสินค้าเข้าหน้างาน", "ติดตั้ง", "ส่งมอบ + ใบรับประกัน"], gate: ["deliver_frame", "deliver"] },
    ] };
  }
  if (hasFrame(j)) {
    return { tier, items: [
      { no: 1, pct: 50, label: "งวดที่ 1 · ปิดขาย", when: "วันปิดขาย (ก่อนสั่งสินค้า)", unlocks: ["สั่งกระเบื้อง และสั่งตัดทรัส/อะเส"], gate: [] },
      { no: 2, pct: 30, label: "งวดที่ 2 · ก่อนส่งทรัส/อะเส", when: "ก่อนส่งทรัส/อะเสเข้าหน้างาน 5 วันทำการ", unlocks: ["ส่งและติดตั้งทรัส/อะเส"], gate: ["deliver_frame"] },
      { no: 3, pct: 20, label: "งวดที่ 3 · ก่อนส่งกระเบื้อง", when: "ทรัส/อะเสใกล้ติดตั้งเสร็จ ก่อนส่งกระเบื้อง", unlocks: ["ส่งกระเบื้อง", "ติดตั้งกระเบื้อง", "ส่งมอบ + ใบรับประกัน"], gate: ["deliver"] },
    ] };
  }
  return { tier, items: [
    { no: 1, pct: 50, label: "งวดที่ 1 · ปิดขาย", when: "วันปิดขาย (ก่อนสั่งสินค้า)", unlocks: ["สั่งกระเบื้อง"], gate: [] },
    { no: 2, pct: 30, label: "งวดที่ 2 · ก่อนส่งสินค้า", when: "ก่อนส่งสินค้าเข้าหน้างาน 5 วันทำการ", unlocks: ["ส่งสินค้าเข้าหน้างาน"], gate: ["deliver"] },
    { no: 3, pct: 20, label: "งวดที่ 3 · ของถึงหน้างาน ก่อนติดตั้ง", when: "สินค้าถึงหน้างานแล้ว ก่อนช่างเข้าติดตั้ง", unlocks: ["ติดตั้ง", "ส่งมอบ + ใบรับประกัน"], gate: ["install"] },
  ] };
}
export const planOf = (j: Job): PayPlan => {
  const d = defaultPlan(j);
  if (!j.plan || j.plan.tier !== d.tier) return d;
  return j.plan;
};
/** ปรับ % งวดแรก/งวดสอง แล้วคำนวณงวดที่เหลือให้รวม 100% */
export function withPcts(p: PayPlan, first: number, second?: number): PayPlan {
  const rest = 100 - first;
  const pcts = p.items.length === 2 ? [first, rest] : (() => { const s2 = second ?? Math.round((rest * 0.6) / 5) * 5; const s = Math.min(Math.max(5, s2), rest - 5); return [first, s, rest - s]; })();
  return { ...p, items: p.items.map((it, i) => ({ ...it, pct: pcts[i] })) };
}
export const needsApproval = (p: PayPlan) => p.items[0].pct < minFirstPct();
export const planReady = (p: PayPlan) => !needsApproval(p) || p.approval === "approved";
export const creditOf = (j: Job) => ((j.done.survey_fee || j.done.deposit) && hasDeposit(j) ? depositOf(j) : 0);
/** ยอดงวดที่ no (ก่อนหักเครดิตค่าสำรวจ/มัดจำ) */
export function instGross(j: Job, no: 1 | 2 | 3): number {
  const p = planOf(j);
  const g1 = Math.round((j.value * p.items[0].pct) / 100);
  if (no === 1) return g1;
  if (p.items.length === 2) return j.value - g1;
  const g2 = Math.round((j.value * p.items[1].pct) / 100);
  return no === 2 ? g2 : j.value - g1 - g2;
}
export const instNet = (j: Job, no: 1 | 2 | 3) => (no === 1 ? Math.max(0, instGross(j, 1) - creditOf(j)) : instGross(j, no));
/** ชำระงวดนี้แล้วหรือยัง: มีรายการชำระ หรือ (งานเดิมก่อนมีระบบ) ขั้นที่ถูกกั้นเสร็จไปแล้ว */
export function instPaid(j: Job, no: 1 | 2 | 3): boolean {
  if (no === 1) return !!j.done.close || !!j.payments?.some((p) => p.step === "close" && p.status === "paid");
  const step = no === 2 ? "inst2" : "inst3";
  if (j.payments?.some((p) => p.step === step && p.status === "paid")) return true;
  const it = planOf(j).items.find((x) => x.no === no);
  return !!it && it.gate.some((g) => !!j.done[g]);
}
/** ขั้นนี้ถูกระงับเพราะรอชำระงวดไหน (เฉพาะหลังปิดขาย) */
export function heldBy(j: Job, key: StepKey): Installment | null {
  if (j.cancelReason || !j.done.close) return null;
  const keys = stepsOf(j).map((s) => s.key);
  return planOf(j).items.find((it) => it.no > 1 && it.gate.includes(key) && it.gate.some((g) => keys.includes(g)) && !instPaid(j, it.no)) ?? null;
}
/** งวดถัดไปที่ยังไม่ชำระ พร้อมขั้นแรกที่ถูกกั้น */
export function nextGate(j: Job): { it: Installment; step: StepDef } | null {
  if (j.cancelReason || !j.done.close) return null;
  const steps = stepsOf(j);
  for (const it of planOf(j).items) {
    if (it.no === 1 || instPaid(j, it.no)) continue;
    const step = steps.find((s) => it.gate.includes(s.key) && !j.done[s.key]);
    if (step) return { it, step };
  }
  return null;
}/** ทีมขายเป็นผู้ถอดแบบรายหมวด หลังสำรวจเลือก Confirm (ใช้ผลเดิม) หรือ Revise (ถอดใหม่) — โครงทรัส/อะเสต้อง Revise เสมอ เพราะใช้แบบทรัส + Cutting List ใหม่จากห้องแบบ */
export const lockedOf = (j: Job): Cat[] => (j.segment !== "general" ? [] : j.work === "ase" ? ["ase", "truss"] : j.work === "truss" ? ["truss"] : []);
export const reviseOf = (j: Job): Cat[] => (j.segment !== "general" ? [] : catsOf(j.work).filter((c) => lockedOf(j).includes(c) || (j.revise ?? []).includes(c)));

/** กำหนดเสร็จของขั้นตอน: ขั้นหลังปิดขายนับจากวันปิดขาย (คำมั่นกับลูกค้า) ขั้นอื่นนับต่อจากวันที่ขั้นก่อนหน้าเสร็จ */
export function dueOf(j: Job, s: StepDef): string {
  const steps = stepsOf(j);
  const closeDef = steps.find((x) => x.key === "close")!;
  if (s.post && j.done.close) return addWd(j.done.close, s.day - closeDef.day);
  const prev = steps[steps.indexOf(s) - 1];
  if (prev && j.done[prev.key]) return addWd(j.done[prev.key]!, s.day - prev.day);
  return addWd(j.startedAt, s.day - 1);
}
export const lateWd = (iso: string) => wdBetween(iso, NOW.toISOString());

export type ColKey = "intake" | "quote1" | "deposit" | "survey" | "post_survey" | "close" | "prep" | "install" | "done";
export const COLS: { key: ColKey; label: string; hint: string; icon: string; tone: string }[] = [
  { key: "intake", label: "รับแบบ / ห้องแบบ", hint: "ขีดแนวอะเส · แบบทรัส (HBD)", icon: "architecture", tone: "#a855f7" },
  { key: "quote1", label: "เสนอราคาจากแบบ", hint: "ประมาณการ + ใบเสนอราคา", icon: "request_quote", tone: "#6366f1" },
  { key: "deposit", label: "รอมัดจำ", hint: `ปิดมัดจำ ${DEPOSIT_PCT}% + ล็อกคิวสำรวจ`, icon: "payments", tone: "#d97706" },
  { key: "survey", label: "รอสำรวจ / รายงาน", hint: "KIM สำรวจและส่งรายงาน", icon: "pin_drop", tone: "#0891b2" },
  { key: "post_survey", label: "หลังสำรวจ", hint: "แบบทรัส + ราคาหลังสำรวจ", icon: "edit_note", tone: "#7c3aed" },
  { key: "close", label: "รอปิดขาย", hint: "รอลูกค้าชำระงวดแรก", icon: "account_balance_wallet", tone: "#ea580c" },
  { key: "prep", label: "เตรียมสินค้า + แผนติดตั้ง", hint: "SCM สั่งของ · KIM วางแผน", icon: "local_shipping", tone: "#0d9488" },
  { key: "install", label: "ติดตั้ง / ส่งมอบ", hint: "KIM + ช่าง", icon: "construction", tone: "#059669" },
  { key: "done", label: "จบงาน", hint: "ส่งมอบและออกใบรับประกันแล้ว", icon: "verified", tone: "#475569" },
];
export function colOf(j: Job): ColKey | null {
  if (j.cancelReason) return null;
  const c = currentStep(j);
  if (!c) return "done";
  switch (c.key) {
    case "plan_in": case "ase_mark": case "estimate_room": return "intake";
    case "truss_design": return j.segment === "hbd" ? "intake" : "post_survey";
    case "quote1": return "quote1";
    case "survey_fee": return "deposit";
    case "deposit": return j.work === "survey" ? "survey" : "deposit";
    case "survey": return "survey";
    case "quote2": return "post_survey";
    case "close": return "close";
    case "install_plan": case "deliver_frame": case "deliver": return "prep";
    default: return "install";
  }
}

/* ---------- ข้อมูลที่แลกกับแอปปลายทาง (คำนวณจากสถานะงาน) ---------- */
export interface Packet {
  id: string; jobId: string; customer: string; party: Party; dir: "out" | "in"; title: string; stepKey: StepKey;
  state: "sent" | "received" | "waiting"; at?: string; due?: string;
}
export function packetsOf(j: Job): Packet[] {
  const steps = stepsOf(j);
  const out: Packet[] = [];
  steps.forEach((s, i) => {
    const prev = steps[i - 1];
    const startAt = i === 0 ? j.startedAt : prev ? j.done[prev.key] : undefined;
    s.sends.forEach((sd, k) => {
      const at = sd.at === "done" ? j.done[s.key] : startAt;
      if (at) out.push({ id: `${j.id}-${s.key}-o${k}`, jobId: j.id, customer: j.customer, party: sd.party, dir: "out", title: sd.title, stepKey: s.key, state: "sent", at });
    });
    if (s.result && s.owner !== "SE") {
      const done = j.done[s.key];
      if (done) out.push({ id: `${j.id}-${s.key}-i`, jobId: j.id, customer: j.customer, party: s.owner, dir: "in", title: s.result, stepKey: s.key, state: "received", at: done });
      else if (startAt && !j.cancelReason && !heldBy(j, s.key)) out.push({ id: `${j.id}-${s.key}-i`, jobId: j.id, customer: j.customer, party: s.owner, dir: "in", title: s.result, stepKey: s.key, state: "waiting", due: dueOf(j, s) });
    }
  });
  return out;
}

/* ---------- ตัวช่วยแสดงผล ---------- */
export const valueText = (j: { value: number }) => (j.value > 0 ? baht(j.value) : "ยังไม่ประเมิน");
export const baht = (n: number) => `฿${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
export const dateTh = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TZ }) : "-");
export const timeTh = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "-");
export const dtTh = (iso?: string) => (iso ? `${dateTh(iso)} ${timeTh(iso)}` : "-");
export const hoursSince = (iso: string) => (NOW.getTime() - new Date(iso).getTime()) / 3600e3;
export function durText(hours: number) {
  const h = Math.abs(hours);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} นาที`;
  if (h < 24) return `${Math.floor(h)} ชม.`;
  const d = Math.floor(h / 24);
  const r = Math.round(h - d * 24);
  return r ? `${d} วัน ${r} ชม.` : `${d} วัน`;
}
export const agoText = (iso: string) => `${durText(hoursSince(iso))}ที่แล้ว`;
export const isToday = (iso?: string) => !!iso && dayKey(iso) === dayKey(NOW.toISOString());
export const dueLabel = (due: string) => {
  const l = lateWd(due);
  return l > 0 ? `เลยกำหนด ${l} วันทำการ` : l === 0 ? "ครบกำหนดวันนี้" : `อีก ${-l} วันทำการ`;
};

/** SLA ติดต่อครั้งแรกของ Lead */
export function leadSla(l: Lead): { state: "ok" | "warn" | "breach" | "met" | "na"; text: string } {
  if (l.status === "lost" && !l.firstContactAt) return { state: "na", text: "-" };
  if (l.firstContactAt) {
    const took = (new Date(l.firstContactAt).getTime() - new Date(l.createdAt).getTime()) / 3600e3;
    return took <= slaHoursOf(l.channel) ? { state: "met", text: `ทัน SLA · ${durText(took)}` } : { state: "breach", text: `เกิน SLA · ${durText(took)}` };
  }
  const target = slaHoursOf(l.channel);
  const left = target - hoursSince(l.createdAt);
  if (left < 0) return { state: "breach", text: `เกิน SLA ${durText(left)}` };
  return { state: left < Math.min(1.5, target * 0.25) ? "warn" : "ok", text: `เหลือ ${durText(left)}` };
}

/* ---------- ข้อมูลตั้งต้น ---------- */
const SV = (group: string, item: string): Interest => ({ kind: "service", group, item });
const PD = (group: string, item: string): Interest => ({ kind: "product", group, item });
const SEED_INTERESTS: Record<string, { i: Interest[]; src: "customer" | "staff" }> = {
  "L-2611-009": { i: [SV("งานหลังคา", "เปลี่ยนหลังคา (Re-roof)"), SV("พลังงานแสงอาทิตย์", "Solar Roof"), PD("กระเบื้องหลังคา", "Neustile")], src: "customer" },
  "L-2611-001": { i: [SV("งานหลังคา", "ติดตั้งหลังคาใหม่ (Roof Install)"), SV("งานโครงสร้างหลังคา", "โครงทรัส")], src: "customer" },
  "L-2611-002": { i: [SV("งานหลังคา", "เปลี่ยนหลังคา (Re-roof)")], src: "staff" },
  "L-2611-003": { i: [SV("งานหลังคา", "ซ่อมหลังคารั่ว (Roof Repair)")], src: "customer" },
  "L-2611-010": { i: [SV("พลังงานแสงอาทิตย์", "Solar Roof")], src: "staff" },
  "L-2611-004": { i: [SV("ฝ้า ผนัง และฉนวน", "ติดตั้งฝ้าเพดาน"), SV("ฝ้า ผนัง และฉนวน", "ติดตั้งฉนวนกันความร้อน")], src: "staff" },
  "L-2611-005": { i: [SV("งานหลังคา", "ติดตั้งหลังคาใหม่ (Roof Install)"), SV("งานโครงสร้างหลังคา", "โครงทรัส")], src: "staff" },
  "L-2611-006": { i: [SV("งานหลังคา", "เปลี่ยนหลังคา (Re-roof)"), PD("กระเบื้องหลังคา", "Excella")], src: "customer" },
  "L-2611-007": { i: [SV("งานหลังคา", "ติดตั้งหลังคาใหม่ (Roof Install)"), SV("งานโครงสร้างหลังคา", "อะเสและโครงหลังคา")], src: "staff" },
  "L-2611-008": { i: [SV("ระบบอัจฉริยะและแอร์", "Home Automation")], src: "customer" },
  "L-2611-030": { i: [PD("กระเบื้องหลังคา", "Prestige (เพรสทีจ)")], src: "staff" },
  "L-2611-031": { i: [PD("รางน้ำฝน", "รางน้ำฝน PVC")], src: "customer" },
  "L-2611-016": { i: [PD("กระเบื้องหลังคา", "Cotto Roof")], src: "customer" },
  "L-2611-012": { i: [PD("รางน้ำฝน", "รางน้ำฝนอลูมิเนียม")], src: "customer" },
  "L-2611-011": { i: [PD("ฝ้าและผนัง", "ฝ้าเพดานไฟเบอร์ซีเมนต์")], src: "staff" },
  "L-2611-032": { i: [SV("งานหลังคา", "ติดตั้งหลังคาใหม่ (Roof Install)")], src: "customer" },
  "L-2611-033": { i: [SV("งานหลังคา", "ซ่อมหลังคารั่ว (Roof Repair)")], src: "customer" },
  "L-2611-034": { i: [SV("งานหลังคา", "ติดตั้งหลังคาใหม่ (Roof Install)"), SV("งานโครงสร้างหลังคา", "โครงทรัส")], src: "staff" },
  "L-2611-035": { i: [SV("พลังงานแสงอาทิตย์", "Solar Roof")], src: "staff" },
  "L-2611-036": { i: [SV("งานหลังคา", "เปลี่ยนหลังคา (Re-roof)"), PD("กระเบื้องหลังคา", "Prestige (เพรสทีจ)")], src: "customer" },
  "L-2611-037": { i: [SV("ฝ้า ผนัง และฉนวน", "ติดตั้งฝ้าเพดาน"), PD("ฉนวนและแผ่นสะท้อนความร้อน", "แผ่นสะท้อนความร้อน")], src: "staff" },
};
const SEED_CONTACTS: Record<string, { ago: number; ch: ContactLog["channel"]; out: ContactLog["outcome"]; note: string; next?: number; by: string }[]> = {
  "L-2611-010": [
    { ago: 19, ch: "เข้าร้าน", out: "คุยได้", note: "มาที่ร้าน สอบถามโซลาร์รูฟ ขอเทียบกับอีก 2 เจ้า", by: "ฝน" },
    { ago: 3, ch: "โทร", out: "นัดหมาย", note: "โทรกลับ ลูกค้าขอใบเสนอราคาเบื้องต้น นัดโทรอีกครั้งพรุ่งนี้", next: 20, by: "ฝน" },
  ],
  "L-2611-004": [
    { ago: 28, ch: "เข้าร้าน", out: "คุยได้", note: "ฝ้าเพดานและฉนวน ส่งรูปหน้างานแล้ว", by: "โอ" },
    { ago: 10, ch: "LINE", out: "ขอเวลาคิด", note: "รอตอบเรื่องงบ ขอปรึกษาครอบครัวก่อน", next: 48, by: "โอ" },
  ],
  "L-2611-005": [{ ago: 49, ch: "โทร", out: "คุยได้", note: "ร้านตัวแทนแนะนำมา พื้นที่อยู่ในขอบเขต", by: "มิ้น" }],
  "L-2611-006": [{ ago: 71, ch: "โทร", out: "คุยได้", note: "ผ่านเงื่อนไขรับงาน พร้อมให้สำรวจ", by: "แนน" }],
  "L-2611-007": [{ ago: 98, ch: "โทร", out: "คุยได้", note: "งบ 3-4 แสน ต้องการเริ่มก่อนสิ้นปี", by: "ฝน" }],
  "L-2611-033": [{ ago: 29, ch: "LINE", out: "นัดหมาย", note: "นัดดูหน้างานเย็นนี้ ลูกค้าส่งรูปหลังคารั่วมาแล้ว", next: 8, by: "บอส" }],
  "L-2611-034": [
    { ago: 5, ch: "โทร", out: "ไม่รับสาย", note: "โทรครั้งแรกไม่รับสาย", by: "นุ้ย" },
    { ago: 4, ch: "LINE", out: "คุยได้", note: "คุยทาง LINE ส่งแบบแปลนแล้ว บ้านใหม่ 2 ชั้น", next: 30, by: "นุ้ย" },
  ],
  "L-2611-035": [{ ago: 20, ch: "เข้าร้าน", out: "คุยได้", note: "เข้ามาที่ร้าน ผ่านเงื่อนไข พร้อมสำรวจ", by: "โอ" }],
  "L-2611-012": [{ ago: 39, ch: "LINE", out: "คุยได้", note: "ลูกค้าต้องการเฉพาะรางน้ำ ไม่ต้องการแบบ ส่งให้ร้าน", by: "ฝน" }],
};
const SEED_REVIEW: Record<string, NonNullable<Lead["reviewed"]>> = {
  "L-2611-010": { at: hAgo(19), by: "ฝน", edited: false },
  "L-2611-006": { at: hAgo(70), by: "แนน", edited: true, original: [SV("งานหลังคา", "เปลี่ยนหลังคา (Re-roof)")] },
  "L-2611-033": { at: hAgo(29), by: "บอส", edited: false },
};
function applySeed(l: Lead): Lead {
  const s = SEED_INTERESTS[l.id];
  const cs = SEED_CONTACTS[l.id]?.map((c, i) => ({ id: `${l.id}-C${i + 1}`, at: hAgo(c.ago), by: c.by, channel: c.ch, outcome: c.out, note: c.note, nextAt: c.next !== undefined ? hAgo(-c.next) : undefined }));
  return { ...l, interests: s?.i, source: s?.src, contacts: cs, nextFollowAt: cs?.[cs.length - 1]?.nextAt, reviewed: SEED_REVIEW[l.id], product: interestSummary(s?.i) || l.product };
}
export function seedLeads(): Lead[] {
  return seedLeadsRaw().map(applySeed);
}
function seedLeadsRaw(): Lead[] {
  return [
    { id: "L-2611-009", name: "คุณนภา ใจงาม", phone: "081-555-0931", product: "Roof Install", channel: "Home Online", province: "อุดรธานี", createdAt: hAgo(1.2), status: "waiting", interest: "ต้องการเปลี่ยนหลังคาบ้านชั้นเดียว ประมาณ 180 ตร.ม." },
    { id: "L-2611-001", name: "คุณวิภา ศรีสุข", phone: "062-555-1204", product: "Roof Install", channel: "Home Online", province: "สงขลา", createdAt: hAgo(2.8), status: "waiting", interest: "สร้างบ้านใหม่ ต้องการโครงทรัสพร้อมมุงกระเบื้อง" },
    { id: "L-2611-002", name: "คุณธนากร ใจดี", phone: "085-555-1822", product: "Roof Install", channel: "Contact Center", province: "ขอนแก่น", createdAt: hAgo(6), status: "waiting", interest: "หลังคารั่ว อยากเปลี่ยนทั้งหลัง" },
    { id: "L-2611-003", name: "คุณมนัสนันท์ วงศ์ดี", phone: "089-555-4410", product: "Roof Repair", channel: "LINE OA", province: "เชียงใหม่", createdAt: hAgo(27), status: "waiting", interest: "ซ่อมหลังคารั่วบริเวณระเบียง" },
    { id: "L-2611-010", name: "คุณกิตติ ประเสริฐ", phone: "086-555-7712", product: "Solar Roof", channel: "Walk-in", province: "ระยอง", createdAt: hAgo(20), firstContactAt: hAgo(19), status: "contacting", note: "โทรแล้ว ลูกค้าขอเทียบกับอีก 2 เจ้า นัดโทรกลับพรุ่งนี้", interest: "บ้านสองชั้น ติดโซลาร์ 10 kWp" },
    { id: "L-2611-004", name: "คุณปรีชา แก้วใส", phone: "087-555-3305", product: "Ceiling & Insulation", channel: "Walk-in", province: "นครราชสีมา", createdAt: hAgo(30), firstContactAt: hAgo(28), status: "contacting", note: "ส่งรูปหน้างานแล้ว รอตอบเรื่องงบ", interest: "ฝ้าเพดาน + ฉนวนกันความร้อน" },
    { id: "L-2611-005", name: "คุณสุดา มีสุข", phone: "064-555-9018", product: "Roof Install", channel: "Dealer Referral", province: "ภูเก็ต", createdAt: hAgo(50), firstContactAt: hAgo(49), status: "contacting", note: "ร้านตัวแทนแนะนำมา พื้นที่อยู่ในขอบเขต", interest: "บ้านใหม่ ต้องการหลังคาพร้อมโครง" },
    { id: "L-2611-006", name: "คุณอนันต์ ทองดี", phone: "083-555-6620", product: "Roof Install", channel: "Home Online", province: "กรุงเทพมหานคร", createdAt: hAgo(72), firstContactAt: hAgo(71), status: "qualified", note: "ผ่านเงื่อนไขรับงาน พร้อมให้สำรวจ", interest: "เปลี่ยนกระเบื้องหลังคา" },
    { id: "L-2611-007", name: "คุณพิมพ์ใจ รักไทย", phone: "082-555-2231", product: "Roof Install", channel: "Contact Center", province: "สงขลา", createdAt: hAgo(100), firstContactAt: hAgo(98), status: "qualified", note: "งบ 3-4 แสน ต้องการเริ่มก่อนสิ้นปี", interest: "โรงจอดรถ + ตัวบ้าน ต้องมีอะเสและทรัส" },
    { id: "L-2611-008", name: "คุณวีระ สุขสบาย", phone: "080-555-1177", product: "Home Automation", channel: "LINE OA", province: "ชลบุรี", createdAt: hAgo(120), firstContactAt: hAgo(118), status: "lost", lostReason: "งบประมาณไม่ถึง", interest: "ระบบบ้านอัจฉริยะ" },
    { id: "L-2611-032", name: "คุณสุเมธ ใจกว้าง", phone: "081-555-3232", product: "Roof Install", channel: "Home Online", province: "สงขลา", district: "เมืองสงขลา", owner: "บอส", createdAt: hAgo(3), status: "waiting", interest: "ต่อเติมหลังคาโรงรถ" },
  { id: "L-2611-033", name: "คุณวันดี ศรีสวัสดิ์", phone: "082-555-3333", product: "Roof Repair", channel: "LINE OA", province: "สงขลา", district: "เมืองสงขลา", owner: "บอส", createdAt: hAgo(30), status: "contacting", firstContactAt: hAgo(29), note: "นัดดูหน้างานพรุ่งนี้", interest: "หลังคารั่วหลายจุด" },
  { id: "L-2611-034", name: "คุณปิยะ แสงทอง", phone: "083-555-3434", product: "Roof Install", channel: "Contact Center", province: "สงขลา", district: "หาดใหญ่", owner: "นุ้ย", createdAt: hAgo(6), status: "contacting", firstContactAt: hAgo(5), note: "ส่งแบบแปลนแล้ว", interest: "บ้านใหม่ 2 ชั้น" },
  { id: "L-2611-035", name: "คุณรัชนี พูนสุข", phone: "084-555-3535", product: "Solar Roof", channel: "Walk-in", province: "ขอนแก่น", district: "เมืองขอนแก่น", owner: "โอ", createdAt: hAgo(20), status: "qualified", firstContactAt: hAgo(19), visitAt: hAgo(20), note: "ผ่านเงื่อนไข พร้อมสำรวจ", interest: "โซลาร์ 5 kWp" },
  { id: "L-2611-036", name: "คุณกมล เพชรรัตน์", phone: "085-555-3636", product: "Roof Install", channel: "Home Online", province: "นครปฐม", district: "เมืองนครปฐม", owner: "แนน", createdAt: hAgo(2), status: "waiting", interest: "เปลี่ยนกระเบื้องหลังคา" },
  { id: "L-2611-037", name: "คุณอุไร มีทรัพย์", phone: "086-555-3737", product: "Ceiling & Insulation", channel: "Dealer Referral", province: "ภูเก็ต", district: "เมืองภูเก็ต", owner: "มิ้น", createdAt: hAgo(9), status: "waiting", interest: "ฝ้าเพดาน + ฉนวน" },
  { id: "L-2611-030", name: "คุณอมร บุญมา", phone: "089-555-3030", product: "กระเบื้องหลังคา (สินค้า)", channel: "Walk-in", province: "สงขลา", createdAt: hAgo(8), firstContactAt: hAgo(7), status: "dealer", dealerStore: "ร้านหาดใหญ่โฮม", dealerStep: "sent", sentAt: hAgo(7), interest: "กระเบื้อง 90 ตร.ม." },
  { id: "L-2611-031", name: "คุณจิรา ทองแดง", phone: "081-555-3031", product: "รางน้ำฝน (สินค้า)", channel: "LINE OA", province: "สงขลา", createdAt: hAgo(50), firstContactAt: hAgo(49), status: "dealer", dealerStore: "ร้านหาดใหญ่โฮม", dealerStep: "quoted", dealerAmount: 32400, sentAt: hAgo(48), interest: "รางน้ำ 4 ด้าน" },
  { id: "L-2611-016", name: "คุณมาลี สุขใจ", phone: "081-555-4416", product: "กระเบื้องหลังคา (สินค้า)", channel: "Home Online", province: "ภูเก็ต", createdAt: hAgo(5), firstContactAt: hAgo(4), status: "dealer", dealerStore: "ร้านภูเก็ตวัสดุ", dealerStep: "sent", sentAt: hAgo(3), interest: "กระเบื้อง 120 ตร.ม. ไม่ต้องการแบบ" },
    { id: "L-2611-012", name: "คุณมานะ พงษ์ไทย", phone: "089-555-1212", product: "รางน้ำฝน (สินค้า)", channel: "LINE OA", province: "ชลบุรี", createdAt: hAgo(40), firstContactAt: hAgo(39), status: "dealer", dealerStore: "ร้านชลบุรีโฮม", dealerStep: "quoted", dealerAmount: 48200, sentAt: hAgo(38), interest: "รางน้ำรอบบ้าน" },
    { id: "L-2611-011", name: "คุณวิไล รักดี", phone: "085-555-1111", product: "ฝ้าเพดาน (สินค้า)", channel: "Walk-in", province: "เชียงใหม่", createdAt: hAgo(90), firstContactAt: hAgo(89), status: "dealer", dealerStore: "ร้านเชียงใหม่ซีเมนต์", dealerStep: "won", dealerAmount: 36500, sentAt: hAgo(88), interest: "ฝ้าเพดานห้องนั่งเล่น" },
  ];
}

interface Spec {
  id: string; customer: string; phone: string; province: string; segment: Segment; work: Work; value: number; quote1Value?: number;
  at: StepKey | "done"; /** วันทำการที่ผ่านไปแล้วนับจากวันรับแบบ */ daysIn: number; owner?: string; surveyOffset?: number; scm?: Job["scm"]; touchH?: number; cancel?: string; model?: Model; draft?: boolean; scope?: string; estimateBy?: Job["estimateBy"]; store?: string; estimatePo?: Job["estimatePo"];
}
function mk(sp: Spec): Job {
  const job: Job = {
    id: sp.id, opsId: sp.id.replace("J-", "OP-"), customer: sp.customer, phone: sp.phone, province: sp.province, segment: sp.segment, work: sp.work,
    value: sp.value, quote1Value: sp.quote1Value, model: sp.model ?? "he", owner: sp.owner ?? ownerForProv(sp.province), startedAt: subWd(sp.daysIn), done: {}, scm: sp.scm ?? {},
    lastTouchAt: hAgo(sp.touchH ?? 6), log: [],
  };
  const intake = sampleIntake({ province: sp.province, segment: sp.segment, work: sp.work, requestDate: dayKey(job.startedAt) });
  if (sp.draft) { intake.files = []; intake.shape = undefined; intake.deg = undefined; }
  job.intake = sp.work === "survey" ? undefined : intake;
  if (sp.scope) job.scope = sp.scope;
  if (sp.estimateBy) job.estimateBy = sp.estimateBy;
  if (sp.store) job.store = sp.store;
  if (sp.estimatePo) job.estimatePo = sp.estimatePo;
  if (sp.cancel) { job.cancelReason = sp.cancel; }
  const steps = stepsOf(job);
  for (const s of steps) {
    if (s.key === sp.at) break;
    if (sp.cancel && s.key === "quote1") break;
    const d = s.key === "plan_in" ? job.startedAt : dueOf(job, s);
    const at = new Date(d).getTime() > NOW.getTime() - 2 * 3600e3 ? hAgo(2) : d;
    job.done[s.key] = at;
    job.log.push({ at, text: s.key === "plan_in" ? "เปิด Opp และรับแบบจากลูกค้า" : `${s.label} เสร็จ` });
  }
  if (sp.surveyOffset !== undefined) job.surveyAt = dFromNow(sp.surveyOffset, 14);
  if (sp.cancel) job.log.push({ at: hAgo(300), text: `ยกเลิกงาน: ${sp.cancel}` });
  if (sp.at !== "done" && job.log.length === 0) job.log.push({ at: job.startedAt, text: "เปิด Opp" });
  return job;
}

export function seedJobs(): Job[] {
  const js = seedJobsRaw();
  const done = (avg: number, nps: number, comment: string, h: number) => ({ done: { avg, nps, comment, at: hAgo(h) } });
  const a = js.find((j) => j.id === "J-2611-0111");
  if (a) {
    a.csat = { r1: done(4.5, 9, "ทีมงานให้คำแนะนำดี อธิบายใบเสนอราคาชัดเจน", 900), r2: done(4.9, 10, "ติดตั้งเรียบร้อยตรงเวลา", 100) };
    a.rights = RIGHT_TEMPLATES.map((t, i) => ({ id: `${a.id}-R${i + 1}`, name: t.name, expiresAt: addDays(hAgo(900), t.days), usedAt: i === 0 ? hAgo(300) : undefined }));
  }
  const rc = js.find((j) => j.id === "J-2611-0116");
  if (rc) rc.roomClaims = { truss_design: { by: "อิ้งค์", at: hAgo(20) } };
  const b = js.find((j) => j.id === "J-2611-0110");
  if (b) b.csat = { r1: { sentAt: hAgo(30) } };
  return js;
}
function seedJobsRaw(): Job[] {
  return [
    mk({ id: "J-2611-0113", customer: "คุณสมศักดิ์ ใจเย็น", phone: "081-555-0113", province: "สงขลา", segment: "general", work: "truss", value: 486000, at: "ase_mark", daysIn: 4, touchH: 30, draft: true }),
    mk({ id: "J-2611-0101", customer: "คุณจันทร์เพ็ญ สายสุด", phone: "089-555-0101", province: "ขอนแก่น", segment: "general", work: "roof", value: 168000, at: "quote1", daysIn: 2, touchH: 20 }),
    mk({ id: "J-2611-0102", customer: "คุณรัตนา พรหมมา", phone: "062-555-0102", province: "สงขลา", segment: "general", work: "roof", value: 245000, quote1Value: 245000, at: "deposit", daysIn: 6, touchH: 100, model: "scg" }),
    mk({ id: "J-2611-0114", customer: "คุณธีรพงษ์ มั่นคง", phone: "085-555-0114", province: "นครปฐม", segment: "hbd", work: "roof", value: 212000, at: "quote1", daysIn: 1, touchH: 20 }),
    mk({ id: "J-2611-0103", owner: "นุ้ย", customer: "คุณชนิดา วงศ์ใหญ่", phone: "087-555-0103", province: "สงขลา", segment: "general", work: "ase", value: 355000, quote1Value: 355000, at: "deposit", daysIn: 6, touchH: 60 }),
    mk({ id: "J-2611-0104", customer: "คุณเอกชัย ธรรมดี", phone: "086-555-0104", province: "ขอนแก่น", segment: "general", work: "roof", value: 186500, quote1Value: 186500, at: "survey", daysIn: 7, surveyOffset: 0, touchH: 26, model: "scg" }),
    mk({ id: "J-2611-0105", customer: "คุณวรรณา เพชรดี", phone: "064-555-0105", province: "กรุงเทพมหานคร", segment: "general", work: "roof", value: 122000, quote1Value: 122000, at: "survey", daysIn: 10, surveyOffset: -3, touchH: 80 }),
    mk({ id: "J-2611-0115", customer: "คุณสมพร บุญรอด", phone: "081-555-0115", province: "ภูเก็ต", segment: "general", work: "truss", value: 398000, quote1Value: 398000, at: "survey", daysIn: 9, surveyOffset: 2, touchH: 40 }),
    mk({ id: "J-2611-0116", customer: "คุณวิชัย รุ่งเรือง", phone: "089-555-0116", province: "เชียงใหม่", segment: "general", work: "truss", value: 276000, quote1Value: 276000, at: "truss_design", daysIn: 17, surveyOffset: -6, touchH: 70 }),
    mk({ id: "J-2611-0106", customer: "คุณประเสริฐ บุญมี", phone: "083-555-0106", province: "กรุงเทพมหานคร", segment: "general", work: "roof", value: 520000, quote1Value: 480000, at: "quote2", daysIn: 10, surveyOffset: -2, touchH: 30 }),
    mk({ id: "J-2611-0117", customer: "คุณมาลี ใจดี", phone: "082-555-0117", province: "ชลบุรี", segment: "hbd", work: "truss", value: 330000, at: "truss_design", daysIn: 4, touchH: 28 }),
    mk({ id: "J-2611-0107", customer: "คุณสมหมาย แก้วมณี", phone: "089-555-0107", province: "เชียงใหม่", segment: "general", work: "roof", value: 98000, quote1Value: 90000, at: "close", daysIn: 14, surveyOffset: -5, touchH: 54 }),
    mk({ id: "J-2611-0119", customer: "คุณนิรันดร์ เจริญสุข", phone: "086-555-0119", province: "นครราชสีมา", segment: "general", work: "roof", value: 205000, quote1Value: 205000, at: "install_plan", daysIn: 14, surveyOffset: -8, touchH: 20 }),
    mk({ id: "J-2611-0108", owner: "นุ้ย", customer: "คุณลักขณา สายทอง", phone: "082-555-0108", province: "สงขลา", segment: "general", work: "roof", value: 245000, quote1Value: 240000, at: "install_plan", daysIn: 15, surveyOffset: -9, scm: { ordered: hAgo(60), readyEta: addWd(NOW.toISOString(), 6) }, touchH: 40 }),
    mk({ id: "J-2611-0122", customer: "คุณวีระ ตั้งใจดี", phone: "081-555-0122", province: "สงขลา", segment: "general", work: "ase", value: 1250000, quote1Value: 1250000, at: "deliver_frame", daysIn: 24, surveyOffset: -16, scm: { ordered: hAgo(120), readyEta: addWd(NOW.toISOString(), 3) }, touchH: 30 }),
    mk({ id: "J-2611-0124", customer: "คุณวิโรจน์ ศรีสุข", phone: "081-555-0124", province: "ขอนแก่น", segment: "general", work: "roof", value: 237170, at: "estimate_room", daysIn: 2, touchH: 10, model: "gt", estimateBy: "room", store: "บจก. กิตติพงษ์ โฮมมาร์ท" }),
  mk({ id: "J-2611-0125", customer: "คุณอารี มีสุข", phone: "081-555-0125", province: "สงขลา", segment: "general", work: "roof", value: 180000, at: "estimate_room", daysIn: 1, touchH: 6, model: "gt", estimateBy: "room", store: "ร้านสหชัยรุ่งเรือง", estimatePo: { no: "PO-GT-2611-0125-E", fee: 2500, approver: "คุณสุดา (เจ้าของร้าน)", role: "owner", at: NOW.toISOString() } }),
  mk({ id: "J-2611-0126", customer: "คุณนภา ทองดี", phone: "081-555-0126", province: "ขอนแก่น", segment: "general", work: "roof", value: 312000, at: "quote1", daysIn: 5, touchH: 12, model: "gt", estimateBy: "room", store: "บจก. กิตติพงษ์ โฮมมาร์ท", estimatePo: { no: "PO-GT-2611-0126-E", fee: 2500, approver: "คุณสุดา (เจ้าของร้าน)", role: "owner", at: NOW.toISOString() } }),
  mk({ id: "J-2611-0123", customer: "คุณธนา วัฒนกุล", phone: "089-555-0123", province: "ขอนแก่น", segment: "hbd", work: "truss", value: 360000, at: "estimate_room", daysIn: 3, touchH: 18, estimateBy: "room" }),
    mk({ id: "J-2611-0118", customer: "คุณอรทัย สมบูรณ์", phone: "084-555-0118", province: "นครสวรรค์", segment: "hbd", work: "ase", value: 640000, at: "deliver", daysIn: 20, scm: { ordered: hAgo(240), readyEta: addWd(NOW.toISOString(), 2) }, touchH: 30 }),
    mk({ id: "J-2611-0109", customer: "คุณบุญเรือง ทองคำ", phone: "080-555-0109", province: "ภูเก็ต", segment: "general", work: "truss", value: 310000, quote1Value: 300000, at: "install", daysIn: 36, surveyOffset: -28, scm: { ordered: hAgo(500), readyEta: hAgo(200) }, touchH: 8 }),
    mk({ id: "J-2611-0110", customer: "คุณไพโรจน์ ดวงดี", phone: "087-555-0110", province: "ขอนแก่น", segment: "hbd", work: "roof", value: 175000, at: "handover", daysIn: 22, scm: { ordered: hAgo(700), readyEta: hAgo(500) }, touchH: 52 }),
    mk({ id: "J-2611-0111", customer: "คุณศิริพร จันทร์เพ็ญ", phone: "086-555-0111", province: "ระยอง", segment: "general", work: "roof", value: 129000, quote1Value: 129000, at: "done", daysIn: 40, surveyOffset: -33, scm: { ordered: hAgo(700), readyEta: hAgo(600) }, touchH: 200 }),
    mk({ id: "J-2611-0121", customer: "คุณกิตติ ประเสริฐ", phone: "086-555-7712", province: "ระยอง", segment: "general", work: "survey", value: 0, at: "survey", daysIn: 4, surveyOffset: 1, touchH: 20, scope: "ติดตั้งแอร์ 3 ห้อง" }),
    mk({ id: "J-2611-0120", customer: "คุณปรีชา แก้วใส", phone: "087-555-3305", province: "นครราชสีมา", segment: "general", work: "survey", value: 86000, at: "quote2", daysIn: 9, surveyOffset: -3, touchH: 8, scope: "ฝ้าเพดาน + ฉนวนกันความร้อน" }),
    mk({ id: "J-2611-0112", customer: "คุณทวีศักดิ์ ศรีสวัสดิ์", phone: "081-555-0112", province: "นครสวรรค์", segment: "general", work: "roof", value: 98000, at: "quote1", daysIn: 9, cancel: "ลูกค้าเลื่อนโครงการไปปีหน้า", touchH: 300 }),
  ];
}

/* ---------- น้องเลขา: สร้างงานจากกฎ ---------- */
export type TaskKind = "lead_sla" | "lead_followup" | "lead_convert" | "se_step" | "deposit_chase" | "close_chase" | "survey_today" | "follow_party" | "scm_status" | "intake_missing" | "inst_hold";
export interface Task {
  id: string; kind: TaskKind; priority: 1 | 2 | 3; title: string; who: string; reason: string; action: string;
  ref: { type: "lead" | "job"; id: string }; draft?: string; value?: number; phone?: string; party?: Party;
}
export const TASK_ICON: Record<TaskKind, string> = {
  lead_sla: "call", lead_followup: "forum", lead_convert: "rocket_launch", se_step: "task_alt", deposit_chase: "payments", close_chase: "account_balance_wallet",
  survey_today: "pin_drop", follow_party: "support_agent", scm_status: "inventory_2", intake_missing: "assignment_late", inst_hold: "lock",
};

export function buildTasks(leads: Lead[], jobs: Job[]): Task[] {
  const out: Task[] = [];
  const first = (n: string) => n.replace(/^คุณ/, "");
  for (const l of leads) {
    if (l.status === "waiting") {
      const sla = leadSla(l);
      out.push({
        id: `t-${l.id}`, kind: "lead_sla", priority: sla.state === "breach" ? 1 : 2, title: `โทรหา ${l.name}`, who: l.name, phone: l.phone,
        reason: sla.state === "breach" ? `${sla.text} · ${l.product} จาก ${l.channel}` : `${sla.text} จะครบ SLA · ${l.product} จาก ${l.channel}`,
        action: "โทรสกรีน", ref: { type: "lead", id: l.id },
        draft: `สวัสดีค่ะ คุณ${first(l.name)} ติดต่อจากทีม Housing Expert นะคะ ได้รับข้อมูลที่สนใจ ${l.product} ไว้แล้วค่ะ ขออนุญาตสอบถามรายละเอียดเพิ่มเติมสักครู่ได้ไหมคะ`,
      });
    } else if (l.status === "contacting" && l.firstContactAt && hoursSince(l.firstContactAt) > 24) {
      out.push({
        id: `t-${l.id}`, kind: "lead_followup", priority: 2, title: `ติดตามผลสกรีน ${l.name}`, who: l.name, phone: l.phone,
        reason: `ติดต่อครั้งแรกเมื่อ ${agoText(l.firstContactAt)} ยังไม่ตัดสินใจรับงาน/Loss${l.note ? ` · "${l.note}"` : ""}`, action: "อัปเดตสถานะ", ref: { type: "lead", id: l.id },
        draft: `สวัสดีค่ะ คุณ${first(l.name)} ทีม Housing Expert ติดตามเรื่อง ${l.product} ที่คุยกันไว้นะคะ ตอนนี้สะดวกให้ทีมเข้าไปดูหน้างานหรือยังคะ`,
      });
    } else if (l.status === "qualified") {
      out.push({
        id: `t-${l.id}`, kind: "lead_convert", priority: 2, title: `เปิด Opp ให้ ${l.name}`, who: l.name, phone: l.phone,
        reason: `ผ่านการสกรีนแล้ว รอเปิด Opp มา ${durText(hoursSince(l.createdAt))} · ${l.product}`, action: "เปิด Opp", ref: { type: "lead", id: l.id },
      });
    }
  }

  for (const j of jobs) {
    const cur = currentStep(j);
    if (!cur) continue;
    const due = dueOf(j, cur);
    const late = lateWd(due);
    const idle = hoursSince(j.lastTouchAt);
    const ref = { type: "job" as const, id: j.id };
    const base = { who: j.customer, phone: j.phone, value: j.value, ref };
    const fn = first(j.customer);
    const miss = j.intake ? missingOf(j.intake) : null;
    if (miss?.any) {
      out.push({ ...base, id: `t-${j.id}-im`, kind: "intake_missing", priority: 2, title: `ใบเปิดงานยังไม่ครบ · ${j.customer}`, reason: `ขาด: ${[...miss.s4, ...(miss.s5 ? ["เอกสารแนบ"] : [])].join(", ")}`, action: "กรอกใบเปิดงาน" });
    }

    if (cur.owner === "SE") {
      if (((cur.key === "deposit" && j.work !== "survey") || cur.key === "survey_fee") && (idle > 48 || late > 0)) {
        out.push({ ...base, id: `t-${j.id}`, kind: "deposit_chase", priority: 2, title: `ตามมัดจำ ${j.customer}`, reason: `รอมัดจำ ${baht(depositOf(j))} · ${late > 0 ? `เลยแผน ${late} วันทำการ` : `ลูกค้าเงียบมา ${durText(idle)}`}`, action: "แจ้งเตือน",
          draft: `สวัสดีค่ะ คุณ${fn} ขอแจ้งยอดมัดจำ ${baht(depositOf(j))} เพื่อล็อกคิวสำรวจหน้างานนะคะ ชำระผ่านแอปได้เลย หากโอนแล้วรบกวนส่งสลิปค่ะ` });
      } else if (cur.key === "close" && (idle > 48 || late > 0)) {
        const remain = instNet(j, 1);
        out.push({ ...base, id: `t-${j.id}`, kind: "close_chase", priority: late >= 2 ? 1 : 2, title: `ตามลูกค้าชำระงวดแรก · ${j.customer}`, reason: `ต้องเก็บงวดแรกก่อนส่งข้อมูลให้ KIM/SCM · คงเหลือ ${baht(remain)} · ${late > 0 ? `เลยแผน ${late} วันทำการ` : `เงียบมา ${durText(idle)}`}`, action: "บันทึกรับเงิน",
          draft: `สวัสดีค่ะ คุณ${fn} ใบเสนอราคาฉบับหลังสำรวจส่งให้แล้วนะคะ ยอดคงเหลือ ${baht(remain)} เมื่อชำระครบทีมจะเข้าคิวสั่งสินค้าและวางแผนติดตั้งทันทีค่ะ` });
      } else if (late >= 0) {
        out.push({ ...base, id: `t-${j.id}`, kind: "se_step", priority: late > 0 ? 1 : 2, title: `${cur.label} · ${j.customer}`, reason: `${dueLabel(due)} (แผน PT ${dateTh(due)}) · ${cur.hint}`, action: "ดูงาน" });
      }
    } else {
      const party = PARTY[cur.owner];
      const hold = heldBy(j, cur.key);
      if (hold) {
        const amt = instNet(j, hold.no);
        out.push({ ...base, id: `t-${j.id}-hold`, kind: "inst_hold", party: cur.owner, priority: 1, title: `ระงับ ${cur.label} · รอลูกค้าชำระ${hold.label.split(" · ")[0]} ${baht(amt)}`,
          reason: `${j.customer} · ${party.label} ต้องรอเงินก่อน ครบกำหนดแผน ${dateTh(due)}${late > 0 ? ` (เลยแผน ${late} วันทำการ)` : ""} · ${hold.when}`, action: "ขอรับชำระ",
          draft: `สวัสดีค่ะ คุณ${fn} ขอเตือน${hold.label.split(" · ")[0]} ${baht(amt)} เพื่อให้ทีมดำเนินการต่อได้ตามแผนค่ะ (${hold.unlocks.join(", ")}) ชำระได้ที่การ์ดในแชทนี้เลยนะคะ` });
      }
      if (cur.key === "survey" && isToday(j.surveyAt)) {
        out.push({ ...base, id: `t-${j.id}-sv`, kind: "survey_today", priority: 2, title: `วันนี้ KIM เข้าสำรวจ ${j.customer}`, reason: `นัด ${timeTh(j.surveyAt)} · ${j.province} · แจ้งลูกค้าให้มีผู้ดูแลพื้นที่อยู่ด้วย`, action: "ดูงาน",
          draft: `สวัสดีค่ะ คุณ${fn} วันนี้ทีม KIM จะเข้าสำรวจหน้างานเวลา ${timeTh(j.surveyAt)} นะคะ รบกวนให้มีผู้ดูแลพื้นที่อยู่ด้วยค่ะ` });
      }
      if (late >= 0 && !hold) {
        out.push({ ...base, id: `t-${j.id}`, kind: "follow_party", party: cur.owner, priority: late > 0 ? 1 : 2, title: `ตาม ${party.label}: ${cur.result ?? cur.label} · ${j.customer}`,
          reason: `${dueLabel(due)} (กำหนด ${dateTh(due)}) · รอ ${party.label} · ${cur.label}`, action: "ถามหน่วยงาน",
          draft: `สวัสดีครับ ทีม${party.label} ขอสถานะ "${cur.result ?? cur.label}" ของงาน ${j.id} (${j.customer}, ${j.province}) หน่อยครับ กำหนดเดิม ${dateTh(due)} ทีมขายต้องใช้ต่อในขั้นถัดไป` });
      }
    }
    const ng = nextGate(j);
    if (ng && !isFinished(j)) {
      const all = stepsOf(j);
      const gi = all.findIndex((x) => x.key === ng.step.key);
      if (all[gi - 1]?.key === cur.key && !j.payments?.some((p) => p.step === `inst${ng.it.no}`)) {
        out.push({ ...base, id: `t-${j.id}-ahead`, kind: "inst_hold", priority: 2, title: `ส่งคำขอชำระ${ng.it.label.split(" · ")[0]} ล่วงหน้า · ${j.customer}`,
          reason: `ขั้นถัดไป "${ng.step.label}" ต้องชำระ ${baht(instNet(j, ng.it.no))} ก่อน (แผน ${dateTh(dueOf(j, ng.step))}) ส่งก่อนถึงกำหนด 5 วันทำการจะไม่ติดด่าน`, action: "ขอรับชำระ",
          draft: `สวัสดีค่ะ คุณ${fn} ขอแจ้ง${ng.it.label.split(" · ")[0]} ${baht(instNet(j, ng.it.no))} ภายใน ${dateTh(addWd(dueOf(j, ng.step), -5))} เพื่อให้ทีมสามารถ${ng.it.unlocks[0]}ได้ตามแผนวันที่ ${dateTh(dueOf(j, ng.step))} ค่ะ` });
      }
    }
    if (j.done.close && !j.scm.ordered && !isFinished(j) && wdBetween(j.done.close, NOW.toISOString()) >= 2) {
      out.push({ ...base, id: `t-${j.id}-scm`, kind: "scm_status", party: "SCM", priority: 2, title: `ตาม SCM: สถานะสั่งซื้อโรงงาน · ${j.customer}`,
        reason: `ปิดขายเมื่อ ${dateTh(j.done.close)} ส่งใบเสนอราคาฉบับแก้ไขให้ SCM แล้ว ยังไม่มีสถานะสั่งซื้อกลับมา`, action: "ถามหน่วยงาน",
        draft: `สวัสดีครับ ทีม SCM ขอสถานะการ Map สินค้าและสั่งซื้อโรงงานของงาน ${j.id} (${j.customer}) หน่อยครับ ใบเสนอราคาฉบับแก้ไขส่งไปเมื่อ ${dateTh(j.done.close)} KIM ต้องรู้วันที่สินค้าครบเพื่อวางแผนติดตั้ง` });
    }
  }
  return out.sort((a, b) => a.priority - b.priority || (b.value ?? 0) - (a.value ?? 0));
}

/** งานที่เสี่ยงหลุด/ช้ากว่าแผน PT (ใช้ในหน้าหลักและแชตเลขา) */
export function atRisk(leads: Lead[], jobs: Job[]) {
  const tasks = buildTasks(leads, jobs);
  const ids = new Set(tasks.filter((t) => t.ref.type === "job" && (t.priority === 1 || t.kind === "deposit_chase" || t.kind === "close_chase")).map((t) => t.ref.id));
  const risky = jobs.filter((j) => ids.has(j.id));
  const breach = leads.filter((l) => l.status === "waiting" && leadSla(l).state === "breach");
  return { jobs: risky, leads: breach, value: risky.reduce((s, j) => s + j.value, 0) };
}

/** ยอดที่ต้องเก็บตอนนี้ของงาน (มัดจำ หรือส่วนที่เหลือก่อนปิดขาย) */
export function dueMoney(j: Job): number {
  const c = currentStep(j);
  if (!c) return 0;
  if ((c.key === "deposit" && j.work !== "survey") || c.key === "survey_fee") return depositOf(j);
  if (c.key === "close") return instNet(j, 1);
  const h = heldBy(j, c.key);
  if (h) return instNet(j, h.no);
  return 0;
}

/* ---------- แชทลูกค้าแบบ LINE OA (จำลอง) ---------- */
export interface ChatMsg {
  id: string; phone: string; kind: "cust" | "se" | "team" | "sys"; at: string;
  /** ป้ายงาน: รหัส Lead (L-...) หรือเลข Opp (OP-...) */ job?: string;
  /** true = โน้ตภายใน ลูกค้าไม่เห็น */ internal?: boolean;
  who?: string; text?: string; img?: boolean; card?: { title: string; lines: string[]; action?: string };
}
export interface ChatMember { nick: string; role: string; party: Party; mode: "internal" | "customer" }
export interface ChatState { msgs: ChatMsg[]; members: Record<string, ChatMember[]>; lastRead: Record<string, string> }
export const TEAM_DIRECTORY: { nick: string; role: string; party: Party }[] = [
  { nick: "สมชาย", role: "ทีมสำรวจ KIM", party: "KIM" },
  { nick: "ประเสริฐ", role: "ทีมติดตั้ง KIM", party: "KIM" },
  { nick: "วิไล", role: "SCM เตรียมสินค้า", party: "SCM" },
  { nick: "อิ้งค์", role: "ห้องแบบ", party: "ROOM" },
  { nick: "ทีมสำรวจ Smart", role: "ทีมสำรวจ Smart Solution", party: "SURV" },
  { nick: "โค้ชเนม", role: "โค้ชของร้าน", party: "SE" },
];
/** แนะนำคนที่ควรเชิญตามขั้นปัจจุบันของ Opp */
export function suggestTeam(j: Job | undefined): string | null {
  const c = j ? currentStep(j) : null;
  if (!c) return null;
  if (c.owner === "KIM") return c.key === "survey" ? "สมชาย" : "ประเสริฐ";
  if (c.owner === "SCM") return "วิไล";
  if (c.owner === "ROOM") return "อิ้งค์";
  if (c.owner === "SURV") return "ทีมสำรวจ Smart";
  return null;
}
export const unreadOf = (st: ChatState, phone: string) => st.msgs.filter((m) => m.phone === phone && m.kind === "cust" && !m.internal && new Date(m.at).getTime() > new Date(st.lastRead[phone] ?? 0).getTime()).length;
export const totalUnread = (st: ChatState) => [...new Set(st.msgs.map((m) => m.phone))].reduce((a, p) => a + unreadOf(st, p), 0);
/** ลูกค้าทักมาแล้วยังไม่มีใครตอบ: คืนจำนวนชั่วโมงที่รอ (0 = ไม่ได้รอ) */
export function waitingHours(st: ChatState, phone: string) {
  const vis = st.msgs.filter((m) => m.phone === phone && !m.internal && m.kind !== "sys");
  const last = vis[vis.length - 1];
  return last && last.kind === "cust" ? Math.max(0, Math.round(hoursSince(last.at))) : 0;
}
export const chatRooms = (st: ChatState) => {
  const last = new Map<string, number>();
  for (const m of st.msgs) last.set(m.phone, Math.max(last.get(m.phone) ?? 0, new Date(m.at).getTime()));
  return [...last.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p);
};
export function seedChat(): ChatState {
  let n = 0;
  const m = (phone: string, kind: ChatMsg["kind"], ago: number, o: Partial<ChatMsg>): ChatMsg => ({ id: "s" + ++n, phone, kind, at: hAgo(ago), ...o });
  const P1 = "087-555-0103", P2 = "086-555-7712", P3 = "062-555-1204", P4 = "086-555-0111";
  const msgs: ChatMsg[] = [
    m(P1, "cust", 150, { job: "OP-2611-0103", text: "สวัสดีค่ะ สนใจเปลี่ยนหลังคาบ้านค่ะ มีโรงจอดรถด้วย" }),
    m(P1, "se", 149.7, { job: "OP-2611-0103", who: "ฝน", text: "สวัสดีค่ะ คุณชนิดา ทีม Housing Expert ยินดีให้บริการค่ะ ขอทราบพื้นที่หน้างานและงบประมาณคร่าวๆ ได้ไหมคะ แล้วเดี๋ยวส่งใบเสนอราคาเบื้องต้นให้ทาง LINE นะคะ" }),
    m(P1, "cust", 149.4, { job: "OP-2611-0103", text: "สงขลาค่ะ งบประมาณ 3-4 แสน อยากได้กระเบื้องสีเทา กลัวหลังคารั่วซ้ำอีก" }),
    m(P1, "sys", 120, { job: "OP-2611-0103", text: "เปิด Opp OP-2611-0103 · ส่งใบเสนอราคาแล้ว" }),
    m(P1, "sys", 80, { job: "OP-2611-0103", text: "รับมัดจำแล้ว · ล็อกคิวสำรวจ" }),
    m(P1, "cust", 2.6, { job: "OP-2611-0103", img: true, text: "รูปหน้างาน (3 รูป)" }),
    m(P1, "cust", 2.5, { job: "OP-2611-0103", text: "ช่วยเพิ่มโรงจอดรถด้วยนะคะ แล้วบ่ายวันที่ 2 ธ.ค. ก็ว่างค่ะ" }),
    m(P1, "sys", 2.2, { job: "OP-2611-0103", internal: true, text: "สมชาย (ทีมสำรวจ KIM) เข้าร่วมโน้ตภายใน" }),
    m(P1, "se", 2.1, { job: "OP-2611-0103", internal: true, who: "ฝน", text: "@สมชาย ลูกค้าขอเพิ่มโรงจอดรถ ช่วยวัดพื้นที่เพิ่มตอนสำรวจด้วยนะคะ ลูกค้าเป็นห่วงเรื่องหลังคารั่วซ้ำ" }),
    m(P1, "team", 2, { job: "OP-2611-0103", internal: true, who: "สมชาย", text: "รับทราบครับ ขอรูปแปลนที่ลูกค้าส่งมาด้วย จะเตรียมอุปกรณ์วัดรอยรั่วไปด้วย" }),
    m(P2, "sys", 20, { job: "L-2611-010", text: "Lead เข้ามาทาง Walk-in" }),
    m(P2, "cust", 19.5, { job: "L-2611-010", text: "ขอเทียบราคาโซลาร์รูฟกับอีก 2 เจ้าครับ" }),
    m(P2, "se", 19, { job: "L-2611-010", who: "ฝน", text: "ได้ครับ เดี๋ยวส่งใบเสนอราคาเบื้องต้นให้ทาง LINE นะครับ" }),
    m(P2, "sys", 5, { job: "OP-2611-0121", text: "เปิด Opp สำรวจ OP-2611-0121 · รับค่าสำรวจแล้ว" }),
    m(P2, "cust", 1, { job: "OP-2611-0121", img: true, text: "ส่งรูปหน้างานแล้วนะครับ" }),
    m(P3, "sys", 2.8, { job: "L-2611-001", text: "Lead เข้ามาทาง Home Online" }),
    m(P3, "cust", 2.7, { job: "L-2611-001", text: "สนใจโครงทรัสด้วยค่ะ ไม่ทราบว่าสำรวจฟรีไหมคะ" }),
    m(P4, "cust", 120, { job: "OP-2611-0111", text: "ขอบคุณมากค่ะ งานเรียบร้อยดี" }),
    m(P4, "se", 119, { job: "OP-2611-0111", who: "ฝน", text: "ยินดีค่ะ มีอะไรให้ช่วยแจ้งได้เลยนะคะ" }),
  ];
  return {
    msgs,
    members: { [P1]: [{ nick: "สมชาย", role: "ทีมสำรวจ KIM", party: "KIM", mode: "internal" }] },
    lastRead: { [P1]: hAgo(3), [P2]: hAgo(0.5), [P3]: hAgo(6), [P4]: hAgo(100) },
  };
}