/* ติดตาม Lead Online (CRM) — types + client data layer ; อ่านผ่าน /api/lead-tracking
   ขอบเขตตาม Power BI "Lead Performance (Online)": Lead สร้างตั้งแต่ 1 ม.ค. 2568 · ไม่รวม BU HomeSmile */

export type LeadStatus = "New" | "Follow-up" | "Qualified" | "Disqualified" | "Cancelled";
export const LEAD_STATUS_ORDER: LeadStatus[] = ["New", "Follow-up", "Qualified", "Disqualified", "Cancelled"];
export type LeadBy = Record<LeadStatus, number>;
export type SlaKey = "g" | "y" | "r";

export interface LeadAgg {
  total: number;
  by: LeadBy;
  sla: Record<SlaKey, number>;
  opp: number;
  stale: number;
  winN: number;
  winAmt: number;
  contacted: number;
  reasons: [string, number][];
}
export interface LeadStoreAgg extends LeadAgg {
  code: string;
  name: string;
  model: string | null;
  region: string | null;
  coach: string | null;
  area: string | null;
}
export interface LeadRepAgg extends LeadAgg {
  key: string;
  name: string;
}
export interface LeadRegionAgg extends LeadAgg {
  region: string;
}
export interface LeadItem {
  id: string;
  created: string;
  updated: string | null;
  period: string;
  status: LeadStatus;
  reason: string | null;
  topic: string | null;
  category: string | null;
  solution: string | null;
  origin: string | null;
  customer: string | null;
  phone: string | null;
  phone2: string | null;
  lineId: string | null;
  province: string | null;
  district: string | null;
  age: number | null;
  sinceUpdate: number | null;
  oppId: string | null;
  oppStage: string | null;
  oppCount: number;
  win: number;
  owner: string | null;
  repCode: string | null;
  dealerCode: string | null;
  dealerName: string | null;
}
export type LeadScopeKind = "all" | "stores" | "store" | "rep";
export interface LeadTracking {
  ok: true;
  period: string; // YYYY หรือ YYYY-MM
  today: string;
  dataDate: string | null;
  syncedAt: string | null;
  scope: { kind: LeadScopeKind; dealerCode: string | null; dealerName: string | null; storeCount: number; repName: string | null };
  me: { role: string };
  years: string[];
  total: LeadAgg;
  other: LeadAgg | null;
  monthly: Record<string, number>;
  stores: LeadStoreAgg[];
  regions: LeadRegionAgg[];
  reps: LeadRepAgg[];
  leads: LeadItem[];
}

