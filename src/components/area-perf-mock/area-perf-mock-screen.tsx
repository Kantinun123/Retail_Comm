"use client";
/* Mock: ผลงานของ Area — "กระดานร้านของฉัน"
   เป้า Solution + สินค้า ของแต่ละร้านที่ดูแล เทียบปีก่อน แยกตามโมเดลร้าน · แถบสรุปติดหัวจอ · แถวร้านกางดูรายกลุ่ม/แนวโน้มได้
   ข้อมูลตัวอย่างทั้งหมด (ชื่อร้านสมมุติ) — วันที่ตรึง 16 ธ.ค. 69 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

const TODAY = { y: 2026, m: 12, d: 16, dim: 31 };
const PACE_MONTH = Math.round((TODAY.d / TODAY.dim) * 100);

const MODELS = ["Housing Expert", "SCG Home", "GT"] as const;
type Model = (typeof MODELS)[number];
type Mode = "month" | "ytd";
type Sort = "gap" | "name" | "ly";
const SVC_G = ["ROOF SERVICE", "Qchang", "SMART SOLUTION"];
const PROD_G = ["ROOF", "ROOF C&W ACCESSORIES", "CW", "LANDSCAPE", "SFG", "WINDSOR"];
const AREAS = ["Area ก", "Area ข", "Area ค"];

interface Cell { act: number; tg: number; ly: number }
/** ข้อมูลรายเดือน ม.ค.–ธ.ค. (เดือนปัจจุบัน = ทำได้ตามวันที่ผ่านมา เดือนอนาคตไม่มีข้อมูล) */
interface Store { code: string; name: string; model: Model; svc: Cell[]; prod: Cell[]; svcG: Record<string, Cell>[]; prodG: Record<string, Cell>[] }

/* ตัวสุ่มคงที่ (ผลเหมือนเดิมทุกครั้งที่เปิด) */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function makeStore(area: number, i: number, model: Model): Store {
  const r = rng(area * 977 + i * 131 + 7);
  const series = (tgBase: number, bias: number): Cell[] => Array.from({ length: 12 }, (_, k) => {
    const m = k + 1;
    if (m > TODAY.m) return { act: 0, tg: tgBase * (0.9 + r() * 0.3), ly: 0 };
    const tg = tgBase * (0.85 + r() * 0.35) * (m >= 10 ? 1.15 : 1);
    const part = m === TODAY.m ? TODAY.d / TODAY.dim : 1;
    const act = tg * part * Math.max(0.35, bias + (r() - 0.5) * 0.45);
    return { act, tg, ly: act * (0.78 + r() * 0.45) };
  });
  const bias = 0.7 + r() * 0.5;
  const svc = series(250000 + r() * 900000, bias);
  const prod = series(1500000 + r() * 3500000, 0.75 + r() * 0.5);
  const split = (cells: Cell[], names: string[]) => {
    const w = names.map(() => 0.3 + r());
    const sum = w.reduce((x, y) => x + y, 0);
    return cells.map((c) => Object.fromEntries(names.map((n, k) => { const sh = w[k] / sum, jit = 0.7 + r() * 0.7; return [n, { act: c.act * sh * jit, tg: c.tg * sh, ly: c.ly * sh * (0.8 + r() * 0.4) }]; })));
  };
  return { code: `5${100000 + area * 1000 + i}`, name: `ร้านตัวอย่าง ${String.fromCharCode(65 + area)}${String(i + 1).padStart(2, "0")}`, model, svc, prod, svcG: split(svc, SVC_G), prodG: split(prod, PROD_G) };
}
const DATA: Record<string, Store[]> = Object.fromEntries(AREAS.map((a, ai) => {
  const counts: Record<Model, number> = { "Housing Expert": 5 + (ai % 2), "SCG Home": 3 + (ai === 1 ? 1 : 0), GT: ai === 2 ? 2 : 1 };
  const list: Store[] = [];
  MODELS.forEach((m) => { for (let k = 0; k < counts[m]; k++) list.push(makeStore(ai, list.length, m)); });
  return [a, list];
}));

