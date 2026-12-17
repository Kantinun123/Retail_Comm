"use client";
/* ผลงานของฉัน (หน้าใหม่พนักงานขาย) — ช่วงเวลาเดียวทั้งหน้า (รายเดือน / สะสมปี)
   1) ผลประโยชน์ของฉัน (ตัวดึงข้อมูลชุดเดิมของหน้าหลัก ; ไฟล์ยังไม่มา = "รอข้อมูล" ไม่แสดง ฿0)
   2) ยอดขายของฉัน สินค้า (6 กลุ่ม, ช่องทาง Retail) / บริการ (3 กลุ่ม)  3) แบบรับเข้า  4) ความพึงพอใจของร้าน
   ไม่มีเป้ารายคน -> แสดง ยอดของฉัน · vs LY · % ของร้าน · ร้านเทียบเป้าร้าน · แนวโน้ม 6 เดือน (API /api/sales-home?part=perf) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { useSession } from "@/lib/commission/session";
import { cn } from "@/lib/utils";
import { fetchCommissionSummary } from "@/lib/commission/commission-product-store";
import { fetchBaSummary } from "@/lib/commission/ba-incentive-store";
import { fetchLhsSummary } from "@/lib/commission/lhs-commission-store";
import { fetchFreshness, lastFullPeriod, type Freshness, type HubView, type MonthlySource } from "@/lib/commission/freshness-store";
import { withPeriod } from "@/lib/commission/linked-period";
import { SalesHeader, SectionTitle, TH_MS, baht, glass, mL } from "./shared";

interface PM { prod: Record<string, number>; svc: Record<string, number>; mat: number; sol: number; sProd: Record<string, number>; sSvc: Record<string, number>; sDes: number; sProdT: number; sSvcT: number; sDesT: number }
type Ben = Record<"cp" | "ba" | "lhs", { period: string; amount: number }[]>;
const EMPTY: PM = { prod: {}, svc: {}, mat: 0, sol: 0, sProd: {}, sSvc: {}, sDes: 0, sProdT: 0, sSvcT: 0, sDesT: 0 };
const sumO = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
function aggP(M: Record<string, PM>, keys: string[]): PM {
  const z: PM = { ...EMPTY, prod: {}, svc: {}, sProd: {}, sSvc: {} };
  for (const k of keys) {
    const m = M[k]; if (!m) continue;
    z.mat += m.mat; z.sol += m.sol; z.sDes += m.sDes; z.sProdT += m.sProdT; z.sSvcT += m.sSvcT; z.sDesT += m.sDesT;
    for (const f of ["prod", "svc", "sProd", "sSvc"] as const) for (const [g, v] of Object.entries(m[f] ?? {})) z[f][g] = (z[f][g] ?? 0) + v;
  }
  return z;
}
const pc = (a: number, t: number) => (t > 0 ? Math.round((a / t) * 100) : null);
const pctTone = (p: number | null) => (p == null ? "text-slate-400" : p >= 100 ? "text-emerald-600" : p >= 80 ? "text-amber-600" : "text-rose-600");
const barTone = (p: number | null) => (p == null ? "bg-slate-300" : p >= 100 ? "bg-emerald-500" : p >= 80 ? "bg-amber-400" : "bg-rose-500");
const lyMini = (a: number, ly: number) => { if (!(ly > 0)) return <span className="text-[11px] text-slate-400">{a > 0 ? "ใหม่" : "–"}</span>; const d = Math.round(((a - ly) / ly) * 100); return <span className={cn("whitespace-nowrap text-[11px] font-bold", d >= 0 ? "text-emerald-600" : "text-rose-600")}>{d >= 0 ? "▲" : "▼"}{Math.abs(d) > 999 ? ">999" : Math.abs(d)}%</span>; };
const lyChip = (a: number, ly: number) => { if (!(ly > 0)) return <span className="text-[11px] text-slate-400">{a > 0 ? "ใหม่" : "LY –"}</span>; const d = Math.round(((a - ly) / ly) * 100); return <span className={cn("text-[11px] font-bold", d >= 0 ? "text-emerald-600" : "text-rose-600")}>{d >= 0 ? "▲" : "▼"}{Math.abs(d)}% LY</span>; };

function ShareChip({ share }: { share: number | null }) {
  return <span className="whitespace-nowrap rounded-full bg-indigo-50 px-2.5 py-1 text-[12px] font-bold text-indigo-700">{share == null ? "ร้านยังไม่มียอด" : `${share}% ของร้าน`}</span>;
}
function StoreProgress({ a, t, fmtV }: { a: number; t: number; fmtV: (v: number) => string }) {
  const p = pc(a, t);
  if (!t) return <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">ร้าน: ยังไม่มีเป้าในช่วงนี้ · ยอดร้าน {fmtV(a)}</p>;
  return (
    <div className="mt-3 border-t border-slate-100 pt-2">
      <div className="flex items-center justify-between text-[11px] text-slate-500"><span>ทั้งร้านถึงเป้าร้าน <b className={pctTone(p)}>{p}%</b></span><span>{a >= t ? "ถึงเป้าแล้ว" : `ขาดอีก ${fmtV(t - a)}`}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className={cn("h-1.5 rounded-full", barTone(p))} style={{ width: `${Math.min(100, p ?? 0)}%` }} /></div>
    </div>
  );
}
function Trend6({ M, kind, keys }: { M: Record<string, PM>; kind: "prod" | "svc"; keys: string[] }) {
  const end = keys.slice().sort().at(-1)!;
  const ks = Array.from({ length: 6 }, (_, i) => { const d = new Date(+end.slice(0, 4), +end.slice(5, 7) - 6 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const v = ks.map((k) => sumO(M[k]?.[kind] ?? {}));
  const max = Math.max(1, ...v);
  return (
    <div className="mt-3 flex items-end gap-1.5" title="ยอดของฉัน 6 เดือนล่าสุด">
      {ks.map((k, i) => (
        <div key={k} className="flex flex-1 flex-col items-center gap-0.5">
          <div className={cn("w-full rounded-t", keys.includes(k) ? "bg-[#d32029]" : "bg-rose-200")} style={{ height: `${Math.max(2, (v[i] / max) * 36)}px` }} />
          <span className="text-[9.5px] text-slate-400">{TH_MS[+k.slice(5, 7) - 1]}</span>
        </div>
      ))}
    </div>
  );
}
function SalesBox({ M, kind, icon, title, sub, x, ly, keys, empty, href }: { M: Record<string, PM>; kind: "prod" | "svc"; icon: string; title: string; sub: string; x: PM; ly: PM; keys: string[]; empty?: string; href: string }) {
  const a = x[kind], l = ly[kind], st = kind === "prod" ? x.sProd : x.sSvc, stT = kind === "prod" ? x.sProdT : x.sSvcT;
  const A = sumO(a), L = sumO(l), S = sumO(st), sh = pc(A, S);
  const groups = [...new Set([...Object.keys(a), ...Object.keys(st)])].map((g) => ({ g, a: a[g] ?? 0, l: l[g] ?? 0, sh: pc(a[g] ?? 0, st[g] ?? 0) })).filter((r) => r.a || r.l).sort((p, q) => q.a - p.a);
  return (
    <section className={cn(glass, "flex flex-col p-4")}>
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name={icon} style={{ fontSize: 19 }} /></span>
        <div className="min-w-0 flex-1"><p className="text-[14px] font-bold text-slate-900">{title}</p><p className="truncate text-[11px] text-slate-400">{sub}</p></div>
        <ShareChip share={sh} />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <b className="text-[24px] text-slate-900">{baht(A)}</b>
        <span className="text-right">{lyChip(A, L)}<span className="block text-[10.5px] text-slate-400">ปีก่อน {baht(L)}</span></span>
      </div>
      <Trend6 M={M} kind={kind} keys={keys} />
      {!A && empty && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">{empty}</p>}
      {groups.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
          <li className="grid grid-cols-[minmax(0,1fr)_auto_56px_56px] gap-2 text-[10px] font-bold text-slate-400"><span>กลุ่ม</span><span className="text-right">ยอดของฉัน</span><span className="text-right">vs LY</span><span className="text-right">ของร้าน</span></li>
          {groups.map((g) => (
            <li key={g.g} className="grid grid-cols-[minmax(0,1fr)_auto_56px_56px] items-center gap-2 text-[12px]">
              <span className="truncate font-semibold text-slate-700">{g.g}</span>
              <span className="text-right text-slate-700">{baht(g.a)}</span>
              <span className="text-right">{lyMini(g.a, g.l)}</span>
              <span className="text-right text-[11px] font-bold text-indigo-700">{g.sh == null ? "–" : `${g.sh}%`}</span>
            </li>
          ))}
        </ul>
      )}
      <StoreProgress a={S} t={stT} fmtV={baht} />
      <Link href={href} className="mt-3 inline-flex items-center gap-1 self-start text-[12px] font-bold text-indigo-600">ดูรายละเอียด<Icon name="chevron_right" style={{ fontSize: 16 }} /></Link>
    </section>
  );
}

export function SalesPerfScreen() {
  const { session } = useSession();
  const rep = session?.repCode ?? null;
  const [M, setM] = useState<Record<string, PM> | null>(null);
  const [err, setErr] = useState("");
  const [ben, setBen] = useState<Ben | null>(null);
  const [hidden, setHidden] = useState(false); // ร้าน/Admin ตั้งให้ซ่อนผลประโยชน์ของพนักงาน (server บังคับ)
  const [fresh, setFresh] = useState<Freshness | null>(null);
  const last = lastFullPeriod();
  const year = last.slice(0, 4);
  const months = Array.from({ length: +last.slice(5) }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).reverse();
  const [mode, setMode] = useState<"month" | "ytd">("month");
  const [mon, setMon] = useState(last);
  useEffect(() => {
    let stop = false;
    fetch("/api/sales-home?part=perf", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j.ok) { setM(j.months); setHidden(j.benefitsHidden === true); } else setErr(j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    fetchFreshness().then((f) => !stop && setFresh(f));
    return () => { stop = true; };
  }, []);
  useEffect(() => {
    if (!rep) return;
    let stop = false;
    Promise.allSettled([fetchCommissionSummary(null, rep), fetchBaSummary(null, rep), fetchLhsSummary(null, rep)]).then(([cp, ba, lhs]) => {
      if (stop) return;
      setBen({
        cp: cp.status === "fulfilled" ? (cp.value?.months ?? []).map((m) => ({ period: m.period, amount: m.net })) : [],
        ba: ba.status === "fulfilled" ? (ba.value?.months ?? []).map((m) => ({ period: m.period, amount: m.incentive })) : [],
        lhs: lhs.status === "fulfilled" ? (lhs.value?.months ?? []).map((m) => ({ period: m.period, amount: m.payment })) : [],
      });
    });
    return () => { stop = true; };
  }, [rep]);

  const keys = mode === "month" ? [mon] : months;
  const lyKeys = keys.map((k) => `${+k.slice(0, 4) - 1}${k.slice(4)}`);
  const data = M ?? {};
  const x = aggP(data, keys), ly = aggP(data, lyKeys);
  const label = mode === "month" ? mL(mon) : `ม.ค.–${mL(last)}`;
  const view: HubView = mode === "month" ? { mode: "month", period: mon } : { mode: "year", year };
  const fm = fresh?.monthly ?? {};
  const SRC: { k: "cp" | "ba" | "lhs"; f: MonthlySource; t: string; s: string; i: string; href: string }[] = [
    { k: "ba", f: "ba-commission", t: "BA Commission", s: "งานบริการคิวช่าง", i: "home_repair_service", href: "/app/ba-incentive" },
    { k: "cp", f: "product-commission", t: "Product Commission", s: "ค่าคอมฯ สินค้าหน้าร้าน", i: "payments", href: "/app/commission-product" },
    { k: "lhs", f: "lhs-commission", t: "LHS Commission", s: "งานหลังคา SCG & Onnex", i: "roofing", href: "/app/lhs-commission" },
  ];
  const BEN = SRC.map((b) => {
    const latest = fm[b.f] ?? null;
    const wait = mode === "month" && (!latest || mon > latest);
    const v = (ben?.[b.k] ?? []).filter((m) => keys.includes(m.period)).reduce((a, m) => a + m.amount, 0);
    return { ...b, latest, wait, v };
  });
  const benTotal = BEN.filter((b) => !b.wait).reduce((a, b) => a + b.v, 0);
  const waitN = BEN.filter((b) => b.wait).length;
  const n = x.mat + x.sol, lyN = ly.mat + ly.sol, dsh = pc(n, x.sDes);

  return (
    <>
      <SalesHeader title="ผลงานของฉัน" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200">
          {([["month", "รายเดือน"], ["ytd", `สะสมปี ${+year + 543}`]] as const).map(([k, t]) => <button key={k} onClick={() => setMode(k)} className={cn("rounded-lg px-3 py-1.5 text-[12px] font-bold", mode === k ? "bg-indigo-600 text-white" : "text-slate-600")}>{t}</button>)}
        </div>
        {mode === "month" && <select value={mon} onChange={(e) => setMon(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold">{months.map((k) => <option key={k} value={k}>{mL(k)}{k === last ? " · ครบล่าสุด" : ""}</option>)}</select>}
      </div>

      {/* 1. ผลประโยชน์ของฉัน */}
      <SectionTitle icon="redeem" title={`ผลประโยชน์ของฉัน · ${label}`} />
      {hidden && (
        <section className={cn(glass, "overflow-hidden")}>
          <div className="flex items-center gap-3 px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><Icon name="lock" style={{ fontSize: 19 }} /></span>
            <p className="min-w-0 flex-1 text-[12.5px] text-slate-600">ร้านนี้ไม่แสดงผลประโยชน์ในแอป สอบถามผู้ดูแลร้าน</p>
          </div>
          <Link href="/app/points" className="flex items-center gap-3 border-t border-slate-100 px-4 py-2.5 hover:bg-slate-50">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Icon name="emoji_events" style={{ fontSize: 19 }} /></span>
            <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-slate-800">แต้มกิจกรรม</p><p className="text-[11px] text-slate-400">แต้มสะสม · แลกของรางวัล</p></div>
            <Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 18 }} />
          </Link>
        </section>
      )}
      {!hidden && <section className={cn(glass, "overflow-hidden")}>
        <div className="flex items-end justify-between gap-3 bg-gradient-to-r from-[#a11119] to-[#d32029] px-4 py-3 text-white">
          <div><p className="text-[12px] text-white/80">รวมที่มาแล้ว</p>{waitN > 0 && <p className="text-[11px] text-white/70">รอข้อมูล {waitN} แหล่ง</p>}</div>
          <p className="text-[26px] font-bold leading-none">{ben ? `฿${Math.round(benTotal).toLocaleString("th-TH")}` : "…"}</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {BEN.map((b) => (
            <li key={b.k}>
              <Link href={withPeriod(b.href, view)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name={b.i} style={{ fontSize: 19 }} /></span>
                <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-slate-800">{b.t}</p><p className="text-[11px] text-slate-400">{b.s}</p></div>
                {b.wait ? <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">⏳ รอข้อมูล{b.latest ? ` · ล่าสุด ${mL(b.latest)}` : ""}</span>
                  : <span className={cn("text-[15px] font-bold", b.v ? "text-slate-900" : "text-slate-300")}>{ben ? `฿${Math.round(b.v).toLocaleString("th-TH")}` : "…"}</span>}
                <Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 18 }} />
              </Link>
            </li>
          ))}
          <li>
            <Link href="/app/points" className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Icon name="emoji_events" style={{ fontSize: 19 }} /></span>
              <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-slate-800">แต้มกิจกรรม</p><p className="text-[11px] text-slate-400">แต้มสะสม · แลกของรางวัล</p></div>
              <Icon name="chevron_right" className="text-slate-300" style={{ fontSize: 18 }} />
            </Link>
          </li>
        </ul>
      </section>}

      {err && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">โหลดยอดขายไม่สำเร็จ: {err}</p>}
      {!M && !err && <p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลดยอดขาย…</p>}
      {M && (
        <>
          {/* 2. ยอดขายของฉัน */}
          <SectionTitle icon="trending_up" title={`ยอดขายของฉัน · ${label}`} />
          <div className="grid gap-3 md:grid-cols-2">
            <SalesBox M={data} kind="prod" icon="shopping_cart" title="ยอดขายสินค้า" sub="DI / Odoo · ช่องทาง Retail ที่ผูกชื่อคุณ" x={x} ly={ly} keys={keys} href={withPeriod("/app/product-sales", view)} empty="ยังไม่มียอดที่ผูกชื่อคุณ (ชื่อในระบบ POS ของร้านยังไม่ตรงกับรายชื่อพนักงาน — แจ้ง Area / Coach ให้จับคู่ชื่อได้)" />
            <SalesBox M={data} kind="svc" icon="home_repair_service" title="ยอดขายงานบริการ" sub="LHS/Rudy + BA · 3 กลุ่ม" x={x} ly={ly} keys={keys} href={withPeriod("/app/service-sales", view)} />
          </div>

          {/* 3. แบบรับเข้า */}
          <SectionTitle icon="architecture" title={`แบบรับเข้า · ${label}`} />
          <section className={cn(glass, "p-4")}>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div><p className="text-[28px] font-bold leading-none text-slate-900">{n}<span className="ml-1 text-[13px] font-semibold text-slate-400">แบบ</span></p><p className="mt-1 text-[11.5px] text-slate-500">{lyChip(n, lyN)} · ปีก่อน {lyN} แบบ</p></div>
              <div className="min-w-[200px] flex-1">
                <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                  <span className="bg-sky-600" style={{ width: `${n ? (x.mat / n) * 100 : 0}%` }} /><span className="bg-teal-400" style={{ width: `${n ? (x.sol / n) * 100 : 0}%` }} />
                </div>
                <div className="mt-1 flex gap-3 text-[11px] text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-600" />Material {x.mat}</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-teal-400" />Solution {x.sol}</span></div>
              </div>
              <ShareChip share={dsh} />
            </div>
            <StoreProgress a={x.sDes} t={x.sDesT} fmtV={(v) => `${Math.round(v)} แบบ`} />
          </section>
        </>
      )}

      {/* 4. ความพึงพอใจลูกค้าของร้าน (ย้ายมาจากหน้าหลักเดิม ; รีวิวเชิงลบใหม่ยังเป็นงานในติดตามงาน) */}
      <SectionTitle icon="sentiment_satisfied" title="ความพึงพอใจลูกค้าของร้าน" note="ระดับร้าน · ยังแยกรายคนไม่ได้" />
      <Link href="/app/cust-sat" className={cn(glass, "flex items-center gap-3 p-4 transition hover:-translate-y-0.5")}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600"><Icon name="reviews" /></span>
        <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">คะแนนความพึงพอใจ + รีวิวลูกค้า</p><p className="text-[11.5px] text-slate-500">ดูคะแนนรายด้าน และรีวิวที่ต้องปรับปรุง</p></div>
        <Icon name="chevron_right" className="text-slate-300" />
      </Link>
      <div className="h-4" />
      <BottomNav active="perf" />
    </>
  );
}
