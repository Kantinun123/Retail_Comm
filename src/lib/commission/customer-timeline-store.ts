/* Timeline ลูกค้า — types + ขั้นของแต่ละ Flow + client data layer (อ่านผ่าน /api/customer-timeline)
   3 กลุ่ม Solution: ROOF SERVICE / SMART SOLUTION / Qchang ; ข้อมูลจาก customer_timeline_jobs (scripts/sync-customer-timeline.mjs) */

export type TlGroup = "roof" | "smart" | "qchang";
export interface TlFile { type: string; at?: string; url?: string; src?: "drive" | "rudy" | "neo" }
export interface TlStep { key: string; at?: string; note?: string; ref?: string; files?: TlFile[]; skip?: boolean; done?: boolean }
export interface TlJob {
  id: string;
  group: TlGroup;
  sub: string | null;
  dealerCode: string;
  storeName: string | null;
  salesName: string | null;
  customer: string | null;
  province: string | null;
  district: string | null;
  solution: string | null;
  created: string;
  cancelled: boolean;
  lostReason: string | null;
  oppId: string | null;
  rudyProjectId: string | null;
  trackingUrl: string | null;
  folderUrl: string | null;
  steps: TlStep[];
  nextKey: string | null;
  nextOwner: string | null;
  lastAt: string | null;
  waitDays: number | null;
  late: boolean;
  quiet: boolean;
}
export interface TlBucket { key: string; n: number }
/** ตัวเลือกตัวกรอง (ในขอบเขตสิทธิ์ของผู้ใช้เท่านั้น) — client กรองตัวเลือกต่อกัน (cascade) เอง */
export interface TlFilterStore { code: string; name: string; model: string; region: string; n: number; sups: string[] }
export interface TlFilterSup { code: string; name: string; kind: "area" | "coach"; n: number }
export interface TlFilters { stores: TlFilterStore[]; sups: TlFilterSup[] }
export interface TlFilterParams { model?: string | null; region?: string | null; store?: string | null; sup?: string | null }

export interface TlResult {
  ok: true;
  /** null = ไม่มีตัวกรอง (พนักงานขาย หรือขอบเขตร้านเดียว) */
  filters: TlFilters | null;
  today: string;
  syncedAt: string | null;
  scope: { kind: "all" | "stores" | "store" | "rep"; label: string };
  groups: Record<TlGroup, number>;
  total: number;
  buckets: TlBucket[];
  cancelled: number;
  done: number;
  late: number;
  quiet: number;
  salesTurn: number;
  matched: number;
  jobs: TlJob[];
}