/** มุมมอง: เดือนเดียว หรือ สะสม ม.ค. ถึงเดือนที่เลือก */
interface View { mode: Mode; m: number }
const cellOf = (cs: Cell[], v: View): Cell => (v.mode === "month" ? cs[v.m - 1] : sumCell(cs.slice(0, v.m)));
const groupOf = (gs: Record<string, Cell>[], v: View, n: string): Cell => (v.mode === "month" ? gs[v.m - 1][n] : sumCell(gs.slice(0, v.m).map((g) => g[n])));
const paceOf = (v: View) => (v.mode === "month" ? (v.m < TODAY.m ? 100 : PACE_MONTH) : Math.round(((v.m - 1 + (v.m < TODAY.m ? 1 : TODAY.d / TODAY.dim)) / 12) * 100));
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const pct = (c: Cell) => (c.tg > 0 ? Math.round((c.act / c.tg) * 100) : null);
const ly = (c: Cell) => (c.ly > 0 ? Math.round((c.act / c.ly - 1) * 100) : null);
const sumCell = (cs: Cell[]): Cell => ({ act: cs.reduce((a, c) => a + c.act, 0), tg: cs.reduce((a, c) => a + c.tg, 0), ly: cs.reduce((a, c) => a + c.ly, 0) });
const mil = (v: number) => (Math.abs(v) >= 1e6 ? `฿${(v / 1e6).toFixed(2)}M` : `฿${Math.round(v / 1e3).toLocaleString("th-TH")}K`);
const tone = (p: number | null, pace: number) => (p === null ? "slate" : p >= pace ? "green" : p >= pace - 12 ? "amber" : "red");
const TONE = { green: { bar: "bg-emerald-500", txt: "text-emerald-700", dot: "bg-emerald-500", soft: "bg-emerald-50" }, amber: { bar: "bg-amber-400", txt: "text-amber-700", dot: "bg-amber-400", soft: "bg-amber-50" }, red: { bar: "bg-rose-500", txt: "text-rose-700", dot: "bg-rose-500", soft: "bg-rose-50" }, slate: { bar: "bg-slate-300", txt: "text-slate-400", dot: "bg-slate-300", soft: "bg-slate-50" } };

