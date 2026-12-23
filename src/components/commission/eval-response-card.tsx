"use client";

/* =============================================================
   สัดส่วนผู้ประเมิน = คนที่ตอบแบบประเมิน / ลูกค้าที่ใช้บริการ
   - Housing Expert : ผู้ประเมินแบบสอบถามงานบริการ / Opp CRM (ไม่รวมงานสำรวจ BA ตรงกับ HSE KPI2)
   - SCG Home       : ผู้ประเมินแบบสอบถามสินค้าและร้าน / Job ที่ขายสินค้าได้ใน Odoo (ลูกค้าซ้ำใกล้กันนับ 1)
   แบ่งเป็น 2 รอบ (ม.ค.–มิ.ย. / ก.ค.–ธ.ค. = ช่วงตัดลูกค้าซ้ำ + รอบ HSE) ; รายเดือนแสดง "เดือนนี้" คู่ "สะสมในรอบ"
   กดเดือน = รายละเอียด (ร้านเดียว: รายการลูกค้า / ผู้ตอบ ; ทุกร้าน: ตารางรายร้าน) + ดาวน์โหลด Excel
   ร้านเดียว = แสดงเฉพาะโมเดลของร้านนั้น ; admin/หัวหน้า Area ทุกร้าน = แสดงทั้งสองโมเดล
   ============================================================= */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";

interface Row { model: "Housing Expert" | "SCG Home"; period: string; respondents: number; jobs_a: number; jobs_b: number }
type Model = Row["model"];
type Range = Partial<Record<Model, { from: string | null; to: string | null } | null>>;
interface MRow { p: string; r: number; o: number; cr: number; co: number; cp: number; short: number; warn: boolean }
interface Round { key: string; name: string; rows: MRow[]; r: number; o: number; hse: boolean }

const NEED = 0.5;
const MONTH_TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const mLabel = (p: string) => MONTH_TH[Number(p.split("-")[1])] ?? p;
const n0 = (n: number) => n.toLocaleString("th-TH");
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const halfOf = (p: string) => p.slice(0, 4) + (Number(p.slice(5, 7)) <= 6 ? "A" : "B");
const unit = (m: Model) => (m === "SCG Home" ? "Job ใหม่" : "ลูกค้าใหม่");

/** แบ่งรอบ + สะสม ; ไฮไลต์เดือนที่สัดส่วนต่ำกว่าค่ากลางของร้านเองในรอบนั้น (นับเฉพาะเดือนที่ตัวหาร ≥ 10) */
function toRounds(months: { p: string; r: number; o: number }[], year: string, model: Model): Round[] {
  const out: Round[] = [];
  for (const h of ["B", "A"]) {
    const list = months.filter((m) => halfOf(m.p) === year + h).sort((a, b) => a.p.localeCompare(b.p));
    if (!list.length) continue;
    const ratios = list.filter((m) => m.o >= 10).map((m) => m.r / m.o).sort((a, b) => a - b);
    const median = ratios.length >= 3 ? ratios[Math.floor((ratios.length - 1) / 2)] : null;
    let cr = 0, co = 0;
    const rows = list.map((m) => {
      cr += m.r; co += m.o;
      return { ...m, cr, co, cp: pct(cr, co), short: Math.max(0, Math.ceil(co * NEED) - cr), warn: median !== null && m.o >= 10 && m.r / m.o < median };
    });
    const y = Number(year) + 543;
    out.push({ key: year + h, name: h === "B" ? `รอบ ก.ค.–ธ.ค. ${y}` : `รอบ ม.ค.–มิ.ย. ${y}`, rows, r: cr, o: co, hse: h === "B" && model === "Housing Expert" });
  }
  return out;
}

