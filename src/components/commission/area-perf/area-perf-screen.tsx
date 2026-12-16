"use client";
/* ผลงาน (Area / Coach / หัวหน้า Area / RE) — "กระดานร้านของฉัน"
   Solution + สินค้า + แบบรับเข้า ของร้านที่ดูแล เทียบเป้า (TG) และปีก่อน (LY) แยกตามโมเดลร้าน
   ข้อมูลจาก /api/sales-overview (สิทธิ์ตามร้านที่ดูแล) ; กดกลุ่ม = ดูรายการ (Job / Opp / พนักงาน×เดือน) จาก ?jobs=
   พอร์ตจาก Mock /mock/area-perf */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAreaTodo } from "@/lib/commission/area-todo";
import { startViewAs } from "@/lib/commission/view-as";
import { BottomNav } from "@/components/commission/bottom-nav";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

type Kind = "service_sales" | "product_sales" | "design_intake";
type Cell3 = [number, number, Record<string, [number, number]>];
interface Store { code: string; name: string; model: string; region: string; area: string; coach: string; k: Record<Kind, Cell3[]> }
interface Overview { ok: boolean; error?: string; role: string; year: number; curMonth: number; generatedAt: string; groups: Record<string, string[]>; stores: Store[] }
interface C { act: number; tg: number; ly: number }
type Mode = "month" | "ytd";
type Sort = "gap" | "name" | "ly";
type Unit = "baht" | "count";
const KINDS: { k: Kind; label: string; short: string; icon: string; unit: Unit }[] = [
  { k: "service_sales", label: "Solution (งานบริการ)", short: "Solution", icon: "home_repair_service", unit: "baht" },
  { k: "product_sales", label: "สินค้า (Retail)", short: "สินค้า", icon: "inventory_2", unit: "baht" },
  { k: "design_intake", label: "แบบรับเข้า", short: "แบบรับเข้า", icon: "architecture", unit: "count" },
];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const DRILL_MAX_STORES = 12;

const mil = (v: number) => (Math.abs(v) >= 1e6 ? `฿${(v / 1e6).toFixed(2)}M` : `฿${Math.round(v / 1e3).toLocaleString("th-TH")}K`);
const fmt = (v: number, u: Unit) => (u === "count" ? `${Math.round(v).toLocaleString("th-TH")} แบบ` : mil(v));
const pct = (c: C) => (c.tg > 0 ? Math.round((c.act / c.tg) * 100) : null);
const lyPct = (c: C) => (c.ly > 0 ? Math.round((c.act / c.ly - 1) * 100) : null);
const sum = (cs: C[]): C => ({ act: cs.reduce((a, c) => a + c.act, 0), tg: cs.reduce((a, c) => a + c.tg, 0), ly: cs.reduce((a, c) => a + c.ly, 0) });
const tone = (p: number | null, pace: number) => (p === null ? "slate" : p >= pace ? "green" : p >= pace - 12 ? "amber" : "red");
const TONE = {
  green: { bar: "bg-emerald-500", txt: "text-emerald-700", dot: "bg-emerald-500" },
  amber: { bar: "bg-amber-400", txt: "text-amber-700", dot: "bg-amber-400" },
  red: { bar: "bg-rose-500", txt: "text-rose-700", dot: "bg-rose-500" },
  slate: { bar: "bg-slate-300", txt: "text-slate-400", dot: "bg-slate-300" },
};

/* ---------- ข้อมูล ---------- */
function useOverview() {
  const [d, setD] = useState<Overview | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/sales-overview", { cache: "no-store" })
      .then((r) => r.json() as Promise<Overview>)
      .catch(() => ({ ok: false, error: "โหลดไม่สำเร็จ" }) as Overview)
      .then((j) => { if (!stop) setD(j); });
    return () => { stop = true; };
  }, []);
  return d;
}

/** ช่วงเวลาที่ดู: เดือนเดียว หรือ สะสม ม.ค.–เดือนที่ครบล่าสุด */
interface View { mode: Mode; f: number; m: number }
function cellOf(s: Store, k: Kind, v: View): C {
  const out: C = { act: 0, tg: 0, ly: 0 };
  for (let i = v.f; i <= v.m; i++) { const cur = s.k[k][12 + i - 1], prev = s.k[k][i - 1]; out.act += cur[0]; out.tg += cur[1]; out.ly += prev[0]; }
  return out;
}
function groupOf(s: Store, k: Kind, g: string, v: View): C {
  const out: C = { act: 0, tg: 0, ly: 0 };
  for (let i = v.f; i <= v.m; i++) { const cur = s.k[k][12 + i - 1][2][g], prev = s.k[k][i - 1][2][g]; out.act += cur?.[0] ?? 0; out.tg += cur?.[1] ?? 0; out.ly += prev?.[0] ?? 0; }
  return out;
}
const worstOf = (s: Store, v: View) => KINDS.map((K) => pct(cellOf(s, K.k, v))).filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null;
const bkkNow = () => new Date(Date.now() + 7 * 3600e3);
/** "ควรถึง" : เดือนที่ครบแล้ว = 100% ; เดือนปัจจุบัน = ตามวันที่ผ่านมา */
function paceOf(v: View, curMonth: number) {
  if (v.mode === "ytd" || v.m < curMonth) return 100;
  const n = bkkNow();
  const dim = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.max(5, Math.round((n.getUTCDate() / dim) * 100));
}