export const LEAD_ST: Record<LeadStatus, { label: string; bar: string; chip: string }> = {
  New: { label: "ยังไม่อัปเดต (New)", bar: "bg-slate-400", chip: "bg-slate-100 text-slate-700" },
  "Follow-up": { label: "กำลังติดตาม", bar: "bg-sky-500", chip: "bg-sky-50 text-sky-700" },
  Qualified: { label: "Qualified (เปิด Opp)", bar: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700" },
  Disqualified: { label: "Disqualified", bar: "bg-rose-500", chip: "bg-rose-50 text-rose-700" },
  Cancelled: { label: "Cancelled", bar: "bg-amber-400", chip: "bg-amber-50 text-amber-800" },
};
export const LEAD_SLA: Record<SlaKey, { label: string; cls: string }> = {
  g: { label: "ใน SLA 0-2 วัน", cls: "bg-emerald-100 text-emerald-800" },
  y: { label: "เกิน SLA 3-4 วัน", cls: "bg-amber-100 text-amber-800" },
  r: { label: "เกิน SLA > 4 วัน", cls: "bg-red-100 text-red-700" },
};
/** SLA ของ Lead ที่ยังเป็น New: อายุ (วันปฏิทินนับจากวันที่ Lead เข้า) 0-2 = ใน SLA, 3-4 = เกิน, > 4 = เกินมาก */
export const slaOf = (age: number): SlaKey => (age <= 2 ? "g" : age <= 4 ? "y" : "r");
/** ต้องตามด่วน: ยังเป็น New หรือกำลังติดตามแต่ไม่อัปเดตเกิน 7 วัน */
export const STALE_DAYS = 7;
export const isUrgent = (l: Pick<LeadItem, "status" | "sinceUpdate">) => l.status === "New" || (l.status === "Follow-up" && (l.sinceUpdate ?? 0) > STALE_DAYS);
export const crmLeadUrl = (id: string) => `https://scglhs.outsystemsenterprise.com/scglhscrm/LeadDetail?LeadId=${encodeURIComponent(id)}`;
export const leadPct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function emptyLeadAgg(): LeadAgg {
  return { total: 0, by: { New: 0, "Follow-up": 0, Qualified: 0, Disqualified: 0, Cancelled: 0 }, sla: { g: 0, y: 0, r: 0 }, opp: 0, stale: 0, winN: 0, winAmt: 0, contacted: 0, reasons: [] };
}
/** รวมตัวเลขจากรายการ Lead (ใช้ทั้ง API และหน้าจอ) */
export function aggLeads(list: Pick<LeadItem, "status" | "age" | "sinceUpdate" | "reason" | "oppCount" | "win">[]): LeadAgg {
  const a = emptyLeadAgg();
  const rs: Record<string, number> = {};
  for (const r of list) {
    a.by[r.status] = (a.by[r.status] ?? 0) + 1;
    if (r.status === "New" && r.age != null) a.sla[slaOf(r.age)]++;
    if (r.status === "Follow-up" && (r.sinceUpdate ?? 0) > STALE_DAYS) a.stale++;
    if (r.status === "Disqualified" && r.reason) rs[r.reason] = (rs[r.reason] ?? 0) + 1;
    if (r.oppCount > 0) a.opp++;
    if (r.win > 0) { a.winN++; a.winAmt += r.win; }
  }
  a.total = list.length;
  a.contacted = a.total - a.by.New;
  a.reasons = Object.entries(rs).sort((x, y) => y[1] - x[1]).slice(0, 6);
  return a;
}

export async function fetchLeadTracking(opts: { period: string; dealerCode?: string | null; card?: boolean }): Promise<LeadTracking | { ok: false; error: string; status?: number }> {
  const p = new URLSearchParams({ period: opts.period });
  if (opts.dealerCode) p.set("dealerCode", opts.dealerCode);
  if (opts.card) p.set("mode", "card");
  try {
    const res = await fetch(`/api/lead-tracking?${p}`, { cache: "no-store" });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.ok) return { ok: false, error: j?.error ?? "โหลดข้อมูลไม่สำเร็จ", status: res.status };
    return j as LeadTracking;
  } catch {
    return { ok: false, error: "เชื่อมต่อไม่สำเร็จ" };
  }
}

/** CSV รายการ Lead (มีข้อมูลลูกค้า — ดาวน์โหลดได้เฉพาะผู้ที่เห็นรายการอยู่แล้ว) */
export function leadsCsv(list: LeadItem[]): string {
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["เลขที่ Lead", "วันที่เข้า", "สถานะ", "ค้าง/ไม่อัปเดต (วัน)", "ลูกค้า", "เบอร์", "เบอร์ 2", "Line", "อำเภอ/เขต", "จังหวัด", "เรื่องที่สนใจ", "กลุ่มสินค้า", "Solution", "ช่องทาง", "ร้าน", "เจ้าของ Lead", "เหตุผล", "Opp", "สถานะ Opp", "Win Contract (รวม VAT)"];
  const rows = list.map((l) => [l.id, l.created, l.status, l.status === "New" ? l.age : l.sinceUpdate, l.customer, l.phone, l.phone2, l.lineId, l.district, l.province, l.topic, l.category, l.solution, l.origin, l.dealerName, l.owner, l.reason, l.oppId, l.oppStage, l.win || ""]);
  return "\uFEFF" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}