/* ---------- ปุ่มดาวน์โหลด Excel (เลือกเดือน / รอบ / ทั้งปี) ---------- */
function ExcelButton({ dealer, year, months, initial, label = "Excel" }: { dealer: string; year: string; months: string[]; initial: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(initial);
  const y = Number(year) + 543;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((x) => !x)} className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700">
        <Icon name="download" style={{ fontSize: 15 }} />{label}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-lg">
          <p className="mb-1 font-bold text-slate-800">ดาวน์โหลด Excel{dealer === "all" ? " · ทุกร้านในขอบเขต" : ""}</p>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2 py-1.5">
            <option value={`round:${year}B`}>รอบ ก.ค.–ธ.ค. {y}</option>
            <option value={`round:${year}A`}>รอบ ม.ค.–มิ.ย. {y}</option>
            <option value={`year:${year}`}>ทั้งปี {y}</option>
            {months.map((p) => <option key={p} value={`month:${p}`}>เดือน {mLabel(p)} {y}</option>)}
          </select>
          <p className="mt-1.5 text-[10.5px] leading-snug text-slate-500">มีชื่อลูกค้า + พนักงาน · ใช้ภายในเพื่อตรวจสอบ ห้ามส่งต่อ · ระบบบันทึกผู้ดาวน์โหลด</p>
          <a href={`/api/eval-response-detail?mode=excel&dealer=${encodeURIComponent(dealer)}&scope=${encodeURIComponent(scope)}`} onClick={() => setOpen(false)} className="mt-2 block w-full rounded-lg bg-emerald-600 py-1.5 text-center font-bold text-white">ดาวน์โหลด</a>
        </div>
      )}
    </div>
  );
}

