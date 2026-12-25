"use client";

/* =============================================================
   แบบรับเข้า — จำนวนแบบที่เข้ามาแต่ละเดือน แยก Material / Solution
   - ร้านค้า: ของร้านตัวเอง + แยกรายพนักงาน (SE) ของเดือนที่เลือก
   - admin : ทุกร้าน (หรือร้านที่เจาะดู) + แยกรายร้าน
   - พนักงานขาย: เฉพาะแบบที่ตัวเองสร้าง
   ข้อมูลจาก CRM Opportunity ; เดือน = วันที่สร้างเอกสาร
   ============================================================= */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { ProfileCard } from "./profile-card";
import { YearChips, yearsOf } from "./year-filter";
import { doLogout, useHomeHref, useSession } from "@/lib/commission/session";
import { fetchDesignIntake, type DiMonth, type DiSummary } from "@/lib/commission/design-intake-store";
import { DesignIntakeJobsModal } from "./design-intake-jobs-modal";
import { fetchTargets, pctLabel, tgTone, tgTotals, type TgCompare } from "@/lib/commission/targets-store";
import { useLinkedPeriod } from "@/lib/commission/linked-period";
import { lastFullPeriod } from "@/lib/commission/freshness-store";
import { LyText, TargetBar, TargetProgress } from "./target-progress";
import { cn } from "@/lib/utils";

const TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthFull = (p: string) => { const [y, m] = p.split("-").map(Number); return `${TH_MONTH[m - 1]} ${y + 543}`; };
const monthShort = (p: string) => { const [y, m] = p.split("-").map(Number); return `${TH_SHORT[m - 1]} ${String(y + 543).slice(-2)}`; };
const prevPeriod = (p: string) => { const [y, m] = p.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
const lyPeriod = (p: string) => { const [y, m] = p.split("-").map(Number); return `${y - 1}-${String(m).padStart(2, "0")}`; };
const total = (m: DiMonth | undefined) => (m ? m.material + m.solution : 0);
const fmt = (v: number) => v.toLocaleString("th-TH");

function Delta({ cur, base, label }: { cur: number; base: number | null; label: string }) {
  if (base == null || base === 0) return <span className="text-[11px] text-red-100/70">{label}: -</span>;
  const pct = ((cur - base) / base) * 100;
  const up = pct >= 0;
  return (
    <span className="text-[11px] text-red-50 inline-flex items-center gap-0.5">
      {label}
      <Icon name={up ? "arrow_upward" : "arrow_downward"} style={{ fontSize: 13 }} />
      <span className="tnum font-bold">{Math.abs(pct).toFixed(0)}%</span>
      <span className="text-red-100/70">({fmt(base)})</span>
    </span>
  );
}

/** แท่งสัดส่วน Material / Solution */
function SplitBar({ material, solution, max }: { material: number; solution: number; max: number }) {
  const w = max > 0 ? ((material + solution) / max) * 100 : 0;
  const mPct = material + solution > 0 ? (material / (material + solution)) * 100 : 0;
  return (
    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
      <div className="h-full flex rounded-full overflow-hidden" style={{ width: `${Math.max(w, material + solution > 0 ? 3 : 0)}%` }}>
        <div className="h-full bg-[#1e5a7a]" style={{ width: `${mPct}%` }} />
        <div className="h-full bg-[#4fb0b3]" style={{ width: `${100 - mPct}%` }} />
      </div>
    </div>
  );
}

export function DesignIntakeScreen() {
  const { session, ready } = useSession();
  const homeHref = useHomeHref();
  const router = useRouter();
  const [data, setData] = useState<{ key: string; s: DiSummary | null } | null>(null);
  // ช่วงเวลาจากหน้าหลัก (?p= / ?y=) — ไม่มี = เดือนที่ครบล่าสุด
  const linked = useLinkedPeriod();
  const [year, setYear] = useState<string | null | undefined>(linked.year ?? undefined);
  const [selected, setSelected] = useState<string | null>(linked.period);
  // กรองหลายเดือน (ทีมงานขอ 25 ธ.ค. 69): ว่าง = โหมดเดิม (เดือนเดียว)
  const [picked, setPicked] = useState<string[]>([]);
  // เปิดรายการแบบ: ทั้งเดือน หรือเฉพาะพนักงาน/ร้านที่กดในส่วน "แยกตาม..."
  const [jobs, setJobs] = useState<{ period: string; periods?: string[]; dealerCode: string | null; repCode: string | null; unassigned: boolean; label: string | null } | null>(null);
  const openMonth = (period: string) => setJobs({ period, dealerCode, repCode, unassigned: false, label: null });

  const isSales = !!session?.isSales;
  const isAdmin = !!session?.isAdmin;
  const dealerCode = session ? (isAdmin ? session.storeFilter : isSales ? null : session.dealer.code || null) : null;
  const repCode = isSales ? session?.repCode ?? session?.empId ?? null : null;
  const key = `${dealerCode ?? ""}|${repCode ?? ""}`;

  useEffect(() => {
    if (!ready || !session) return;
    if (!isAdmin && !dealerCode && !repCode) return;
    let cancelled = false;
    fetchDesignIntake({ dealerCode, repCode })
      .then((s) => !cancelled && setData({ key, s }))
      .catch(() => !cancelled && setData({ key, s: null }));
    return () => {
      cancelled = true;
    };
  }, [ready, session, isAdmin, dealerCode, repCode, key]);

  const s = data && data.key === key ? data.s : null;
  const loading = !data || data.key !== key;

  // เป้า (TG แบบบ้าน) ของปีที่เลือก — พนักงานไม่มีเป้ารายคน
  const [tgState, setTgState] = useState<{ key: string; t: TgCompare } | null>(null);
  const tgYearSel = year === undefined ? String(new Date().getFullYear()) : year;
  const tgKey = `${dealerCode ?? ""}|${tgYearSel ?? ""}`;
  useEffect(() => {
    if (!ready || !session || isSales || !tgYearSel) return;
    if (!isAdmin && !dealerCode) return;
    let cancelled = false;
    fetchTargets("design_intake", dealerCode, tgYearSel).then((t) => !cancelled && setTgState({ key: tgKey, t }));
    return () => {
      cancelled = true;
    };
  }, [ready, session, isSales, isAdmin, dealerCode, tgYearSel, tgKey]);
  const tg = !isSales && tgState?.key === tgKey && tgState.t.ok && tgState.t.hasTarget ? tgState.t : null;
  const tgMonth = new Map(tg?.months.map((c) => [c.period, tgTotals([c], () => true)]) ?? []);
  const months = useMemo(() => s?.months ?? [], [s]);
  const byPeriod = useMemo(() => new Map(months.map((m) => [m.period, m])), [months]);
  const years = yearsOf(months.map((m) => m.period));
  const curYear = String(new Date().getFullYear());
  // ปีที่เลือกต้องอยู่ในช่วงที่แสดง (ปีปัจจุบัน + ปีก่อน) — ลิงก์ปีเก่า / ค่าเดิม "ทุกปี" ให้กลับเป็นปีปัจจุบัน
  const activeYear = year && years.includes(year) ? year : years.includes(curYear) ? curYear : years[0] ?? null;
  const shown = months.filter((m) => !activeYear || m.period.startsWith(activeYear));
  const maxTotal = Math.max(1, ...shown.map(total));

  const newest = months[0];
  // เดือนที่ดู: ที่เลือก/ส่งมาจากหน้าหลัก -> เดือนที่ครบล่าสุด -> เดือนล่าสุดที่มีข้อมูล ; hero แสดงเดือนเดียวกัน
  const focus = (selected && byPeriod.get(selected)) || shown.find((m) => m.period === lastFullPeriod()) || newest;
  const latest = focus;
  const focusPeriod = focus?.period ?? null;
  // เดือนที่เลือกหลายเดือน (เฉพาะปีที่แสดง) ; multi = เลือก >= 1 เดือนผ่านแถบกรอง
  const pickedIn = picked.filter((p) => shown.some((m) => m.period === p)).sort();
  const multi = pickedIn.length > 0;
  const periodsSel = multi ? pickedIn : focusPeriod ? [focusPeriod] : [];
  const selSet = new Set(periodsSel);
  const sumOf = (ps: string[]) => ps.reduce((a, p) => { const m = byPeriod.get(p); return { material: a.material + (m?.material ?? 0), solution: a.solution + (m?.solution ?? 0) }; }, { material: 0, solution: 0 });
  const rangeLabel = (ps: string[]) => {
    if (!ps.length) return "";
    if (ps.length === 1) return monthFull(ps[0]);
    const consecutive = ps.every((p, i) => i === 0 || prevPeriod(p) === ps[i - 1]);
    return consecutive ? `${monthShort(ps[0])} – ${monthShort(ps[ps.length - 1])} (${ps.length} เดือน)` : `${ps.map(monthShort).join(", ")} (${ps.length} เดือน)`;
  };

  // แยกตามเดือนที่เลือก (รวมทุกเดือนที่เลือก): ร้านค้า -> รายพนักงาน ; admin ทุกร้าน -> รายร้าน
  const breakdown = (() => {
    if (!s || !periodsSel.length) return [];
    const rows0 = dealerCode
      ? s.reps.filter((r) => selSet.has(r.period)).map((r) => ({
          key: r.repCode ?? "-",
          label: r.name ? `${r.name}${r.nickname ? ` (${r.nickname})` : ""}` : "ไม่ระบุพนักงาน",
          material: r.material,
          solution: r.solution,
          muted: !r.repCode,
        }))
      : s.stores.filter((r) => selSet.has(r.period)).map((r) => ({
          key: r.dealerCode ?? "-",
          label: r.dealerName ?? "ไม่ระบุร้าน",
          material: r.material,
          solution: r.solution,
          muted: !r.dealerCode,
        }));
    const acc = new Map<string, (typeof rows0)[number]>();
    for (const r of rows0) { const c = acc.get(r.key); if (c) { c.material += r.material; c.solution += r.solution; } else acc.set(r.key, { ...r }); }
    return [...acc.values()].sort((a, b) => b.material + b.solution - (a.material + a.solution));
  })();

  if (!ready || !session) return null;

  const sel = multi ? sumOf(pickedIn) : { material: latest?.material ?? 0, solution: latest?.solution ?? 0 };
  const latestTotal = sel.material + sel.solution;
  const prev = latest ? byPeriod.get(prevPeriod(latest.period)) : undefined;
  const ly = latest ? byPeriod.get(lyPeriod(latest.period)) : undefined;
  const lyMulti = multi ? (() => { const v = sumOf(pickedIn.map(lyPeriod)); return pickedIn.some((p) => byPeriod.has(lyPeriod(p))) ? v.material + v.solution : null; })() : null;
  const tgSel = multi && tg ? tgTotals(tg.months, (p) => selSet.has(p)) : null;
  const curPeriod = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const togglePick = (p: string) => setPicked((xs) => (xs.includes(p) ? xs.filter((x) => x !== p) : [...xs, p]));
  const scopeLabel = isSales ? "แบบที่คุณรับเข้า" : dealerCode ? "แบบรับเข้าของร้าน" : "แบบรับเข้า · ทุกร้าน";
  const maxBreak = Math.max(1, ...breakdown.map((b) => b.material + b.solution));
  const latestDate = s?.latestDate
    ? new Date(s.latestDate).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })
    : null;

  return (
    <>
      <header className="flex items-center justify-between py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <div className="flex items-center space-x-2.5">
          <Link href={homeHref} aria-label="กลับ" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:text-[#a11119] active:scale-95 transition">
            <Icon name="arrow_back" className="text-xl" />
          </Link>
          <span className="font-bold text-[16px] text-[#231313]">แบบรับเข้า</span>
        </div>
        <button
          onClick={() => {
            doLogout();
            router.replace("/");
          }}
          className="inline-flex lg:hidden items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-[#a11119] bg-white border border-slate-200 px-3 py-1.5 rounded-full active:scale-95 transition"
        >
          <Icon name="logout" style={{ fontSize: 16 }} />
          ออกจากระบบ
        </button>
      </header>

      <div className="space-y-4 pb-4">
        <ProfileCard />

        {/* Hero: เดือนล่าสุด */}
        <section className="rounded-3xl bg-gradient-to-br from-[#8f1114] to-[#d32029] p-5 text-white shadow-lg shadow-[#d32029]/25 relative overflow-hidden animate-fade-up">
          <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <p className="text-[12px] text-red-100/90 flex items-center gap-1.5">
              <Icon name="architecture" style={{ fontSize: 16 }} />
              {scopeLabel} {multi ? `· ${rangeLabel(pickedIn)}` : latest ? `· ${monthFull(latest.period)}` : ""}
            </p>
            <p className="tnum text-[36px] font-bold leading-none mt-1">
              {loading ? "…" : fmt(latestTotal)}
              <span className="text-[14px] font-semibold text-red-100/90 ml-1.5">แบบ</span>
            </p>
            {!loading && latest && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5">
                {multi ? (
                  <Delta cur={latestTotal} base={lyMulti} label="เทียบช่วงเดียวกันปีก่อน" />
                ) : (
                  <>
                    <Delta cur={latestTotal} base={prev ? total(prev) : null} label="เทียบเดือนก่อน" />
                    <Delta cur={latestTotal} base={ly ? total(ly) : null} label="เทียบปีก่อน" />
                  </>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 mt-4">
              <div className="rounded-xl bg-white/10 border border-white/10 backdrop-blur-md px-3 py-2">
                <p className="text-[11px] text-red-100/80 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#7fc4e6]" aria-hidden="true" /> แบบ Material
                </p>
                <p className="tnum text-[18px] font-bold">{loading ? "…" : fmt(sel.material)}</p>
              </div>
              <div className="rounded-xl bg-white/10 border border-white/10 backdrop-blur-md px-3 py-2">
                <p className="text-[11px] text-red-100/80 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#9be3e5]" aria-hidden="true" /> แบบ Solution
                </p>
                <p className="tnum text-[18px] font-bold">{loading ? "…" : fmt(sel.solution)}</p>
              </div>
            </div>
            {!loading && multi && tgSel && tgSel.target > 0 && (
              <div className="mt-3 rounded-xl bg-black/10 px-3 py-2">
                <TargetProgress t={tgSel} fmt={(n) => `${fmt(n)} แบบ`} dark label={`${pickedIn.length} เดือนที่เลือก`} partial={selSet.has(curPeriod)} />
                {!dealerCode && <p className="text-[9.5px] text-red-100/70 mt-1">เทียบเป้า: เฉพาะร้าน HE / SCG Home ที่ยังเป็นตัวแทน</p>}
              </div>
            )}
            {!loading && !multi && latest && tgMonth.get(latest.period) && (tgMonth.get(latest.period)?.target ?? 0) > 0 && (
              <div className="mt-3 rounded-xl bg-black/10 px-3 py-2">
                <TargetProgress
                  t={tgMonth.get(latest.period)!}
                  fmt={(n) => `${fmt(n)} แบบ`}
                  dark
                  label={monthShort(latest.period)}
                  partial={latest.period === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`}
                />
                {!dealerCode && <p className="text-[9.5px] text-red-100/70 mt-1">เทียบเป้า: เฉพาะร้าน HE / SCG Home ที่ยังเป็นตัวแทน</p>}
              </div>
            )}
            {latestDate && <p className="text-[10.5px] text-red-100/70 mt-2">ข้อมูลถึง {latestDate} · เดือนปัจจุบันยังนับไม่ครบ</p>}
          </div>
        </section>

        <div className="rounded-xl bg-white border border-slate-100 px-3 py-2 text-[11px] text-slate-500 leading-relaxed">
          <b className="text-slate-700">Material</b> = งานถอดแบบ/ออกแบบประมาณการสินค้า ·{" "}
          <b className="text-slate-700">Solution</b> = งานบริการ เช่น ติดตั้งหลังคา (นับตามวันที่สร้างเอกสารใน CRM)
        </div>

        <YearChips years={years} activeYear={activeYear} onSelect={(y) => { setYear(y); setPicked([]); }} />

        {/* กรองเดือน: เลือกได้หลายเดือน */}
        {!loading && shown.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-[12px] font-bold text-slate-900 flex items-center gap-1.5">
                <Icon name="filter_list" className="text-[#d32029]" style={{ fontSize: 16 }} />
                เลือกเดือน <span className="font-normal text-slate-400">(เลือกได้หลายเดือน)</span>
              </p>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setPicked([...shown.map((m) => m.period)])} className="text-[11px] font-semibold text-slate-600 bg-slate-100 rounded-full px-2.5 py-1 active:scale-95 transition">ทั้งปี</button>
                {multi && <button type="button" onClick={() => setPicked([])} className="text-[11px] font-semibold text-[#c3161c] bg-[#fee2e2] rounded-full px-2.5 py-1 active:scale-95 transition">ล้าง</button>}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="เลือกเดือน">
              {[...shown].reverse().map((m) => {
                const on = pickedIn.includes(m.period);
                return (
                  <button key={m.period} type="button" aria-pressed={on} onClick={() => togglePick(m.period)}
                    className={cn("text-[11.5px] font-semibold rounded-full px-2.5 py-1 border transition active:scale-95", on ? "bg-[#d32029] border-[#d32029] text-white" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300")}>
                    {TH_SHORT[Number(m.period.slice(5)) - 1]}
                  </button>
                );
              })}
            </div>
            {multi && <p className="text-[10.5px] text-slate-500 mt-2">รวม {pickedIn.length} เดือน: <b className="tnum text-slate-800">{fmt(latestTotal)} แบบ</b> (M {fmt(sel.material)} · S {fmt(sel.solution)})</p>}
          </section>
        )}

        {/* เป้าสะสมปี (ถึงเดือนที่ครบล่าสุด) */}
        {!loading && tg && activeYear && activeYear === tgYearSel && (() => {
          const now = new Date();
          const curP = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
          const upTo = activeYear < curP.slice(0, 4) ? `${activeYear}-12` : prevPeriod(curP);
          const t = tgTotals(tg.months, (p) => p <= upTo);
          if (t.target <= 0) return null;
          return (
            <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5">
              <p className="text-[12px] font-bold text-slate-900 flex items-center gap-1.5 mb-2">
                <Icon name="flag" className="text-[#d32029]" style={{ fontSize: 16 }} />
                เป้าแบบรับเข้า ปี {Number(activeYear) + 543}
              </p>
              <TargetProgress t={t} fmt={(n) => `${fmt(n)} แบบ`} label={`สะสมถึง ${monthShort(upTo)}`} />
            </section>
          );
        })()}

        {/* รายเดือน */}
        <section>
          <h3 className="text-[15px] font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
            <Icon name="calendar_month" className="text-lg text-[#d32029]" />
            แบบรับเข้ารายเดือน
          </h3>
          {loading ? (
            <div className="py-8 text-center text-slate-300">
              <Icon name="progress_activity" className="animate-spin text-3xl" />
            </div>
          ) : shown.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 text-center text-[13px] text-slate-500">
              ยังไม่มีข้อมูลแบบรับเข้า
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-50">
              {shown.filter((m) => !multi || selSet.has(m.period)).map((m) => {
                const active = multi ? false : m.period === focusPeriod;
                return (
                  <button
                    key={m.period}
                    type="button"
                    onClick={() => {
                      setSelected(m.period);
                      openMonth(m.period);
                    }}
                    aria-pressed={active}
                    aria-label={`ดูรายการแบบรับเข้า ${monthFull(m.period)}`}
                    className={cn("w-full text-left px-3.5 py-2.5 transition", active ? "bg-red-50/60" : "hover:bg-slate-50")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("text-[13px] font-bold", active ? "text-[#a11119]" : "text-slate-900")}>{monthShort(m.period)}</span>
                      <span className="text-[11.5px] text-slate-500 inline-flex items-center">
                        <span className="text-[#1e5a7a] font-semibold">M {fmt(m.material)}</span>
                        <span className="mx-1">·</span>
                        <span className="text-[#2b8a8d] font-semibold">S {fmt(m.solution)}</span>
                        <span className="tnum text-[14px] font-bold text-slate-900 ml-2">{fmt(total(m))}</span>
                        <Icon name="chevron_right" className="text-slate-300 text-lg ml-0.5" />
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <SplitBar material={m.material} solution={m.solution} max={maxTotal} />
                    </div>
                    {(() => {
                      const t = tgMonth.get(m.period);
                      if (!t || t.target <= 0) return null;
                      return (
                        <div className="mt-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="text-slate-500">
                              เป้า <b className="tnum text-slate-700">{fmt(t.target)}</b> · <b className={cn("tnum", tgTone(t.pct).text)}>{pctLabel(t.pct)}</b>
                            </span>
                            <LyText t={t} fmt={fmt} />
                          </div>
                          <TargetBar pct={t.pct} className="mt-1" />
                        </div>
                      );
                    })()}
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[10.5px] text-slate-400 mt-1.5 flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#1e5a7a]" aria-hidden="true" /> Material</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#4fb0b3]" aria-hidden="true" /> Solution</span>
            <span>กดที่เดือนเพื่อดูรายการแบบทีละงาน</span>
          </p>
        </section>

        {/* แยกรายพนักงาน / รายร้าน ของเดือนที่เลือก */}
        {!isSales && periodsSel.length > 0 && breakdown.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-[14px] font-bold text-slate-900 flex items-center gap-1.5">
                <Icon name={dealerCode ? "groups" : "storefront"} className="text-lg text-[#d32029]" />
                {dealerCode ? "แยกตามพนักงาน" : "แยกตามร้าน"} · {multi ? rangeLabel(pickedIn) : monthFull(periodsSel[0])}
              </h3>
              <button
                type="button"
                onClick={() => setJobs({ period: periodsSel[0], periods: multi ? pickedIn : undefined, dealerCode, repCode, unassigned: false, label: multi ? rangeLabel(pickedIn) : null })}
                className="shrink-0 text-[11px] font-bold text-[#c3161c] bg-[#fee2e2] rounded-full px-3 py-1 active:scale-95 transition"
              >
                ดูรายการแบบ
              </button>
            </div>
            <ul className="space-y-2">
              {breakdown.map((b) => (
                <li key={b.key}>
                  <button
                    type="button"
                    onClick={() =>
                      setJobs(
                        dealerCode
                          ? { period: periodsSel[0], periods: multi ? pickedIn : undefined, dealerCode, repCode: b.muted ? null : b.key, unassigned: b.muted, label: b.label }
                          : { period: periodsSel[0], periods: multi ? pickedIn : undefined, dealerCode: b.muted ? null : b.key, repCode: null, unassigned: b.muted, label: b.label }
                      )
                    }
                    aria-label={`ดูรายการแบบของ ${b.label}`}
                    className="w-full text-left rounded-lg -mx-1.5 px-1.5 py-1 hover:bg-slate-50 active:bg-slate-100 transition"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className={cn("truncate", b.muted ? "text-slate-400" : "text-slate-800 font-semibold")}>{b.label}</span>
                      <span className="shrink-0 text-slate-500 inline-flex items-center">
                        M {fmt(b.material)} · S {fmt(b.solution)}
                        <span className="tnum font-bold text-slate-900 ml-1.5">{fmt(b.material + b.solution)}</span>
                        <Icon name="chevron_right" className="text-slate-300 text-lg ml-0.5" />
                      </span>
                    </div>
                    <div className="mt-1">
                      <SplitBar material={b.material} solution={b.solution} max={maxBreak} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            {dealerCode && (
              <p className="text-[10px] text-slate-400 mt-2">กดที่ชื่อเพื่อดูรายการแบบของคนนั้น · &quot;ไม่ระบุพนักงาน&quot; = ผู้สร้างเอกสารใน CRM ที่จับคู่กับพนักงานในระบบไม่ได้</p>
            )}
          </section>
        )}
      </div>

      {jobs && (
        <DesignIntakeJobsModal
          period={jobs.period}
          periods={jobs.periods}
          title={(() => { const r = jobs.periods?.length ? rangeLabel(jobs.periods) : monthFull(jobs.period); return jobs.label && jobs.label !== r ? `${jobs.label} · ${r}` : r; })()}
          dealerCode={jobs.dealerCode}
          repCode={jobs.repCode}
          unassigned={jobs.unassigned ? (dealerCode ? "rep" : "store") : null}
          showStore={!jobs.dealerCode && !jobs.repCode}
          onClose={() => setJobs(null)}
        />
      )}

      <BottomNav active="home" />
    </>
  );
}
