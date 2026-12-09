"use client";
/* วางแผนการผลิต (/app/production) — อ่าน snapshot จาก /api/production (admin) ; คัดลอกจาก production-mock-screen แล้วเปลี่ยนแหล่งข้อมูล
   เดิม Mock: วางแผนการผลิต — ความต้องการสินค้าจากใบเสนอราคา Speedy (ข้อมูลจริง ไม่มีชื่อลูกค้า) ; สร้างข้อมูลด้วย scripts/mock-production.mjs */
import { Fragment, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";

type Layer = "d" | "w" | "f" | "p" | "o";
interface Prod { c: string; name: string; unit: string; fam: string; color: string; cat: "tile" | "ridge" | "acc"; mto: boolean; lp: boolean; quotes: number; won: number; winRate: number | null; matured: number; ev: [string, Layer, number, number, number][] }
interface Alert { alt?: boolean; altOf?: string | null; q: string; state: string; status: string; need: string | null; tile: number; mto: number; prob: number; main: string; mtoItems: string[]; prov: string | null; store: string | null; region: string; rd: string | null; opp: string | null; oppStage: string | null; exact: boolean; created: string | null }
interface Link {
  files: number; filesInRudy: number; quotes: number; inRudy: number; withRd: number; projects: number; withOpp: number; viaRef: number; withDealer: number; withLead: number; exactDate: number;
  oppStages: Record<string, number>; byRegion: Record<string, number>;
  unlinked: { fm?: string | null; q: string; why: string; rd: string | null; opp: string | null; month: string | null; nVer: number; state: string }[];
  sample: { q: string; ver: string; created: string | null; rd: string | null; opp: string | null; stage: string | null; store: string | null; state: string }[];
}
interface Data {
  today: string; source: string;
  rules: { OPEN_DAYS: number; QUIET_DAYS: number; BIG_QTY: number; lagWin: number; lagLo: number; lagHi: number; lagNeed: number; quietFactor: number };
  regions: string[]; link: Link; lostWhy: Record<string, number>;
  stats: { altQuotes: number; altProjects: number; customers?: number; partBoost?: number; parts?: Record<string, number>; files: number; quotes: number; avgVersions: number; won: number; open: number; quiet: number; stale: number; lost: number; cancel: number; rate: { approved: number; selfApproval: number; all: number }; mature: number; lpCodes: number; lpMto: number; productsInLp: number; products: number; mtoProducts: number };
  delivery: { onTime: number; late: number; medianLate: number | null };
  products: Prod[]; alerts: Alert[];
  switches: { from: string; to: string; n: number; won: number }[];
  acc: { c: string; name: string; unit: string; qty: number; n: number; per1000: number | null }[];
  trends: { k: string; now: number; prev: number; d: number }[];
  trendMonths: { now: string; prev: string[] };
  lowWin: { c: string; name: string; matured: number; winRate: number; quotes: number }[];
  monthly?: Record<string, Month>;
  tileNames?: Record<string, string>;
}
/** สรุปรายเดือนตามเดือนที่ทำใบ (เวอร์ชันแรก) — scripts/sync-production-plan.mjs */
interface Month {
  q: number; files: number; alt: number; s: Record<string, number>; mat: Record<"approved" | "selfApproval" | "all", [number, number]>; lw: number[]; ln: number[]; why: Record<string, number>;
  lk: { inRudy: number; withRd: number; withOpp: number; viaRef: number; withDealer: number; exact: number; lead: number }; rds: number; stg: Record<string, number>; reg: Record<string, number>;
  t: Record<string, number>; lowP: Record<string, [number, number]>; sw: Record<string, [number, number]>; dv: [number, number]; late: number[];
}
/** ตัวเลขของการ์ดสรุป / ข้อมูลเชิงลึก / การเชื่อมข้อมูล ตามช่วงที่ทำใบเสนอราคา */
interface View {
  filtered: boolean; label: string; keys: Set<string> | null;
  stats: { quotes: number; files: number; won: number; open: number; quiet: number; stale: number; lost: number; cancel: number; altQuotes: number; mature: number; rate: { approved: number; selfApproval: number; all: number } };
  lagWin: number | null; lagNeed: number | null; delivery: Data["delivery"]; lostWhy: Record<string, number>;
  link: Omit<Link, "unlinked" | "sample" | "filesInRudy"> & { unlinked: Link["unlinked"]; sample: Link["sample"] };
  trends: Data["trends"]; trendLabel: string; switches: Data["switches"]; lowWin: Data["lowWin"];
}
// ข้อมูล snapshot ปัจจุบัน — ตั้งค่าใน ProductionScreen ก่อน render ส่วนย่อย (ทุกส่วนอ่านจากตัวแปรนี้)
const D = {} as Data;

const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const LAYERS: { k: Exclude<Layer, "o">; label: string; cls: string; dot: string }[] = [
  { k: "d", label: "ส่งแล้ว", cls: "bg-slate-500", dot: "#64748b" },
  { k: "w", label: "ยืนยัน (Win)", cls: "bg-[#d32029]", dot: "#d32029" },
  { k: "f", label: "คาดการณ์ (กำลังเสนอ)", cls: "bg-amber-400", dot: "#fbbf24" },
  { k: "p", label: "เป็นไปได้ (เงียบ)", cls: "bg-amber-200", dot: "#fde68a" },
];
const CATS = [{ k: "tile", label: "กระเบื้อง/แผ่นหลังคา" }, { k: "ridge", label: "ครอบ" }, { k: "acc", label: "อุปกรณ์" }, { k: "all", label: "ทั้งหมด" }] as const;
const STATE: Record<string, { t: string; c: string }> = {
  won: { t: "Win แล้ว", c: "bg-red-50 text-[#d32029]" }, open: { t: "กำลังเสนอ", c: "bg-amber-50 text-amber-700" }, quiet: { t: "เงียบ", c: "bg-slate-100 text-slate-600" },
  stale: { t: "ไม่ขยับเกิน 90 วัน", c: "bg-slate-100 text-slate-500" }, lost: { t: "แพ้ (CRM)", c: "bg-slate-200 text-slate-700" }, cancel: { t: "ยกเลิก", c: "bg-slate-200 text-slate-700" },
};
const CRM_URL = (id: string) => `https://scglhs.outsystemsenterprise.com/SCGLHSCRM/Opportunity?OpportunityId=${id}`;

const UNIT_TH: Record<string, string> = { PC: "แผ่น/ชิ้น", SH: "แผ่น", BO: "กล่อง", BOX: "กล่อง", RO: "ม้วน", ST: "ชุด", BAG: "ถุง", CN: "กระป๋อง", "ตารางเมตร": "ตร.ม.", "ตร.ม.": "ตร.ม.", "เมตร": "เมตร", "ม.": "เมตร" };
const unitTh = (u: string) => UNIT_TH[u?.trim()] ?? u;
const fmt = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString("th-TH") : n >= 10 ? Math.round(n).toString() : n > 0 ? n.toFixed(1) : "");
const day = (s: string) => new Date(s + "T00:00:00");
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monday = (d: Date) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const thDate = (s: string) => { const d = day(s); return `${d.getDate()} ${TH_M[d.getMonth()]}`; };