/* ---------- ชิ้นส่วน UI ---------- */
function Bar({ p, pace, h = "h-2" }: { p: number | null; pace: number; h?: string }) {
  return (
    <div className={cn("relative rounded-full bg-slate-100", h)}>
      <div className={cn("h-full rounded-full transition-all", TONE[tone(p, pace)].bar)} style={{ width: `${Math.max(0, Math.min(100, p ?? 0))}%` }} />
      <div className="absolute -bottom-0.5 -top-0.5 w-[2px] rounded bg-slate-700/70" style={{ left: `${Math.min(99, pace)}%` }} title={`ควรถึง ${pace}%`} />
    </div>
  );
}
function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="text-[10.5px] text-slate-300">–</span>;
  return <span className={cn("text-[10.5px] font-semibold", v >= 0 ? "text-emerald-600" : "text-rose-600")}>{v >= 0 ? "▲" : "▼"} {Math.abs(v)}%</span>;
}
function Spark({ v, color }: { v: number[]; color: string }) {
  if (v.length < 2) return null;
  const max = Math.max(...v, 100), min = Math.min(...v, 0), span = Math.max(1, max - min);
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${100 - ((x - min) / span) * 100}`).join(" ");
  const y100 = 100 - ((100 - min) / span) * 100;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-10 w-full">
      <line x1="0" x2="100" y1={y100} y2={y100} stroke="#cbd5e1" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
function Summary({ K, c, pace, onOpen }: { K: (typeof KINDS)[number]; c: C; pace: number; onOpen: () => void }) {
  const p = pct(c), t = TONE[tone(p, pace)];
  return (
    <button type="button" onClick={onOpen} className="min-w-0 rounded-2xl bg-white p-3.5 text-left shadow-sm ring-1 ring-slate-100 transition hover:-translate-y-0.5 active:bg-slate-50">
      <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-600"><Icon name={K.icon} style={{ fontSize: 16 }} />{K.short}<span className="ml-auto flex items-center text-[10.5px] font-semibold text-[#d32029]">ดูรายการ<Icon name="chevron_right" style={{ fontSize: 15 }} /></span></div>
      <p className="mt-1.5 text-[24px] font-bold leading-none text-slate-900">{fmt(c.act, K.unit)}</p>
      <p className="mt-1 text-[11px] text-slate-500">{c.tg > 0 ? <>เป้า {fmt(c.tg, K.unit)} · <b className={t.txt}>{p}%</b></> : "ไม่มีเป้า"}</p>
      <div className="mt-2"><Bar p={p} pace={pace} /></div>
      <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-400"><span>ปีก่อน {fmt(c.ly, K.unit)}</span><Delta v={lyPct(c)} /></div>
    </button>
  );
}
function Sheet({ title, sub, onClose, wide, children }: { title: string; sub?: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl", wide ? "max-w-[1100px]" : "max-w-md")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3"><div className="min-w-0"><h3 className="text-[15px] font-bold text-slate-900">{title}</h3>{sub && <p className="text-[11px] text-slate-500">{sub}</p>}</div><button type="button" onClick={onClose} aria-label="ปิด" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}

/** ตัวเลือกช่วงเวลา: หน้าตาเดียวกับหน้าหลักของร้านค้า (เดือน ▾ | สะสมปี) */
function PeriodBar({ d, mode, mon, lastFull, onMonth, onYtd }: { d: Overview; mode: Mode; mon: number; lastFull: number; onMonth: (m: number) => void; onYtd: () => void }) {
  const [sheet, setSheet] = useState(false);
  const yb = d.year + 543;
  return (
    <>
      <div className="grid grid-cols-[1.35fr_1fr] gap-1 rounded-2xl bg-slate-200/80 p-1" role="group" aria-label="ช่วงเวลาที่แสดง">
        <button type="button" onClick={() => (mode === "month" ? setSheet(true) : onMonth(mon))} aria-pressed={mode === "month"} className={cn("flex min-w-0 items-center gap-1.5 rounded-xl px-3 py-2 text-left transition", mode === "month" ? "bg-white shadow-sm" : "hover:bg-white/50")}>
          <Icon name="calendar_month" className={mode === "month" ? "text-[#d32029]" : "text-slate-400"} style={{ fontSize: 17 }} />
          <span className={cn("truncate text-[12.5px] font-bold", mode === "month" ? "text-slate-900" : "text-slate-500")}>เดือน {MONTHS[mon - 1]} {yb}</span>
          {mode === "month" && mon === lastFull && <span className="shrink-0 text-[9.5px] text-slate-400">ครบล่าสุด</span>}
          <Icon name="expand_more" className="ml-auto shrink-0 text-slate-400" style={{ fontSize: 17 }} />
        </button>
        <button type="button" onClick={onYtd} aria-pressed={mode === "ytd"} className={cn("flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-[12.5px] font-bold transition", mode === "ytd" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/50")}>
          สะสมปี {yb}{mode === "ytd" && <span className="text-[9.5px] font-normal text-slate-400">ถึง {MONTHS[lastFull - 1]}</span>}
        </button>
      </div>
      {sheet && (
        <Sheet title="เลือกเดือน" onClose={() => setSheet(false)}>
          <ul className="space-y-1.5">
            {Array.from({ length: d.curMonth }, (_, i) => d.curMonth - i).map((m) => (
              <li key={m}>
                <button type="button" onClick={() => { onMonth(m); setSheet(false); }} aria-pressed={m === mon && mode === "month"} className={cn("flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition", m === mon && mode === "month" ? "border-[#d32029] bg-red-50/50" : "border-slate-100 hover:bg-slate-50")}>
                  <span className="min-w-0 flex-1"><span className={cn("block text-[13px] font-bold", m === mon && mode === "month" ? "text-[#a11119]" : "text-slate-900")}>{MONTHS_FULL[m - 1]} {yb}</span><span className="block text-[10px] text-slate-400">{m === d.curMonth && m !== lastFull ? "เดือนปัจจุบัน · ยังไม่ครบเดือน" : m === lastFull ? "ครบล่าสุด (ค่าเริ่มต้น)" : "ข้อมูลครบ"}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

/* ---------- รายการ (เจาะดู) ---------- */
interface Drill { stores: Store[]; kind: Kind; g: string }
type Raw = (string | number | boolean | null)[];
interface JobsRes { cols: string[]; rows: Raw[] }
const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
const CRM = (id: string) => `https://scglhs.outsystemsenterprise.com/SCGLHSCRM/Opportunity?OpportunityId=${encodeURIComponent(id)}`;
const HEADS: Record<Kind, [string, string][]> = {
  service_sales: [["period", "เดือนที่นับ"], ["date", "วันที่ขาย"], ["job", "เลขงาน"], ["group", "กลุ่ม"], ["sub", "รายละเอียด"], ["customer", "ลูกค้า"], ["province", "จังหวัด"], ["@store", "ร้าน"], ["@model", "โมเดลร้าน"], ["sales", "พนักงานขาย"], ["amount", "ยอด (รวม VAT)"]],
  design_intake: [["date", "วันที่"], ["opp", "เลข Opp"], ["type", "ประเภท"], ["solution", "สินค้า/บริการ"], ["stage", "สถานะ"], ["@store", "ร้าน"], ["@model", "โมเดลร้าน"], ["sales", "พนักงานขาย"]],
  product_sales: [["period", "เดือน"], ["group", "กลุ่มสินค้า"], ["@store", "ร้าน"], ["@model", "โมเดลร้าน"], ["sales", "พนักงานขาย"], ["source", "แหล่ง"], ["amount", "ยอด"]],
};
function DrillSheet({ d, v, year, expected, onClose }: { d: Drill; v: View; year: number; expected: C; onClose: () => void }) {
  const K = KINDS.find((x) => x.k === d.kind)!;
  const from = ym(year, v.f), to = ym(year, v.m);
  const tooMany = d.stores.length > DRILL_MAX_STORES;
  const [res, setRes] = useState<{ rows: (Raw & { 0: unknown })[]; cols: string[]; stores: string[]; models: string[] } | { error: string } | null>(null);
  const [q, setQ] = useState("");
  const tableRef = useRef<HTMLDivElement>(null);
  const scrollX = (dx: number) => tableRef.current?.scrollBy({ left: dx, behavior: "smooth" });
  const key = d.stores.map((s) => s.code).join(",");
  useEffect(() => {
    if (tooMany) return;
    let stop = false;
    Promise.all(d.stores.map((s) => fetch(`/api/sales-overview?jobs=${d.kind}&dealer=${s.code}&from=${from}&to=${to}`).then((r) => r.json()).then((j: { ok: boolean; cols?: string[]; rows?: Raw[]; error?: string }) => {
      if (!j.ok) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      return { s, cols: j.cols ?? [], rows: j.rows ?? [] };
    })))
      .then((parts) => {
        if (stop) return;
        const cols = parts[0]?.cols ?? [];
        const rows: Raw[] = [], stores: string[] = [], models: string[] = [];
        for (const p of parts) for (const r of p.rows) { rows.push(r); stores.push(p.s.name); models.push(p.s.model); }
        setRes({ rows: rows as (Raw & { 0: unknown })[], cols, stores, models });
      })
      .catch((e: Error) => { if (!stop) setRes({ error: e.message }); });
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d.kind, from, to, tooMany]);
  const H = HEADS[d.kind];
  const data = res && "rows" in res ? res : null;
  const col = (c: string) => data?.cols.indexOf(c) ?? -1;
  const gi = d.kind === "design_intake" ? -1 : col("group");
  const list = data ? data.rows.map((r, i) => ({ r, store: data.stores[i], model: data.models[i] })).filter((x) => d.g === "ทุกกลุ่ม" || gi < 0 || x.r[gi] === d.g) : [];
  const t = q.trim().toLowerCase();
  const shown = list.filter((x) => !t || `${x.r.join(" ")} ${x.store}`.toLowerCase().includes(t));
  const ai = col("amount"), di = col("date");
  const sorted = [...shown].sort((a, b) => (ai >= 0 ? Number(b.r[ai]) - Number(a.r[ai]) : String(b.r[di] ?? "").localeCompare(String(a.r[di] ?? ""))));
  const total = d.kind === "design_intake" ? list.length : list.reduce((a, x) => a + Number(x.r[ai] ?? 0), 0);
  const match = data ? Math.abs(total - expected.act) <= Math.max(1, expected.act * 0.001) : null;
  const cell = (x: { r: Raw; store: string; model: string }, c: string): ReactNode => {
    if (c === "@store") return <b className="text-slate-700">{x.store}</b>;
    if (c === "@model") return x.model;
    const val = x.r[col(c)];
    if (c === "amount") return <b>{mil(Number(val))}</b>;
    if (c === "opp" && val) return <a href={CRM(String(val))} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">{String(val)}</a>;
    if (c === "source") return String(val ?? "").toUpperCase();
    if (c === "type") return val === "material" ? "Material" : val === "solution" ? "Solution" : String(val ?? "–");
    if (c === "sales") return val ? String(val) : <span className="text-slate-300">ไม่ระบุพนักงาน</span>;
    return val == null || val === "" ? "–" : String(val);
  };
  const csv = () => {
    const lines = [H.map((h) => h[1]), ...sorted.map((x) => H.map(([c]) => { const n = cell(x, c); return typeof n === "string" || typeof n === "number" ? String(n) : String(x.r[col(c)] ?? (c === "@store" ? x.store : c === "@model" ? x.model : "")); }))];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map((x) => `"${x.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `${d.kind}-${from}_${to}.csv`; a.click();
  };
  const who = d.stores.length === 1 ? d.stores[0].name : `${d.stores.length} ร้านที่เลือก`;
  return (
    <Sheet wide onClose={onClose} title={`${d.g === "ทุกกลุ่ม" ? K.short + " ทุกกลุ่ม" : d.g} · ${d.kind === "service_sales" ? "ราย Job" : d.kind === "design_intake" ? "ราย Opp" : "รายพนักงาน × เดือน"}`} sub={`${who} · ${from === to ? from : `${from} ถึง ${to}`}`}>
      {tooMany ? <p className="py-8 text-center text-[12.5px] text-slate-500">เลือกร้านไม่เกิน {DRILL_MAX_STORES} ร้านเพื่อดูรายการ (ตอนนี้ {d.stores.length} ร้าน)<br />กรองโมเดลหรือเลือกร้านที่ต้องการให้น้อยลง</p> : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", match == null ? "bg-slate-100 text-slate-500" : match ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{match == null ? "กำลังโหลด…" : match ? "✓ ยอดรวมรายการตรงกับการ์ด" : "⚠ ยอดรวมรายการไม่ตรงกับการ์ด"} · รายการ {fmt(total, K.unit)} · การ์ด {fmt(expected.act, K.unit)}</span>
            <span className="text-[11.5px] text-slate-500">{data ? `${list.length.toLocaleString("th-TH")} รายการ` : ""}{t && data ? ` · กรองเหลือ ${shown.length}` : ""}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลขงาน / ลูกค้า / พนักงาน / ร้าน" className="ml-auto w-60 rounded-xl border border-slate-200 px-3 py-1.5 text-[12px] outline-none focus:border-red-300" />
            <button type="button" onClick={csv} disabled={!sorted.length} className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11.5px] font-bold text-white disabled:opacity-40"><Icon name="download" style={{ fontSize: 16 }} />Excel</button>
          </div>
          {res && "error" in res && <p className="py-8 text-center text-[12px] text-rose-600">{res.error}</p>}
          {!res && <p className="py-8 text-center text-[12px] text-slate-400">กำลังโหลดรายการ…</p>}
          {data && (
            <div>
              <div className="mb-1 flex items-center justify-end gap-1 text-[10.5px] text-slate-400">
                เลื่อนดูคอลัมน์ทางขวา
                <button type="button" onClick={() => scrollX(-360)} aria-label="เลื่อนซ้าย" className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-slate-600"><Icon name="chevron_left" style={{ fontSize: 16 }} /></button>
                <button type="button" onClick={() => scrollX(360)} aria-label="เลื่อนขวา" className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-slate-600"><Icon name="chevron_right" style={{ fontSize: 16 }} /></button>
              </div>
              <div ref={tableRef} className="cm-scroll overflow-x-auto pb-2">
              <table className="w-full min-w-[980px] whitespace-nowrap text-[12px]">
                <thead className="text-left text-slate-500"><tr>{H.map(([c, tt]) => <th key={c} className={cn("py-1.5 pr-3 font-semibold", c === "amount" && "text-right")}>{tt}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-50">
                  {sorted.slice(0, 300).map((x, i) => <tr key={i} className="align-top">{H.map(([c]) => <td key={c} className={cn("py-1.5 pr-3", c === "amount" && "text-right", c === "customer" && "max-w-[220px] truncate")}>{cell(x, c)}</td>)}</tr>)}
                  {!sorted.length && <tr><td colSpan={H.length} className="py-8 text-center text-slate-400">ไม่มีรายการในช่วงนี้</td></tr>}
                </tbody>
              </table>
              </div>
            </div>
          )}
          {sorted.length > 300 && <p className="mt-2 text-center text-[11px] text-slate-400">แสดง 300 รายการแรก · กด Excel เพื่อดูทั้งหมด</p>}
          <p className="mt-2 text-[10px] text-slate-400">ข้อมูลลูกค้าใช้เพื่อติดตามงานเท่านั้น · เห็นเฉพาะร้านที่อยู่ในสิทธิ์ของคุณ{d.kind === "product_sales" ? " · สินค้าไม่มีเลข Job จึงดูเป็นกลุ่ม × พนักงาน × เดือน" : ""}</p>
        </>
      )}
    </Sheet>
  );
}

/* ---------- แถวร้าน ---------- */
function StoreRow({ s, d, v, pace, open, onToggle, onDrill }: { s: Store; d: Overview; v: View; pace: number; open: boolean; onToggle: () => void; onDrill: (x: Drill) => void }) {
  const worst = worstOf(s, v);
  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-slate-50">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", TONE[tone(worst, pace)].dot)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-slate-800">{s.name} <span className="text-[10.5px] font-normal text-slate-400">{s.code}</span></span>
          <span className="mt-1.5 grid grid-cols-3 gap-2.5">
            {KINDS.map((K) => { const c = cellOf(s, K.k, v), p = pct(c); return (
              <span key={K.k} className="block">
                <span className="block text-[10px] text-slate-400">{K.short}</span>
                <span className="flex items-baseline justify-between text-[10.5px]"><b className={TONE[tone(p, pace)].txt}>{p === null ? "ไม่มีเป้า" : `${p}%`}</b><Delta v={lyPct(c)} /></span>
                <Bar p={p} pace={pace} h="h-1.5" />
              </span>
            ); })}
          </span>
        </span>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-slate-300" />
      </button>
      {open && (
        <div className="space-y-3 bg-slate-50/70 px-3.5 pb-3.5 pt-2">
          {KINDS.map((K) => {
            const names = K.k === "design_intake" ? [] : d.groups[K.k] ?? [];
            const trend = Array.from({ length: d.curMonth }, (_, i) => { const c = s.k[K.k][12 + i]; return c[1] > 0 ? Math.round((c[0] / c[1]) * 100) : 0; });
            return (
              <div key={K.k}>
                <p className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-600">{K.label}<button type="button" onClick={() => onDrill({ stores: [s], kind: K.k, g: "ทุกกลุ่ม" })} className="flex items-center text-[10.5px] font-semibold text-[#d32029]">ดูรายการทั้งหมด<Icon name="chevron_right" style={{ fontSize: 15 }} /></button></p>
                {names.length > 0 ? (
                  <ul className="space-y-1.5">
                    {names.map((n) => { const c = groupOf(s, K.k, n, v), p = pct(c); return (
                      <li key={n}>
                        <button type="button" onClick={() => onDrill({ stores: [s], kind: K.k, g: n })} className="block w-full rounded-lg py-0.5 text-left active:bg-white">
                          <div className="flex items-baseline justify-between gap-1 text-[11.5px]"><span className="flex items-center text-slate-600">{n}<Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 15 }} /></span><span className="text-slate-500"><b className="text-slate-800">{fmt(c.act, K.unit)}</b>{c.tg > 0 ? <> / {fmt(c.tg, K.unit)} · <b className={TONE[tone(p, pace)].txt}>{p}%</b></> : " · ไม่มีเป้า"} <Delta v={lyPct(c)} /></span></div>
                          <Bar p={p} pace={pace} h="h-1.5" />
                        </button>
                      </li>
                    ); })}
                  </ul>
                ) : <p className="text-[11.5px] text-slate-500">{fmt(cellOf(s, K.k, v).act, K.unit)} · แบบรับเข้ายังไม่แยกกลุ่ม กด “ดูรายการทั้งหมด” เพื่อดูราย Opp</p>}
                <p className="mt-2 text-[10.5px] text-slate-400">% ของเป้ารายเดือน ม.ค.–{MONTHS[d.curMonth - 1]} (เส้นปะ = 100%)</p>
                <Spark v={trend} color={K.k === "service_sales" ? "#e11d48" : K.k === "product_sales" ? "#0ea5e9" : "#8b5cf6"} />
              </div>
            );
          })}
          <p className="text-[11px] text-slate-500">Area {s.area} · Coach {s.coach}</p>
        </div>
      )}
    </li>
  );
}

/** แถบงานด่วนบนสุด: บอกว่ามีงานรอ แล้วพาไปหน้า "ติดตามงาน" (ไม่แสดงเมื่อไม่มีงานค้าง) */
function TodoStrip() {
  const t = useAreaTodo(true);
  if (!t || t.total === 0) return null;
  const dmy = (x: string) => x.split("-").reverse().join("/");
  return (
    <Link href="/app/area-home" className="mb-3 flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 shadow-sm transition active:scale-[0.99]">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-500 text-[13px] font-bold text-white">{t.total}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-amber-950">มีงานรอคุณ {t.total} เรื่อง</span>
        <span className="block truncate text-[11px] text-amber-900">
          {[t.refund > 0 ? `คืนเงินรออนุมัติ ${t.refund}` : "", t.audit > 0 ? `ตรวจร้านเดือนนี้ เหลือ ${t.audit} ร้าน${t.auditCloses ? ` · ปิดรับ ${dmy(t.auditCloses)}` : ""}` : ""].filter(Boolean).join(" · ")}
        </span>
      </span>
      <Icon name="chevron_right" className="shrink-0 text-amber-700" style={{ fontSize: 20 }} />
    </Link>
  );
}

/* ---------- หน้า ---------- */
export function AreaPerfScreen() {
  const d = useOverview();
  if (!d) return <div className="py-16 text-center text-[12.5px] text-slate-400">กำลังโหลด…</div>;
  if (!d.ok) return <div className="py-16 text-center text-[12.5px] text-rose-600">{d.error === "forbidden" ? "หน้านี้สำหรับ Admin / หัวหน้า Area / Area / Coach" : d.error === "unauthenticated" ? "กรุณาเข้าสู่ระบบ" : d.error ?? "โหลดไม่สำเร็จ"}</div>;
  if (!d.stores.length) return <div className="py-16 text-center text-[12.5px] text-slate-400">ยังไม่มีร้านที่ดูแล</div>;
  return <Board d={d} />;
}

function Board({ d }: { d: Overview }) {
  const router = useRouter();
  const lastFull = Math.max(1, d.curMonth - 1);
  const [mode, setMode] = useState<Mode>("month");
  const [mon, setMon] = useState(lastFull);
  const v: View = mode === "ytd" ? { mode, f: 1, m: lastFull } : { mode, f: mon, m: mon };
  const pace = paceOf(v, d.curMonth);
  const [modelSel, setModelSel] = useState<string[]>([]);
  const [areaSel, setAreaSel] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [sort, setSort] = useState<Sort>("gap");
  const [hideOk, setHideOk] = useState(false);
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [drill, setDrill] = useState<Drill | null>(null);
  const [compact, setCompact] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const models = [...new Set(d.stores.map((s) => s.model))].sort();
  const areas = [...new Set(d.stores.map((s) => s.area))].sort((a, b) => a.localeCompare(b, "th"));
  const scoped = d.stores.filter((s) => (modelSel.length === 0 || modelSel.includes(s.model)) && (!areaSel || s.area === areaSel));
  const stores = scoped.filter((s) => picked.length === 0 || picked.includes(s.code));
  const filtered = modelSel.length > 0 || picked.length > 0 || !!areaSel;
  const single = stores.length === 1 ? stores[0].code : null;
  const openCode = openStore === null ? single : openStore || null;
  const tot = Object.fromEntries(KINDS.map((K) => [K.k, sum(stores.map((s) => cellOf(s, K.k, v)))])) as Record<Kind, C>;
  const worstPct = (s: Store) => worstOf(s, v);
  const behind = stores.filter((s) => tone(worstPct(s), pace) === "red");
  const groups = models.map((m) => {
    const all = stores.filter((s) => s.model === m);
    let list = all;
    if (hideOk) list = list.filter((s) => tone(worstPct(s), pace) !== "green");
    const lyScore = (s: Store) => KINDS.reduce((a, K) => a + (lyPct(cellOf(s, K.k, v)) ?? 0), 0);
    list = [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "th") : sort === "ly" ? lyScore(a) - lyScore(b) : (worstPct(a) ?? 999) - (worstPct(b) ?? 999)));
    return { m, all, list, c: Object.fromEntries(KINDS.map((K) => [K.k, sum(all.map((s) => cellOf(s, K.k, v)))])) as Record<Kind, C> };
  }).filter((g) => g.all.length > 0);
  const score = (g: (typeof groups)[number]) => KINDS.reduce((a, K) => a + (pct(g.c[K.k]) ?? 0), 0);
  const worstModel = [...groups].sort((a, b) => score(a) - score(b))[0]?.m;
  const goto = (id: string) => { setCollapsed((c) => ({ ...c, [id]: false })); setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };
  const [viewBusy, setViewBusy] = useState<string | null>(null);
  const [viewErr, setViewErr] = useState<string | null>(null);
  /** ดูในมุมร้านค้า (อ่านอย่างเดียว) ; ออกแล้วกลับมาหน้านี้ */
  const viewAsStore = async (code: string) => {
    setViewBusy(code); setViewErr(null);
    const r = await startViewAs("", { dealerCode: code, returnTo: "/app/area-perf" });
    if (r.ok) router.replace(r.href); else { setViewErr(r.error); setViewBusy(null); }
  };
  const period = mode === "month" ? `เดือน ${MONTHS_FULL[mon - 1]} ${d.year + 543}` : `สะสม ม.ค.–${MONTHS[lastFull - 1]} ${d.year + 543}`;
  const expectedOf = (x: Drill): C => {
    const names = x.g === "ทุกกลุ่ม" || x.kind === "design_intake" ? null : x.g;
    return sum(x.stores.map((s) => (names ? groupOf(s, x.kind, names, v) : cellOf(s, x.kind, v))));
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1100px] px-3 pb-20 pt-3 md:px-5">
      <TodoStrip />
      <header className="pb-3">
        <h1 className="text-[19px] font-bold text-[#231313]">ผลงาน</h1>
        <p className="mb-2 text-[12px] text-slate-500">{d.role === "admin" ? "ทุกร้าน" : d.role === "area_head" ? "ทุก Area" : "ร้านที่ดูแล"} · {stores.length}{filtered ? ` จาก ${d.stores.length}` : ""} ร้าน · {period} · ข้อมูล ณ {d.generatedAt.slice(0, 10)}</p>
        <div className="max-w-xl"><PeriodBar d={d} mode={mode} mon={mon} lastFull={lastFull} onMonth={(m) => { setMode("month"); setMon(m); setOpenStore(null); }} onYtd={() => { setMode("ytd"); setOpenStore(null); }} /></div>
        {mode === "month" && mon === d.curMonth && mon !== lastFull && <p className="mt-1.5 text-[10.5px] text-slate-400">เดือนปัจจุบัน ยังไม่ครบเดือน · เทียบตามวันที่ผ่านมา</p>}
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[11px] text-slate-400">โมเดลร้าน</span>
            {models.map((m) => { const on = modelSel.includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => { setModelSel(on ? modelSel.filter((x) => x !== m) : [...modelSel, m]); setPicked([]); setOpenStore(null); }} className={cn("shrink-0 rounded-full px-3 py-1 text-[11.5px] font-semibold ring-1", on ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{m}</button>; })}
            {areas.length > 1 && <select aria-label="Area" value={areaSel} onChange={(e) => { setAreaSel(e.target.value); setPicked([]); setOpenStore(null); }} className="ml-1 max-w-[180px] shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11.5px] font-semibold"><option value="">ทุก Area</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>}
          </div>
          <div className="flex max-w-xl items-center gap-2">
            <button type="button" onClick={() => setPicker(true)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-left text-[12px] ring-1 ring-slate-200"><Icon name="storefront" className="shrink-0 text-slate-400" style={{ fontSize: 17 }} /><span className="truncate font-semibold text-slate-700">{picked.length === 0 ? `ร้านทั้งหมด (${stores.length})` : picked.length === 1 ? d.stores.find((s) => s.code === picked[0])?.name : `เลือก ${picked.length} ร้าน`}</span><Icon name="expand_more" className="ml-auto shrink-0 text-slate-400" style={{ fontSize: 17 }} /></button>
            {filtered && <button type="button" onClick={() => { setModelSel([]); setPicked([]); setAreaSel(""); setOpenStore(null); }} className="shrink-0 rounded-xl px-2 py-2 text-[11.5px] font-bold text-[#d32029]">ล้าง</button>}
          </div>
          <button type="button" onClick={() => single && viewAsStore(single)} disabled={!single || viewBusy !== null} className={cn("flex w-full max-w-xl items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12.5px] font-bold transition", single ? "bg-[#d32029] text-white shadow-sm hover:-translate-y-0.5 disabled:opacity-60" : "bg-slate-100 text-slate-400")}>
            <Icon name="visibility" style={{ fontSize: 17 }} />
            {viewBusy ? "กำลังเปิด…" : single ? `ดูในมุมร้านค้า · ${stores[0].name} (อ่านอย่างเดียว)` : "ดูในมุมร้านค้า · เลือกร้านเดียวก่อน"}
          </button>
        </div>
      </header>

      {viewErr && <p role="alert" className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700 ring-1 ring-rose-200">{viewErr}</p>}
      <div ref={sentinel} className="h-px" />
      <div className={cn("fixed inset-x-0 top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur transition-all lg:pl-64", compact ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0")}>
        <div className="mx-auto max-w-[1100px]">
          <div className="flex gap-3">
            {KINDS.map((K) => { const p = pct(tot[K.k]); return (
              <div key={K.k} className="min-w-0 flex-1"><div className="flex items-baseline justify-between gap-1"><span className="truncate text-[11px] font-semibold text-slate-500">{K.short}</span><b className={cn("text-[13px]", TONE[tone(p, pace)].txt)}>{p ?? "–"}%</b></div><Bar p={p} pace={pace} h="h-1.5" /></div>
            ); })}
          </div>
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto">{groups.map((g) => <button key={g.m} onClick={() => goto(g.m)} className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{g.m} <span className="text-slate-400">{g.all.length}</span></button>)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
        {KINDS.map((K, i) => <div key={K.k} className={cn("min-w-0", i === 2 && "col-span-2 md:col-span-1")}><Summary K={K} c={tot[K.k]} pace={pace} onOpen={() => setDrill({ stores, kind: K.k, g: "ทุกกลุ่ม" })} /></div>)}
      </div>
      <p className="mt-1.5 text-[10.5px] text-slate-400">ขีดดำบนแถบ = ควรถึง {pace}% {pace === 100 ? "(ครบแล้ว)" : "ตามวันของเดือน"} · ▲▼ = เทียบ{mode === "month" ? "เดือนเดียวกันปีก่อน" : "ช่วงเดียวกันปีก่อน"} · ไม่รวม VAT</p>

      {behind.length > 0 && (
        <section className="mt-3 rounded-2xl bg-rose-50 p-3 ring-1 ring-rose-200">
          <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-rose-900"><Icon name="support" style={{ fontSize: 17 }} />ต้องช่วยก่อน {behind.length} ร้าน <span className="font-normal text-rose-700">· ต่ำกว่าที่ควรถึงมากกว่า 12 จุด</span></p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">{behind.slice(0, 8).map((s) => <button key={s.code} onClick={() => { setCollapsed((c) => ({ ...c, [s.model]: false })); setOpenStore(s.code); setTimeout(() => document.getElementById(`s-${s.code}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80); }} className="rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-rose-700 ring-1 ring-rose-200">{s.name}</button>)}{behind.length > 8 && <span className="px-1 py-1 text-[11px] text-rose-700">และอีก {behind.length - 8} ร้าน</span>}</div>
        </section>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-slate-500">เรียง</span>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-slate-200 bg-white px-2 py-1"><option value="gap">ต่ำกว่าเป้าก่อน</option><option value="ly">ห่างปีก่อนมากสุด</option><option value="name">ชื่อร้าน</option></select>
        <label className="ml-auto flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={hideOk} onChange={(e) => setHideOk(e.target.checked)} className="h-4 w-4 accent-[#d32029]" />ซ่อนร้านที่ถึงเป้าแล้ว</label>
      </div>

      <div className="mt-2 grid items-start gap-3 lg:grid-cols-2">
        {groups.map((g) => {
          const isOpen = collapsed[g.m] === undefined ? (g.m === worstModel || stores.length <= 3) : !collapsed[g.m];
          return (
            <section key={g.m} ref={(el) => { refs.current[g.m] = el; }} className="scroll-mt-24 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
              <button type="button" onClick={() => setCollapsed((c) => ({ ...c, [g.m]: isOpen }))} className="flex w-full items-center gap-3 px-3.5 py-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><b className="text-[14px] text-slate-900">{g.m}</b><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] text-slate-500">{g.all.length} ร้าน</span>{g.m === worstModel && groups.length > 1 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-600">ต่ำสุดในพื้นที่</span>}</span>
                  <span className="mt-1.5 grid grid-cols-3 gap-2.5">
                    {KINDS.map((K) => { const c = g.c[K.k], p = pct(c); return (
                      <span key={K.k}><span className="block truncate text-[10px] text-slate-400">{K.short} {fmt(c.act, K.unit)}</span><span className="flex items-baseline justify-between text-[10.5px]"><b className={TONE[tone(p, pace)].txt}>{p ?? "–"}%</b><Delta v={lyPct(c)} /></span><Bar p={p} pace={pace} h="h-1.5" /></span>
                    ); })}
                  </span>
                </span>
                <Icon name={isOpen ? "expand_less" : "expand_more"} className="text-slate-400" />
              </button>
              {isOpen && (
                <ul className="border-t border-slate-100">
                  {g.list.length === 0 && <li className="px-3.5 py-4 text-center text-[12px] text-slate-400">ทุกร้านถึงเป้าแล้ว ✓</li>}
                  {g.list.map((s) => <div id={`s-${s.code}`} key={s.code} className="scroll-mt-32"><StoreRow s={s} d={d} v={v} pace={pace} open={openCode === s.code} onToggle={() => setOpenStore(openCode === s.code ? "" : s.code)} onDrill={setDrill} /></div>)}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      <p className="mt-4 text-center text-[11px] text-slate-400">เป้าไม่รวม VAT · Solution = LHS/Rudy + BA · สินค้า = Retail · ร้านที่ไม่มีเป้าแสดง &quot;ไม่มีเป้า&quot; (ไม่นับเป็น 0%) · เฉพาะร้าน Housing Expert / SCG Home ที่ยังเป็นตัวแทน</p>

      {picker && (
        <Sheet title="เลือกร้าน" sub="เลือกได้หลายร้าน (ไม่เลือก = ทั้งหมด)" onClose={() => setPicker(false)}>
          <div className="mb-2 flex gap-2 text-[11.5px] font-bold"><button type="button" onClick={() => setPicked([])} className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">ล้างที่เลือก</button><button type="button" onClick={() => setPicked(scoped.map((s) => s.code))} className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">เลือกทั้งหมดที่แสดง</button></div>
          {models.filter((m) => scoped.some((s) => s.model === m)).map((m) => (
            <div key={m} className="mb-2"><p className="mb-1 text-[11px] font-bold text-slate-500">{m}</p>
              <ul>{scoped.filter((s) => s.model === m).map((s) => { const on = picked.includes(s.code); return <li key={s.code}><label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-slate-50"><input type="checkbox" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== s.code) : [...picked, s.code])} className="h-4 w-4 accent-[#d32029]" /><span className="text-[12.5px] text-slate-800">{s.name}</span><span className="text-[10.5px] text-slate-400">{s.code}</span></label></li>; })}</ul>
            </div>
          ))}
          <button type="button" onClick={() => { setPicker(false); setOpenStore(null); }} className="mt-1 w-full rounded-xl bg-[#d32029] py-2.5 text-[13px] font-bold text-white">ดูผล {picked.length > 0 ? `${picked.length} ร้าน` : "ทุกร้าน"}</button>
        </Sheet>
      )}
      <BottomNav active="perf" />
      {drill && <DrillSheet d={drill} v={v} year={d.year} expected={expectedOf(drill)} onClose={() => setDrill(null)} />}
    </div>
  );
}
