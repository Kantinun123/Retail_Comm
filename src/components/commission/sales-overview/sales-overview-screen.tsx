"use client";
/* ยอดขายและเป้า (/app/sales-overview) — Admin / หัวหน้า Area / Area / Coach / RE เห็นร้านตามสิทธิ์ (API /api/sales-overview)
   คัดลอกจาก sales-targets-mock-screen แล้วเปลี่ยนแหล่งข้อมูลเป็น API ; การ์ดหน้าหลัก = SalesOverviewCard */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

type KindKey = "service_sales" | "product_sales" | "design_intake";
type Cell = [number, number, Record<string, [number, number]>];
interface Store { code: string; name: string; model: string; region: string; area: string; coach: string; k: Record<KindKey, Cell[]> }
interface Overview { ok: boolean; error?: string; role: string; year: number; curMonth: number; generatedAt: string; groups: Record<string, string[]>; stores: Store[] }
/* ข้อมูลชุดปัจจุบัน: ตั้งค่าก่อน render ลูก (คอมโพเนนต์ลูกอ่านค่าตรงนี้ เหมือนหน้าวางแผนการผลิต) */
let D: Overview = { ok: false, role: "", year: new Date().getFullYear(), curMonth: 1, generatedAt: "", groups: {}, stores: [] };
let pending: Promise<Overview> | null = null;
let cachedAt = 0;
function loadOverview(): Promise<Overview> {
  if (!pending || Date.now() - cachedAt > 5 * 60 * 1000) {
    cachedAt = Date.now();
    pending = fetch("/api/sales-overview").then((r) => r.json()).catch(() => ({ ok: false, error: "โหลดไม่สำเร็จ" })) as Promise<Overview>;
    pending.then((d) => { if (d.ok) D = d; else pending = null; });
  }
  return pending;
}
function useOverview() {
  const [d, setD] = useState<Overview | null>(null);
  useEffect(() => {
    let stop = false;
    loadOverview().then((x) => { if (!stop) setD(x); });
    return () => { stop = true; };
  }, []);
  return d;
}

const KINDS: { k: KindKey; label: string; icon: string; unit: "baht" | "count"; tone: string }[] = [
  { k: "service_sales", label: "ยอดขายงานบริการ", icon: "home_repair_service", unit: "baht", tone: "text-[#d32029] bg-red-50" },
  { k: "product_sales", label: "ยอดขายสินค้า", icon: "shopping_cart", unit: "baht", tone: "text-amber-700 bg-amber-50" },
  { k: "design_intake", label: "แบบรับเข้า", icon: "architecture", unit: "count", tone: "text-sky-700 bg-sky-50" },
];
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const lastFull = () => Math.max(1, D.curMonth - 1); // เดือนที่ครบล่าสุด
const money = (n: number) => (Math.abs(n) >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `฿${(n / 1e3).toFixed(0)}K` : `฿${Math.round(n)}`);
const fmt = (n: number, u: "baht" | "count") => (u === "baht" ? money(n) : `${Math.round(n).toLocaleString("th-TH")} แบบ`);
const pctCls = (p: number | null) => (p == null ? "text-slate-400" : p >= 100 ? "text-emerald-600" : p >= 80 ? "text-amber-600" : "text-rose-600");
const barCls = (p: number | null) => (p == null ? "bg-slate-300" : p >= 100 ? "bg-emerald-500" : p >= 80 ? "bg-amber-400" : "bg-rose-500");
const pct = (a: number, t: number) => (t > 0 ? (a / t) * 100 : null);

type Role = "admin" | "head" | "area" | "coach";
type Mode = "month" | "ytd";
interface Agg { a: number; t: number; ly: number; g: Record<string, [number, number]> }
/** รวมยอดของร้านชุดหนึ่ง: เดือน m (1–12) หรือสะสม ม.ค.–m */
function agg(list: Store[], k: KindKey, mode: Mode, m: number): Agg {
  const out: Agg = { a: 0, t: 0, ly: 0, g: {} };
  const from = mode === "ytd" ? 1 : m;
  for (const s of list) for (let i = from; i <= m; i++) {
    const cur = s.k[k][12 + i - 1], prev = s.k[k][i - 1];
    out.a += cur[0]; out.t += cur[1]; out.ly += prev[0];
    for (const [g, v] of Object.entries(cur[2] ?? {})) { const x = (out.g[g] ??= [0, 0]); x[0] += v[0]; x[1] += v[1]; }
  }
  return out;
}