export const TL_GROUPS: { key: TlGroup; label: string; icon: string; desc: string }[] = [
  { key: "roof", label: "ROOF SERVICE", icon: "roofing", desc: "งานหลังคา Rudy · จากแบบ (ขีดแนวอะเส) / สำรวจหน้างาน" },
  { key: "smart", label: "SMART SOLUTION", icon: "solar_power", desc: "แอร์ โซลาร์ Home Automation ฝ้าผนัง · สำรวจก่อนเสนอราคา" },
  { key: "qchang", label: "Qchang", icon: "home_repair_service", desc: "งาน BA / Q-Chang · ซ่อม เปลี่ยนหลังคา รีโนเวท" },
];
export const TL_SALES = "ทีมขาย";
export const TL_META: Record<string, { label: string; owner: string; src: string; icon: string; wait: string }> = {
  open: { label: "เปิด Opp / เปิดงาน (มีเลข Rudy)", owner: TL_SALES, src: "Rudy · CRM", icon: "note_add", wait: "รอเปิดงาน" },
  quote0: { label: "ใบเสนอราคาจากประมาณการ (ใบแรก)", owner: TL_SALES, src: "Rudy", icon: "request_quote", wait: "รอเสนอราคาประมาณการ" },
  ase: { label: "แจ้งขีดแนวอะเส", owner: TL_SALES, src: "App Script", icon: "send", wait: "รอแจ้งขีดแนว" },
  ase_back: { label: "ห้องแบบส่งไฟล์แนวอะเสกลับ", owner: "ห้องแบบ", src: "App Script", icon: "architecture", wait: "รอห้องแบบขีดแนว" },
  quote1: { label: "ใบเสนอราคาจากแบบ (หลังได้แนวอะเส)", owner: TL_SALES, src: "Rudy", icon: "request_quote", wait: "รอเสนอราคาจากแบบ" },
  survey: { label: "เปิดงานสำรวจ / นัดหมาย", owner: TL_SALES, src: "App Script · Rudy", icon: "event", wait: "รอเปิดงานสำรวจ" },
  report: { label: "เข้าสำรวจ + ส่งรายงานสำรวจ", owner: "KIM / ทีมสำรวจ", src: "App Script · Rudy", icon: "fact_check", wait: "รอรายงานสำรวจ" },
  truss: { label: "ห้องแบบส่งแบบ Truss / Cutting list", owner: "ห้องแบบ", src: "App Script", icon: "roofing", wait: "รอแบบ Truss" },
  quote2: { label: "ใบเสนอราคาหลังสำรวจ", owner: TL_SALES, src: "Rudy", icon: "request_quote", wait: "รอเสนอราคาหลังสำรวจ" },
  close: { label: "แจ้งปิดขาย / สถานะ SO", owner: TL_SALES, src: "App Script · Rudy", icon: "handshake", wait: "รอปิดขาย" },
  win: { label: "Win (ยอด Rudy)", owner: "ระบบ Rudy", src: "Rudy", icon: "workspace_premium", wait: "รอ Win ใน Rudy" },
  line: { label: "กลุ่ม Line ลูกค้า", owner: TL_SALES, src: "กลุ่ม Line", icon: "forum", wait: "รอลงทะเบียนกลุ่ม Line" },
  install: { label: "ติดตั้งหน้างาน", owner: "KIM / ทีมติดตั้ง", src: "NEO", icon: "construction", wait: "รอติดตั้ง (NEO)" },
  handover: { label: "ส่งมอบงาน", owner: "KIM / ทีมติดตั้ง", src: "NEO", icon: "task_alt", wait: "รอส่งมอบงาน (NEO)" },
  contact: { label: "โทรติดต่อลูกค้า", owner: TL_SALES, src: "Rudy", icon: "call", wait: "รอติดต่อลูกค้า" },
  appt: { label: "นัดหมายเข้าสำรวจ", owner: TL_SALES, src: "Rudy", icon: "event", wait: "รอนัดสำรวจ" },
  checkin: { label: "เข้าสำรวจหน้างาน (check-in)", owner: "ทีมสำรวจ", src: "Rudy", icon: "location_on", wait: "รอเข้าสำรวจ" },
  pay: { label: "ลูกค้าชำระงวดแรก", owner: "ลูกค้า", src: "Rudy", icon: "payments", wait: "รอลูกค้าชำระ" },
  ba_open: { label: "รับงาน (BA)", owner: "Q-Chang", src: "Sheet BA", icon: "note_add", wait: "รอรับงาน" },
  ba_call: { label: "โทรติดต่อลูกค้า", owner: "Q-Chang", src: "Sheet BA", icon: "call", wait: "รอ Q-Chang โทร" },
  ba_survey: { label: "เข้าสำรวจ (S)", owner: "Q-Chang", src: "Sheet BA", icon: "fact_check", wait: "รอเข้าสำรวจ" },
  ba_quote: { label: "ใบเสนอราคา (เปิดงานติดตั้ง)", owner: "Q-Chang", src: "Sheet BA", icon: "request_quote", wait: "รอใบเสนอราคา" },
  ba_win: { label: "ลูกค้าตกลง (Win)", owner: "ลูกค้า", src: "Sheet BA", icon: "workspace_premium", wait: "รอลูกค้าตัดสินใจ" },
  ba_install: { label: "ติดตั้งหน้างาน (I)", owner: "ช่าง Q-Chang", src: "Sheet BA", icon: "construction", wait: "รอติดตั้ง (Q-Chang)" },
  ba_done: { label: "ส่งมอบงาน", owner: "Q-Chang", src: "Sheet BA", icon: "verified", wait: "รอส่งมอบงาน (Q-Chang)" },
};
export const tlDone = (s: TlStep) => (s.key === "line" ? !!s.done : !!s.at || !!s.done);
/** ค้างนาน: รอห้องแบบขีดแนวเกิน 5 วัน หรือขั้นอื่นไม่ขยับเกิน 14 วัน */
export const TL_LATE = { aseBack: 5, other: 14 };
/** เรียงรายการ: long = ค้างนานสุดก่อน (ไม่ขยับมานานที่สุดอยู่บน) ; recent = เพิ่งขยับก่อน */
export type TlSort = "long" | "recent";
/** เงียบ / น่าจะหลุด: งานที่ยังไม่จบแต่ไม่ขยับเกิน 60 วัน — ไม่นับใน "ค้างนาน" / "รอทีมขาย" และไม่แสดงในรายการหลัก (ยังค้นหาได้) */
export const TL_QUIET_DAYS = 60;
/** ลิงก์ภายนอก (ต้อง login ระบบนั้น) */
export const crmOppUrl = (op: string) => `https://scglhs.outsystemsenterprise.com/SCGLHSCRM/Opportunity?OpportunityId=${encodeURIComponent(op)}`;
/** ส่วน detached_house อาจเปลี่ยนตามประเภทอาคาร (รอยืนยัน) */
export const rudyProjectUrl = (id: string) => `https://roof.merudy.com/#/detached_house/${encodeURIComponent(id)}/detail`;

export async function fetchTimeline(p: { group?: TlGroup | null; q?: string; next?: string | null; mine?: boolean; late?: boolean; sort?: TlSort; page?: number; card?: boolean } & TlFilterParams): Promise<TlResult | { ok: false; error: string; status?: number }> {
  const sp = new URLSearchParams();
  if (p.model) sp.set("model", p.model);
  if (p.region) sp.set("region", p.region);
  if (p.store) sp.set("store", p.store);
  if (p.sup) sp.set("sup", p.sup);
  if (p.group) sp.set("grp", p.group);
  if (p.q) sp.set("q", p.q);
  if (p.next) sp.set("next", p.next);
  if (p.mine) sp.set("mine", "1");
  if (p.late) sp.set("late", "1");
  if (p.sort && p.sort !== "long") sp.set("sort", p.sort);
  if (p.page) sp.set("page", String(p.page));
  if (p.card) sp.set("mode", "card");
  try {
    const res = await fetch(`/api/customer-timeline?${sp}`, { cache: "no-store" });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? "โหลดข้อมูลไม่สำเร็จ", status: res.status };
    return j as TlResult;
  } catch {
    return { ok: false, error: "เชื่อมต่อไม่สำเร็จ" };
  }
}