const median = (a: number[]) => { const x = [...a].sort((p, q) => p - q); return x.length ? x[Math.floor(x.length / 2)] : null; };
const mLabelS = (m: string) => `${TH_M[+m.slice(5, 7) - 1]} ${String(+m.slice(0, 4) + 543).slice(2)}`;
const shiftM = (k: string, n: number) => { const d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
/** รวมสรุปรายเดือนของเดือนที่เลือก ; keys = null -> ใช้ค่ารวมทั้งช่วงจาก snapshot */
function viewOf(keys: string[] | null, label: string): View {
  if (!keys || !D.monthly) {
    return { filtered: false, label, keys: null, stats: { ...D.stats }, lagWin: D.rules.lagWin, lagNeed: D.rules.lagNeed, delivery: D.delivery, lostWhy: D.lostWhy, link: D.link,
      trends: D.trends, trendLabel: `${mLabelS(D.trendMonths.now)} เทียบ ${D.trendMonths.prev.map(mLabelS).join(" + ")}`, switches: D.switches, lowWin: D.lowWin };
  }
  const ms = keys.map((k) => D.monthly![k]).filter(Boolean);
  const sum = <T,>(f: (m: Month) => number) => ms.reduce((a, m) => a + f(m), 0);
  const merge = (f: (m: Month) => Record<string, number>) => { const o: Record<string, number> = {}; for (const m of ms) for (const [k, v] of Object.entries(f(m))) o[k] = (o[k] ?? 0) + v; return o; };
  const mergePair = (f: (m: Month) => Record<string, [number, number]>) => { const o: Record<string, [number, number]> = {}; for (const m of ms) for (const [k, [a, b]] of Object.entries(f(m))) { const e = (o[k] ??= [0, 0]); e[0] += a; e[1] += b; } return o; };
  const st = merge((m) => m.s);
  const mat = { approved: [sum((m) => m.mat.approved[0]), sum((m) => m.mat.approved[1])], selfApproval: [sum((m) => m.mat.selfApproval[0]), sum((m) => m.mat.selfApproval[1])], all: [sum((m) => m.mat.all[0]), sum((m) => m.mat.all[1])] };
  const r = (x: number[]) => (x[0] ? Math.round((x[1] / x[0]) * 100) : 0);
  const share = (list: Month[]) => { const o: Record<string, number> = {}; let t = 0; for (const m of list) for (const [k, v] of Object.entries(m.t)) { o[k] = (o[k] ?? 0) + v; t += v; } return { o, t }; };
  // สี/รุ่นขึ้น-ลง: ช่วงที่เลือก เทียบ ช่วงก่อนหน้าที่ยาวเท่ากัน
  const sorted = keys.filter((k) => k !== "none").sort();
  const prevKeys = sorted.length ? Array.from({ length: sorted.length }, (_, i) => shiftM(sorted[0], -sorted.length + i)) : [];
  const a = share(ms), b = share(prevKeys.map((k) => D.monthly![k]).filter(Boolean));
  const trends = [...new Set([...Object.keys(a.o), ...Object.keys(b.o)])].map((k) => ({ k, now: a.t ? ((a.o[k] ?? 0) / a.t) * 100 : 0, prev: b.t ? ((b.o[k] ?? 0) / b.t) * 100 : 0 }))
    .filter((x) => x.now >= 1 || x.prev >= 1).map((x) => ({ k: x.k, now: +x.now.toFixed(1), prev: +x.prev.toFixed(1), d: +(x.now - x.prev).toFixed(1) })).sort((p, q) => q.d - p.d);
  const lowP = mergePair((m) => m.lowP);
  const lowWin = Object.entries(lowP).filter(([, [n]]) => n >= 8).map(([c, [n, w]]) => ({ c, name: D.tileNames?.[c] ?? c, matured: n, winRate: Math.round((w / n) * 100), quotes: n })).sort((p, q) => p.winRate - q.winRate).slice(0, 10);
  const sw = mergePair((m) => m.sw);
  const switches = Object.entries(sw).map(([k, [n, w]]) => { const [from, to] = k.split(" → "); return { from, to, n, won: w }; }).sort((p, q) => q.n - p.n).slice(0, 12);
  const keySet = new Set(keys);
  return {
    filtered: true, label, keys: keySet,
    stats: { quotes: sum((m) => m.q), files: sum((m) => m.files), won: st.won ?? 0, open: st.open ?? 0, quiet: st.quiet ?? 0, stale: st.stale ?? 0, lost: st.lost ?? 0, cancel: st.cancel ?? 0, altQuotes: sum((m) => m.alt), mature: mat.all[0], rate: { approved: r(mat.approved), selfApproval: r(mat.selfApproval), all: r(mat.all) } },
    lagWin: median(ms.flatMap((m) => m.lw)), lagNeed: median(ms.flatMap((m) => m.ln)),
    delivery: { onTime: sum((m) => m.dv[0]), late: sum((m) => m.dv[1]), medianLate: median(ms.flatMap((m) => m.late)) },
    lostWhy: merge((m) => m.why),
    link: {
      files: sum((m) => m.files), quotes: sum((m) => m.q), inRudy: sum((m) => m.lk.inRudy), withRd: sum((m) => m.lk.withRd), projects: sum((m) => m.rds), withOpp: sum((m) => m.lk.withOpp), viaRef: sum((m) => m.lk.viaRef),
      withDealer: sum((m) => m.lk.withDealer), withLead: sum((m) => m.lk.lead), exactDate: sum((m) => m.lk.exact), oppStages: merge((m) => m.stg), byRegion: merge((m) => m.reg),
      unlinked: D.link.unlinked.filter((u) => keySet.has(u.fm ?? "none")), sample: D.link.sample,
    },
    trends, trendLabel: sorted.length ? `ช่วงที่เลือก เทียบ ${prevKeys.length === 1 ? mLabelS(prevKeys[0]) : `${mLabelS(prevKeys[0])}–${mLabelS(prevKeys.at(-1)!)}`} (ยาวเท่ากัน)` : "", switches, lowWin,
  };
}

/** ใส่ข้อมูล snapshot ลงตัวแปรกลางของไฟล์ (นอก component เพื่อไม่ให้ lint ถือว่าแก้ global ระหว่าง render) */
function setData(d: Data) {
  if ((D as { source?: string }).source === d.source && D.today === d.today && D.products === d.products) return;
  Object.assign(D, d);
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] px-3 pb-24 pt-4 md:px-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Link href="/app/home" aria-label="กลับ" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm"><Icon name="arrow_back" /></Link>
        <h1 className="text-[19px] font-bold text-slate-900">วางแผนการผลิต</h1>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">ทดลอง · เฉพาะ Admin</span>
      </div>
      {children}
    </div>
  );
}

export function ProductionScreen() {
  const { session, ready } = useSession();
  const [res, setRes] = useState<{ data: Data; createdAt: string; id: number } | { error: string } | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/production", { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (stop) return; setRes(r.ok && j.ok ? { data: j.data as Data, createdAt: j.createdAt, id: j.id } : { error: r.status === 403 ? "หน้านี้เปิดเฉพาะ Admin" : r.status === 401 ? "ต้อง login ด้วยบัญชีจริง" : j.error ?? `โหลดไม่สำเร็จ (${r.status})` }); })
      .catch(() => { if (!stop) setRes({ error: "เชื่อมต่อไม่ได้" }); });
    return () => { stop = true; };
  }, []);
  if (ready && session && !session.isAdmin) return <Shell><p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">หน้านี้เปิดเฉพาะ Admin</p></Shell>;
  if (!res) return <Shell><p className="py-16 text-center text-[13px] text-slate-400">กำลังโหลด…</p></Shell>;
  if ("error" in res) return <Shell><p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{res.error}</p></Shell>;
  setData(res.data);
  const updated = new Date(res.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return <Body key={res.id} updated={updated} />;
}

function Body({ updated }: { updated: string }) {
  const [tab, setTab] = useState<"cal" | "alert" | "insight" | "link" | "rule">("cal");
  const [year, setYear] = useState<string>("all");
  const [months, setMonths] = useState<number[]>([]);
  const years = useMemo(() => [...new Set(Object.keys(D.monthly ?? {}).filter((k) => k !== "none" && k >= "2025").map((k) => k.slice(0, 4)))].sort(), []);
  const v = useMemo(() => {
    if (year === "all" || !D.monthly) return viewOf(null, "ทุกช่วง");
    const ks = (months.length ? months : Array.from({ length: 12 }, (_, i) => i + 1)).map((m) => `${year}-${String(m).padStart(2, "0")}`);
    const label = months.length ? (months.length === 1 ? mLabelS(ks[0]) : `${months.length} เดือน ปี ${+year + 543}`) : `ทั้งปี ${+year + 543}`;
    return viewOf(ks, label);
  }, [year, months]);
  const usesFilter = tab === "insight" || tab === "link";
  return (
    <Shell>
      <p className="mb-3 text-[11.5px] text-slate-500">ใบเสนอราคา Speedy (Roof Service) → โครงการ Rudy → Opp ใน CRM → ร้าน + วันส่งของจาก NEO · ข้อมูล ณ {thDate(D.today)} · คำนวณล่าสุด {updated} · ไฟล์ {D.source}</p>
      {D.monthly && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-2 shadow-sm">
          <span className="text-[11.5px] font-bold text-slate-600">เดือนที่ทำใบเสนอราคา:</span>
          <div className="flex rounded-lg bg-slate-100 p-0.5">
            {["all", ...years].map((y) => <button key={y} onClick={() => { setYear(y); setMonths([]); }} className={cn("rounded-md px-2.5 py-1 text-[11.5px] font-bold", year === y ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{y === "all" ? "ทุกช่วง" : `ปี ${+y + 543}`}</button>)}
          </div>
          {year !== "all" && (
            <div className="flex flex-wrap gap-1">
              <button onClick={() => setMonths([])} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold", !months.length ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 text-slate-500")}>ทั้งปี</button>
              {TH_M.map((t, i) => {
                const k = `${year}-${String(i + 1).padStart(2, "0")}`, has = !!D.monthly?.[k], on = months.includes(i + 1);
                return <button key={t} disabled={!has} onClick={() => setMonths(on ? months.filter((m) => m !== i + 1) : [...months, i + 1].sort((a, b) => a - b))} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold disabled:opacity-30", on ? "border-[#d32029] bg-[#d32029] text-white" : "border-slate-200 text-slate-600")}>{t}</button>;
              })}
            </div>
          )}
          <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[10.5px]", v.filtered ? "bg-amber-100 font-bold text-amber-800" : "bg-slate-100 text-slate-500")}>
            {v.filtered ? `${v.label} · ใช้กับการ์ดสรุป / ข้อมูลเชิงลึก / การเชื่อมข้อมูล` : "ใช้กับการ์ดสรุป / ข้อมูลเชิงลึก / การเชื่อมข้อมูล"}
          </span>
        </div>
      )}
      <Kpis v={v} />
      {v.filtered && tab === "cal" && <p className="mb-2 rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">ปฏิทินความต้องการไม่กรองตามเดือนที่ทำใบ (ความต้องการของแต่ละสัปดาห์มาจากใบหลายเดือน) · เลือกช่วงของปฏิทินได้ที่ &quot;ดูช่วง&quot;</p>}
      {v.filtered && usesFilter && <p className="mb-2 rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">กำลังดูเฉพาะใบที่ทำใน {v.label}</p>}
      <div className="mb-3 flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {([["cal", "ปฏิทินความต้องการ", "calendar_month"], ["alert", `ต้องดูก่อน (${D.alerts.filter((a) => !a.alt).length})`, "priority_high"], ["insight", "ข้อมูลเชิงลึก", "insights"], ["link", "การเชื่อมข้อมูล", "link"], ["rule", "กติกาและข้อมูลที่ยังขาด", "rule"]] as const).map(([k, t, i]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-bold transition", tab === k ? "bg-[#d32029] text-white" : "text-slate-600 hover:bg-slate-50")}>
            <Icon name={i} style={{ fontSize: 17 }} />{t}
          </button>
        ))}
      </div>
      {tab === "cal" && <Calendar />}
      {tab === "alert" && <Alerts />}
      {tab === "insight" && <Insights v={v} />}
      {tab === "link" && <Links v={v} />}
      {tab === "rule" && <Rules />}
    </Shell>
  );
}

