"use client";
/* Mock: ผลงานของ Area — "กระดานร้านของฉัน"
   เป้า Solution + สินค้า ของแต่ละร้านที่ดูแล เทียบปีก่อน แยกตามโมเดลร้าน · แถบสรุปติดหัวจอ · แถวร้านกางดูรายกลุ่ม/แนวโน้มได้
   ข้อมูลตัวอย่างทั้งหมด (ชื่อร้านสมมุติ) — วันที่ตรึง 16 ธ.ค. 69 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

const TODAY = { y: 2026, m: 12, d: 16, dim: 31 };
const PACE_MONTH = Math.round((TODAY.d / TODAY.dim) * 100);

const MODELS = ["Housing Expert", "SCG Home", "GT"] as const;
type Model = (typeof MODELS)[number];
type Mode = "month" | "ytd";
type Sort = "gap" | "name" | "ly";
type Device = "mobile" | "web";
type Unit = "baht" | "job";
const SVC_G = ["ROOF SERVICE", "Qchang", "SMART SOLUTION"];
const PROD_G = ["ROOF", "ROOF C&W ACCESSORIES", "CW", "LANDSCAPE", "SFG", "WINDSOR"];
const INT_G = ["แบบ M", "แบบ S"];
const AREAS = ["Area ก", "Area ข", "Area ค"];

interface Cell { act: number; tg: number; ly: number }
/** ข้อมูลรายเดือน ม.ค.–ธ.ค. (เดือนปัจจุบัน = ทำได้ตามวันที่ผ่านมา เดือนอนาคตไม่มีข้อมูล) */
interface Store { code: string; name: string; model: Model; svc: Cell[]; prod: Cell[]; intake: Cell[]; intakeG: Record<string, Cell>[]; svcG: Record<string, Cell>[]; prodG: Record<string, Cell>[] }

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
  const intake = series(6 + r() * 26, 0.7 + r() * 0.55).map((c) => ({ act: Math.round(c.act), tg: Math.max(1, Math.round(c.tg)), ly: Math.round(c.ly) }));
  const split = (cells: Cell[], names: string[]) => {
    const w = names.map(() => 0.3 + r());
    const sum = w.reduce((x, y) => x + y, 0);
    return cells.map((c) => Object.fromEntries(names.map((n, k) => { const sh = w[k] / sum, jit = 0.7 + r() * 0.7; return [n, { act: c.act * sh * jit, tg: c.tg * sh, ly: c.ly * sh * (0.8 + r() * 0.4) }]; })));
  };
  return { code: `5${100000 + area * 1000 + i}`, name: `ร้านตัวอย่าง ${String.fromCharCode(65 + area)}${String(i + 1).padStart(2, "0")}`, model, svc, prod, intake, intakeG: split(intake, INT_G), svcG: split(svc, SVC_G), prodG: split(prod, PROD_G) };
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
const MONTHS_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
/** เดือนที่ครบล่าสุด (ค่าเริ่มต้น เหมือนหน้าหลักของร้านค้า) ; สะสมปี = ถึงเดือนนี้ */
const LAST_FULL = TODAY.m - 1;