function Bar({ p, pace, h = "h-2" }: { p: number | null; pace: number; h?: string }) {
  const w = Math.max(0, Math.min(100, p ?? 0));
  return (
    <div className={cn("relative rounded-full bg-slate-100", h)}>
      <div className={cn("h-full rounded-full transition-all", TONE[tone(p, pace)].bar)} style={{ width: `${w}%` }} />
      <div className="absolute -top-0.5 -bottom-0.5 w-[2px] rounded bg-slate-700/70" style={{ left: `${Math.min(99, pace)}%` }} title={`ควรถึง ${pace}%`} />
    </div>
  );
}
function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="text-[10.5px] text-slate-300">–</span>;
  return <span className={cn("text-[10.5px] font-semibold", v >= 0 ? "text-emerald-600" : "text-rose-600")}>{v >= 0 ? "▲" : "▼"} {Math.abs(v)}%</span>;
}
function Spark({ v, color }: { v: number[]; color: string }) {
  const max = Math.max(...v, 100), min = Math.min(...v, 0);
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${100 - ((x - min) / (max - min)) * 100}`).join(" ");
  const y100 = 100 - ((100 - min) / (max - min)) * 100;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-10 w-full">
      <line x1="0" x2="100" y1={y100} y2={y100} stroke="#cbd5e1" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Summary({ title, icon, c, pace, compact }: { title: string; icon: string; c: Cell; pace: number; compact: boolean }) {
  const p = pct(c);
  const t = TONE[tone(p, pace)];
  if (compact) {
    return (
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-1"><span className="truncate text-[11px] font-semibold text-slate-500">{title}</span><b className={cn("text-[13px]", t.txt)}>{p ?? "–"}%</b></div>
        <Bar p={p} pace={pace} h="h-1.5" />
      </div>
    );
  }
  return (
    <div className="min-w-0 flex-1 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
      <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-600"><Icon name={icon} style={{ fontSize: 16 }} />{title}</div>
      <p className="mt-1.5 text-[24px] font-bold leading-none text-slate-900">{mil(c.act)}</p>
      <p className="mt-1 text-[11px] text-slate-500">เป้า {mil(c.tg)} · <b className={t.txt}>{p ?? "–"}%</b></p>
      <div className="mt-2"><Bar p={p} pace={pace} /></div>
      <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-400"><span>ปีก่อน {mil(c.ly)}</span><Delta v={ly(c)} /></div>
    </div>
  );
}

function StoreRow({ s, v, open, onToggle, pace }: { s: Store; v: View; open: boolean; onToggle: () => void; pace: number }) {
  const ps = pct(cellOf(s.svc, v)), pp = pct(cellOf(s.prod, v));
  const worst = [ps, pp].filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null;
  const dot = TONE[tone(worst, pace)].dot;
  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-slate-50">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dot)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-slate-800">{s.name}</span>
          <span className="mt-1.5 grid grid-cols-2 gap-3">
            {([["Solution", cellOf(s.svc, v), ps], ["สินค้า", cellOf(s.prod, v), pp]] as const).map(([l, c, p]) => (
              <span key={l} className="block">
                <span className="flex items-baseline justify-between text-[10.5px]"><span className="text-slate-400">{l}</span><span><b className={TONE[tone(p, pace)].txt}>{p ?? "ไม่มีเป้า"}{p !== null && "%"}</b> <Delta v={ly(c)} /></span></span>
                <Bar p={p} pace={pace} h="h-1.5" />
              </span>
            ))}
          </span>
        </span>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-slate-300" />
      </button>
      {open && (
        <div className="space-y-3 bg-slate-50/70 px-3.5 pb-3.5 pt-1">
          {([["Solution (งานบริการ)", SVC_G, s.svcG, s.svc, "#e11d48"], ["สินค้า (Retail 6 กลุ่ม)", PROD_G, s.prodG, s.prod, "#0ea5e9"]] as const).map(([t, names, g, ser, col]) => (
            <div key={t}>
              <p className="mb-1 text-[11px] font-bold text-slate-600">{t}</p>
              <ul className="space-y-1.5">
                {names.map((n) => { const c = groupOf(g, v, n), p = pct(c); return (
                  <li key={n}>
                    <div className="flex items-baseline justify-between text-[11.5px]"><span className="text-slate-600">{n}</span><span className="text-slate-500"><b className="text-slate-800">{mil(c.act)}</b> / {mil(c.tg)} · <b className={TONE[tone(p, pace)].txt}>{p}%</b> <Delta v={ly(c)} /></span></div>
                    <Bar p={p} pace={pace} h="h-1.5" />
                  </li>
                ); })}
              </ul>
              <p className="mt-2 text-[10.5px] text-slate-400">% ของเป้ารายเดือน ม.ค.–{MONTHS[TODAY.m - 1]} (เส้นปะ = 100%)</p>
              <Spark v={ser.slice(0, TODAY.m).map((c) => Math.round((c.act / Math.max(1, c.tg)) * 100))} color={col} />
            </div>
          ))}
          <button type="button" className="w-full rounded-xl bg-white py-2 text-[12px] font-bold text-[#d32029] ring-1 ring-[#d32029]/30">ดูรายงานร้านนี้ →</button>
        </div>
      )}
    </li>
  );
}

export function AreaPerfMockScreen() {
  const [area, setArea] = useState(AREAS[0]);
  const [mode, setMode] = useState<Mode>("month");
  const [mon, setMon] = useState(TODAY.m);
  const view: View = { mode, m: mon };
  const [sort, setSort] = useState<Sort>("gap");
  const [hideOk, setHideOk] = useState(false);
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [compact, setCompact] = useState(false);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    const f = () => setCompact(window.scrollY > 180);
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const pace = paceOf(view);
  const stores = DATA[area];
  const tot = useMemo(() => ({ svc: sumCell(stores.map((s) => cellOf(s.svc, { mode, m: mon }))), prod: sumCell(stores.map((s) => cellOf(s.prod, { mode, m: mon }))) }), [stores, mode, mon]);
  const worstPct = (s: Store) => Math.min(pct(cellOf(s.svc, view)) ?? 999, pct(cellOf(s.prod, view)) ?? 999);
  const behind = stores.filter((s) => tone(worstPct(s) === 999 ? null : worstPct(s), pace) === "red");
  const groups = MODELS.map((m) => {
    let list = stores.filter((s) => s.model === m);
    const all = list;
    if (hideOk) list = list.filter((s) => tone(worstPct(s) === 999 ? null : worstPct(s), pace) !== "green");
    list = [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "th") : sort === "ly" ? (ly(cellOf(a.prod, view)) ?? 0) + (ly(cellOf(a.svc, view)) ?? 0) - ((ly(cellOf(b.prod, view)) ?? 0) + (ly(cellOf(b.svc, view)) ?? 0)) : worstPct(a) - worstPct(b)));
    return { m, list, all, svc: sumCell(all.map((s) => cellOf(s.svc, view))), prod: sumCell(all.map((s) => cellOf(s.prod, view))) };
  }).filter((g) => g.all.length > 0);
  const worstModel = [...groups].sort((a, b) => (pct(a.svc) ?? 0) + (pct(a.prod) ?? 0) - ((pct(b.svc) ?? 0) + (pct(b.prod) ?? 0)))[0]?.m;
  const goto = (id: string, openIt = false) => { if (openIt) setCollapsed((c) => ({ ...c, [id]: false })); setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  return (
    <div className="min-h-screen bg-[#f7f4f4] pb-16">
      <div className="z-40 border-b border-amber-200 bg-amber-50/95 px-3 py-2 text-[12px]">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2"><b className="text-amber-800">MOCK · ผลงานของ Area (กระดานร้านของฉัน)</b><span className="ml-auto text-amber-700">ข้อมูลตัวอย่าง · ตรึงวันที่ 16 ธ.ค. 69</span></div>
        <div className="mx-auto mt-1.5 flex max-w-3xl gap-1.5 overflow-x-auto pb-0.5">{AREAS.map((a) => <button key={a} onClick={() => { setArea(a); setOpenStore(null); }} className={cn("shrink-0 rounded-full px-3 py-1 font-semibold", area === a ? "bg-amber-500 text-white" : "bg-white text-amber-800 ring-1 ring-amber-200")}>ดูในฐานะ {a}</button>)}</div>
      </div>

      <div className="mx-auto max-w-3xl px-3">
        <header className="py-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1"><h1 className="text-[19px] font-bold text-[#231313]">ผลงาน</h1><p className="text-[12px] text-slate-500">{area} · {stores.length} ร้านที่ดูแล · {mode === "month" ? `เดือน ${MONTHS[mon - 1]} 69` : `สะสม ม.ค.–${MONTHS[mon - 1]} 69`}</p></div>
            <div className="flex rounded-full bg-white p-0.5 ring-1 ring-slate-200">{([["month", "รายเดือน"], ["ytd", "สะสมปี"]] as const).map(([k, t]) => <button key={k} onClick={() => setMode(k)} className={cn("rounded-full px-3.5 py-1.5 text-[12px] font-bold", mode === k ? "bg-slate-900 text-white" : "text-slate-500")}>{t}</button>)}</div>
          </div>
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1" aria-label="เลือกเดือน">
            {MONTHS.map((t, i) => {
              const m = i + 1, future = m > TODAY.m;
              return <button key={t} disabled={future} onClick={() => { setMon(m); setOpenStore(null); }} className={cn("shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1", mon === m ? "bg-[#d32029] text-white ring-[#d32029]" : future ? "bg-slate-50 text-slate-300 ring-slate-100" : "bg-white text-slate-600 ring-slate-200")}>{t}{m === TODAY.m && <span className={cn("ml-1 text-[9.5px]", mon === m ? "text-red-100" : "text-slate-400")}>ล่าสุด</span>}</button>;
            })}
          </div>
          {mon < TODAY.m && <p className="mt-1 text-[10.5px] text-slate-400">เดือนที่ครบแล้ว: ควรถึง 100% ของเป้า · เดือนล่าสุดเทียบตามวันที่ผ่านมา</p>}
        </header>

        {/* แถบสรุปย่อ ติดหัวจอเมื่อเลื่อนลง (ตัวเต็มอยู่ด้านล่างของหัวหน้า) */}
        <div className={cn("fixed inset-x-0 top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur transition-all", compact ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0")}>
          <div className="mx-auto max-w-3xl">
            <div className="flex gap-3">
              <Summary title="Solution" icon="home_repair_service" c={tot.svc} pace={pace} compact />
              <Summary title="สินค้า" icon="inventory_2" c={tot.prod} pace={pace} compact />
            </div>
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto">
              {groups.map((g) => <button key={g.m} onClick={() => goto(g.m, true)} className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{g.m} <span className="text-slate-400">{g.all.length}</span></button>)}
            </div>
          </div>
        </div>

        <div className="flex gap-2.5">
          <Summary title="Solution" icon="home_repair_service" c={tot.svc} pace={pace} compact={false} />
          <Summary title="สินค้า" icon="inventory_2" c={tot.prod} pace={pace} compact={false} />
        </div>
        <p className="mt-1.5 text-[10.5px] text-slate-400">ขีดดำบนแถบ = ควรถึง {pace}% {mon < TODAY.m ? "(เดือนที่ครบแล้ว)" : `ตามวันของ${mode === "month" ? "เดือน" : "ปี"}`} · ▲▼ = เทียบ{mode === "month" ? "เดือนเดียวกันปีก่อน" : "ช่วงเดียวกันปีก่อน"}</p>
        <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
          {groups.map((g) => <button key={g.m} onClick={() => goto(g.m, true)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-600 ring-1 ring-slate-200">{g.m} <span className="text-slate-400">{g.all.length}</span></button>)}
        </div>
        {behind.length > 0 && (
          <section className="mt-3 rounded-2xl bg-rose-50 p-3 ring-1 ring-rose-200">
            <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-rose-900"><Icon name="support" style={{ fontSize: 17 }} />ต้องช่วยก่อน {behind.length} ร้าน <span className="font-normal text-rose-700">· ต่ำกว่าที่ควรถึงมากกว่า 12 จุด</span></p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{behind.slice(0, 5).map((s) => <button key={s.code} onClick={() => { setCollapsed((c) => ({ ...c, [s.model]: false })); setOpenStore(s.code); setTimeout(() => document.getElementById(`s-${s.code}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80); }} className="rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-rose-700 ring-1 ring-rose-200">{s.name}</button>)}</div>
          </section>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-slate-500">เรียง</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-slate-200 bg-white px-2 py-1"><option value="gap">ต่ำกว่าเป้าก่อน</option><option value="ly">ห่างปีก่อนมากสุด</option><option value="name">ชื่อร้าน</option></select>
          <label className="ml-auto flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={hideOk} onChange={(e) => setHideOk(e.target.checked)} className="h-4 w-4 accent-[#d32029]" />ซ่อนร้านที่ถึงเป้าแล้ว</label>
        </div>

        <div className="mt-2 space-y-3">
          {groups.map((g) => {
            const isOpen = collapsed[g.m] === undefined ? g.m === worstModel : !collapsed[g.m];
            const sp = pct(g.svc), pp = pct(g.prod);
            return (
              <section key={g.m} ref={(el) => { refs.current[g.m] = el; }} className="scroll-mt-24 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
                <button type="button" onClick={() => setCollapsed((c) => ({ ...c, [g.m]: isOpen }))} className="flex w-full items-center gap-3 px-3.5 py-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><b className="text-[14px] text-slate-900">{g.m}</b><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] text-slate-500">{g.all.length} ร้าน</span>{g.m === worstModel && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-600">ต่ำสุดในพื้นที่</span>}</span>
                    <span className="mt-1.5 grid grid-cols-2 gap-3">
                      {([["Solution", sp, g.svc], ["สินค้า", pp, g.prod]] as const).map(([l, p, c]) => (
                        <span key={l}><span className="flex items-baseline justify-between text-[10.5px]"><span className="text-slate-400">{l} {mil(c.act)}</span><span><b className={TONE[tone(p, pace)].txt}>{p ?? "–"}%</b> <Delta v={ly(c)} /></span></span><Bar p={p} pace={pace} h="h-1.5" /></span>
                      ))}
                    </span>
                  </span>
                  <Icon name={isOpen ? "expand_less" : "expand_more"} className="text-slate-400" />
                </button>
                {isOpen && (
                  <ul className="border-t border-slate-100">
                    {g.list.length === 0 && <li className="px-3.5 py-4 text-center text-[12px] text-slate-400">ทุกร้านถึงเป้าแล้ว ✓</li>}
                    {g.list.map((s) => <div id={`s-${s.code}`} key={s.code} className="scroll-mt-32"><StoreRow s={s} v={view} pace={pace} open={openStore === s.code} onToggle={() => setOpenStore(openStore === s.code ? null : s.code)} /></div>)}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-400">เป้าไม่รวม VAT · Solution = LHS/Rudy + BA · สินค้า = Retail 6 กลุ่ม · ร้านที่ไม่มีเป้าแสดง &quot;ไม่มีเป้า&quot; (ไม่นับเป็น 0%)</p>
      </div>
    </div>
  );
}