function Kpis({ v }: { v: View }) {
  const s = v.stats, dv = v.delivery;
  const onTime = dv.onTime + dv.late ? Math.round((dv.onTime / (dv.onTime + dv.late)) * 100) : null;
  const items = [
    { t: "ใบเสนอราคา", v: s.quotes.toLocaleString(), s: `${s.files.toLocaleString()} ไฟล์ · เฉลี่ย ${s.quotes ? (s.files / s.quotes).toFixed(2) : "–"} เวอร์ชัน/ใบ` },
    { t: "Win แล้ว", v: s.won.toLocaleString(), s: `Rudy หรือ CRM = Won`, c: "text-[#d32029]" },
    { t: "กำลังเสนอ", v: s.open.toLocaleString(), s: `ขยับใน ${D.rules.OPEN_DAYS} วัน`, c: "text-amber-600" },
    { t: "เงียบ", v: s.quiet.toLocaleString(), s: `${D.rules.OPEN_DAYS}–${D.rules.QUIET_DAYS} วัน` },
    { t: "แพ้ / ยกเลิก / ไม่ขยับ", v: (s.lost + s.cancel + s.stale).toLocaleString(), s: `แพ้ ${s.lost} · ยกเลิก ${s.cancel} · เกิน 90 วัน ${s.stale}` },
    { t: "อัตรา Win", v: `${s.rate.approved}% / ${s.rate.selfApproval}%`, s: "ส่งขออนุมัติ / อนุมัติเอง" },
    { t: "Win → หน้างานต้องการของ", v: v.lagNeed == null ? "–" : `${v.lagNeed} วัน`, s: `เสนอ → Win ${v.lagWin ?? "–"} วัน (ค่ากลาง)` },
    { t: "ส่งของทันวันต้องการ", v: onTime == null ? "–" : `${onTime}%`, s: `ช้า ${dv.late} งาน · ค่ากลางช้า ${dv.medianLate ?? 0} วัน`, c: "text-emerald-600" },
  ];
  return (
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      {items.map((k) => (
        <div key={k.t} className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
          <p className="text-[10.5px] text-slate-500">{k.t}</p>
          <p className={cn("mt-0.5 text-[18px] font-bold text-slate-900", k.c)}>{k.v}</p>
          <p className="truncate text-[10px] text-slate-400">{k.s}</p>
        </div>
      ))}
    </div>
  );
}