/* ---------- รายละเอียดเดือน (ร้านเดียว) ---------- */
interface Opp { p: string; date: string | null; opp: string; acc: string | null; name: string | null; kind: string | null; phone: string | null; staff: string | null; ok: boolean; why: string | null }
interface Resp { date: string | null; overall: number | null; top2: boolean; purpose: string | null; product: string | null; impress: string | null; improve: string | null; scores: Record<string, number | null> }
function MonthDetail({ dealer, dealerName, model, row, year, months, onClose }: { dealer: string; dealerName?: string | null; model: Model; row: MRow; year: string; months: string[]; onClose: () => void }) {
  const he = model === "Housing Expert";
  const [d, setD] = useState<{ key: string; opps: Opp[]; resp: Resp[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"opp" | "resp">(he ? "opp" : "resp");
  const [staff, setStaff] = useState<string | null>(null);
  const [hideDup, setHideDup] = useState(false);
  const key = `${dealer}|${row.p}`;
  useEffect(() => {
    let stop = false;
    fetch(`/api/eval-response-detail?mode=month&dealer=${encodeURIComponent(dealer)}&period=${row.p}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (stop) return; if (j?.ok) setD({ key, opps: j.opps, resp: j.resp }); else setErr(j?.error ?? "โหลดไม่สำเร็จ"); })
      .catch(() => { if (!stop) setErr("โหลดไม่สำเร็จ"); });
    return () => { stop = true; };
  }, [dealer, row.p, key]);
  const data = d && d.key === key ? d : null;
  const opps = useMemo(() => data?.opps ?? [], [data]);
  const okN = opps.filter((x) => x.ok).length;
  const byStaff = useMemo(() => {
    const g = new Map<string, number>();
    for (const x of opps) if (x.ok) g.set(x.staff ?? "ไม่ระบุ", (g.get(x.staff ?? "ไม่ระบุ") ?? 0) + 1);
    return [...g].sort((a, b) => b[1] - a[1]);
  }, [opps]);
  const purposes = useMemo(() => {
    const g = new Map<string, number>();
    for (const x of data?.resp ?? []) for (const k of (x.purpose ?? "ไม่ระบุ").split(",").map((s) => s.trim()).filter(Boolean)) g.set(k, (g.get(k) ?? 0) + 1);
    return [...g].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [data]);
  const shownOpps = opps.filter((x) => (!hideDup || x.ok) && (!staff || (x.staff ?? "ไม่ระบุ") === staff));
  const msg = row.r > row.o
    ? `ผู้ตอบ ${n0(row.r)} คน มากกว่า${unit(model)} ${n0(row.o)} ราย · ผู้ตอบส่วนใหญ่น่าจะเป็นลูกค้าที่มาใช้บริการช่วงก่อนหน้า (แบบประเมินไม่มีรหัสที่ผูกกับ${he ? " Opp" : " Job"} จึงจับคู่รายคนไม่ได้)`
    : row.warn ? `${unit(model)} ${n0(row.o)} ราย แต่มีผู้ตอบ ${n0(row.r)} คน · ต่ำกว่าปกติของร้านในรอบนี้ ควรชวนลูกค้าทำแบบประเมินเพิ่ม` : `ผู้ตอบ ${n0(row.r)} คน · ${unit(model)} ${n0(row.o)} ราย`;
  const chip = (ok: boolean, t: string) => <span className={cn("mt-0.5 h-5 shrink-0 rounded px-1.5 text-[10px] font-bold leading-5", ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600")}>{t}</span>;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-slate-900">{mLabel(row.p)} {Number(row.p.slice(0, 4)) + 543} · รายละเอียด</h3>
            <p className="text-[11.5px] text-slate-500">{dealerName ? `${dealerName} · ` : ""}สะสมในรอบถึงเดือนนี้ {n0(row.cr)}/{n0(row.co)} = <b>{row.cp.toFixed(1)}%</b> {row.short ? `· ขาดอีก ${row.short} คนถึง 50%` : "· ผ่านเกณฑ์ 50%"}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ExcelButton dealer={dealer} year={year} months={months} initial={`month:${row.p}`} />
            <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
          </div>
        </div>
        <div className="space-y-2 px-4 py-3">
          <p className={cn("rounded-xl px-3 py-2 text-[12px]", row.warn ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700")}>{msg}</p>
          {purposes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[11px]"><span className="text-slate-400">ผู้ตอบมาเพื่อ:</span>{purposes.map(([k, v]) => <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{k} {v}</span>)}</div>
          )}
          <div className="flex gap-1.5">
            {he && <button type="button" onClick={() => setTab("opp")} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1", tab === "opp" ? "bg-[#d32029] text-white ring-[#d32029]" : "ring-slate-200")}>ลูกค้าใหม่ (Opp) {row.o}{opps.length > okN ? ` · ซ้ำ ${opps.length - okN}` : ""}</button>}
            <button type="button" onClick={() => setTab("resp")} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1", tab === "resp" ? "bg-[#d32029] text-white ring-[#d32029]" : "ring-slate-200")}>ผู้ตอบแบบประเมิน {row.r}</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {err ? <p className="py-8 text-center text-[13px] text-rose-600">{err}</p> : !data ? <p className="py-8 text-center text-[13px] text-slate-400">กำลังโหลด…</p> : tab === "opp" ? (
            <>
              {byStaff.length > 0 && (
                <div className="mb-2 rounded-xl bg-slate-50 p-2.5 text-[11.5px]">
                  <p className="mb-1 font-bold text-slate-700">ลูกค้าใหม่ต่อพนักงานขาย (เดือนนี้) · กดเพื่อกรอง</p>
                  <div className="flex flex-wrap gap-1.5">{byStaff.map(([k, v]) => <button key={k} type="button" onClick={() => setStaff(staff === k ? null : k)} className={cn("rounded-full px-2 py-0.5 ring-1", staff === k ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-200")}>{k} · {v}</button>)}</div>
                  <label className="mt-1.5 flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={hideDup} onChange={(e) => setHideDup(e.target.checked)} className="accent-[#d32029]" />ซ่อนรายการที่ซ้ำ</label>
                </div>
              )}
              {shownOpps.length === 0 ? <p className="py-6 text-center text-[12px] text-slate-400">ไม่มีรายการ</p> : (
                <ul className="divide-y divide-slate-100">
                  {shownOpps.map((x) => (
                    <li key={x.opp} className={cn("flex gap-2.5 px-1 py-2", !x.ok && "bg-rose-50/40")}>
                      {chip(x.ok, x.ok ? "นับ" : "ซ้ำ")}
                      <div className="min-w-0 text-[12px]">
                        <p className="font-semibold text-slate-800">{x.name ?? "(ไม่พบชื่อใน CRM)"}{x.kind && <span className="font-normal text-slate-400"> · {x.kind}</span>}</p>
                        <p className="text-slate-500">{x.opp} · {x.date ? `${x.date.slice(8, 10)}/${x.date.slice(5, 7)}` : "–"} · {x.phone ?? "ไม่มีเบอร์"}{x.acc ? ` · บัญชี ${x.acc}` : ""}</p>
                        <p className="text-slate-600">พนักงาน: <b>{x.staff ?? "ไม่ระบุ"}</b></p>
                        {x.why && <p className="text-rose-600">{x.why}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <p className="mb-1 text-[11px] text-slate-400">แบบประเมินไม่มีชื่อผู้ตอบและชื่อพนักงาน (ลูกค้าติชมได้ตรงไปตรงมา)</p>
              {!he && <p className="mb-1 text-[11px] text-slate-400">SCG Home: Job จาก Odoo มีเฉพาะจำนวน ไม่มีรายการรายงาน</p>}
              {data.resp.length === 0 ? <p className="py-6 text-center text-[12px] text-slate-400">ไม่มีผู้ตอบในเดือนนี้</p> : (
                <ul className="divide-y divide-slate-100">
                  {data.resp.map((x, i) => (
                    <li key={i} className="flex gap-2.5 py-2">
                      {chip(x.top2, `${x.overall ?? "–"} คะแนน`)}
                      <div className="min-w-0 text-[12px]">
                        <p className="font-semibold text-slate-800">{x.date ? `${x.date.slice(8, 10)}/${x.date.slice(5, 7)}` : "–"} · {x.purpose ?? "–"}</p>
                        <p className="text-slate-500">สินค้า: {x.product ?? "–"}</p>
                        {x.improve && <p className="text-amber-800">ควรปรับปรุง: {x.improve}</p>}
                        {x.impress && <p className="text-emerald-700">ประทับใจ: {x.impress}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- รายละเอียดเดือน (ทุกร้าน): ตารางรายร้าน ---------- */
interface StoreRow { code: string; name: string; model: Model; p: string; r: number; o: number }
function StoresMonth({ model, row, year, months, onPick, onClose }: { model: Model; row: MRow; year: string; months: string[]; onPick: (code: string, name: string, r: MRow) => void; onClose: () => void }) {
  const [rows, setRows] = useState<StoreRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sort, setSort] = useState<"pct" | "short" | "name">("pct");
  useEffect(() => {
    let stop = false;
    fetch("/api/eval-response-detail?mode=stores", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j?.ok) setRows(j.rows); else setErr(j?.error ?? "โหลดไม่สำเร็จ"); }).catch(() => { if (!stop) setErr("โหลดไม่สำเร็จ"); });
    return () => { stop = true; };
  }, []);
  const list = useMemo(() => {
    const h = halfOf(row.p);
    const by = new Map<string, { code: string; name: string; m: MRow }>();
    const stores = new Map<string, StoreRow[]>();
    for (const r of rows ?? []) if (r.model === model && halfOf(r.p) === h && r.p <= row.p) { const a = stores.get(r.code) ?? []; a.push(r); stores.set(r.code, a); }
    for (const [code, a] of stores) {
      const cr = a.reduce((n, x) => n + x.r, 0), co = a.reduce((n, x) => n + x.o, 0);
      const cur = a.find((x) => x.p === row.p);
      by.set(code, { code, name: a[0].name, m: { p: row.p, r: cur?.r ?? 0, o: cur?.o ?? 0, cr, co, cp: pct(cr, co), short: Math.max(0, Math.ceil(co * NEED) - cr), warn: false } });
    }
    const v = [...by.values()];
    return v.sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, "th") : sort === "short" ? b.m.short - a.m.short : a.m.cp - b.m.cp));
  }, [rows, model, row.p, sort]);
  const pass = list.filter((x) => x.m.cp >= NEED * 100).length;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">{mLabel(row.p)} {Number(row.p.slice(0, 4)) + 543} · รายร้าน ({model})</h3>
            <p className="text-[11.5px] text-slate-500">สะสมในรอบถึงเดือนนี้ · ผ่าน 50% {pass} จาก {list.length} ร้าน · กดร้านเพื่อดูรายการลูกค้า</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ExcelButton dealer="all" year={year} months={months} initial={`month:${row.p}`} label="Excel ทุกร้าน" />
            <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
          </div>
        </div>
        <div className="flex gap-1.5 px-4 py-2 text-[11.5px]">
          <span className="text-slate-400">เรียง:</span>
          {([["pct", "% ต่ำก่อน"], ["short", "ขาดมากก่อน"], ["name", "ชื่อร้าน"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setSort(k)} className={cn("rounded-full px-2.5 py-0.5 font-semibold ring-1", sort === k ? "bg-slate-800 text-white ring-slate-800" : "ring-slate-200")}>{l}</button>)}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {err ? <p className="py-8 text-center text-[13px] text-rose-600">{err}</p> : !rows ? <p className="py-8 text-center text-[13px] text-slate-400">กำลังโหลด…</p> : (
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-white"><tr className="text-left text-[10.5px] text-slate-400"><th className="py-1.5">ร้าน</th><th className="text-right">ผู้ตอบเดือนนี้</th><th className="text-right">{unit(model)}</th><th className="text-right">สะสม</th><th className="text-right">% สะสม</th><th className="text-right">เทียบ 50%</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.code} onClick={() => onPick(x.code, x.name, x.m)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                    <td className="py-1.5"><p className="font-semibold text-slate-800">{x.name}</p><p className="text-[10.5px] text-slate-400">{x.code}</p></td>
                    <td className="text-right">{x.m.r}</td><td className="text-right">{x.m.o}</td>
                    <td className="text-right text-slate-500">{x.m.cr}/{x.m.co}</td>
                    <td className={cn("text-right font-bold", x.m.cp >= 50 ? "text-emerald-700" : "text-slate-800")}>{x.m.cp.toFixed(1)}%</td>
                    <td className={cn("text-right font-semibold", x.m.short ? "text-amber-700" : "text-emerald-700")}>{x.m.short ? `ขาด ${x.m.short}` : "✓ ผ่าน"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- บล็อกต่อโมเดล ---------- */
function ModelBlock({ model, rows, year, range, view, canOpen, onOpen }: { model: Model; rows: Row[]; year: string; range: Range; view: "chart" | "table"; canOpen: boolean; onOpen: (m: Model, r: MRow) => void }) {
  const months = rows
    // นับเฉพาะเดือนที่แบบสอบถามเก็บข้อมูลจริง (ก่อนเริ่ม/หลังข้อมูลล่าสุด ไม่ใช่ "ไม่มีคนตอบ")
    .filter((r) => { const g = range[model]; return !g?.from || !g?.to || (r.period >= g.from && r.period <= g.to); })
    .filter((r) => r.model === model && r.period.startsWith(year + "-") && r.jobs_a + r.jobs_b > 0)
    .map((r) => ({ p: r.period, r: r.respondents, o: r.jobs_a + r.jobs_b }));
  const rounds = toRounds(months, year, model);
  if (!rounds.length) return null;
  const he = model === "Housing Expert";
  const yR = rounds.reduce((n, x) => n + x.r, 0), yO = rounds.reduce((n, x) => n + x.o, 0);
  const maxR = Math.max(1, ...months.map((m) => m.r));
  return (
    <div className="space-y-2.5">
      <p className="text-[12px] text-slate-500"><b className="text-slate-800">{model}</b> · ผู้ประเมิน ÷ {he ? "ลูกค้าที่เปิด Opp (ตัดลูกค้าซ้ำในรอบ · ไม่รวมงานสำรวจ BA)" : "Job ที่ขายได้ใน Odoo (ลูกค้าซ้ำใกล้กันนับ 1)"} · ทั้งปี {n0(yR)}/{n0(yO)} = {pct(yR, yO).toFixed(1)}%</p>
      {rounds.map((rd) => {
        const p = pct(rd.r, rd.o);
        return (
          <div key={rd.key} className="rounded-xl border border-slate-100 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[13px] font-bold text-slate-900">{rd.name}{rd.hse && <span className="ml-1.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-[#d32029]">KPI2 ของ HSE</span>}</p>
                <p className="text-[11px] text-slate-500">ผู้ประเมิน {n0(rd.r)} / {unit(model)} {n0(rd.o)}</p>
              </div>
              <div className="text-right">
                <p className={cn("tnum text-[24px] font-bold leading-none", p >= 50 ? "text-emerald-600" : "text-[#a11119]")}>{p.toFixed(1)}%</p>
                <p className="text-[10.5px] font-semibold">{p >= 50 ? <span className="text-emerald-700">✓ ผ่านเกณฑ์ 50%</span> : <span className="text-amber-700">ขาดอีก {Math.ceil(rd.o * NEED) - rd.r} คน</span>}</p>
              </div>
            </div>
            {view === "chart" ? (
              <div className="mt-2.5 space-y-1">
                {rd.rows.map((r) => (
                  <button key={r.p} type="button" disabled={!canOpen} onClick={() => onOpen(model, r)} className={cn("w-full rounded-lg px-1.5 py-1 text-left text-[11.5px] transition enabled:hover:bg-slate-50", r.warn && "bg-amber-50/80")}>
                    <div className="flex items-center gap-2">
                      <span className="w-9 shrink-0 text-slate-600">{mLabel(r.p)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="relative h-2.5 rounded-full bg-slate-100">
                          <div className={cn("h-full rounded-full", r.cp >= 50 ? "bg-emerald-500" : "bg-[#d32029]")} style={{ width: `${Math.min(100, r.cp)}%` }} />
                          <span className="absolute -top-0.5 h-3.5 w-0.5 bg-slate-500/70" style={{ left: "50%" }} />
                        </div>
                        <div className="mt-0.5 h-1"><div className="h-full rounded-full bg-sky-400/80" style={{ width: `${Math.max(2, (r.r / maxR) * 100)}%` }} /></div>
                      </div>
                      {canOpen && <Icon name="chevron_right" className="shrink-0 text-slate-300" style={{ fontSize: 16 }} />}
                    </div>
                    <div className="mt-0.5 flex justify-between pl-11 text-[11px]">
                      <span className="text-slate-500">เดือนนี้ ตอบ <b className="text-sky-700">{r.r}</b> · {unit(model)} {r.o}{r.warn ? <span className="ml-1 font-semibold text-amber-700">· ต่ำกว่าปกติ</span> : ""}</span>
                      <span><span className="text-slate-400">สะสม {r.cr}/{r.co}</span> <b className={r.cp >= 50 ? "text-emerald-700" : "text-slate-800"}>{r.cp.toFixed(1)}%</b></span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead><tr className="text-left text-[10.5px] text-slate-400"><th className="py-1">เดือน</th><th className="text-right">ผู้ตอบเดือนนี้</th><th className="text-right">{unit(model)}</th><th className="text-right">สะสม</th><th className="text-right">% สะสม</th><th className="text-right">เทียบ 50%</th></tr></thead>
                  <tbody>
                    {rd.rows.map((r) => (
                      <tr key={r.p} onClick={() => canOpen && onOpen(model, r)} className={cn("border-t border-slate-100", canOpen && "cursor-pointer hover:bg-slate-50", r.warn && "bg-amber-50/80")}>
                        <td className="py-1.5 font-semibold">{mLabel(r.p)}</td><td className="text-right">{r.r}</td><td className="text-right">{r.o}</td>
                        <td className="text-right text-slate-500">{r.cr}/{r.co}</td><td className="text-right font-bold">{r.cp.toFixed(1)}%</td>
                        <td className={cn("text-right font-semibold", r.short ? "text-amber-700" : "text-emerald-700")}>{r.short ? `ขาด ${r.short} คน` : "✓ ผ่าน"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rd.hse && <Link href="/app/hse" className="mt-1.5 block text-right text-[11px] font-semibold text-[#d32029]">ดูใน HSE Rewarding ›</Link>}
          </div>
        );
      })}
    </div>
  );
}

export function EvalResponseCard({ dealerCode, year }: { dealerCode: string | null; year: string | null }) {
  const { session } = useSession();
  const [data, setData] = useState<{ code: string | null; rows: Row[]; range: Range } | null>(null);
  const [view, setView] = useState<"chart" | "table">("chart");
  const [open, setOpen] = useState<{ model: Model; row: MRow; dealer?: string; name?: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const q = dealerCode ? `?dealerCode=${encodeURIComponent(dealerCode)}` : "";
    fetch(`/api/eval-response-rate${q}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!cancelled && j.ok) setData({ code: dealerCode, rows: j.rows as Row[], range: (j.range ?? {}) as Range }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [dealerCode]);

  const rows = data && data.code === dealerCode ? data.rows : null;
  const range: Range = data && data.code === dealerCode ? data.range : {};
  const y = year ?? String(new Date().getFullYear());
  if (!rows) return null;
  const yearRows = rows.filter((r) => r.period.startsWith(y + "-"));
  if (!yearRows.length) return null;
  // กดดูรายละเอียดได้: ร้านค้า (ร้านตัวเอง) / Area / Coach / Admin ; ทุกร้าน = ตารางรายร้าน
  const canOpen = !!session && (session.role === "dealer" || session.isArea || session.isAdmin);
  const months = [...new Set(yearRows.map((r) => r.period))].sort();
  const all = !dealerCode;
  return (
    <section className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-slate-900 flex items-center gap-1.5">
          <Icon name="percent" className="text-lg text-[#d32029]" />
          สัดส่วนผู้ประเมิน
          <span className="text-[12px] font-semibold text-slate-400">· ปี {Number(y) + 543}</span>
        </h3>
        <div className="flex items-center gap-2">
          {canOpen && <ExcelButton dealer={all ? "all" : dealerCode!} year={y} months={months} initial={`round:${y}${Number(months[months.length - 1].slice(5, 7)) <= 6 ? "A" : "B"}`} label={all ? "Excel ทุกร้าน" : "Excel"} />}
          <div className="flex rounded-full bg-slate-100 p-0.5 text-[11.5px] font-semibold">
            {([["chart", "กราฟ"], ["table", "ตาราง"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={cn("rounded-full px-3 py-1", view === k ? "bg-white shadow-sm" : "text-slate-500")}>{l}</button>)}
          </div>
        </div>
      </div>
      <ModelBlock model="Housing Expert" rows={rows} year={y} range={range} view={view} canOpen={canOpen} onOpen={(model, row) => setOpen({ model, row })} />
      <ModelBlock model="SCG Home" rows={rows} year={y} range={range} view={view} canOpen={canOpen} onOpen={(model, row) => setOpen({ model, row })} />
      <p className="text-[10px] leading-relaxed text-slate-400">
        แถบหนา = % สะสมในรอบ · แถบฟ้า = ผู้ตอบของเดือนนั้น · เส้นตั้ง = เกณฑ์ 50% · สีส้ม = สัดส่วนต่ำกว่าปกติของร้านในรอบนั้น · ไม่แสดง % รายเดือน เพราะลูกค้ามักตอบหลังเดือนที่มาใช้บริการ · ตัดลูกค้าซ้ำตามรอบ (ม.ค.–มิ.ย. / ก.ค.–ธ.ค.) เหมือนเกณฑ์ HSE{canOpen ? " · กดเดือนเพื่อดูรายละเอียด" : ""}
      </p>
      {open && !open.dealer && all && <StoresMonth model={open.model} row={open.row} year={y} months={months} onClose={() => setOpen(null)} onPick={(code, name, r) => setOpen({ model: open.model, row: r, dealer: code, name })} />}
      {open && (open.dealer || !all) && <MonthDetail dealer={open.dealer ?? dealerCode!} dealerName={open.name} model={open.model} row={open.row} year={y} months={months} onClose={() => setOpen(null)} />}
    </section>
  );
}