/** ตัวเลือกช่วงเวลา: หน้าตาเดียวกับหน้าหลักของร้านค้า (เดือน ▾ | สะสมปี) */
function PeriodBar({ mode, mon, onMonth, onYtd }: { mode: Mode; mon: number; onMonth: (m: number) => void; onYtd: () => void }) {
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <div className="grid grid-cols-[1.35fr_1fr] gap-1 rounded-2xl bg-slate-200/80 p-1" role="group" aria-label="ช่วงเวลาที่แสดง">
        <button type="button" onClick={() => (mode === "month" ? setSheet(true) : onMonth(mon))} aria-pressed={mode === "month"} className={cn("flex min-w-0 items-center gap-1.5 rounded-xl px-3 py-2 text-left transition", mode === "month" ? "bg-white shadow-sm" : "hover:bg-white/50")}>
          <Icon name="calendar_month" className={mode === "month" ? "text-[#d32029]" : "text-slate-400"} style={{ fontSize: 17 }} />
          <span className={cn("truncate text-[12.5px] font-bold", mode === "month" ? "text-slate-900" : "text-slate-500")}>เดือน {MONTHS[mon - 1]} 2569</span>
          {mode === "month" && mon === LAST_FULL && <span className="shrink-0 text-[9.5px] text-slate-400">ครบล่าสุด</span>}
          <Icon name="expand_more" className="ml-auto shrink-0 text-slate-400" style={{ fontSize: 17 }} />
        </button>
        <button type="button" onClick={onYtd} aria-pressed={mode === "ytd"} className={cn("flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-[12.5px] font-bold transition", mode === "ytd" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/50")}>
          สะสมปี 2569{mode === "ytd" && <span className="text-[9.5px] font-normal text-slate-400">ถึง {MONTHS[LAST_FULL - 1]}</span>}
        </button>
      </div>
      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center" onClick={() => setSheet(false)}>
          <div role="dialog" aria-modal="true" aria-label="เลือกเดือน" className="max-h-[75vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between"><h3 className="text-[16px] font-bold text-slate-900">เลือกเดือน</h3><button type="button" onClick={() => setSheet(false)} aria-label="ปิด" className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
            <ul className="space-y-1.5">
              {Array.from({ length: TODAY.m }, (_, i) => TODAY.m - i).map((m) => (
                <li key={m}>
                  <button type="button" onClick={() => { onMonth(m); setSheet(false); }} aria-pressed={m === mon && mode === "month"} className={cn("flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition", m === mon && mode === "month" ? "border-[#d32029] bg-red-50/50" : "border-slate-100 hover:bg-slate-50")}>
                    <span className="min-w-0 flex-1"><span className={cn("block text-[13px] font-bold", m === mon && mode === "month" ? "text-[#a11119]" : "text-slate-900")}>{MONTHS_FULL[m - 1]} 2569</span><span className="block text-[10px] text-slate-400">{m === TODAY.m ? "เดือนปัจจุบัน · ยังไม่ครบเดือน" : m === LAST_FULL ? "ครบล่าสุด (ค่าเริ่มต้น)" : "ข้อมูลครบ"}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
const pct = (c: Cell) => (c.tg > 0 ? Math.round((c.act / c.tg) * 100) : null);
const ly = (c: Cell) => (c.ly > 0 ? Math.round((c.act / c.ly - 1) * 100) : null);
const sumCell = (cs: Cell[]): Cell => ({ act: cs.reduce((a, c) => a + c.act, 0), tg: cs.reduce((a, c) => a + c.tg, 0), ly: cs.reduce((a, c) => a + c.ly, 0) });
const fmt = (v: number, u: Unit) => (u === "job" ? `${Math.round(v).toLocaleString("th-TH")} แบบ` : mil(v));
const mil = (v: number) => (Math.abs(v) >= 1e6 ? `฿${(v / 1e6).toFixed(2)}M` : `฿${Math.round(v / 1e3).toLocaleString("th-TH")}K`);
const tone = (p: number | null, pace: number) => (p === null ? "slate" : p >= pace ? "green" : p >= pace - 12 ? "amber" : "red");
const TONE = { green: { bar: "bg-emerald-500", txt: "text-emerald-700", dot: "bg-emerald-500", soft: "bg-emerald-50" }, amber: { bar: "bg-amber-400", txt: "text-amber-700", dot: "bg-amber-400", soft: "bg-amber-50" }, red: { bar: "bg-rose-500", txt: "text-rose-700", dot: "bg-rose-500", soft: "bg-rose-50" }, slate: { bar: "bg-slate-300", txt: "text-slate-400", dot: "bg-slate-300", soft: "bg-slate-50" } };

/* ---------- เจาะดูรายงาน (ราย Job / ราย Opp / พนักงาน×เดือน) : ข้อมูลตัวอย่างที่รวมกลับมาตรงกับยอดกลุ่ม ---------- */
type Kind = "svc" | "prod" | "intake";
interface Drill { stores: Store[]; kind: Kind; g: string }
interface JobRow { id: string; sort: number; date: string; tag: string; store: string; model: string; rep: string; status?: string; amt?: number }
const SUBS: Record<string, string[]> = { "ROOF SERVICE": ["ROOF SYSTEM", "METAL ROOF", "HOUSE DESIGN"], Qchang: ["ROOF REPAIR", "REROOF", "ROOF REPAINT"], "SMART SOLUTION": ["AIR SOLUTION", "SOLAR ROOF", "CEILING & WALL"] };
const GROUPS: Record<Kind, string[]> = { svc: SVC_G, prod: PROD_G, intake: INT_G };
const hash = (t: string) => [...t].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
/** ชื่อพนักงานสมมุติของร้าน (ร้านละ 3 คน) ; บางงานไม่ผูกพนักงาน (เหมือนข้อมูลจริง) */
const repsOf = (s: Store) => [1, 2, 3].map((i) => `พนักงาน ${s.name.slice(-3)}-${i}`);
function jobsOne(s: Store, kind: Kind, g: string, v: View): JobRow[] {
  const cs = kind === "svc" ? s.svcG : kind === "prod" ? s.prodG : s.intakeG;
  const c = groupOf(cs, v, g);
  const months = v.mode === "month" ? [v.m] : Array.from({ length: v.m }, (_, i) => i + 1);
  const r = rng(hash(s.code + g + kind));
  const reps = repsOf(s);
  const rep = () => (r() < 0.12 ? "ไม่ระบุพนักงาน" : reps[Math.floor(r() * reps.length)]);
  const day = (m: number) => 1 + Math.floor(r() * (m === TODAY.m ? TODAY.d - 1 : 27));
  let rows: JobRow[] = [];
  if (kind === "prod") {
    months.forEach((m) => reps.forEach((rp) => rows.push({ id: rp, sort: m * 100, date: MONTHS[m - 1], tag: g, store: s.name, model: s.model, rep: rp, amt: 0.2 + r() })));
  } else {
    const n = kind === "intake" ? Math.min(80, Math.round(c.act)) : Math.max(c.act > 0 ? 1 : 0, Math.min(40, Math.round(c.act / 45000)));
    for (let i = 0; i < n; i++) {
      const m = months[Math.floor(r() * months.length)], dd = day(m);
      const id = kind === "intake" ? `OP${2600000 + Math.floor(r() * 99999)}` : g === "Qchang" ? `Q${2600000 + Math.floor(r() * 99999)}` : `RD${2600000 + Math.floor(r() * 99999)}`;
      const subs = SUBS[g] ?? [g];
      const x = r();
      rows.push({ id, sort: m * 100 + dd, date: `${dd} ${MONTHS[m - 1]}`, tag: kind === "intake" ? g : subs[Math.floor(r() * subs.length)], store: s.name, model: s.model, rep: rep(), status: kind === "intake" ? (x < 0.45 ? "Won" : x < 0.85 ? "เปิดอยู่" : "Lost") : "Win", amt: kind === "intake" ? undefined : 0.3 + r() * 1.4 });
    }
  }
  if (kind !== "intake") { const w = rows.reduce((a, x) => a + (x.amt ?? 0), 0) || 1; rows = rows.map((x) => ({ ...x, amt: ((x.amt ?? 0) / w) * c.act })); }
  return rows;
}
function jobsOf(d: Drill, v: View): { rows: JobRow[]; total: number; unit: Unit } {
  const names = d.g === "ทุกกลุ่ม" ? GROUPS[d.kind] : [d.g];
  const rows = d.stores.flatMap((s) => names.flatMap((n) => jobsOne(s, d.kind, n, v))).sort((a, b) => b.sort - a.sort);
  const total = d.stores.reduce((a, s) => a + sumCell(names.map((n) => groupOf(d.kind === "svc" ? s.svcG : d.kind === "prod" ? s.prodG : s.intakeG, v, n))).act, 0);
  return { rows, total, unit: d.kind === "intake" ? "job" : "baht" };
}
function Sheet({ title, sub, onClose, web, wide, children }: { title: string; sub?: string; onClose: () => void; web: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div className={cn(web ? "fixed" : "absolute", "inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center")} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("flex max-h-[85%] w-full flex-col rounded-t-3xl bg-white sm:rounded-3xl", web && wide ? "max-w-5xl" : "max-w-xl")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3"><div className="min-w-0"><h3 className="text-[15px] font-bold text-slate-900">{title}</h3>{sub && <p className="text-[11px] text-slate-500">{sub}</p>}</div><button type="button" onClick={onClose} aria-label="ปิด" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
function DrillSheet({ d, v, web, onClose }: { d: Drill; v: View; web: boolean; onClose: () => void }) {
  const { rows, total, unit } = jobsOf(d, v);
  const shown = rows.slice(0, 60);
  const prod = d.kind === "prod";
  const head = [prod ? "เดือน" : d.kind === "svc" ? "Job" : "Opp", ...(prod ? [] : ["วันที่"]), prod ? "กลุ่ม" : d.kind === "svc" ? "ประเภท" : "ชนิดแบบ", "ร้าน", "โมเดลร้าน", "พนักงานขาย", d.kind === "intake" ? "สถานะ" : "ยอด" + (d.kind === "svc" ? " (รวม VAT)" : "")];
  const kindName = d.kind === "svc" ? "ราย Job" : d.kind === "intake" ? "ราย Opp" : "รายพนักงาน × เดือน";
  const who = d.stores.length === 1 ? d.stores[0].name : `${d.stores.length} ร้านที่เลือก`;
  return (
    <Sheet wide web={web} onClose={onClose} title={`${d.g === "ทุกกลุ่ม" ? (d.kind === "svc" ? "Solution" : d.kind === "prod" ? "สินค้า" : "แบบรับเข้า") + " ทุกกลุ่ม" : d.g} · ${kindName}`} sub={`${who} · ${v.mode === "month" ? `เดือน ${MONTHS_FULL[v.m - 1]} 2569` : `สะสม ม.ค.–${MONTHS[v.m - 1]} 2569`} · รวม ${fmt(total, unit)}`}>
      {rows.length === 0 ? <p className="py-6 text-center text-[12px] text-slate-400">ไม่มีรายการในช่วงนี้</p> : (
        <div className="cm-scroll -mx-1 overflow-x-auto px-1 pb-2">
          <table className="w-full whitespace-nowrap text-[11.5px]">
            <thead><tr className="text-left text-[10.5px] text-slate-400">{head.map((h, i) => <th key={h} className={cn("pb-1.5 pr-3 font-semibold", i === head.length - 1 && "pr-0 text-right")}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((x, i) => (
                <tr key={i} className="border-t border-slate-100">
                  {prod ? <td className="py-1.5 pr-3 text-slate-600">{x.date}</td> : <><td className="py-1.5 pr-3 font-semibold text-slate-800">{x.id}</td><td className="pr-3 text-slate-500">{x.date}</td></>}
                  <td className="pr-3 text-slate-500">{x.tag}</td>
                  <td className="pr-3 font-semibold text-slate-700">{x.store}</td>
                  <td className="pr-3 text-slate-500">{x.model}</td>
                  <td className={cn("pr-3", x.rep === "ไม่ระบุพนักงาน" ? "text-slate-300" : "text-slate-600")}>{x.rep}</td>
                  <td className="text-right">{d.kind === "intake" ? <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", x.status === "Won" ? "bg-emerald-50 text-emerald-700" : x.status === "Lost" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500")}>{x.status}</span> : <b className="text-slate-800">{mil(x.amt ?? 0)}</b>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[10.5px] text-slate-400">{rows.length > shown.length ? `แสดง ${shown.length} จาก ${rows.length} รายการ · ` : `${rows.length} รายการ · `}{prod ? "สินค้าไม่มีเลข Job จึงดูเป็นรายพนักงาน × เดือน · " : "ชื่อลูกค้าไม่แสดงในหน้านี้ · "}&quot;ไม่ระบุพนักงาน&quot; = งานที่ระบบยังผูกกับพนักงานไม่ได้</p>
      <button type="button" className="mt-2 w-full rounded-xl bg-slate-100 py-2 text-[12px] font-bold text-slate-700">ดาวน์โหลด Excel (CSV) · มีทุกคอลัมน์</button>
    </Sheet>
  );
}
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

function Summary({ title, icon, c, pace, compact, unit = "baht", className, onOpen }: { title: string; icon: string; c: Cell; pace: number; compact: boolean; unit?: Unit; className?: string; onOpen?: () => void }) {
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
    <div className={cn("min-w-0 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100", onOpen && "cursor-pointer active:bg-slate-50", className)} onClick={onOpen}>
      <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-600"><Icon name={icon} style={{ fontSize: 16 }} />{title}{onOpen && <span className="ml-auto flex items-center text-[10.5px] font-semibold text-[#d32029]">ดูรายการ<Icon name="chevron_right" style={{ fontSize: 15 }} /></span>}</div>
      <p className="mt-1.5 text-[24px] font-bold leading-none text-slate-900">{fmt(c.act, unit)}</p>
      <p className="mt-1 text-[11px] text-slate-500">เป้า {fmt(c.tg, unit)} · <b className={t.txt}>{p ?? "–"}%</b></p>
      <div className="mt-2"><Bar p={p} pace={pace} /></div>
      <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-slate-400"><span>ปีก่อน {fmt(c.ly, unit)}</span><Delta v={ly(c)} /></div>
    </div>
  );
}

function StoreRow({ s, v, open, onToggle, pace, onViewAs, onDrill }: { s: Store; v: View; open: boolean; onToggle: () => void; pace: number; onViewAs: () => void; onDrill: (d: Drill) => void }) {
  const ps = pct(cellOf(s.svc, v)), pp = pct(cellOf(s.prod, v)), pi = pct(cellOf(s.intake, v));
  const worst = [ps, pp, pi].filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null;
  const dot = TONE[tone(worst, pace)].dot;
  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-slate-50">
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dot)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-slate-800">{s.name}</span>
          <span className="mt-1.5 grid grid-cols-3 gap-2.5">
            {([["Solution", cellOf(s.svc, v), ps], ["สินค้า", cellOf(s.prod, v), pp], ["แบบรับเข้า", cellOf(s.intake, v), pi]] as const).map(([l, c, p]) => (
              <span key={l} className="block">
                <span className="block text-[10px] text-slate-400">{l}</span>
                <span className="flex items-baseline justify-between text-[10.5px]"><b className={TONE[tone(p, pace)].txt}>{p ?? "ไม่มีเป้า"}{p !== null && "%"}</b><Delta v={ly(c)} /></span>
                <Bar p={p} pace={pace} h="h-1.5" />
              </span>
            ))}
          </span>
        </span>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-slate-300" />
      </button>
      {open && (
        <div className="space-y-3 bg-slate-50/70 px-3.5 pb-3.5 pt-1">
          {([["Solution (งานบริการ)", SVC_G, s.svcG, s.svc, "#e11d48", "baht", "svc"], ["สินค้า (Retail 6 กลุ่ม)", PROD_G, s.prodG, s.prod, "#0ea5e9", "baht", "prod"], ["แบบรับเข้า (จำนวนแบบ)", INT_G, s.intakeG, s.intake, "#8b5cf6", "job", "intake"]] as const).map(([t, names, g, ser, col, un, kd]) => (
            <div key={t}>
              <p className="mb-1 text-[11px] font-bold text-slate-600">{t}</p>
              <ul className="space-y-1.5">
                {names.map((n) => { const c = groupOf(g, v, n), p = pct(c); return (
                  <li key={n}>
                    <button type="button" onClick={() => onDrill({ stores: [s], kind: kd, g: n })} className="block w-full rounded-lg py-0.5 text-left active:bg-white">
                      <div className="flex items-baseline justify-between gap-1 text-[11.5px]"><span className="flex items-center text-slate-600">{n}<Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 15 }} /></span><span className="text-slate-500"><b className="text-slate-800">{fmt(c.act, un)}</b> / {fmt(c.tg, un)} · <b className={TONE[tone(p, pace)].txt}>{p}%</b> <Delta v={ly(c)} /></span></div>
                      <Bar p={p} pace={pace} h="h-1.5" />
                    </button>
                  </li>
                ); })}
              </ul>
              <p className="mt-2 text-[10.5px] text-slate-400">กดที่กลุ่มเพื่อดูรายการ · % ของเป้ารายเดือน ม.ค.–{MONTHS[TODAY.m - 1]} (เส้นปะ = 100%)</p>
              <Spark v={ser.slice(0, TODAY.m).map((c) => Math.round((c.act / Math.max(1, c.tg)) * 100))} color={col} />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="rounded-xl bg-white py-2 text-[12px] font-bold text-[#d32029] ring-1 ring-[#d32029]/30">ดูรายงานร้านนี้ →</button>
            <button type="button" onClick={onViewAs} className="flex items-center justify-center gap-1 rounded-xl bg-[#d32029] py-2 text-[12px] font-bold text-white"><Icon name="visibility" style={{ fontSize: 15 }} />ดูในมุมร้านค้า</button>
          </div>
        </div>
      )}
    </li>
  );
}

/** จำลองหน้า "ผลงานของฉัน" ของร้านค้า ที่ Area/Coach เปิดดูแบบอ่านอย่างเดียว */
function DealerView({ s, v, onExit, onDrill }: { s: Store; v: View; onExit: () => void; onDrill: (d: Drill) => void }) {
  const pace = paceOf(v);
  const rows = [["Solution (งานบริการ)", SVC_G, s.svcG, "baht", "svc"], ["สินค้า (Retail 6 กลุ่ม)", PROD_G, s.prodG, "baht", "prod"], ["แบบรับเข้า", INT_G, s.intakeG, "job", "intake"]] as const;
  return (
    <div className="bg-[#f7f4f4] pb-16">
      <div className="sticky top-0 z-40 border-b border-amber-300 bg-amber-100 px-3 py-2">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <Icon name="visibility" className="shrink-0 text-amber-700" style={{ fontSize: 18 }} />
          <p className="min-w-0 flex-1 text-[11.5px] leading-tight text-amber-900"><b>กำลังดูในฐานะร้าน {s.name}</b><br />อ่านอย่างเดียว · มีบันทึกการเข้าดู</p>
          <button type="button" onClick={onExit} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[11.5px] font-bold text-amber-900 ring-1 ring-amber-300">ออก</button>
        </div>
      </div>
      <div className="mx-auto max-w-3xl px-3 pt-3">
        <h1 className="text-[19px] font-bold text-[#231313]">ผลงานของฉัน</h1>
        <p className="mb-2 text-[12px] text-slate-500">{s.name} · {s.model} · {v.mode === "month" ? `เดือน ${MONTHS_FULL[v.m - 1]} 2569` : `สะสม ม.ค.–${MONTHS[v.m - 1]} 2569`}</p>
        <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
          <Summary title="Solution" icon="home_repair_service" c={cellOf(s.svc, v)} pace={pace} compact={false} />
          <Summary title="สินค้า" icon="inventory_2" c={cellOf(s.prod, v)} pace={pace} compact={false} />
          <Summary title="แบบรับเข้า" icon="architecture" c={cellOf(s.intake, v)} pace={pace} compact={false} unit="job" className="col-span-2 @2xl:col-span-1" />
        </div>
        {rows.map(([t, names, g, un, kd]) => (
          <section key={t} className="mt-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
            <p className="mb-2 text-[12.5px] font-bold text-slate-700">{t}</p>
            <ul className="space-y-2">
              {names.map((n) => { const c = groupOf(g, v, n), p = pct(c); return (
                <li key={n}>
                  <button type="button" onClick={() => onDrill({ stores: [s], kind: kd, g: n })} className="block w-full text-left">
                    <div className="flex items-baseline justify-between gap-1 text-[11.5px]"><span className="flex items-center text-slate-600">{n}<Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 15 }} /></span><span className="text-slate-500"><b className="text-slate-800">{fmt(c.act, un)}</b> / {fmt(c.tg, un)} · <b className={TONE[tone(p, pace)].txt}>{p}%</b> <Delta v={ly(c)} /></span></div>
                    <Bar p={p} pace={pace} h="h-1.5" />
                  </button>
                </li>
              ); })}
            </ul>
          </section>
        ))}
        <section className="mt-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
          <p className="text-[12.5px] font-bold text-slate-700">ปุ่มที่ร้านใช้ได้ (ปิดไว้ในโหมดนี้)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {["ขอ BOQ ใหม่", "ขอเพิ่มพนักงาน", "แก้ชื่อผู้ติดต่อ"].map((b) => <button key={b} type="button" disabled title="โหมดอ่านอย่างเดียว" className="cursor-not-allowed rounded-full bg-slate-100 px-3 py-1.5 text-[11.5px] font-semibold text-slate-400">{b}</button>)}
          </div>
          <p className="mt-2 text-[10.5px] text-slate-400">ผลประโยชน์ร้าน · ผลตรวจประเมิน · ทีมงานของร้าน เปิดดูได้เหมือนที่ร้านเห็น (ในระบบจริงใช้หน้าเดิมของร้าน) · ไม่ใช้มุมพนักงานรายคน</p>
        </section>
      </div>
    </div>
  );
}

export function AreaPerfMockScreen() {
  const [area, setArea] = useState(AREAS[0]);
  const [mode, setMode] = useState<Mode>("month");
  const [mon, setMon] = useState(LAST_FULL);
  const view: View = { mode, m: mode === "ytd" ? LAST_FULL : mon };
  const [sort, setSort] = useState<Sort>("gap");
  const [hideOk, setHideOk] = useState(false);
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [compact, setCompact] = useState(false);
  const [device, setDevice] = useState<Device>("mobile");
  const [asStore, setAsStore] = useState<Store | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [modelSel, setModelSel] = useState<Model[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = device === "mobile" ? frameRef.current : null;
    const f = () => setCompact((el ? el.scrollTop : window.scrollY) > 180);
    const t = el ?? window;
    f();
    t.addEventListener("scroll", f, { passive: true });
    return () => t.removeEventListener("scroll", f);
  }, [device]);
  const pace = paceOf(view);
  const allStores = DATA[area];
  const stores = allStores.filter((s) => (modelSel.length === 0 || modelSel.includes(s.model)) && (picked.length === 0 || picked.includes(s.code)));
  const filtered = modelSel.length > 0 || picked.length > 0;
  const single = stores.length === 1 ? stores[0].code : null;
  const openCode = openStore === null ? single : openStore || null;
  const vm = view.m;
  const tot = { svc: sumCell(stores.map((s) => cellOf(s.svc, { mode, m: vm }))), prod: sumCell(stores.map((s) => cellOf(s.prod, { mode, m: vm }))), intake: sumCell(stores.map((s) => cellOf(s.intake, { mode, m: vm }))) };
  const worstPct = (s: Store) => Math.min(pct(cellOf(s.svc, view)) ?? 999, pct(cellOf(s.prod, view)) ?? 999, pct(cellOf(s.intake, view)) ?? 999);
  const behind = stores.filter((s) => tone(worstPct(s) === 999 ? null : worstPct(s), pace) === "red");
  const groups = MODELS.map((m) => {
    let list = stores.filter((s) => s.model === m);
    const all = list;
    if (hideOk) list = list.filter((s) => tone(worstPct(s) === 999 ? null : worstPct(s), pace) !== "green");
    list = [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "th") : sort === "ly" ? (ly(cellOf(a.prod, view)) ?? 0) + (ly(cellOf(a.svc, view)) ?? 0) - ((ly(cellOf(b.prod, view)) ?? 0) + (ly(cellOf(b.svc, view)) ?? 0)) : worstPct(a) - worstPct(b)));
    return { m, list, all, svc: sumCell(all.map((s) => cellOf(s.svc, view))), prod: sumCell(all.map((s) => cellOf(s.prod, view))), intake: sumCell(all.map((s) => cellOf(s.intake, view))) };
  }).filter((g) => g.all.length > 0);
  const worstModel = [...groups].sort((a, b) => (pct(a.svc) ?? 0) + (pct(a.prod) ?? 0) + (pct(a.intake) ?? 0) - ((pct(b.svc) ?? 0) + (pct(b.prod) ?? 0) + (pct(b.intake) ?? 0)))[0]?.m;
  const goto = (id: string, openIt = false) => { if (openIt) setCollapsed((c) => ({ ...c, [id]: false })); setTimeout(() => refs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  const web = device === "web";
  const bodyList = (
    <div className={cn("@container bg-[#f7f4f4] pb-16", web && "min-h-screen")}>
      <div className={cn("mx-auto px-3", web ? "max-w-5xl" : "max-w-3xl")}>
        <header className="py-3">
          <h1 className="text-[19px] font-bold text-[#231313]">ผลงาน</h1>
          <p className="mb-2 text-[12px] text-slate-500">{area} · {stores.length} ร้านที่ดูแล · {mode === "month" ? `เดือน ${MONTHS_FULL[mon - 1]} 2569` : `สะสม ม.ค.–${MONTHS[LAST_FULL - 1]} 2569`}</p>
          <PeriodBar mode={mode} mon={mon} onMonth={(m) => { setMode("month"); setMon(m); setOpenStore(null); }} onYtd={() => { setMode("ytd"); setOpenStore(null); }} />
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[11px] text-slate-400">โมเดลร้าน</span>
              {MODELS.filter((m) => allStores.some((s) => s.model === m)).map((m) => { const on = modelSel.includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => { setModelSel(on ? modelSel.filter((x) => x !== m) : [...modelSel, m]); setPicked([]); setOpenStore(null); }} className={cn("shrink-0 rounded-full px-3 py-1 text-[11.5px] font-semibold ring-1", on ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{m}</button>; })}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPicker(true)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-left text-[12px] ring-1 ring-slate-200"><Icon name="storefront" className="shrink-0 text-slate-400" style={{ fontSize: 17 }} /><span className="truncate font-semibold text-slate-700">{picked.length === 0 ? `ร้านทั้งหมด (${stores.length})` : picked.length === 1 ? allStores.find((s) => s.code === picked[0])?.name : `เลือก ${picked.length} ร้าน`}</span><Icon name="expand_more" className="ml-auto shrink-0 text-slate-400" style={{ fontSize: 17 }} /></button>
              {filtered && <button type="button" onClick={() => { setModelSel([]); setPicked([]); setOpenStore(null); }} className="shrink-0 rounded-xl px-2 py-2 text-[11.5px] font-bold text-[#d32029]">ล้าง</button>}
            </div>
          </div>
          {mode === "month" && mon === TODAY.m && <p className="mt-1.5 text-[10.5px] text-slate-400">เดือนปัจจุบัน ยังไม่ครบเดือน · เทียบตามวันที่ผ่านมา ({TODAY.d} ธ.ค.)</p>}
        </header>

        {/* แถบสรุปย่อ ติดหัวจอเมื่อเลื่อนลง (ตัวเต็มอยู่ด้านล่างของหัวหน้า) */}
        <div className="sticky top-0 z-40 -mx-3 h-0"><div className={cn("absolute inset-x-0 top-0 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm backdrop-blur transition-all", compact ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0")}>
          <div className="mx-auto">
            <div className="flex gap-3">
              <Summary title="Solution" icon="home_repair_service" c={tot.svc} pace={pace} compact />
              <Summary title="สินค้า" icon="inventory_2" c={tot.prod} pace={pace} compact />
              <Summary title="แบบรับเข้า" icon="architecture" c={tot.intake} pace={pace} compact />
            </div>
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto">
              {groups.map((g) => <button key={g.m} onClick={() => goto(g.m, true)} className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{g.m} <span className="text-slate-400">{g.all.length}</span></button>)}
            </div>
          </div>
        </div></div>

        <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
          <Summary onOpen={() => setDrill({ stores, kind: "svc", g: "ทุกกลุ่ม" })} title="Solution" icon="home_repair_service" c={tot.svc} pace={pace} compact={false} />
          <Summary onOpen={() => setDrill({ stores, kind: "prod", g: "ทุกกลุ่ม" })} title="สินค้า" icon="inventory_2" c={tot.prod} pace={pace} compact={false} />
          <Summary onOpen={() => setDrill({ stores, kind: "intake", g: "ทุกกลุ่ม" })} title="แบบรับเข้า" icon="architecture" c={tot.intake} pace={pace} compact={false} unit="job" className="col-span-2 @2xl:col-span-1" />
        </div>
        <p className="mt-1.5 text-[10.5px] text-slate-400">ขีดดำบนแถบ = ควรถึง {pace}% {view.m < TODAY.m ? "(เดือนที่ครบแล้ว)" : "ตามวันของเดือน"} · ▲▼ = เทียบ{mode === "month" ? "เดือนเดียวกันปีก่อน" : "ช่วงเดียวกันปีก่อน"}</p>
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

        <div className="mt-2 grid items-start gap-3 @4xl:grid-cols-2">
          {groups.map((g) => {
            const isOpen = collapsed[g.m] === undefined ? (g.m === worstModel || stores.length <= 3) : !collapsed[g.m];
            const sp = pct(g.svc), pp = pct(g.prod);
            return (
              <section key={g.m} ref={(el) => { refs.current[g.m] = el; }} className="scroll-mt-24 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
                <button type="button" onClick={() => setCollapsed((c) => ({ ...c, [g.m]: isOpen }))} className="flex w-full items-center gap-3 px-3.5 py-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><b className="text-[14px] text-slate-900">{g.m}</b><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] text-slate-500">{g.all.length} ร้าน</span>{g.m === worstModel && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-semibold text-rose-600">ต่ำสุดในพื้นที่</span>}</span>
                    <span className="mt-1.5 grid grid-cols-3 gap-2.5">
                      {([["Solution", sp, g.svc, "baht"], ["สินค้า", pp, g.prod, "baht"], ["แบบรับเข้า", pct(g.intake), g.intake, "job"]] as const).map(([l, p, c, un]) => (
                        <span key={l}><span className="block truncate text-[10px] text-slate-400">{l} {fmt(c.act, un)}</span><span className="flex items-baseline justify-between text-[10.5px]"><span><b className={TONE[tone(p, pace)].txt}>{p ?? "–"}%</b></span><Delta v={ly(c)} /></span><Bar p={p} pace={pace} h="h-1.5" /></span>
                      ))}
                    </span>
                  </span>
                  <Icon name={isOpen ? "expand_less" : "expand_more"} className="text-slate-400" />
                </button>
                {isOpen && (
                  <ul className="border-t border-slate-100">
                    {g.list.length === 0 && <li className="px-3.5 py-4 text-center text-[12px] text-slate-400">ทุกร้านถึงเป้าแล้ว ✓</li>}
                    {g.list.map((s) => <div id={`s-${s.code}`} key={s.code} className="scroll-mt-32"><StoreRow onDrill={setDrill} onViewAs={() => setAsStore(s)} s={s} v={view} pace={pace} open={openCode === s.code} onToggle={() => setOpenStore(openCode === s.code ? "" : s.code)} /></div>)}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-400">เป้าไม่รวม VAT · Solution = LHS/Rudy + BA · สินค้า = Retail 6 กลุ่ม · แบบรับเข้า = จำนวนแบบจาก CRM · ร้านที่ไม่มีเป้าแสดง &quot;ไม่มีเป้า&quot; (ไม่นับเป็น 0%)</p>
      </div>
    </div>
  );
  const overlays = (
    <>
      {drill && <DrillSheet d={drill} v={view} web={web} onClose={() => setDrill(null)} />}
      {picker && (
        <Sheet web={web} onClose={() => setPicker(false)} title="เลือกร้าน" sub={`${area} · เลือกได้หลายร้าน (ไม่เลือก = ทั้งหมด)`}>
          <div className="mb-2 flex gap-2 text-[11.5px] font-bold"><button type="button" onClick={() => setPicked([])} className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">ล้างที่เลือก</button><button type="button" onClick={() => { setPicked(allStores.filter((s) => modelSel.length === 0 || modelSel.includes(s.model)).map((s) => s.code)); }} className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">เลือกทั้งหมดที่แสดง</button></div>
          {MODELS.filter((m) => (modelSel.length === 0 || modelSel.includes(m)) && allStores.some((s) => s.model === m)).map((m) => (
            <div key={m} className="mb-2"><p className="mb-1 text-[11px] font-bold text-slate-500">{m}</p>
              <ul>{allStores.filter((s) => s.model === m).map((s) => { const on = picked.includes(s.code); return <li key={s.code}><label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-slate-50"><input type="checkbox" checked={on} onChange={() => setPicked(on ? picked.filter((x) => x !== s.code) : [...picked, s.code])} className="h-4 w-4 accent-[#d32029]" /><span className="text-[12.5px] text-slate-800">{s.name}</span></label></li>; })}</ul>
            </div>
          ))}
          <button type="button" onClick={() => { setPicker(false); setOpenStore(null); }} className="mt-1 w-full rounded-xl bg-[#d32029] py-2.5 text-[13px] font-bold text-white">ดูผล {picked.length > 0 ? `${picked.length} ร้าน` : "ทุกร้าน"}</button>
        </Sheet>
      )}
    </>
  );
  const body = asStore ? <div className={cn("@container", web && "min-h-screen")}><DealerView s={asStore} v={view} onExit={() => setAsStore(null)} onDrill={setDrill} /></div> : bodyList;
  return (
    <div className="min-h-screen bg-[#f7f4f4]">
      <div className="z-40 border-b border-amber-200 bg-amber-50/95 px-3 py-2 text-[12px]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
          <b className="text-amber-800">MOCK · ผลงานของ Area (กระดานร้านของฉัน)</b>
          <div className="flex rounded-full bg-white p-0.5 ring-1 ring-amber-200">
            {([["mobile", "มือถือ"], ["web", "เว็บไซต์"]] as const).map(([k, l]) => <button key={k} onClick={() => setDevice(k)} aria-pressed={device === k} className={cn("rounded-full px-3 py-1 font-semibold", device === k ? "bg-amber-500 text-white" : "text-amber-800")}>{l}</button>)}
          </div>
          <span className="ml-auto text-amber-700">ข้อมูลตัวอย่าง · ตรึงวันที่ 16 ธ.ค. 69</span>
        </div>
        <div className="mx-auto mt-1.5 flex max-w-5xl gap-1.5 overflow-x-auto pb-0.5">{AREAS.map((a) => <button key={a} onClick={() => { setArea(a); setOpenStore(null); setModelSel([]); setPicked([]); }} className={cn("shrink-0 rounded-full px-3 py-1 font-semibold", area === a ? "bg-amber-500 text-white" : "bg-white text-amber-800 ring-1 ring-amber-200")}>ดูในฐานะ {a}</button>)}</div>
      </div>
      {web ? <>{body}{overlays}</> : (
        <div className="py-4">
          <div className="relative mx-auto h-[780px] w-[390px] max-w-full overflow-hidden rounded-[34px] border-[9px] border-slate-800 bg-[#f7f4f4] shadow-xl">
            <div ref={frameRef} className="h-full overflow-y-auto">{body}</div>
            {overlays}
          </div>
        </div>
      )}
    </div>
  );
}