const roleOf = (r: string): Role => (r === "admin" ? "admin" : r === "area_head" ? "head" : r === "coach" || r === "re" ? "coach" : "area");
export function SalesOverviewScreen() {
  const d = useOverview();
  if (!d) return <div className="py-16 text-center text-[12.5px] text-slate-400">กำลังโหลด…</div>;
  if (!d.ok) return <div className="py-16 text-center text-[12.5px] text-rose-600">{d.error === "forbidden" ? "หน้านี้สำหรับ Admin / หัวหน้า Area / Area / Coach" : d.error === "unauthenticated" ? "กรุณาเข้าสู่ระบบ" : d.error ?? "โหลดไม่สำเร็จ"}</div>;
  return <OverviewBody />;
}
function OverviewBody() {
  const role = roleOf(D.role);
  const [mode, setMode] = useState<Mode>("ytd");
  const [m, setM] = useState(lastFull());
  const [open, setOpen] = useState<KindKey | null>("service_sales");
  const [model, setModel] = useState<string | null>(null);
  const scope = useMemo(() => D.stores.filter((s) => !model || s.model === model), [model]);
  const who = role === "admin" ? "ทุกร้าน" : role === "head" ? "ทุก Area" : `ร้านที่ดูแล ${D.stores.length} ร้าน`;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1280px] px-3 pb-16 pt-4 md:px-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h1 className="text-[19px] font-bold text-slate-900">ยอดขายและเป้า</h1>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">{who} · ข้อมูล ณ {D.generatedAt.slice(0, 10)}</span>
      </div>
      <p className="mb-3 text-[11.5px] text-slate-500">ACT = ยอดจริง · TG = เป้า · LY = ช่วงเดียวกันปีก่อน · ร้าน HE / SCG Home ที่ยังเป็นตัวแทน</p>

      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* ---------- การ์ดหน้าหลัก ---------- */}
        <section className="h-fit rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-slate-900"><Icon name="flag" className="text-[#d32029]" />ยอดขายและเป้า</h2>
            <span className="text-[10.5px] text-slate-400">{scope.length} ร้าน</span>
          </div>
          <div className="mb-3 flex items-center gap-2">
            <div className="flex rounded-xl bg-slate-100 p-0.5">
              {([["ytd", "สะสมปี"], ["month", "รายเดือน"]] as const).map(([k, t]) => (
                <button key={k} onClick={() => setMode(k)} className={cn("whitespace-nowrap rounded-lg px-3 py-1 text-[11.5px] font-bold", mode === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{t}</button>
              ))}
            </div>
            <select value={m} onChange={(e) => setM(+e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11.5px] font-semibold">
              {Array.from({ length: lastFull() }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{mode === "ytd" ? `ม.ค.–${TH_M[i - 1]}` : TH_M[i - 1]}</option>)}
            </select>
            <select value={model ?? ""} onChange={(e) => setModel(e.target.value || null)} className="ml-auto rounded-lg border border-slate-200 px-2 py-1 text-[11.5px]">
              <option value="">ทุกโมเดล</option><option>Housing Expert</option><option>SCG Home</option>
            </select>
          </div>
          <div className="space-y-2">
            {KINDS.map((K) => <KpiRow key={K.k} K={K} scope={scope} mode={mode} m={m} active={open === K.k} onClick={() => setOpen(K.k)} />)}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-slate-400">สะสมปี: % = เทียบเป้าสะสมถึงเดือนที่เลือก · แถบ = เทียบเป้าทั้งปี · ขีดดำ = ควรถึงตอนนี้ · คาดสิ้นปี = ยอดเฉลี่ยต่อเดือน × 12 เทียบเป้าทั้งปี · % เป้า ไม่ปรับ VAT (เหมือน Power BI)</p>
        </section>

        {/* ---------- รายละเอียดเมื่อกด ---------- */}
        {open && <Detail K={KINDS.find((x) => x.k === open)!} scope={scope} role={role} mode={mode} m={m} />}
      </div>
    </div>
  );
}

function KpiRow({ K, scope, mode, m, active, onClick }: { K: (typeof KINDS)[number]; scope: Store[]; mode: Mode; m: number; active: boolean; onClick: () => void }) {
  const x = agg(scope, K.k, mode, m);
  const p = pct(x.a, x.t), ly = x.ly > 0 ? ((x.a - x.ly) / x.ly) * 100 : null;
  const year = agg(scope, K.k, "ytd", 12);
  const forecast = mode === "ytd" ? (x.a / m) * 12 : null;
  const fp = forecast != null ? pct(forecast, year.t) : null;
  const reach = scope.filter((s) => { const y = agg([s], K.k, mode, m); return y.t > 0 && y.a >= y.t; }).length;
  const withT = scope.filter((s) => agg([s], K.k, mode, m).t > 0).length;
  return (
    <button onClick={onClick} className={cn("w-full rounded-2xl border p-3 text-left transition-all hover:-translate-y-0.5", active ? "border-[#d32029] bg-red-50/30" : "border-slate-100 bg-white")}>
      <div className="flex items-center gap-2">
        <span className={cn("grid h-8 w-8 place-items-center rounded-xl", K.tone)}><Icon name={K.icon} style={{ fontSize: 18 }} /></span>
        <span className="flex-1 text-[13px] font-bold text-slate-800">{K.label}</span>
        <span className={cn("text-[17px] font-bold", pctCls(p))}>{p == null ? "–" : `${p.toFixed(0)}%`}</span>
      </div>
      <div className="mt-2 flex items-baseline justify-between text-[12px]">
        <span><b className="text-[14px] text-slate-900">{fmt(x.a, K.unit)}</b> <span className="text-slate-400">/ {fmt(x.t, K.unit)}</span></span>
        <span className={cn("font-bold", ly == null ? "text-slate-400" : ly >= 0 ? "text-emerald-600" : "text-rose-600")}>{ly == null ? "LY –" : `${ly >= 0 ? "▲" : "▼"} ${Math.abs(ly).toFixed(0)}% vs LY`}</span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-slate-100">
        {/* สะสมปี: แถบ = ACT ÷ เป้าทั้งปี · ขีดดำ = เป้าถึงเดือนนี้ ÷ เป้าทั้งปี (ควรถึงตอนนี้) ; รายเดือน: แถบ = ACT ÷ เป้าเดือน */}
        <div className={cn("h-2 rounded-full", barCls(p))} style={{ width: `${Math.min(100, mode === "ytd" ? (pct(x.a, year.t) ?? 0) : p ?? 0)}%` }} />
        {mode === "ytd" && year.t > 0 && <span className="absolute -top-0.5 h-3 w-0.5 bg-slate-800" style={{ left: `${Math.min(100, (x.t / year.t) * 100)}%` }} title="ควรถึงตอนนี้ (เป้าสะสมถึงเดือนที่เลือก)" />}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 text-[10.5px] text-slate-500">
        <span>ขาดอีก <b className="text-slate-700">{x.t > x.a ? fmt(x.t - x.a, K.unit) : "–"}</b></span>
        <span>ถึงเป้า <b className="text-slate-700">{reach}/{withT}</b> ร้าน</span>
        {fp != null && <span>คาดสิ้นปี <b className={pctCls(fp)}>{fp.toFixed(0)}%</b> ของเป้าทั้งปี</span>}
      </div>
    </button>
  );
}

function Detail({ K, scope, role, mode, m }: { K: (typeof KINDS)[number]; scope: Store[]; role: Role; mode: Mode; m: number }) {
  const [by, setBy] = useState<"store" | "area">(role === "admin" || role === "head" ? "area" : "store");
  const [sort, setSort] = useState<"gap" | "pct" | "ly">("gap");
  const [areaF, setAreaF] = useState<string | null>(null);
  const [jobsOf, setJobsOf] = useState<Store | null>(null);
  // แนวโน้ม 12 เดือน
  const months = Array.from({ length: 12 }, (_, i) => agg(scope, K.k, "month", i + 1));
  const maxV = Math.max(1, ...months.flatMap((x) => [x.a, x.t, x.ly]));
  const W = 560, H = 150, bw = W / 12;
  // กลุ่ม
  const x = agg(scope, K.k, mode, m);
  const groups = Object.entries(x.g).map(([g, [a, t]]) => ({ g, a, t, p: pct(a, t) })).sort((a, b) => b.t - a.t);
  // ตารางเทียบ
  const unitsKey = (s: Store) => (by === "area" ? s.area : by === "store" ? s.code : s.code);
  const rows = useMemo(() => {
    const m2 = new Map<string, Store[]>();
    for (const s of scope.filter((s) => !areaF || by === "area" || s.area === areaF)) { const k = unitsKey(s); (m2.get(k) ?? m2.set(k, []).get(k)!).push(s); }
    return [...m2].map(([k, l]) => { const v = agg(l, K.k, mode, m); return { k, label: by === "area" ? k : l[0].name, sub: by === "area" ? `${l.length} ร้าน` : `${l[0].model} · ${l[0].region} · ${l[0].area}`, ...v, p: pct(v.a, v.t), lyp: v.ly > 0 ? ((v.a - v.ly) / v.ly) * 100 : null, gap: v.t - v.a }; })
      .sort((a, b) => (sort === "gap" ? b.gap - a.gap : sort === "pct" ? (a.p ?? 999) - (b.p ?? 999) : (a.lyp ?? 999) - (b.lyp ?? 999)));
  }, [scope, by, sort, K.k, mode, m, areaF]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalGap = Math.max(0, x.t - x.a);
  const top = rows.filter((r) => r.gap > 0).slice(0, 5);
  const drop = rows.filter((r) => r.lyp != null && r.lyp < -20).length;
  // heatmap ทุกตัวชี้วัด (รายร้าน)
  const heat = scope.map((s) => ({ s, ps: KINDS.map((k) => { const v = agg([s], k.k, mode, m); return pct(v.a, v.t); }) }));

  return (
    <div className="min-w-0 space-y-3">
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-slate-900">{K.label} · แนวโน้ม 12 เดือน ปี {D.year + 543}</h3>
          <span className="flex gap-3 text-[10.5px] text-slate-500"><span><i className="mr-1 inline-block h-2 w-3 rounded-sm bg-[#d32029]" />ACT</span><span><i className="mr-1 inline-block h-0.5 w-3 bg-slate-800 align-middle" />TG</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-500" />LY</span></span>
        </div>
        <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full">
          {months.map((v, i) => {
            const x0 = i * bw, h = (v.a / maxV) * H, th = (v.t / maxV) * H, lh = (v.ly / maxV) * H, future = i + 1 > lastFull();
            return (
              <g key={i}>
                <rect x={x0 + bw * 0.2} y={H - h} width={bw * 0.6} height={h} rx={3} fill={future ? "#fecaca" : v.t && v.a >= v.t ? "#10b981" : "#d32029"} opacity={i + 1 === m && mode === "month" ? 1 : 0.85} />
                {v.t > 0 && <line x1={x0 + bw * 0.1} x2={x0 + bw * 0.9} y1={H - th} y2={H - th} stroke="#0f172a" strokeWidth={2} />}
                {v.ly > 0 && <circle cx={x0 + bw / 2} cy={H - lh} r={3} fill="#0ea5e9" />}
                <text x={x0 + bw / 2} y={H + 14} textAnchor="middle" fontSize={10} fill={i + 1 === lastFull() ? "#d32029" : "#64748b"}>{TH_M[i]}</text>
              </g>
            );
          })}
        </svg>
        <p className="text-[10px] text-slate-400">แท่งเขียว = เดือนที่ถึงเป้า · แท่งชมพูจาง = เดือนที่ยังไม่ครบ</p>
      </section>

      {groups.length > 0 && (
        <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <h3 className="mb-2 text-[14px] font-bold text-slate-900">แยกกลุ่ม · {mode === "ytd" ? `ม.ค.–${TH_M[m - 1]}` : TH_M[m - 1]}</h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {groups.map((g) => (
              <div key={g.g} className="rounded-xl bg-slate-50 p-2.5">
                <div className="flex justify-between text-[12px]"><b className="text-slate-700">{g.g}</b><b className={pctCls(g.p)}>{g.p == null ? "–" : `${g.p.toFixed(0)}%`}</b></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-200"><div className={cn("h-1.5 rounded-full", barCls(g.p))} style={{ width: `${Math.min(100, g.p ?? 0)}%` }} /></div>
                <p className="mt-1 text-[10.5px] text-slate-500">{fmt(g.a, K.unit)} / {fmt(g.t, K.unit)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
        <h3 className="text-[14px] font-bold text-slate-900">ใครทำให้ขาดเป้ามากที่สุด</h3>
        <p className="mb-2 text-[10.5px] text-slate-400">ส่วนขาดรวม {fmt(totalGap, K.unit)} · {drop ? `${drop} ${by === "area" ? "Area" : "ร้าน"} ยอดตกเกิน 20% จากปีก่อน` : "ไม่มีรายการที่ตกเกิน 20% จากปีก่อน"}</p>
        <div className="space-y-1.5">
          {top.map((r) => (
            <div key={r.k} className="grid grid-cols-[1fr_140px_70px] items-center gap-2 text-[12px]">
              <span className="truncate text-slate-700">{r.label}</span>
              <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full bg-rose-400" style={{ width: `${totalGap ? Math.min(100, (r.gap / totalGap) * 100) : 0}%` }} /></div>
              <span className="text-right font-bold text-rose-600">{totalGap ? `${((r.gap / totalGap) * 100).toFixed(0)}%` : "–"}</span>
            </div>
          ))}
          {!top.length && <p className="text-[12px] text-emerald-600">ทุก{by === "area" ? " Area" : "ร้าน"}ถึงเป้าแล้ว</p>}
        </div>
      </section>

      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="text-[14px] font-bold text-slate-900">เทียบราย{by === "area" ? " Area" : "ร้าน"}</h3>
          {areaF && by === "store" && <button onClick={() => setAreaF(null)} className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700">{areaF} ✕</button>}
          <span className="text-[10.5px] text-slate-400">กดแถวเพื่อ{by === "area" ? "ดูรายร้าน" : "ดูรายงาน"}</span>
          {(role === "admin" || role === "head") && (
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
              {([["area", "ราย Area"], ["store", "รายร้าน"]] as const).map(([k, t]) => <button key={k} onClick={() => setBy(k)} className={cn("rounded-md px-2 py-0.5 font-bold", by === k ? "bg-white shadow-sm" : "text-slate-500")}>{t}</button>)}
            </div>
          )}
          <div className="ml-auto flex gap-1 text-[11px]">
            {([["gap", "ขาดมากสุด"], ["pct", "% เป้าต่ำสุด"], ["ly", "ตกจากปีก่อน"]] as const).map(([k, t]) => <button key={k} onClick={() => setSort(k)} className={cn("rounded-full border px-2 py-0.5 font-bold", sort === k ? "border-[#d32029] text-[#d32029]" : "border-slate-200 text-slate-500")}>{t}</button>)}
          </div>
        </div>
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-white text-left text-slate-500"><tr><th className="py-1">{by === "area" ? "Area" : "ร้าน"}</th><th className="text-right">ACT</th><th className="text-right">TG</th><th className="w-40 px-2">% เป้า</th><th className="text-right">vs LY</th><th className="text-right">ขาด</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((r) => (
                <tr key={r.k} onClick={() => { if (by === "area") { setAreaF(r.k); setBy("store"); } else setJobsOf(scope.find((s) => s.code === r.k) ?? null); }} className="cursor-pointer hover:bg-red-50/40" title={by === "area" ? "กดเพื่อดูรายร้านของ Area นี้" : "กดเพื่อดูรายงาน"}>
                  <td className="py-1.5"><div className="max-w-[240px] truncate font-semibold text-slate-800">{r.label}</div><div className="text-[10px] text-slate-400">{r.sub}</div></td>
                  <td className="text-right">{fmt(r.a, K.unit)}</td><td className="text-right text-slate-500">{r.t ? fmt(r.t, K.unit) : "ไม่มีเป้า"}</td>
                  <td className="px-2"><div className="flex items-center gap-1.5"><div className="h-1.5 flex-1 rounded-full bg-slate-100"><div className={cn("h-1.5 rounded-full", barCls(r.p))} style={{ width: `${Math.min(100, r.p ?? 0)}%` }} /></div><b className={cn("w-10 text-right", pctCls(r.p))}>{r.p == null ? "–" : `${r.p.toFixed(0)}%`}</b></div></td>
                  <td className={cn("text-right font-bold", r.lyp == null ? "text-slate-400" : r.lyp >= 0 ? "text-emerald-600" : "text-rose-600")}>{r.lyp == null ? "–" : `${r.lyp >= 0 ? "▲" : "▼"}${Math.abs(r.lyp).toFixed(0)}%`}</td>
                  <td className="text-right text-slate-600">{r.gap > 0 ? fmt(r.gap, K.unit) : "–"}</td>
                  <td className="w-6 text-right text-slate-300"><Icon name="chevron_right" style={{ fontSize: 18 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {jobsOf && <JobsModal K={K} s={jobsOf} mode={mode} m={m} onClose={() => setJobsOf(null)} />}
      <section className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
        <h3 className="text-[14px] font-bold text-slate-900">ภาพรวมรายร้าน 3 ตัวชี้วัด</h3>
        <p className="mb-2 text-[10.5px] text-slate-400">สีตาม % เป้า · เขียว ≥ 100 · เหลือง 80–99 · แดง &lt; 80 · เทา = ไม่มีเป้า — เห็นทันทีว่าร้านไหนติดทุกด้าน</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {heat.sort((a, b) => a.ps.filter((p) => p != null && p >= 100).length - b.ps.filter((p) => p != null && p >= 100).length).map(({ s, ps }) => (
            <div key={s.code} onClick={() => setJobsOf(s)} className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-slate-50">
              <span className="min-w-0 flex-1 truncate text-[11.5px] text-slate-700">{s.name}</span>
              {ps.map((p, i) => <span key={i} title={KINDS[i].label} className={cn("w-11 rounded-md py-0.5 text-center text-[10.5px] font-bold text-white", p == null ? "bg-slate-300" : p >= 100 ? "bg-emerald-500" : p >= 80 ? "bg-amber-400" : "bg-rose-500")}>{p == null ? "–" : p > 200 ? ">200" : `${p.toFixed(0)}`}</span>)}
            </div>
          ))}
        </div>
        <p className="mt-1 text-right text-[10px] text-slate-400">ลำดับช่อง: บริการ · สินค้า · แบบรับเข้า</p>
      </section>
    </div>
  );
}

/* ---------- เจาะรายงาน (API ตรวจว่าร้านอยู่ในสิทธิ์) ---------- */
const CRM = (id: string) => `https://scglhs.outsystemsenterprise.com/SCGLHSCRM/Opportunity?OpportunityId=${id}`;
const ym = (y: number, mm: number) => `${y}-${String(mm).padStart(2, "0")}`;
function JobsModal({ K, s, mode, m, onClose }: { K: (typeof KINDS)[number]; s: Store; mode: Mode; m: number; onClose: () => void }) {
  const [ly, setLy] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ cols: string[]; rows: (string | number | boolean | null)[][] } | { error: string } | null>(null);
  const y = D.year - (ly ? 1 : 0);
  const from = ym(y, mode === "ytd" ? 1 : m), to = ym(y, m);
  useEffect(() => {
    let stop = false;
    fetch(`/api/sales-overview?jobs=${K.k}&dealer=${s.code}&from=${from}&to=${to}`).then((r) => r.json()).then((j) => { if (!stop) setRes(j.ok ? { cols: j.cols, rows: j.rows } : { error: j.error ?? "โหลดไม่สำเร็จ" }); }).catch(() => { if (!stop) setRes({ error: "โหลดไม่สำเร็จ" }); });
    return () => { stop = true; };
  }, [K.k, s.code, from, to]);
  const cardA = (() => { const v = agg([s], K.k, mode, m); return ly ? v.ly : v.a; })();
  const data = res && "rows" in res ? res : null;
  const idx = (c: string) => data?.cols.indexOf(c) ?? -1;
  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    const list = data.rows.filter((r) => !t || r.join(" ").toLowerCase().includes(t));
    const ai = data.cols.indexOf("amount");
    return ai >= 0 ? [...list].sort((a, b) => Number(b[ai]) - Number(a[ai])) : [...list].sort((a, b) => String(b[2]).localeCompare(String(a[2])));
  }, [data, q]);
  const sum = data ? (K.k === "design_intake" ? rows.length : rows.reduce((t, r) => t + Number(r[idx("amount")] ?? 0), 0)) : 0;
  const sumAll = data ? (K.k === "design_intake" ? data.rows.length : data.rows.reduce((t, r) => t + Number(r[idx("amount")] ?? 0), 0)) : 0;
  const match = data ? Math.abs(sumAll - cardA) <= Math.max(1, cardA * 0.001) : null;
  const headers: Record<KindKey, [string, string][]> = {
    service_sales: [["period", "เดือนที่นับ"], ["date", "วันที่ขาย"], ["source", "แหล่ง"], ["job", "เลขงาน"], ["group", "กลุ่ม"], ["sub", "รายละเอียด"], ["customer", "ลูกค้า"], ["province", "จังหวัด"], ["sales", "พนักงาน"], ["amount", "ยอด"]],
    design_intake: [["date", "วันที่"], ["opp", "เลข Opp"], ["type", "ประเภท"], ["solution", "สินค้า/บริการ"], ["sub", "รายละเอียด"], ["stage", "สถานะ"], ["sales", "พนักงาน"], ["rudy", "Rudy"]],
    product_sales: [["period", "เดือน"], ["group", "กลุ่มสินค้า"], ["sales", "พนักงาน"], ["source", "แหล่ง"], ["lines", "บรรทัด"], ["amount", "ยอด"]],
  };
  const H = headers[K.k];
  const cell = (r: (string | number | boolean | null)[], c: string) => {
    const v = r[idx(c)];
    if (c === "amount") return <b>{money(Number(v))}</b>;
    if (c === "opp" && v) return <a href={CRM(String(v))} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">{String(v)}</a>;
    if (c === "source") return String(v ?? "").toUpperCase();
    if (c === "sales" && K.k === "product_sales" && !r[idx("matched")]) return <span>{String(v ?? "–")} <span className="rounded bg-amber-100 px-1 text-[9.5px] font-bold text-amber-800">ไม่ผูกรหัสพนักงาน</span></span>;
    if (c === "type") return v === "material" ? "Material" : v === "solution" ? "Solution" : String(v ?? "–");
    return v == null || v === "" ? "–" : String(v);
  };
  const csv = () => {
    const lines = [H.map((h) => h[1]), ...rows.map((r) => H.map(([c]) => String(r[idx(c)] ?? "")))];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `${K.k}-${s.code}-${from}_${to}.csv`; a.click();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-[1100px] flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-start gap-2 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-slate-900">{K.label} · {s.name}</p>
            <p className="text-[11.5px] text-slate-500">{s.code} · {s.model} · {s.area} · ช่วง {from === to ? from : `${from} ถึง ${to}`}{K.k === "product_sales" ? " · รายกลุ่มสินค้า × พนักงาน (ไม่ใช่รายบิล)" : ""}</p>
          </div>
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
            {([[false, `ปี ${D.year + 543}`], [true, `ปีก่อน (${D.year + 542})`]] as const).map(([k, t]) => <button key={t} onClick={() => setLy(k)} className={cn("rounded-md px-2 py-0.5 font-bold", ly === k ? "bg-white shadow-sm" : "text-slate-500")}>{t}</button>)}
          </div>
          <button onClick={csv} disabled={!rows.length} className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11.5px] font-bold text-white disabled:opacity-40"><Icon name="download" style={{ fontSize: 16 }} />Excel</button>
          <button onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-2">
          <span className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", match == null ? "bg-slate-100 text-slate-500" : match ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
            {match == null ? "กำลังโหลด…" : match ? "✓ ยอดรวมรายงานตรงกับการ์ด" : "⚠ ยอดรายงานไม่ตรงกับการ์ด"} · รายงาน {fmt(sumAll, K.unit)} · การ์ด {fmt(cardA, K.unit)}
          </span>
          <span className="text-[11.5px] text-slate-500">{data ? `${data.rows.length.toLocaleString()} ${K.k === "design_intake" ? "Opp" : K.k === "product_sales" ? "แถว" : "งาน"}` : ""}{q && data ? ` · กรองเหลือ ${rows.length} (${fmt(sum, K.unit)})` : ""}</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลขงาน / ลูกค้า / พนักงาน / กลุ่ม" className="ml-auto w-64 rounded-xl border border-slate-200 px-3 py-1.5 text-[12px] outline-none focus:border-red-300" />
        </div>
        <div className="overflow-auto px-4 pb-4">
          {res && "error" in res && <p className="py-8 text-center text-[12px] text-rose-600">{res.error}</p>}
          {data && (
            <table className="w-full min-w-[860px] text-[12px]">
              <thead className="sticky top-0 bg-white text-left text-slate-500"><tr>{H.map(([c, t]) => <th key={c} className={cn("py-1.5", c === "amount" || c === "lines" ? "text-right" : "")}>{t}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-50">
                {rows.slice(0, 500).map((r, i) => <tr key={i} className="align-top">{H.map(([c]) => <td key={c} className={cn("py-1.5 pr-2", c === "amount" || c === "lines" ? "text-right" : "", c === "customer" ? "max-w-[220px]" : "")}>{cell(r, c)}</td>)}</tr>)}
                {!rows.length && <tr><td colSpan={H.length} className="py-8 text-center text-slate-400">ไม่มีรายการในช่วงนี้</td></tr>}
              </tbody>
            </table>
          )}
          {rows.length > 500 && <p className="mt-2 text-center text-[11px] text-slate-400">แสดง 500 รายการแรก · ดาวน์โหลด Excel เพื่อดูทั้งหมด</p>}
          <p className="mt-2 text-[10px] text-slate-400">ข้อมูลลูกค้าใช้เพื่อติดตามงานเท่านั้น · เห็นเฉพาะร้านที่อยู่ในสิทธิ์ของคุณ</p>
        </div>
      </div>
    </div>
  );
}
/* ---------- การ์ดหน้าหลัก (admin-home / area-home) : สะสมปีถึงเดือนที่ครบล่าสุด ---------- */
export function SalesOverviewCard() {
  const d = useOverview();
  if (!d?.ok || !d.stores.length) return null;
  const m = lastFull();
  return (
    <Link href="/app/sales-overview" className="block rounded-2xl border border-red-100 bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-red-300 active:scale-[0.99]">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-[#d32029]"><Icon name="flag" style={{ fontSize: 20 }} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14.5px] font-bold text-slate-900">ยอดขายและเป้า</p>
          <p className="text-[11px] text-slate-500">สะสม ม.ค.–{TH_M[m - 1]} {D.year + 543} · {d.stores.length} ร้าน · เทียบเป้าและปีก่อน</p>
        </div>
        <Icon name="chevron_right" className="shrink-0 text-xl text-slate-300" />
      </div>
      <div className="space-y-1.5">
        {KINDS.map((K) => {
          const x = agg(d.stores, K.k, "ytd", m);
          const p = pct(x.a, x.t), ly = x.ly > 0 ? ((x.a - x.ly) / x.ly) * 100 : null;
          return (
            <div key={K.k} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 text-[12px]">
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-2"><span className="truncate font-semibold text-slate-700">{K.label}</span><span className="text-[11px] text-slate-500">{fmt(x.a, K.unit)}</span></div>
                <div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className={cn("h-1.5 rounded-full", barCls(p))} style={{ width: `${Math.min(100, p ?? 0)}%` }} /></div>
              </div>
              <b className={cn("w-11 text-right text-[13px]", pctCls(p))}>{p == null ? "–" : `${p.toFixed(0)}%`}</b>
              <span className={cn("w-14 text-right text-[10.5px] font-bold", ly == null ? "text-slate-400" : ly >= 0 ? "text-emerald-600" : "text-rose-600")}>{ly == null ? "LY –" : `${ly >= 0 ? "▲" : "▼"}${Math.abs(ly).toFixed(0)}% LY`}</span>
            </div>
          );
        })}
      </div>
    </Link>
  );
}