/* ---------------- ปฏิทินความต้องการ ---------------- */
interface Row { mats: string[]; key: string; label: string; sub: string; unit: string; mto: boolean; total: number; cells: Map<string, Record<Layer, number>>; quotes: number; winRate: number | null; codes: number }
function Calendar() {
  const [grain, setGrain] = useState<"week" | "month">("week");
  const [level, setLevel] = useState<"sku" | "model">("model");
  const [cat, setCat] = useState<(typeof CATS)[number]["k"]>("tile");
  const [layers, setLayers] = useState<Record<Exclude<Layer, "o">, boolean>>({ d: false, w: true, f: true, p: true });
  const [weighted, setWeighted] = useState(true);
  const [onePerProject, setOnePerProject] = useState(true);
  const [mtoOnly, setMtoOnly] = useState(false);
  const [region, setRegion] = useState<number | null>(null);
  const [cell, setCell] = useState<{ row: Row; k: string; label: string; value: number } | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(40);
  const nowM = D.today.slice(0, 7);
  const [anchor, setAnchor] = useState(nowM); // เดือนที่หน้างานต้องการของ (ศูนย์กลางของปฏิทิน)
  const anchorOpts = useMemo(() => { const o: string[] = []; for (let k = "2025-01"; k <= shiftM(nowM, 4); k = shiftM(k, 1)) o.push(k); return o; }, [nowM]);

  const today = day(D.today);
  const base = anchor === nowM ? today : new Date(+anchor.slice(0, 4), +anchor.slice(5, 7) - 1, 1);
  const periods = useMemo(() => {
    const out: { k: string; label: string; sub?: string; now?: boolean }[] = [];
    if (grain === "week") {
      const start = monday(base); start.setDate(start.getDate() - 28);
      for (let i = 0; i < 17; i++) { const d = new Date(start); d.setDate(d.getDate() + i * 7); const e = new Date(d); e.setDate(e.getDate() + 6); out.push({ k: iso(d), label: `${d.getDate()} ${TH_M[d.getMonth()]}`, sub: `–${e.getDate()} ${TH_M[e.getMonth()]}`, now: today >= d && today <= e }); }
    } else {
      for (let i = -2; i <= 4; i++) { const d = new Date(base.getFullYear(), base.getMonth() + i, 1); out.push({ k: iso(d).slice(0, 7), label: `${TH_M[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`, now: iso(d).slice(0, 7) === nowM }); }
    }
    return out;
  }, [grain, anchor]); // eslint-disable-line react-hooks/exhaustive-deps
  const keyOf = (dateStr: string) => (grain === "week" ? iso(monday(day(dateStr))) : dateStr.slice(0, 7));

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const m = new Map<string, Row>();
    const pset = new Set(periods.map((p) => p.k));
    for (const p of D.products) {
      if (cat !== "all" && p.cat !== cat) continue;
      if (mtoOnly && !p.mto) continue;
      if (t && !(p.name.toLowerCase().includes(t) || p.c.toLowerCase().includes(t) || p.fam.toLowerCase().includes(t))) continue;
      const key = level === "sku" ? p.c : `${p.fam}|${p.color}|${p.cat}|${p.unit}`;
      const r = m.get(key) ?? {
        key, label: level === "sku" ? p.name : `${p.fam} · ${p.color}`, sub: level === "sku" ? `${p.c}${p.lp ? "" : " · ไม่อยู่ใน LP"}` : CATS.find((c) => c.k === p.cat)!.label,
        unit: p.unit, mto: false, total: 0, cells: new Map(), quotes: 0, winRate: null, codes: 0, mats: [] as string[],
      };
      r.mats.push(p.c);
      r.mto ||= p.mto; r.quotes += p.quotes; r.codes++;
      if (level === "sku") r.winRate = p.winRate;
      for (const [d, l, v, ri, alt] of p.ev) {
        if (region !== null && ri !== region) continue;
        if (onePerProject && alt) continue;
        const k = keyOf(d);
        if (!pset.has(k)) continue;
        const c = r.cells.get(k) ?? { d: 0, w: 0, f: 0, p: 0, o: 0 };
        c[l] += v;
        r.cells.set(k, c);
      }
      m.set(key, r);
    }
    const val = (c: Record<Layer, number>) => (layers.d ? c.d : 0) + (layers.w ? c.w : 0) + (weighted ? (layers.f ? c.f : 0) + (layers.p ? c.p : 0) : layers.f || layers.p ? c.o : 0);
    const list = [...m.values()].map((r) => ({ ...r, total: [...r.cells.values()].reduce((s, c) => s + val(c), 0) })).filter((r) => r.total > 0);
    return { list: list.sort((a, b) => b.total - a.total), val };
  }, [cat, level, mtoOnly, q, periods, layers, weighted, grain, region, onePerProject]); // eslint-disable-line react-hooks/exhaustive-deps

  // แถวรวม: บวกเฉพาะหน่วยที่พบมากที่สุด (ไม่บวกแผ่น + กล่อง + ม้วน ปนกัน)
  const unitCount = new Map<string, number>();
  rows.list.forEach((r) => unitCount.set(r.unit, (unitCount.get(r.unit) ?? 0) + r.total));
  const mainUnit = [...unitCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "PC";
  const totalRows = rows.list.filter((r) => r.unit === mainUnit);
  const colTotal = periods.map((p) => totalRows.reduce((s, r) => s + (r.cells.get(p.k) ? rows.val(r.cells.get(p.k)!) : 0), 0));
  const phase = (p: { k: string; now?: boolean }) => (p.now ? "now" : p.k < (grain === "week" ? iso(monday(today)) : D.today.slice(0, 7)) ? "past" : "next");
  const maxCell = Math.max(1, ...rows.list.slice(0, limit).flatMap((r) => periods.map((p) => (r.cells.get(p.k) ? rows.val(r.cells.get(p.k)!) : 0))));

  const exportCsv = () => {
    const head = ["รายการ", "รายละเอียด", "หน่วย", "สินค้าสั่งผลิต", ...periods.map((p) => p.label + (p.sub ?? "")), "รวม"];
    const lines = rows.list.map((r) => [r.label, r.sub, r.unit, r.mto ? "ใช่" : "", ...periods.map((p) => (r.cells.get(p.k) ? Math.round(rows.val(r.cells.get(p.k)!)) : 0)), Math.round(r.total)]);
    const csv = "\uFEFF" + [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `production-demand-${grain}-${level}-${D.today}.csv`;
    a.click();
  };

  const Seg = <T extends string>({ v, set, opts }: { v: T; set: (x: T) => void; opts: readonly { k: T; label: string }[] }) => (
    <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm">
      {opts.map((o) => <button key={o.k} onClick={() => set(o.k)} className={cn("rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold", v === o.k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50")}>{o.label}</button>)}
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {Seg({ v: grain, set: setGrain, opts: [{ k: "week", label: "รายสัปดาห์" }, { k: "month", label: "รายเดือน" }] as const })}
        {Seg({ v: level, set: (x) => { setLevel(x); setOpen(null); }, opts: [{ k: "model", label: "รุ่น + สี" }, { k: "sku", label: "รหัสสินค้า" }] as const })}
        {Seg({ v: cat, set: setCat, opts: CATS })}
        <button onClick={() => setMtoOnly((v) => !v)} className={cn("rounded-xl border px-3 py-1.5 text-[11.5px] font-bold shadow-sm", mtoOnly ? "border-violet-400 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-600")}>เฉพาะสินค้าสั่งผลิต</button>
        <select value={region ?? ""} onChange={(e) => setRegion(e.target.value === "" ? null : +e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-slate-700 shadow-sm">
          <option value="">ทุกภาค</option>
          {D.regions.map((r, i) => <option key={r} value={i}>{r}</option>)}
        </select>
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-0.5 shadow-sm">
          <span className="pl-1 text-[11px] font-bold text-slate-500">ดูช่วง</span>
          <button aria-label="ก่อนหน้า" disabled={anchor <= anchorOpts[0]} onClick={() => { const k = shiftM(anchor, -1); setAnchor(k); if (k < nowM) setLayers((s) => ({ ...s, d: true })); }} className="grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="chevron_left" style={{ fontSize: 16 }} /></button>
          <select aria-label="เดือนของปฏิทิน" value={anchor} onChange={(e) => { setAnchor(e.target.value); if (e.target.value < nowM) setLayers((s) => ({ ...s, d: true })); }} className="bg-transparent py-1 text-[11.5px] font-bold text-slate-700 outline-none">
            {anchorOpts.map((k) => <option key={k} value={k}>{mLabelS(k)}{k === nowM ? " (เดือนนี้)" : ""}</option>)}
          </select>
          <button aria-label="ถัดไป" disabled={anchor >= anchorOpts.at(-1)!} onClick={() => setAnchor(shiftM(anchor, 1))} className="grid h-6 w-6 place-items-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="chevron_right" style={{ fontSize: 16 }} /></button>
          {anchor !== nowM && <button onClick={() => setAnchor(nowM)} className="rounded-md px-1.5 text-[10.5px] font-bold text-[#d32029]">วันนี้</button>}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ / รหัส / รุ่น" className="w-44 rounded-xl border border-slate-200 px-3 py-1.5 text-[12px] outline-none focus:border-red-300" />
        <button onClick={exportCsv} className="ml-auto flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11.5px] font-bold text-white shadow-sm active:scale-95"><Icon name="download" style={{ fontSize: 16 }} />Excel (CSV)</button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <span className="font-bold text-slate-500">นับ:</span>
        {LAYERS.map((l) => (
          <label key={l.k} className="flex cursor-pointer items-center gap-1 text-slate-700">
            <input type="checkbox" checked={layers[l.k]} onChange={(e) => setLayers((s) => ({ ...s, [l.k]: e.target.checked }))} className="accent-[#d32029]" />
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: l.dot }} />{l.label}
          </label>
        ))}
        <label className="ml-2 flex cursor-pointer items-center gap-1 text-slate-700">
          <input type="checkbox" checked={weighted} onChange={(e) => setWeighted(e.target.checked)} className="accent-[#d32029]" />
          คูณโอกาสปิด (ปิด = นับเต็มทุกใบที่ยังเปิด)
        </label>
        <button onClick={() => setOnePerProject((v) => !v)} title={`ลูกค้า (ร้าน + ชื่อลูกค้า) ที่ทำใบเปรียบเทียบหลายแพ็กเกจ ${D.stats.altProjects} ราย · ใบทางเลือก ${D.stats.altQuotes} ใบ · รอบบน / รอบล่าง / Truss เป็นงานคู่ นับทุกส่วน · ลูกค้าที่ Win ส่วนหนึ่งแล้ว ส่วนที่เหลือใช้โอกาสปิด ${D.stats.partBoost ?? "–"}%`}
          className={cn("ml-2 flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-bold transition", onePerProject ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600")}>
          <span className={cn("relative inline-block h-4 w-7 rounded-full transition", onePerProject ? "bg-emerald-500" : "bg-slate-300")}>
            <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all", onePerProject ? "left-3.5" : "left-0.5")} />
          </span>
          1 ลูกค้า = 1 งานต่อส่วน (รอบบน / รอบล่าง / Truss) {onePerProject ? `(ไม่นับใบทางเลือก ${D.stats.altQuotes} ใบ)` : "(นับทุกใบ อาจซ้ำ)"}
        </button>
      </div>

      <HowToRead grain={grain} />

      <div className="overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full min-w-[980px] border-collapse text-[11.5px]">
          <thead>
            <tr className="bg-slate-50 text-slate-500">
              <th rowSpan={2} className="sticky left-0 z-10 w-[260px] bg-slate-50 px-2 py-2 text-left align-bottom font-bold">สินค้า ({level === "sku" ? "รหัสสินค้า" : "รุ่น + สี"}) · {rows.list.length} รายการ</th>
              <th rowSpan={2} className="px-1 py-2 text-right align-bottom font-bold" title="รวมทุกช่วงเวลาในตาราง">รวมทุกช่วง<div className="text-[9.5px] font-normal">(หน่วยตามแถว)</div></th>
              <th colSpan={periods.length} className="border-b border-slate-200 px-2 py-1 text-center text-[11px] font-bold text-slate-600">
                จำนวนสินค้าที่หน้างานต้องการ · แยกตาม{grain === "week" ? "สัปดาห์" : "เดือน"}ที่ต้องส่งถึงหน้างาน
                <span className="ml-2 font-normal text-slate-400">◀ ที่ผ่านมา (Win/ส่งแล้ว) · ช่วงนี้ · ข้างหน้า (ยืนยัน + คาดการณ์) ▶</span>
              </th>
            </tr>
            <tr className="bg-slate-50 text-slate-500">
              {periods.map((p) => {
                const ph = phase(p);
                return (
                  <th key={p.k} title={ph === "past" ? "ช่วงที่ผ่านมา: งานที่ Win แล้วและต้องส่งในช่วงนี้" : ph === "now" ? "ช่วงปัจจุบัน" : "ช่วงข้างหน้า: Win ที่รอส่ง + ใบที่ยังเปิด (คาดการณ์)"}
                    className={cn("px-1 py-1.5 text-center font-bold", p.now && "bg-red-50 text-[#d32029]", ph === "past" && "text-slate-400")}>
                    <div>{p.label}</div>{p.sub && <div className="text-[9.5px] font-normal">{p.sub}</div>}
                    <div className={cn("text-[9px] font-normal", p.now ? "text-[#d32029]" : "text-slate-400")}>{ph === "past" ? "ผ่านมา" : ph === "now" ? "ช่วงนี้" : "ข้างหน้า"}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-slate-100 bg-slate-50/50 font-bold text-slate-700">
              <td className="sticky left-0 z-10 bg-slate-50 px-2 py-1.5">รวมรายการหน่วย {unitTh(mainUnit)} ({totalRows.length} รายการ)<div className="text-[9.5px] font-normal text-slate-400">ไม่รวมหน่วยอื่น เพื่อไม่บวกแผ่นกับกล่องปนกัน</div></td>
              <td className="px-1 text-right">{fmt(colTotal.reduce((a, b) => a + b, 0))}</td>
              {colTotal.map((v, i) => <td key={i} className="px-1 text-center">{fmt(v)}</td>)}
            </tr>
            {rows.list.slice(0, limit).map((r) => (
              <Fragment key={r.key}>
                <tr onClick={() => setOpen(open === r.key ? null : r.key)} className={cn("cursor-pointer border-b border-slate-50 hover:bg-slate-50", open === r.key && "bg-red-50/40")}>
                  <td className="sticky left-0 z-10 bg-white px-2 py-1.5">
                    <div className="flex items-center gap-1">
                      <span className="truncate font-semibold text-slate-800" title={r.label}>{r.label}</span>
                      {r.mto && <span className="shrink-0 rounded bg-violet-100 px-1 text-[9.5px] font-bold text-violet-700">สั่งผลิต</span>}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{r.sub} · หน่วย {unitTh(r.unit)} · อยู่ใน {r.quotes} ใบเสนอราคา{level === "model" && r.codes > 1 ? ` · ${r.codes} รหัส` : ""}</div>
                  </td>
                  <td className="px-1 text-right font-bold text-slate-800">{fmt(r.total)}</td>
                  {periods.map((p) => {
                    const c = r.cells.get(p.k);
                    const v = c ? rows.val(c) : 0;
                    if (!v) return <td key={p.k} className={cn("px-1", p.now && "bg-red-50/30")} />;
                    const parts = LAYERS.filter((l) => layers[l.k]).map((l) => ({ l, v: l.k === "f" || l.k === "p" ? (weighted ? c![l.k] : l.k === "f" ? c!.o : 0) : c![l.k] })).filter((x) => x.v > 0);
                    return (
                      <td key={p.k} onClick={(e) => { e.stopPropagation(); setCell({ row: r, k: p.k, label: p.label + (p.sub ?? ""), value: v }); }}
                        className={cn("cursor-zoom-in px-1 py-1 text-center hover:bg-sky-50", p.now && "bg-red-50/30")} title={parts.map((x) => `${x.l.label}: ${fmt(x.v)}`).join("\n") + "\nกดเพื่อดูรายใบ"}>
                        <div className="font-semibold text-slate-800">{fmt(v)}</div>
                        <div className="mx-auto mt-0.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100" style={{ width: `${Math.max(14, (v / maxCell) * 100)}%` }}>
                          {parts.map((x) => <span key={x.l.k} className={x.l.cls} style={{ width: `${(x.v / v) * 100}%` }} />)}
                        </div>
                      </td>
                    );
                  })}
                </tr>
                {open === r.key && (
                  <tr className="bg-red-50/30">
                    <td colSpan={periods.length + 2} className="px-3 py-2 text-[11px] text-slate-600">
                      <div className="flex flex-wrap gap-x-5 gap-y-1">
                        {LAYERS.map((l) => {
                          const v = [...r.cells.values()].reduce((s, c) => s + c[l.k], 0);
                          return <span key={l.k}><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: l.dot }} />{l.label}: <b>{fmt(v) || 0}</b> {r.unit}</span>;
                        })}
                        <span>ถ้าทุกใบที่ยังเปิดปิดได้: <b>{fmt([...r.cells.values()].reduce((s, c) => s + c.o, 0)) || 0}</b></span>
                        {r.winRate != null && <span>อัตรา Win ของรหัสนี้: <b>{r.winRate}%</b></span>}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {cell && <CellDetail cell={cell} keyOf={keyOf} layers={layers} weighted={weighted} onePerProject={onePerProject} region={region === null ? null : D.regions[region]} onClose={() => setCell(null)} />}
      {rows.list.length > limit && <button onClick={() => setLimit((n) => n + 40)} className="mt-2 w-full rounded-xl border border-slate-200 py-2 text-[12px] font-bold text-slate-600">แสดงเพิ่ม ({rows.list.length - limit} รายการ)</button>}
      <p className="mt-2 text-[10.5px] text-slate-400">
        วันที่ของแต่ละใบ: Win = วันที่หน้างานต้องการของใน NEO (ไม่มี = วันปิดขาย + {D.rules.lagNeed} วัน), ส่งแล้ว = วันที่สินค้าถึงหน้างาน ; ใบที่ยังเปิด = กระจายยอดเป็น 6 จุด ช่วงวันที่สร้างเวอร์ชันล่าสุด (จาก Rudy) + {D.rules.lagLo}–{D.rules.lagHi} วัน (ช่วงที่ใบเคย Win จริง) + {D.rules.lagNeed} วัน · ใบแพ้/ยกเลิกใน CRM หรือ Rudy ไม่นับ
      </p>
    </section>
  );
}

/* ---------- รายใบที่มาของตัวเลข (ไฟล์ในเครื่อง มีชื่อลูกค้า ; dev เท่านั้น) ---------- */
interface DetailQ {
  q: string; ver: string; nVer: number; created: string | null; exact: boolean; state: string; status: string; layer: Exclude<Layer, "o">; prob: number;
  dates: string[]; opp: string | null; oppStage: string | null; rd: string | null; neo: string[]; neoPhase: string[]; cust: string | null; store: string | null; region: string; items: Record<string, number>;
  neoJobs?: NeoJob[]; alt?: boolean; altOf?: string | null; projQuotes?: number; part?: string; custWon?: boolean;
}
interface NeoJob { job: string | null; type: string | null; status: string | null; ship: string | null; hoStatus: string | null; team: string | null; need: string | null; deliv: string | null; plan: string | null; planEnd: string | null; cPlan: string | null; start: string | null; end: string | null; due: string | null; handover: string | null }
const firstOf = (js: NeoJob[], k: keyof NeoJob) => js.map((j) => j[k]).filter(Boolean).sort()[0] ?? null;
const lastOf = (js: NeoJob[], k: keyof NeoJob) => js.map((j) => j[k]).filter(Boolean).sort().at(-1) ?? null;
const live = (q: DetailQ) => (q.neoJobs ?? []).filter((j) => j.status !== "ยกเลิก");
const sd = (s: string | null) => (s ? thDate(s) : "–");
let detailCache: { key: string; p: Promise<DetailQ[] | null> } | null = null;
const loadDetail = () => {
  const key = D.today + D.source;
  if (!detailCache || detailCache.key !== key) detailCache = { key, p: fetch("/api/production?part=detail", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j?.detail?.quotes as DetailQ[]) ?? null).catch(() => null) };
  return detailCache.p;
};
const LAYER_LABEL: Record<string, string> = { d: "ส่งแล้ว", w: "Win รอส่ง", f: "กำลังเสนอ", p: "เงียบ" };

function CellDetail({ cell, keyOf, layers, weighted, onePerProject, region, onClose }: {
  cell: { row: Row; k: string; label: string; value: number }; keyOf: (d: string) => string; layers: Record<Exclude<Layer, "o">, boolean>; weighted: boolean; onePerProject: boolean; region: string | null; onClose: () => void;
}) {
  const [all, setAll] = useState<DetailQ[] | null | undefined>(undefined);
  const [openRow, setOpenRow] = useState<string | null>(null);
  useEffect(() => { let stop = false; loadDetail().then((d) => { if (!stop) setAll(d); }); return () => { stop = true; }; }, []);
  const rows = useMemo(() => {
    if (!all) return [];
    const mats = new Set(cell.row.mats);
    return all.flatMap((q) => {
      if (region && q.region !== region) return [];
      const on = q.layer === "f" || q.layer === "p" ? (weighted ? layers[q.layer] : layers.f || layers.p) : layers[q.layer];
      if (!on) return [];
      const hit = q.dates.filter((d) => keyOf(d) === cell.k).length;
      if (!hit) return [];
      let qty = 0;
      for (const [m, v] of Object.entries(q.items)) if (mats.has(m)) qty += v;
      if (!qty) return [];
      const share = hit / q.dates.length;
      const raw = qty * share;
      const skip = onePerProject && q.alt;
      const counted = skip ? 0 : (q.layer === "f" || q.layer === "p") && weighted ? raw * q.prob : raw;
      return [{ ...q, qtyAll: qty, raw, counted, share, skip }];
    }).sort((a, b) => Number(a.skip) - Number(b.skip) || b.counted - a.counted);
  }, [all, cell, keyOf, layers, weighted, region, onePerProject]);
  const sum = rows.reduce((s, r) => s + r.counted, 0);
  const exportCsv = () => {
    const head = ["ใบเสนอราคา", "เวอร์ชันที่ใช้", "วันที่สร้างใบ", "ลูกค้า", "ร้าน", "ภาค", "Opp", "สถานะ Opp", "Rudy", "NEO งานติดตั้ง", "NEO ประเภทงาน", "NEO สถานะงาน", "หน้างานต้องการของ", "สินค้าถึงหน้างาน", "แผนเริ่มติดตั้ง", "ติดตั้งจริง", "ติดตั้งเสร็จ", "ส่งมอบลูกค้า", "สถานะ", "ชั้น", "โอกาสปิด", "จำนวนทั้งใบ", "ส่วนที่ตกช่วงนี้", "นับในช่องนี้"];
    const lines = rows.map((r) => { const js = live(r); return [r.q, r.ver, r.created ?? "", r.cust ?? "", r.store ?? "", r.region, r.opp ?? "", r.oppStage ?? "", r.rd ?? "", r.neo.join(" "),
      [...new Set(js.map((j) => j.type).filter(Boolean))].join(", "), [...new Set(js.map((j) => j.status).filter(Boolean))].join(", "),
      firstOf(js, "need") ?? "", firstOf(js, "deliv") ?? "", firstOf(js, "plan") ?? "", firstOf(js, "start") ?? "", lastOf(js, "end") ?? "", lastOf(js, "handover") ?? "",
      STATE[r.state]?.t ?? r.state, LAYER_LABEL[r.layer], Math.round(r.prob * 100) + "%", Math.round(r.qtyAll), Math.round(r.raw), Math.round(r.counted)]; });
    const csv = "\uFEFF" + [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `production-detail-${cell.row.label.replace(/[^\wก-๙]+/g, "_")}-${cell.k}.csv`;
    a.click();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-[1400px] flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-slate-900">{cell.row.label}</p>
            <p className="text-[11.5px] text-slate-500">
              ช่วงที่ต้องส่ง {cell.label} · ตัวเลขในช่อง <b>{fmt(cell.value)}</b> {unitTh(cell.row.unit)} · รวมจากรายใบ <b>{fmt(sum)}</b> · {rows.length} ใบ{region ? ` · ภาค ${region}` : ""}
            </p>
          </div>
          <button onClick={exportCsv} disabled={!rows.length} className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11.5px] font-bold text-white disabled:opacity-40"><Icon name="download" style={{ fontSize: 16 }} />CSV</button>
          <button onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
        </div>
        <div className="overflow-auto px-4 pb-4">
          {all === undefined && <p className="py-10 text-center text-[12px] text-slate-400">กำลังโหลด…</p>}
          {all === null && <p className="py-10 text-center text-[12px] text-rose-600">โหลดรายละเอียดรายใบไม่สำเร็จ</p>}
          {all && (
            <table className="mt-2 w-full min-w-[1320px] text-[11.5px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-slate-500">
                  <th className="py-1.5">ใบเสนอราคา</th><th>สร้างใบ</th><th>ลูกค้า</th><th>ร้าน / ภาค</th><th>Opp CRM</th><th>Rudy</th><th>NEO (กดดูรายงาน)</th><th>แผนติดตั้ง</th><th>ติดตั้ง</th><th>ส่งมอบ</th><th>สถานะ</th>
                  <th className="text-right">โอกาส</th><th className="text-right">ทั้งใบ</th><th className="text-right">ตกช่วงนี้</th><th className="text-right">นับในช่อง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rows.map((r) => { const js = live(r); const jsAll = r.neoJobs ?? []; return (
                  <Fragment key={r.ver}>
                  <tr className={cn("align-top", openRow === r.ver && "bg-sky-50/50", r.skip && "bg-slate-50 text-slate-400")}>
                    <td className="py-1.5"><div className={cn("font-semibold", r.skip ? "text-slate-400" : "text-slate-800")}>{r.q}</div>{r.part && r.part !== "roof" && <div className="mt-0.5 mr-1 inline-block rounded bg-sky-100 px-1 text-[9.5px] font-bold text-sky-800">{({ upper: "รอบบน", lower: "รอบล่าง", truss: "Truss" } as Record<string, string>)[r.part]}</div>}{r.custWon && r.state !== "won" && <div className="mt-0.5 mr-1 inline-block rounded bg-emerald-100 px-1 text-[9.5px] font-bold text-emerald-800">ลูกค้า Win ส่วนอื่นแล้ว</div>}{r.alt && <div className={cn("mt-0.5 inline-block rounded px-1 text-[9.5px] font-bold", r.skip ? "bg-slate-200 text-slate-600" : "bg-amber-100 text-amber-800")}>ใบทางเลือก{r.altOf ? ` ของ ${r.altOf}` : ""}{r.skip ? " · ไม่นับ" : ""}</div>}<div className="text-[10px] text-slate-400">{r.ver}{r.nVer > 1 ? ` · ${r.nVer} เวอร์ชัน` : ""}</div></td>
                    <td>{r.created ? thDate(r.created) : "–"}{r.created && !r.exact && <div className="text-[9.5px] text-slate-400">ประมาณจากเลขใบ</div>}</td>
                    <td className="max-w-[220px] break-words text-slate-700">{r.cust ?? "–"}</td>
                    <td><div className="max-w-[180px] truncate">{r.store ?? "ไม่ทราบร้าน"}</div><div className="text-[10px] text-slate-400">{r.region}</div></td>
                    <td>{r.opp ? <a href={CRM_URL(r.opp)} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">{r.opp}</a> : "–"}<div className="text-[10px] text-slate-400">{r.oppStage ?? ""}</div></td>
                    <td>{r.rd ?? "–"}</td>
                    <td className="text-[10.5px]">
                      {jsAll.length ? (
                        <button onClick={() => setOpenRow(openRow === r.ver ? null : r.ver)} className="text-left font-bold text-sky-700 underline">
                          {jsAll.length} งาน{jsAll.length - js.length ? ` (ยกเลิก ${jsAll.length - js.length})` : ""}
                          <div className="font-normal text-slate-500 no-underline">{[...new Set(js.map((j) => j.type).filter(Boolean))].join(", ")}</div>
                        </button>
                      ) : "–"}
                    </td>
                    <td className="text-[10.5px]">{js.length ? <>{sd(firstOf(js, "plan"))}<div className="text-slate-400">ของถึง {sd(firstOf(js, "deliv"))}</div></> : "–"}</td>
                    <td className="text-[10.5px]">{js.length ? <>{sd(firstOf(js, "start"))}<div className="text-slate-400">เสร็จ {sd(lastOf(js, "end"))}</div></> : "–"}</td>
                    <td className="text-[10.5px]">{js.length ? <>{sd(lastOf(js, "handover"))}<div className="text-slate-400">{js.every((j) => j.handover) ? "ครบทุกงาน" : `${js.filter((j) => j.handover).length}/${js.length} งาน`}</div></> : "–"}</td>
                    <td><span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", STATE[r.state]?.c)}>{STATE[r.state]?.t ?? r.state}</span><div className="text-[10px] text-slate-400">{LAYER_LABEL[r.layer]}</div></td>
                    <td className="text-right">{r.layer === "f" || r.layer === "p" ? `${Math.round(r.prob * 100)}%` : "100%"}</td>
                    <td className="text-right">{fmt(r.qtyAll)}</td>
                    <td className="text-right">{fmt(r.raw)}{r.share < 1 && <div className="text-[9.5px] text-slate-400">{Math.round(r.share * 100)}% ของใบ</div>}</td>
                    <td className="text-right font-bold text-slate-900">{fmt(r.counted)}</td>
                  </tr>
                  {openRow === r.ver && (
                    <tr className="bg-sky-50/50">
                      <td colSpan={15} className="px-2 pb-3">
                        <table className="w-full text-[10.5px]">
                          <thead><tr className="text-left text-slate-500"><th className="py-1">งาน NEO</th><th>ประเภท</th><th>ทีม</th><th>สถานะงาน</th><th>จัดส่ง</th><th>หน้างานต้องการของ</th><th>ของถึง</th><th>แผนเริ่ม–จบ</th><th>ยืนยันแผน</th><th>ติดตั้งจริง</th><th>ติดตั้งเสร็จ</th><th>กำหนดส่งงาน</th><th>ส่งมอบ</th><th>สถานะส่งมอบ</th></tr></thead>
                          <tbody className="divide-y divide-sky-100">
                            {jsAll.map((j, i) => (
                              <tr key={(j.job ?? "") + i} className={cn(j.status === "ยกเลิก" && "text-slate-400 line-through")}>
                                <td className="py-1 font-semibold">{j.job ?? "–"}</td><td>{j.type ?? "–"}</td><td>{j.team ?? "–"}</td><td>{j.status ?? "–"}</td><td>{j.ship ?? "–"}</td>
                                <td>{sd(j.need)}</td>
                                <td className={cn(j.deliv && j.need && j.deliv > j.need && "font-bold text-rose-600")}>{sd(j.deliv)}</td>
                                <td>{sd(j.plan)} – {sd(j.planEnd)}</td><td>{sd(j.cPlan)}</td>
                                <td className={cn(j.start && j.plan && j.start > j.plan && "text-amber-700")}>{sd(j.start)}</td><td>{sd(j.end)}</td><td>{sd(j.due)}</td>
                                <td className={cn(j.handover && j.due && j.handover > j.due && "text-amber-700")}>{sd(j.handover)}</td><td>{j.hoStatus ?? "–"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="mt-1 text-[10px] text-slate-400">แดง = ของถึงหลังวันที่หน้างานต้องการ · ส้ม = ติดตั้งช้ากว่าแผน / ส่งมอบช้ากว่ากำหนด · ขีดฆ่า = งานที่ยกเลิก</p>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ); })}
                {!rows.length && <tr><td colSpan={15} className="py-8 text-center text-slate-400">ไม่พบใบที่ตรงเงื่อนไข</td></tr>}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[10.5px] text-slate-400">
            &quot;ตกช่วงนี้&quot; = ใบที่ยังเปิดถูกกระจายเป็น 6 ส่วนตามช่วงที่น่าจะปิด จึงตกในช่วงนี้แค่บางส่วน · &quot;นับในช่อง&quot; = ตกช่วงนี้ × โอกาสปิด (ถ้าเปิดคูณโอกาสปิด) · ชื่อลูกค้ามาจากช่อง customer ของ Speedy — เปิดให้เฉพาะ Admin
          </p>
        </div>
      </div>
    </div>
  );
}

function HowToRead({ grain }: { grain: "week" | "month" }) {
  const [open, setOpen] = useState(true);
  const unit = grain === "week" ? "สัปดาห์" : "เดือน";
  return (
    <div className="mb-2 rounded-xl border border-sky-100 bg-sky-50/60 px-3 py-2 text-[11.5px] text-slate-700">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-1.5 text-left font-bold text-sky-800">
        <Icon name="help" style={{ fontSize: 17 }} />วิธีอ่านตาราง<Icon name={open ? "expand_less" : "expand_more"} className="ml-auto" style={{ fontSize: 18 }} />
      </button>
      {open && (
        <ul className="mt-1.5 grid gap-1 pl-1 md:grid-cols-2">
          <li>• <b>แถว</b> = สินค้า 1 รายการ · <b>คอลัมน์</b> = {unit}ที่หน้างานต้องการให้ของไปถึง (ไม่ใช่วันที่ทำใบเสนอราคา)</li>
          <li>• <b>ตัวเลขในช่อง</b> = จำนวนสินค้าที่ต้องส่งใน{unit}นั้น ตามหน่วยของแถว (แผ่น / กล่อง / ม้วน)</li>
          <li>• <b>แถบสีใต้ตัวเลข</b>: <span className="font-bold text-[#d32029]">แดง</span> = Win แล้ว (แน่นอน) · <span className="font-bold text-amber-600">เหลือง</span> = ใบที่กำลังเสนอ · <span className="font-bold text-amber-400">เหลืองอ่อน</span> = ใบที่เงียบ · เทา = ส่งแล้ว</li>
          <li>• <b>คูณโอกาสปิด</b>: ใบที่ยังเปิด 1,000 แผ่น ถ้าปกติปิดได้ 4 ใน 10 ใบ ตารางนับ 400 แผ่น (จำนวนที่น่าจะเกิดจริง)</li>
          <li>• <b>ที่ผ่านมา</b> = งานที่ Win และต้องส่งไปแล้ว · <b>ข้างหน้า</b> = Win ที่รอส่ง + คาดการณ์จากใบที่ยังเปิด</li>
          <li>• ช่วงไกล ๆ ตัวเลขลดลงเพราะยังไม่มีใบเสนอราคาของเดือนถัดไป ไม่ได้แปลว่าความต้องการลดลง · ชี้เมาส์ที่ช่องเพื่อดูแยกสี · <b>กดที่ตัวเลข</b> เพื่อดูว่ามาจากใบเสนอราคา / Opp / Rudy / NEO / ลูกค้ารายไหน</li>
        </ul>
      )}
    </div>
  );
}

/* ---------------- ต้องดูก่อน ---------------- */
function Alerts() {
  const [f, setF] = useState<"all" | "mto" | "big">("all");
  const list = D.alerts.filter((a) => !a.alt).filter((a) => f === "all" || (f === "mto" ? a.mto > 0 : a.tile >= D.rules.BIG_QTY));
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {([["all", "ทั้งหมด"], ["mto", "มีสินค้าสั่งผลิต"], ["big", `งานใหญ่ ≥ ${D.rules.BIG_QTY.toLocaleString()} แผ่น`]] as const).map(([k, t]) => (
          <button key={k} onClick={() => setF(k)} className={cn("rounded-full border px-3 py-1 text-[11.5px] font-bold", f === k ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{t}</button>
        ))}
        <span className="text-[11px] text-slate-400">เรียงตามวันที่น่าจะต้องส่ง · {list.length} ใบ</span>
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => {
          const st = STATE[a.state] ?? { t: a.state, c: "bg-slate-100 text-slate-600" };
          const late = a.need && a.need < D.today && a.state !== "won";
          return (
            <div key={a.q} className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-slate-900">{a.main}</p>
                  <p className="truncate text-[11px] text-slate-600">{a.store ?? "ไม่ทราบร้าน"} · {a.region}{a.prov ? ` · ส่ง ${a.prov}` : ""}</p>
                  <p className="text-[10.5px] text-slate-400">
                    ใบ {a.q}{a.created ? ` · สร้าง ${thDate(a.created)}` : ""} · {a.status === "approved" ? "ส่งขออนุมัติแล้ว" : a.status === "selfApproval" ? "อนุมัติเอง" : a.status}
                    {a.rd ? ` · ${a.rd}` : ""}
                    {a.opp && <> · <a href={CRM_URL(a.opp)} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">{a.opp}</a>{a.oppStage ? ` (${a.oppStage})` : ""}</>}
                  </p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold", st.c)}>{st.t}</span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl bg-slate-50 py-1.5"><p className="text-[9.5px] text-slate-500">ต้องส่งราว</p><p className={cn("text-[12.5px] font-bold", late ? "text-rose-600" : "text-slate-800")}>{a.need ? thDate(a.need) : "–"}</p></div>
                <div className="rounded-xl bg-slate-50 py-1.5"><p className="text-[9.5px] text-slate-500">กระเบื้อง</p><p className="text-[12.5px] font-bold text-slate-800">{a.tile.toLocaleString()}</p></div>
                <div className="rounded-xl bg-slate-50 py-1.5"><p className="text-[9.5px] text-slate-500">โอกาสปิด</p><p className="text-[12.5px] font-bold text-slate-800">{a.prob}%</p></div>
              </div>
              {a.mto > 0 && (
                <p className="mt-2 rounded-lg bg-violet-50 px-2 py-1 text-[11px] text-violet-800">
                  <b>สินค้าสั่งผลิต {a.mto.toLocaleString()}</b> · {a.mtoItems.join(", ")}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- ข้อมูลเชิงลึก ---------------- */
function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-3.5 shadow-sm">
      <h3 className="text-[13.5px] font-bold text-slate-900">{title}</h3>
      {sub && <p className="mb-2 text-[10.5px] text-slate-400">{sub}</p>}
      {children}
    </section>
  );
}
const mLabel = (m: string) => `${TH_M[+m.slice(5, 7) - 1]} ${String(+m.slice(0, 4) + 543).slice(2)}`;
function Insights({ v }: { v: View }) {
  const maxShare = Math.max(1, ...v.trends.map((t) => Math.max(t.now, t.prev)));
  const dv = v.delivery;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card title="สี/รุ่นที่กำลังขึ้น-ลง" sub={`สัดส่วนกระเบื้องที่ถูกเสนอ ${v.trendLabel}`}>
        <div className="space-y-1.5">
          {[...v.trends.slice(0, 6), ...v.trends.slice(-4).reverse()].map((t, i) => (
            <div key={t.k + i} className="grid grid-cols-[1fr_120px_52px] items-center gap-2 text-[11.5px]">
              <span className="truncate text-slate-700">{t.k}</span>
              <div className="relative h-3 rounded-full bg-slate-100">
                <span className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${(t.prev / maxShare) * 100}%` }} />
                <span className="absolute inset-y-0.5 left-0 rounded-full bg-[#d32029]" style={{ width: `${(t.now / maxShare) * 100}%` }} />
              </div>
              <span className={cn("text-right font-bold", t.d >= 0 ? "text-emerald-600" : "text-rose-600")}>{t.d >= 0 ? "▲" : "▼"} {Math.abs(t.d)}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[10px] text-slate-400">แท่งแดง = {v.filtered ? "ช่วงที่เลือก" : "เดือนล่าสุด"} · แท่งเทา = {v.filtered ? "ช่วงก่อนหน้า" : "2 เดือนก่อน"} · ตัวเลข = เปลี่ยนกี่จุด %</p>
      </Card>

      <Card title="ลูกค้าเปลี่ยนใจจากอะไรเป็นอะไร" sub="กระเบื้องหลักของเวอร์ชันแรก → เวอร์ชันสุดท้าย ในใบเดียวกัน">
        {v.switches.length === 0 ? <p className="text-[12px] text-slate-400">ยังไม่มี</p> : (
          <ul className="divide-y divide-slate-50 text-[11.5px]">
            {v.switches.map((s) => (
              <li key={s.from + s.to} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-slate-500">{s.from}</span>
                <Icon name="arrow_forward" className="shrink-0 text-slate-300" style={{ fontSize: 16 }} />
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{s.to}</span>
                <span className="shrink-0 font-bold text-slate-700">{s.n} ใบ</span>
                {s.won > 0 && <span className="shrink-0 rounded bg-red-50 px-1 text-[10px] font-bold text-[#d32029]">Win {s.won}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="เสนอบ่อยแต่ปิดได้น้อย" sub="กระเบื้องที่อยู่ในใบที่เสนอนานกว่า 60 วัน ≥ 8 ใบ เรียงอัตรา Win ต่ำก่อน">
        <ul className="divide-y divide-slate-50 text-[11.5px]">
          {v.lowWin.length === 0 && <li className="py-2 text-slate-400">ยังไม่มีสินค้าที่เข้าเกณฑ์ในช่วงนี้</li>}
          {v.lowWin.map((p) => (
            <li key={p.c} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-slate-800">{p.name}</span>
              <span className="shrink-0 text-slate-500">{p.matured} ใบ</span>
              <span className={cn("w-12 shrink-0 text-right font-bold", p.winRate === 0 ? "text-rose-600" : "text-amber-600")}>{p.winRate}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[10px] text-slate-400">ภาพรวมอัตรา Win {v.stats.rate.all}% · ส่งต่อการตลาดดูเรื่องราคา/สต็อก</p>
      </Card>

      <Card title="อุปกรณ์ที่ต้องใช้คู่กับกระเบื้อง" sub={`จำนวนต่อกระเบื้อง 1,000 แผ่น คิดจากใบที่ Win แล้ว${v.filtered ? " · ทุกช่วง (ไม่กรอง)" : ""}`}>
        <ul className="divide-y divide-slate-50 text-[11.5px]">
          {D.acc.map((a) => (
            <li key={a.c} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-slate-800">{a.name}</span>
              <span className="shrink-0 text-slate-400">{a.n} ใบ</span>
              <span className="w-24 shrink-0 text-right font-bold text-slate-800">{a.per1000 ?? "–"} {a.unit}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="ส่งของทันวันที่หน้างานต้องการ" sub="NEO: วันที่สินค้าถึงหน้างาน เทียบ วันที่หน้างานต้องการของ (งานจากใบ Speedy ที่ Win)">
        <div className="flex items-center gap-4">
          <div className="text-[34px] font-bold text-emerald-600">{dv.onTime + dv.late ? Math.round((dv.onTime / (dv.onTime + dv.late)) * 100) : 0}%</div>
          <div className="text-[12px] text-slate-600">
            <p>ทัน {dv.onTime} รายการ · ช้า {dv.late} รายการ</p>
            <p>ที่ช้า ค่ากลางช้า {dv.medianLate ?? 0} วัน</p>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-slate-400">ทำจริงจะแยกตามสินค้า / จังหวัด / โรงงานได้ (ช่องวันเตรียมสินค้า/พร้อมส่งใน NEO ยังว่าง)</p>
      </Card>

      <RegionCard />

      <Card title="ความแม่นยำของการคาดการณ์" sub="ทำจริงจะเก็บตัวเลขที่คาดไว้ทุกสัปดาห์ แล้วเทียบกับที่เกิดจริง">
        <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-[12px] text-slate-400">
          ต้องมีข้อมูลหลายสัปดาห์ก่อน (เริ่มนับเมื่อทำจริง)<br />ตัวอย่างที่จะแสดง: &quot;คาด 4 สัปดาห์ก่อน 38,000 แผ่น · จริง 34,500 · แม่น 91%&quot;
        </div>
      </Card>
    </div>
  );
}

function RegionCard() {
  const from = D.today;
  const to = iso(new Date(day(D.today).getTime() + 56 * 864e5));
  const by = D.regions.map((r) => ({ r, w: 0, f: 0 }));
  for (const p of D.products) {
    if (p.cat !== "tile" || !/PC/i.test(p.unit)) continue;
    for (const [d, l, v, ri, alt] of p.ev) { if (alt || d < from || d > to) continue; if (l === "w") by[ri].w += v; else if (l === "f" || l === "p") by[ri].f += v; }
  }
  const rows = by.filter((x) => x.w + x.f > 0).sort((a, b) => b.w + b.f - (a.w + a.f));
  const max = Math.max(1, ...rows.map((x) => x.w + x.f));
  return (
    <Card title="ความต้องการกระเบื้องแยกตามภาค" sub="8 สัปดาห์ข้างหน้า (แผ่น) · แดง = Win แล้ว · เหลือง = คาดการณ์ (คูณโอกาสปิด) · ไม่กรองตามเดือนที่ทำใบ">
      <div className="space-y-1.5">
        {rows.map((x) => (
          <div key={x.r} className="grid grid-cols-[90px_1fr_70px] items-center gap-2 text-[11.5px]">
            <span className={cn("truncate", x.r === "ไม่ทราบร้าน" ? "text-slate-400" : "text-slate-700")}>{x.r}</span>
            <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
              <span className="bg-[#d32029]" style={{ width: `${(x.w / max) * 100}%` }} />
              <span className="bg-amber-400" style={{ width: `${(x.f / max) * 100}%` }} />
            </div>
            <span className="text-right font-bold text-slate-800">{fmt(x.w + x.f)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-400">ใช้ประกอบการเลือกโรงงาน/คลังที่ส่ง · ภาค = ภาคของร้านที่เปิด Opp</p>
    </Card>
  );
}

/* ---------------- การเชื่อมข้อมูล ---------------- */
function Links({ v }: { v: View }) {
  const l = v.link;
  const [why, setWhy] = useState<string | null>(null);
  const pctOf = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 0);
  const steps = [
    { icon: "request_quote", t: "ใบเสนอราคา Speedy", v: `${l.quotes.toLocaleString()} ใบ`, s: `${l.files.toLocaleString()} ไฟล์ (เวอร์ชัน)` },
    { icon: "roofing", t: "โครงการ Rudy (RD…)", v: `${l.withRd.toLocaleString()} ใบ`, s: `${pctOf(l.withRd, l.quotes)}% · ${l.projects.toLocaleString()} โครงการ · คีย์ speedyq_number`, p: pctOf(l.withRd, l.quotes) },
    { icon: "handshake", t: "Opp ใน CRM (OP…)", v: `${l.withOpp.toLocaleString()} ใบ`, s: `${pctOf(l.withOpp, l.quotes)}% · คีย์ rudy_id (สำรอง ref_opp ${l.viaRef})`, p: pctOf(l.withOpp, l.quotes) },
    { icon: "storefront", t: "ร้าน / ภาค", v: `${l.withDealer.toLocaleString()} ใบ`, s: `${pctOf(l.withDealer, l.quotes)}% · ผ่านร้านของ Opp ในแอป`, p: pctOf(l.withDealer, l.quotes) },
  ];
  const whys = [...new Set(l.unlinked.map((u) => u.why))];
  const list = l.unlinked.filter((u) => !why || u.why === why);
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-100 bg-white p-3.5 shadow-sm">
        <h3 className="text-[13.5px] font-bold text-slate-900">เส้นทางเชื่อมข้อมูล</h3>
        <p className="mb-3 text-[10.5px] text-slate-400">จับคู่แบบตรงคีย์ ไม่เดาด้วยชื่อ · ใบที่มีวันที่สร้างจริงจาก Rudy {l.exactDate.toLocaleString()} ใบ · มาจาก Lead online {l.withLead} ใบ</p>
        <div className="grid gap-2 md:grid-cols-4">
          {steps.map((s, i) => (
            <div key={s.t} className="relative rounded-2xl border border-slate-100 bg-slate-50 p-3">
              <div className="flex items-center gap-2"><Icon name={s.icon} className="text-[#d32029]" style={{ fontSize: 20 }} /><p className="text-[12px] font-bold text-slate-700">{s.t}</p></div>
              <p className="mt-1 text-[18px] font-bold text-slate-900">{s.v}</p>
              <p className="text-[10.5px] text-slate-500">{s.s}</p>
              {s.p != null && <div className="mt-2 h-1.5 rounded-full bg-slate-200"><div className="h-1.5 rounded-full bg-[#d32029]" style={{ width: `${s.p}%` }} /></div>}
              {i < steps.length - 1 && <Icon name="arrow_forward" className="absolute -right-3 top-1/2 z-10 hidden -translate-y-1/2 rounded-full bg-white text-slate-300 md:block" style={{ fontSize: 18 }} />}
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div>
            <p className="mb-1 text-[11.5px] font-bold text-slate-600">สถานะ Opp ใน CRM</p>
            <div className="flex flex-wrap gap-1.5">{Object.entries(l.oppStages).sort((a, b) => b[1] - a[1]).map(([k, v]) => <span key={k} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-700">{k} <b>{v}</b></span>)}</div>
            <p className="mb-1 mt-3 text-[11.5px] font-bold text-slate-600">ไม่นับเป็นความต้องการ (แพ้/ยกเลิก)</p>
            <div className="flex flex-wrap gap-1.5">{Object.entries(v.lostWhy).map(([k, v]) => <span key={k} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-700">{k} <b>{v}</b></span>)}</div>
          </div>
          <div>
            <p className="mb-1 text-[11.5px] font-bold text-slate-600">ใบเสนอราคาแยกตามภาคของร้าน</p>
            <div className="space-y-1">
              {Object.entries(l.byRegion).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[90px_1fr_40px] items-center gap-2 text-[11px]">
                  <span className={cn("truncate", k === "ไม่ทราบร้าน" ? "text-slate-400" : "text-slate-700")}>{k}</span>
                  <div className="h-2 rounded-full bg-slate-100"><div className={cn("h-2 rounded-full", k === "ไม่ทราบร้าน" ? "bg-slate-300" : "bg-[#d32029]")} style={{ width: `${pctOf(v, l.quotes) * 2}%` }} /></div>
                  <span className="text-right font-bold text-slate-700">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-3.5 shadow-sm">
        <h3 className="text-[13.5px] font-bold text-slate-900">ตัวอย่างใบที่เชื่อมครบ</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[760px] text-[11.5px]">
            <thead><tr className="text-left text-slate-500"><th className="py-1">ใบเสนอราคา</th><th>สร้าง</th><th>โครงการ Rudy</th><th>Opp CRM</th><th>สถานะ Opp</th><th>ร้าน</th></tr></thead>
            <tbody className="divide-y divide-slate-50">
              {l.sample.map((s) => (
                <tr key={s.q}>
                  <td className="py-1.5 font-semibold text-slate-800">{s.ver}</td><td>{s.created ? thDate(s.created) : "–"}</td><td>{s.rd}</td>
                  <td>{s.opp && <a href={CRM_URL(s.opp)} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">{s.opp}</a>}</td>
                  <td>{s.stage}</td><td className="truncate">{s.store}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-3.5 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="text-[13.5px] font-bold text-slate-900">ใบที่ยังเชื่อมไม่ถึงร้าน ({l.unlinked.length})</h3>
          {[null, ...whys].map((w) => (
            <button key={w ?? "all"} onClick={() => setWhy(w)} className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-bold", why === w ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 text-slate-600")}>
              {w ?? "ทั้งหมด"} {w ? l.unlinked.filter((u) => u.why === w).length : ""}
            </button>
          ))}
        </div>
        <p className="mb-2 text-[10.5px] text-slate-400">ใบกลุ่มนี้ยังนับในความต้องการ (ภาค = &quot;ไม่ทราบร้าน&quot;) · ส่งรายการให้ทีมเติม Opp / ผูกร้านใน CRM</p>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-[11.5px]">
            <thead className="sticky top-0 bg-white"><tr className="text-left text-slate-500"><th className="py-1">ใบ</th><th>เดือนล่าสุด</th><th>เวอร์ชัน</th><th>สาเหตุ</th><th>Rudy</th><th>Opp</th><th>สถานะ</th></tr></thead>
            <tbody className="divide-y divide-slate-50">
              {list.map((u) => (
                <tr key={u.q}><td className="py-1 font-semibold text-slate-800">{u.q}</td><td>{u.month ?? "–"}</td><td>{u.nVer}</td><td className="text-slate-600">{u.why}</td><td>{u.rd ?? "–"}</td><td>{u.opp ?? "–"}</td><td>{STATE[u.state]?.t ?? u.state}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ---------------- กติกา ---------------- */
function Rules() {
  const s = D.stats, r = D.rules;
  const rows: [string, string][] = [
    ["ใบเดียวกันหลายเวอร์ชัน", `ใช้เวอร์ชันที่ Win หรือเวอร์ชันล่าสุด (${s.files.toLocaleString()} ไฟล์ = ${s.quotes.toLocaleString()} ใบ)`],
    ["วันที่สร้างใบ", "quotation_created_date จาก rudy_project_all (ไม่มี = วันที่ 15 ของเดือนในเลขใบ)"],
    ["Win", "speedyq_number อยู่ใน win_contract_all หรือ Opp ใน CRM = Won"],
    ["แพ้ / ยกเลิก", "Opp = Lost / Canceled, Rudy = ยกเลิกการขาย, NEO ยกเลิกงานติดตั้งทุกแถว → ไม่นับ"],
    ["กำลังเสนอ", `เวอร์ชันล่าสุดไม่เกิน ${r.OPEN_DAYS} วัน · คูณโอกาสปิดตามระดับการอนุมัติ (ส่งขออนุมัติ ${s.rate.approved}% / อนุมัติเอง ${s.rate.selfApproval}%)`],
    ["เงียบ", `${r.OPEN_DAYS}–${r.QUIET_DAYS} วัน · โอกาสปิดเหลือ ${r.quietFactor * 100}% ของปกติ`],
    ["ไม่ขยับเกิน 90 วัน", `ใบที่ CRM ยังไม่ปิดสถานะ แต่ไม่มีเวอร์ชันใหม่เกิน ${r.QUIET_DAYS} วัน → ไม่นับ`],
    ["ร้าน / ภาค", "ใบ → Rudy → Opp (rudy_id) → ร้านของ Opp ที่แอปจับคู่ไว้แล้ว (แบบรับเข้า)"],
    ["โอกาสปิดคิดจาก", `ใบที่เสนอมานานกว่า 60 วัน (${s.mature} ใบ) · ข้อมูลยังน้อย ตัวเลขจะนิ่งขึ้นเมื่อมีหลายเดือน`],
    ["ยกเลิกหลัง Win", "NEO สถานะยกเลิกทุกแถว = หักออก"],
    ["สินค้าสั่งผลิต", `สีที่มี ** ใน LP (${s.lpMto} รหัส) หรือชื่อใน Speedy มี MTO · พบในใบเสนอราคา ${s.mtoProducts} รหัส`],
  ];
  const gaps = [
    `รหัสใน LP ตรงกับ Speedy แค่ ${s.productsInLp}/${s.products} รหัส — ไม่มีรหัสเพรสทีจ/ครอบ *N ที่ขายดีที่สุด ต้องได้ LP ฉบับล่าสุด`,
    "ยังไม่มีเวลาผลิต (lead time) ต่อรหัส/โรงงาน → ยังคำนวณ 'วันสุดท้ายที่ต้องเริ่มผลิต' ไม่ได้",
    "ความหมายของ *N / *P / **MTO ในชื่อสินค้า Speedy",
    `เชื่อมไม่ถึงร้าน ${D.link.unlinked.length} ใบ (ไม่อยู่ใน Rudy / โครงการไม่มี Opp / Opp ไม่ผูกร้าน) — ดูรายการในแท็บการเชื่อมข้อมูล`,
    "ไฟล์ตอนนี้ ก.ย.–ธ.ค. 69 เป็นหลัก · อัปเดตด้วยมือสัปดาห์ละครั้ง",
  ];
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card title="กติกาที่ใช้ใน Mock">
        <dl className="divide-y divide-slate-50 text-[12px]">
          {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[130px_1fr] gap-2 py-1.5"><dt className="font-bold text-slate-700">{k}</dt><dd className="text-slate-600">{v}</dd></div>)}
        </dl>
      </Card>
      <Card title="ข้อมูลที่ยังขาด / รอทีมตอบ">
        <ul className="list-disc space-y-1.5 pl-5 text-[12px] text-slate-600">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
      </Card>
    </div>
  );
}
