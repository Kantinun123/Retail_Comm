"use client";
/* ค้นหาใบเสนอราคาตามสินค้า (/app/quote-plan/search)
   กรองกลุ่ม (กระเบื้อง / ครอบ / อุปกรณ์) -> รุ่น -> สี + สถานะ + ร้าน / พนักงาน / จังหวัด / ช่วงวันที่
   ใช้ข้อมูลและสิทธิ์เดียวกับ /api/quote-plan (SE = ของตัวเอง, Coach / Area = ร้านที่ดูแล, หัวหน้า Area / Admin = ทั้งหมด)
   1 Job = 1 โครงการ Rudy (ไม่มีเลข Rudy -> เลขใบเสนอราคาหลัก) ; ใช้ใบหลักล่าสุดของ Job (ใบที่ Win ก่อน, ไม่ใช่ใบทางเลือก) */
import Link from "next/link";
import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { CAT_T, colorOf, QP_OPEN_DAYS, QP_QUIET_DAYS, type Prod, type Q, type QpData } from "@/lib/commission/quote-plan";

type JobStatus = "open" | "quiet" | "won";
const ST: Record<JobStatus, { label: string; cls: string }> = {
  open: { label: "ยังไม่ปิดขาย · กำลังเสนอ", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  quiet: { label: "ยังไม่ปิดขาย · เงียบ", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  won: { label: "ปิดขายแล้ว (Win)", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thD = (s: string | null) => (s ? `${+s.slice(8, 10)} ${TH_M[+s.slice(5, 7) - 1]} ${String(+s.slice(0, 4) + 543).slice(2)}` : "–");
const n0 = (n: number) => Math.round(n).toLocaleString("th-TH");
const card = "rounded-2xl border border-slate-200/70 bg-white shadow-sm";
const NONE = "ไม่ระบุ";

interface Line { mat: string; qty: number; n: string; u: string; cat: string; fam: string; color: string }
interface Job { key: string; rd: string | null; rep: Q; nQuotes: number; status: JobStatus; store: string; code: string | null; owner: string | null; ownerName: string; model: string; prov: string; date: string; lines: Line[] }

function buildJobs(d: QpData): Job[] {
  const person = (k: string | null) => (k ? d.people[k]?.n ?? k : "ไม่มีผู้รับผิดชอบ");
  const groups = new Map<string, Q[]>();
  for (const q of d.quotes) { const k = q.rd ?? q.base; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(q); }
  const lineOf = (mat: string, qty: number): Line => {
    const p: Prod | undefined = d.prods[mat];
    const u = !p?.u || p.u === "undefined" || p.u === "null" ? "ไม่ระบุหน่วย" : p.u;
    return { mat, qty, n: p?.n ?? mat, u, cat: p?.cat || "acc", fam: p?.fam || "อื่น ๆ", color: colorOf(p) };
  };
  return [...groups].map(([key, qs]) => {
    const rep = [...qs].sort((a, b) => Number(b.state === "won") - Number(a.state === "won") || Number(a.alt) - Number(b.alt) || b.modified.localeCompare(a.modified))[0];
    const status: JobStatus = qs.some((q) => q.state === "won") ? "won" : qs.some((q) => q.state === "open") ? "open" : "quiet";
    return {
      key, rd: rep.rd, rep, nQuotes: qs.length, status, store: rep.store ?? "ไม่ระบุร้าน", code: rep.code, owner: rep.owner, ownerName: person(rep.owner),
      model: rep.model ?? NONE, prov: rep.prov ?? NONE, date: (rep.created ?? rep.modified).slice(0, 10), lines: rep.items.map(([m, n]) => lineOf(m, n)),
    };
  });
}

/* ---------- ตัวกรอง ---------- */
interface F { status: JobStatus[]; cat: string[]; fam: string[]; color: string[]; model: string[]; prov: string[]; store: string[]; owner: string[]; from: string; to: string }
/** เริ่มต้น = กลุ่มกระเบื้อง (คำถามหลักของทีม) ; ล้างตัวกรอง = กลับมาค่านี้ ; เลือกกลุ่มอื่นได้ */
const F0: F = { status: ["open", "quiet", "won"], cat: ["tile"], fam: [], color: [], model: [], prov: [], store: [], owner: [], from: "", to: "" };
const pick = (vals: string[], v: string) => !vals.length || vals.includes(v);
const lineOk = (l: Line, f: F) => pick(f.cat, l.cat) && pick(f.fam, l.fam) && pick(f.color, l.color);
const jobOk = (j: Job, f: F) => f.status.includes(j.status) && pick(f.model, j.model) && pick(f.prov, j.prov) && pick(f.store, j.store) && pick(f.owner, j.owner ?? "") && (!f.from || j.date >= f.from) && (!f.to || j.date <= f.to);
const productFiltered = (f: F) => !!(f.cat.length || f.fam.length || f.color.length);

function Multi({ label, opts, value, onChange, wide }: { label: string; opts: { v: string; t: string; n: number }[]; value: string[]; onChange: (v: string[]) => void; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const shown = opts.filter((o) => !q || o.t.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className={cn("inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12.5px] font-semibold ring-1", value.length ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-200 hover:ring-indigo-300")}>
        {label}: {value.length ? (value.length === 1 ? opts.find((o) => o.v === value[0])?.t ?? value[0] : `${value.length} รายการ`) : "ทั้งหมด"}
        <Icon name="expand_more" style={{ fontSize: 16 }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className={cn("absolute left-0 z-40 mt-1 rounded-xl bg-white p-2 shadow-xl ring-1 ring-slate-200", wide ? "w-80" : "w-64")}>
            {opts.length > 8 && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา" className="mb-1.5 w-full rounded-lg px-2.5 py-1.5 text-[12.5px] ring-1 ring-slate-200 outline-none focus:ring-indigo-400" />}
            <div className="max-h-72 overflow-y-auto">
              {shown.map((o) => {
                const on = value.includes(o.v);
                return (
                  <button key={o.v} onClick={() => onChange(on ? value.filter((x) => x !== o.v) : [...value, o.v])} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-slate-50">
                    <Icon name={on ? "check_box" : "check_box_outline_blank"} className={on ? "text-indigo-600" : "text-slate-300"} style={{ fontSize: 18 }} />
                    <span className="flex-1 truncate">{o.t}</span><span className="text-[11px] text-slate-400">{n0(o.n)}</span>
                  </button>
                );
              })}
              {!shown.length && <p className="px-2 py-3 text-center text-[12px] text-slate-400">ไม่มีตัวเลือก</p>}
            </div>
            {value.length > 0 && <button onClick={() => onChange([])} className="mt-1 w-full rounded-lg py-1 text-[12px] font-semibold text-rose-600 hover:bg-rose-50">ล้างตัวเลือก</button>}
          </div>
        </>
      )}
    </div>
  );
}
/** ตัวเลือกพร้อมจำนวน Job ; pool = Job ที่ผ่านตัวกรองอื่นแล้ว */
function optsOf(pool: Job[], get: (j: Job) => string[], label: (v: string) => string = (v) => v) {
  const c = new Map<string, number>();
  for (const j of pool) for (const v of new Set(get(j))) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th")).map(([v, n]) => ({ v, t: label(v), n }));
}

/* ---------- ตารางสรุป ---------- */
interface Agg { k: string; label: string; sub?: string; jobs: Record<JobStatus, number>; qty: Map<string, number> }
const qtyText = (m: Map<string, number>) => [...m].filter(([, n]) => n > 0).map(([u, n]) => `${n0(n)} ${u || ""}`.trim()).join(" · ") || "–";
const qtyMain = (m: Map<string, number>) => Math.max(0, ...[...m.values()]);
type SortKey = "label" | "open" | "won" | "total" | "qty";
function AggTable({ title, icon, rows, colLabel }: { title: string; icon: string; rows: Agg[]; colLabel: string }) {
  const [sort, setSort] = useState<SortKey>("total");
  const [more, setMore] = useState(false);
  const tot = (a: Agg) => a.jobs.open + a.jobs.quiet + a.jobs.won;
  const val = (a: Agg) => (sort === "open" ? a.jobs.open + a.jobs.quiet : sort === "won" ? a.jobs.won : sort === "qty" ? qtyMain(a.qty) : tot(a));
  const sorted = [...rows].sort((a, b) => (sort === "label" ? a.label.localeCompare(b.label, "th") : val(b) - val(a) || a.label.localeCompare(b.label, "th")));
  const show = more ? sorted : sorted.slice(0, 10);
  const th = (k: SortKey, t: string, right = true) => (
    <th className={cn("cursor-pointer select-none px-2 py-1.5 hover:text-indigo-700", right ? "text-right" : "text-left", sort === k && "text-indigo-700")} onClick={() => setSort(k)}>{t}{sort === k ? " ▼" : ""}</th>
  );
  return (
    <section className={cn(card, "overflow-hidden")}>
      <p className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2 text-[13px] font-bold text-slate-800"><Icon name={icon} style={{ fontSize: 18 }} />{title} <span className="font-normal text-slate-400">· {n0(rows.length)} รายการ</span></p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-[12px]">
          <thead className="bg-slate-50 text-[11px] text-slate-500"><tr>{th("label", colLabel, false)}{th("open", "ยังไม่ปิด (Job)")}{th("won", "ปิดแล้ว (Job)")}{th("total", "รวม Job")}{th("qty", "จำนวนสินค้า")}</tr></thead>
          <tbody>
            {show.map((a) => (
              <tr key={a.k} className="border-t border-slate-100">
                <td className="px-2 py-1.5"><span className="font-semibold text-slate-800">{a.label}</span>{a.sub && <span className="block text-[10.5px] text-slate-400">{a.sub}</span>}</td>
                <td className="px-2 text-right text-amber-700">{n0(a.jobs.open + a.jobs.quiet)}{a.jobs.quiet ? <span className="text-[10.5px] text-slate-400"> (เงียบ {n0(a.jobs.quiet)})</span> : null}</td>
                <td className="px-2 text-right text-emerald-700">{n0(a.jobs.won)}</td>
                <td className="px-2 text-right font-bold">{n0(tot(a))}</td>
                <td className="px-2 text-right text-slate-600">{qtyText(a.qty)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="p-4 text-center text-slate-400">ไม่มีข้อมูลตามตัวกรอง</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > 10 && <button onClick={() => setMore(!more)} className="w-full border-t border-slate-100 py-1.5 text-[12px] font-bold text-indigo-600">{more ? "ย่อ" : `ดูทั้งหมด ${n0(rows.length)} รายการ`}</button>}
    </section>
  );
}

export function QuoteSearchScreen() {
  const [d, setD] = useState<QpData | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    fetch("/api/quote-plan", { cache: "no-store" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error === "forbidden" ? "หน้านี้ไม่เปิดให้บทบาทของคุณ" : j.error ?? `โหลดไม่สำเร็จ (${r.status})`); return j as QpData; })
      .then((j) => { if (!off) setD(j); })
      .catch((e) => { if (!off) setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { off = true; };
  }, []);
  return (
    <div className="min-h-screen bg-[#f6f5f8] pb-16">
      <div className="mx-auto max-w-6xl px-3 pt-4 md:px-5">
        <Link href="/app/quote-plan" className="inline-flex items-center gap-1 text-[12.5px] text-slate-500 hover:text-slate-800"><Icon name="arrow_back" style={{ fontSize: 16 }} />ใบเสนอราคาแจ้งแผนผลิต</Link>
        <h1 className="mt-1 text-[20px] font-bold text-slate-900">ค้นหาใบเสนอราคาตามสินค้า</h1>
        <p className="text-[12px] text-slate-500">กรองตามกลุ่ม · รุ่น · สี ดูว่ามีกี่ Job ยังไม่ปิดขาย / ปิดขายแล้ว อยู่ร้านไหน พนักงานคนใด · 1 Job = 1 โครงการ Rudy (ใช้ใบเสนอราคาหลักล่าสุด ไม่นับเวอร์ชันซ้ำ)</p>
        {err && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700 ring-1 ring-rose-200">{err}</p>}
        {!d && !err && <p className="py-16 text-center text-[13px] text-slate-400">กำลังโหลดใบเสนอราคา...</p>}
        {d && <Search data={d} />}
      </div>
    </div>
  );
}

function Search({ data }: { data: QpData }) {
  const [jobs] = useState(() => buildJobs(data));
  const [f, setF] = useState<F>(F0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [moreJobs, setMoreJobs] = useState(false);
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((o) => ({ ...o, [k]: v }));
  const prodF = productFiltered(f);

  // Job ที่ผ่านตัวกรองฝั่งร้าน / คน / วันที่ / สถานะ + มีสินค้าตรงตัวกรองสินค้า
  const base = jobs.filter((j) => jobOk(j, f));
  const matched = base.map((j) => ({ j, lines: j.lines.filter((l) => lineOk(l, f)) })).filter((x) => !prodF || x.lines.length > 0);
  // ตัวเลือกแบบต่อกัน: กลุ่ม -> รุ่น -> สี (นับ Job จาก base)
  const linesOf = (fx: Partial<F>) => (j: Job) => j.lines.filter((l) => pick(fx.cat ?? [], l.cat) && pick(fx.fam ?? [], l.fam));
  const catOpts = optsOf(base, (j) => j.lines.map((l) => l.cat), (v) => CAT_T[v] ?? v);
  const famOpts = optsOf(base, (j) => linesOf({ cat: f.cat })(j).map((l) => l.fam));
  const colorOpts = optsOf(base, (j) => linesOf({ cat: f.cat, fam: f.fam })(j).map((l) => l.color));
  const others = (k: keyof F) => jobs.filter((j) => jobOk(j, { ...f, [k]: k === "status" ? F0.status : [] }) && (!prodF || j.lines.some((l) => lineOk(l, f))));

  const count = (st: JobStatus) => matched.filter((x) => x.j.status === st).length;
  const qtyAll = new Map<string, number>();
  for (const x of matched) for (const l of x.lines) qtyAll.set(l.u, (qtyAll.get(l.u) ?? 0) + l.qty);
  const nQuotes = matched.reduce((s, x) => s + x.j.nQuotes, 0);

  const agg = (keyOf: (x: { j: Job; lines: Line[] }) => { k: string; label: string; sub?: string } | null) => {
    const m = new Map<string, Agg>();
    for (const x of matched) {
      const g = keyOf(x);
      if (!g) continue;
      if (!m.has(g.k)) m.set(g.k, { ...g, jobs: { open: 0, quiet: 0, won: 0 }, qty: new Map() });
      const a = m.get(g.k)!;
      a.jobs[x.j.status]++;
      for (const l of x.lines) a.qty.set(l.u, (a.qty.get(l.u) ?? 0) + l.qty);
    }
    return [...m.values()];
  };
  const byStore = agg((x) => ({ k: x.j.code ?? x.j.store, label: x.j.store, sub: [x.j.code, x.j.model !== NONE ? x.j.model : null, x.j.prov !== NONE ? x.j.prov : null].filter(Boolean).join(" · ") }));
  const byOwner = agg((x) => ({ k: x.j.owner ?? "-", label: x.j.ownerName, sub: x.j.store }));
  // ตามรุ่น + สี : นับต่อบรรทัดสินค้า (Job หนึ่งมีได้หลายรุ่น / สี)
  const byFamColor = (() => {
    const m = new Map<string, Agg>();
    for (const x of matched) {
      const seen = new Set<string>();
      for (const l of x.lines) {
        const k = `${l.cat}|${l.fam}|${l.color}`;
        if (!m.has(k)) m.set(k, { k, label: `${l.fam} · ${l.color}`, sub: CAT_T[l.cat] ?? l.cat, jobs: { open: 0, quiet: 0, won: 0 }, qty: new Map() });
        const a = m.get(k)!;
        if (!seen.has(k)) { a.jobs[x.j.status]++; seen.add(k); }
        a.qty.set(l.u, (a.qty.get(l.u) ?? 0) + l.qty);
      }
    }
    return [...m.values()];
  })();

  const jobList = [...matched].sort((a, b) => b.j.date.localeCompare(a.j.date));
  const shownJobs = moreJobs ? jobList : jobList.slice(0, 30);
  const anyFilter = JSON.stringify(f) !== JSON.stringify(F0);

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const fText = [
      `สถานะ: ${f.status.map((s) => ST[s].label).join(", ")}`, f.cat.length && `กลุ่ม: ${f.cat.map((c) => CAT_T[c] ?? c).join(", ")}`, f.fam.length && `รุ่น: ${f.fam.join(", ")}`,
      f.color.length && `สี: ${f.color.join(", ")}`, f.model.length && `โมเดลร้าน: ${f.model.join(", ")}`, f.prov.length && `จังหวัด: ${f.prov.join(", ")}`,
      f.store.length && `ร้าน: ${f.store.join(", ")}`, f.owner.length && `พนักงาน: ${f.owner.map((o) => data.people[o]?.n ?? o).join(", ")}`, (f.from || f.to) && `วันที่สร้างใบ: ${f.from || "…"} ถึง ${f.to || "…"}`,
    ].filter(Boolean).join(" · ");
    const head = [[`ค้นหาใบเสนอราคาตามสินค้า · ข้อมูล ณ ${data.syncedAt ? thD(new Date(Date.parse(data.syncedAt) + 7 * 3600e3).toISOString().slice(0, 10)) : "-"}`], [`ตัวกรอง: ${fText}`], ["1 Job = 1 โครงการ Rudy (ใช้ใบเสนอราคาหลักล่าสุด) · จำนวนสินค้านับเฉพาะรายการที่ตรงตัวกรอง"], []];
    const sheet = (name: string, rows: Record<string, unknown>[]) => {
      const ws = XLSX.utils.aoa_to_sheet(head);
      XLSX.utils.sheet_add_json(ws, rows, { origin: head.length });
      XLSX.utils.book_append_sheet(wb, ws, name);
    };
    const aggRows = (rows: Agg[], col: string) => rows.map((a) => ({ [col]: a.label, "รายละเอียด": a.sub ?? "", "ยังไม่ปิด · กำลังเสนอ (Job)": a.jobs.open, "ยังไม่ปิด · เงียบ (Job)": a.jobs.quiet, "ปิดขายแล้ว (Job)": a.jobs.won, "รวม Job": a.jobs.open + a.jobs.quiet + a.jobs.won, "จำนวนสินค้า": qtyText(a.qty) }));
    sheet("สรุปตามร้าน", aggRows(byStore.sort((a, b) => b.jobs.open + b.jobs.quiet + b.jobs.won - (a.jobs.open + a.jobs.quiet + a.jobs.won)), "ร้าน"));
    sheet("สรุปตามพนักงาน", aggRows(byOwner.sort((a, b) => b.jobs.open + b.jobs.quiet + b.jobs.won - (a.jobs.open + a.jobs.quiet + a.jobs.won)), "พนักงานขาย"));
    sheet("สรุปตามรุ่น-สี", byFamColor.map((a) => { const [cat, fam, color] = a.k.split("|"); return { "กลุ่ม": CAT_T[cat] ?? cat, "รุ่น": fam, "สี": color, "ยังไม่ปิด (Job)": a.jobs.open + a.jobs.quiet, "ปิดขายแล้ว (Job)": a.jobs.won, "จำนวนสินค้า": qtyText(a.qty) }; }));
    sheet("รายการ Job", jobList.map(({ j, lines }) => ({ "Job (โครงการ Rudy / ใบหลัก)": j.key, "ใบเสนอราคาหลัก": j.rep.id, "จำนวนเวอร์ชัน": j.nQuotes, "สถานะ": ST[j.status].label, "วันที่สร้างใบ": j.date, "ร้าน": j.store, "รหัสร้าน": j.code ?? "", "โมเดลร้าน": j.model, "จังหวัด": j.prov, "พนักงานขาย": j.ownerName, "ลูกค้า": j.rep.cust, "รายการสินค้าที่ตรงตัวกรอง": lines.length, "จำนวนสินค้า": qtyText(lines.reduce((m, l) => m.set(l.u, (m.get(l.u) ?? 0) + l.qty), new Map<string, number>())) })));
    sheet("รายการสินค้า", jobList.flatMap(({ j, lines }) => lines.map((l) => ({ "Job": j.key, "ใบเสนอราคาหลัก": j.rep.id, "สถานะ": ST[j.status].label, "ร้าน": j.store, "พนักงานขาย": j.ownerName, "กลุ่ม": CAT_T[l.cat] ?? l.cat, "รุ่น": l.fam, "สี": l.color, "mat_code": l.mat, "ชื่อสินค้า": l.n, "หน่วย": l.u, "จำนวน": l.qty }))));
    XLSX.writeFile(wb, `ค้นหาใบเสนอราคาตามสินค้า_${data.today}.xlsx`);
  };

  return (
    <>
      {/* ตัวกรอง */}
      <section className={cn(card, "mt-3 space-y-2.5 p-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-bold text-slate-500">สถานะ:</span>
          {(Object.keys(ST) as JobStatus[]).map((s) => {
            const on = f.status.includes(s);
            return <button key={s} onClick={() => set("status", on ? f.status.filter((x) => x !== s) : [...f.status, s])} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1", on ? ST[s].cls : "bg-white text-slate-400 ring-slate-200 line-through")}>{ST[s].label}</button>;
          })}
        </div>
        <p className="-mt-1 text-[11px] leading-relaxed text-slate-500">
          กำลังเสนอ = ใบล่าสุดไม่เกิน {QP_OPEN_DAYS} วัน · เงียบ = {QP_OPEN_DAYS + 1}–{QP_QUIET_DAYS} วัน · Win = มีสัญญาใน Rudy หรือ Opp ใน CRM เป็น Won · ไม่แสดงใบที่ Lost / ยกเลิก / ไม่ขยับเกิน {QP_QUIET_DAYS} วัน
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-bold text-slate-500">สินค้า:</span>
          <Multi label="กลุ่ม" opts={catOpts} value={f.cat} onChange={(v) => setF((o) => ({ ...o, cat: v, fam: [], color: [] }))} />
          <Multi label="รุ่น" opts={famOpts} value={f.fam} onChange={(v) => setF((o) => ({ ...o, fam: v, color: [] }))} />
          <Multi label="สี" opts={colorOpts} value={f.color} onChange={(v) => set("color", v)} wide />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-bold text-slate-500">ร้าน / คน:</span>
          <Multi label="โมเดลร้าน" opts={optsOf(others("model"), (j) => [j.model])} value={f.model} onChange={(v) => set("model", v)} />
          <Multi label="จังหวัด" opts={optsOf(others("prov"), (j) => [j.prov])} value={f.prov} onChange={(v) => set("prov", v)} />
          <Multi label="ร้าน" opts={optsOf(others("store"), (j) => [j.store])} value={f.store} onChange={(v) => set("store", v)} wide />
          <Multi label="พนักงานขาย" opts={optsOf(others("owner"), (j) => [j.owner ?? ""], (v) => (v ? data.people[v]?.n ?? v : "ไม่มีผู้รับผิดชอบ"))} value={f.owner} onChange={(v) => set("owner", v)} wide />
          <label className="flex items-center gap-1 text-[12px] text-slate-500">สร้างใบตั้งแต่<input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} className="rounded-lg px-2 py-1 text-[12px] ring-1 ring-slate-200" /></label>
          <label className="flex items-center gap-1 text-[12px] text-slate-500">ถึง<input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set("to", e.target.value)} className="rounded-lg px-2 py-1 text-[12px] ring-1 ring-slate-200" /></label>
          {anyFilter && <button onClick={() => setF(F0)} className="text-[12px] font-semibold text-rose-600 hover:underline">ล้างตัวกรอง (กลับเป็นกระเบื้อง)</button>}
          <button onClick={exportExcel} disabled={!matched.length} className="ml-auto inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[12.5px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"><Icon name="download" style={{ fontSize: 17 }} />Excel ตามตัวกรอง</button>
        </div>
      </section>

      {/* ตัวเลข */}
      <section className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Num n={matched.length} t="Job ทั้งหมด" sub={`${n0(nQuotes)} ใบ (รวมเวอร์ชัน)`} />
        <Num n={count("open") + count("quiet")} t="ยังไม่ปิดขาย" sub={count("quiet") ? `เงียบ ${n0(count("quiet"))} Job` : undefined} tone="text-amber-700" />
        <Num n={count("won")} t="ปิดขายแล้ว (Win)" tone="text-emerald-700" />
        <Num n={byStore.length} t="ร้าน" />
        <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70"><p className="text-[11px] text-slate-500">จำนวนสินค้า{prodF ? " (ตรงตัวกรอง)" : ""}</p><p className="mt-0.5 text-[14px] font-bold leading-snug text-slate-900">{qtyText(qtyAll)}</p></div>
      </section>
      {!prodF && <p className="mt-2 text-[11.5px] text-slate-500">ยังไม่ได้เลือกกลุ่มสินค้า · จำนวนสินค้านับทุกรายการในใบ (หลายหน่วยปนกัน) เลือกกลุ่ม / รุ่น / สี เพื่อดูเฉพาะสินค้านั้น</p>}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <AggTable title="ตามร้าน" icon="storefront" rows={byStore} colLabel="ร้าน" />
        <AggTable title="ตามพนักงานขาย" icon="badge" rows={byOwner} colLabel="พนักงานขาย" />
      </div>
      <div className="mt-3"><AggTable title="ตามรุ่น + สี" icon="palette" rows={byFamColor} colLabel="รุ่น · สี" /></div>

      {/* รายการ Job */}
      <section className={cn(card, "mt-3 overflow-hidden")}>
        <p className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-2 text-[13px] font-bold text-slate-800"><Icon name="list_alt" style={{ fontSize: 18 }} />รายการ Job <span className="font-normal text-slate-400">· {n0(jobList.length)} Job · ล่าสุดก่อน · กดแถวเพื่อดูสินค้า</span></p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-[12px]">
            <thead className="bg-slate-50 text-[11px] text-slate-500"><tr><th className="w-7" /><th className="px-2 py-1.5 text-left">Job / ใบหลัก</th><th className="px-2 text-left">ร้าน</th><th className="px-2 text-left">พนักงานขาย</th><th className="px-2 text-left">ลูกค้า</th><th className="px-2 text-left">สถานะ</th><th className="px-2 text-left">สร้างใบ</th><th className="px-3 text-right">สินค้า{prodF ? "ที่ตรง" : ""}</th></tr></thead>
            <tbody>
              {shownJobs.flatMap(({ j, lines }) => {
                const isOpen = openKey === j.key;
                const row = (
                  <tr key={j.key} onClick={() => setOpenKey(isOpen ? null : j.key)} className={cn("cursor-pointer border-t border-slate-100 hover:bg-slate-50", isOpen && "bg-indigo-50/40")}>
                    <td className="pl-2 text-slate-400"><Icon name={isOpen ? "expand_more" : "chevron_right"} style={{ fontSize: 17 }} /></td>
                    <td className="px-2 py-1.5"><span className="font-mono text-[11px] text-slate-700">{j.key}</span>{j.key !== j.rep.id && <span className="block font-mono text-[10px] text-slate-400">{j.rep.id}{j.nQuotes > 1 ? ` · ${j.nQuotes} เวอร์ชัน` : ""}</span>}</td>
                    <td className="max-w-[200px] truncate px-2 text-slate-800">{j.store}</td>
                    <td className="whitespace-nowrap px-2 text-slate-700">{j.ownerName}</td>
                    <td className="max-w-[180px] truncate px-2 text-slate-700">{j.rep.cust}</td>
                    <td className="px-2"><span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1", ST[j.status].cls)}>{ST[j.status].label}</span></td>
                    <td className="whitespace-nowrap px-2 text-slate-500">{thD(j.date)}</td>
                    <td className="px-3 text-right text-slate-600">{qtyText(lines.reduce((m, l) => m.set(l.u, (m.get(l.u) ?? 0) + l.qty), new Map<string, number>()))}</td>
                  </tr>
                );
                if (!isOpen) return [row];
                return [row, (
                  <tr key={j.key + "-l"} className="bg-indigo-50/30">
                    <td colSpan={8} className="px-3 pb-3 pt-1">
                      <div className="ml-6 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
                        <table className="w-full text-[11.5px]">
                          <thead className="bg-slate-50 text-[10.5px] text-slate-500"><tr><th className="px-3 py-1 text-left">กลุ่ม</th><th className="px-2 text-left">รุ่น</th><th className="px-2 text-left">สี</th><th className="px-2 text-left">สินค้า</th><th className="px-3 text-right">จำนวน</th></tr></thead>
                          <tbody>
                            {[...lines].sort((a, b) => b.qty - a.qty).map((l) => (
                              <tr key={l.mat} className="border-t border-slate-100"><td className="px-3 py-1 text-slate-500">{CAT_T[l.cat] ?? l.cat}</td><td className="px-2">{l.fam}</td><td className="px-2">{l.color}</td><td className="px-2 text-slate-800">{l.n} <span className="font-mono text-[10px] text-slate-400">{l.mat}</span></td><td className="px-3 text-right font-semibold">{n0(l.qty)} {l.u}</td></tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="border-t border-slate-100 px-3 py-1 text-[10.5px] text-slate-400">{[j.model !== NONE && j.model, j.prov !== NONE && j.prov, j.rep.pkg, j.rd && `Rudy ${j.rd}`].filter(Boolean).join(" · ")}</p>
                      </div>
                    </td>
                  </tr>
                )];
              })}
              {!jobList.length && <tr><td colSpan={8} className="p-6 text-center text-slate-400">ไม่มี Job ตามตัวกรอง</td></tr>}
            </tbody>
          </table>
        </div>
        {jobList.length > 30 && <button onClick={() => setMoreJobs(!moreJobs)} className="w-full border-t border-slate-100 py-2 text-[12px] font-bold text-indigo-600">{moreJobs ? "ย่อ" : `ดูทั้งหมด ${n0(jobList.length)} Job`}</button>}
      </section>
      <p className="mt-3 text-[11px] text-slate-400">สถานะ: ปิดขายแล้ว = ใบในโครงการมีสถานะ Win ; เงียบ = ใบไม่ขยับนาน (ตามกติกาหน้าใบเสนอราคาแจ้งแผนผลิต) ; สีที่ระบบไม่มีแยกไว้ แกะจากชื่อสินค้า ส่วนที่แกะไม่ได้แสดงเป็น &quot;ไม่ระบุสี&quot;</p>
    </>
  );
}
function Num({ n, t, sub, tone = "text-slate-900" }: { n: number; t: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/70">
      <p className="text-[11px] text-slate-500">{t}</p>
      <p className={cn("text-[22px] font-bold leading-tight", tone)}>{n0(n)}</p>
      {sub && <p className="text-[10.5px] text-slate-400">{sub}</p>}
    </div>
  );
}
