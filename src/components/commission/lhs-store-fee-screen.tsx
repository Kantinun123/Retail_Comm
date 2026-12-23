"use client";

/* =============================================================
   LHS Commission (ฝั่งร้าน) — ค่าบริการร้าน SCG Home จากงานบริการหลังคา
   ใช้ชื่อเดียวกับฝั่งพนักงาน ; แสดงเฉพาะโมเดล SCG Home (และ admin)
   ============================================================= */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLinkedPeriod } from "@/lib/commission/linked-period";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { useHomeHref, useSession } from "@/lib/commission/session";
import { ProfileCard } from "./profile-card";
import { YearFilter, computeYearFilter, EmptyYearNote } from "./year-filter";
import { modelFeatures } from "@/lib/commission/store-models";
import {
  fetchStoreFeeLines,
  fetchStoreFeeSummary,
  type StoreFeeLine,
  type StoreFeeMonth,
  type StoreFeeSummary,
} from "@/lib/commission/lhs-store-fee-store";

const baht = (n: number) => "฿" + Number(n).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const MONTH_TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  return `${MONTH_TH[Number(m)] ?? m} ${Number(y) + 543}`;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className={"tnum " + (strong ? "font-bold text-[#a11119]" : "text-slate-600")}>{value}</span>
    </div>
  );
}

function MonthDetailModal({ dealerCode, month, onClose }: { dealerCode: string | null; month: StoreFeeMonth; onClose: () => void }) {
  const [lines, setLines] = useState<StoreFeeLine[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetchStoreFeeLines(dealerCode, month.period)
      .then((l) => { if (!cancelled) setLines(l); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dealerCode, month.period]);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-md rounded-t-2xl sm:rounded-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-slate-900 truncate">{periodLabel(month.period)} · รายการงาน</p>
            <p className="text-[11px] text-slate-400">{month.lineCount} รายการ · ยอดโอน {baht(month.transfer)}</p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 active:scale-95 shrink-0">
            <Icon name="close" style={{ fontSize: 18 }} />
          </button>
        </div>
        <div className="p-3 space-y-2">
          {loading ? (
            <p className="text-[12px] text-slate-400 text-center py-6">กำลังโหลด...</p>
          ) : lines.length === 0 ? (
            <p className="text-[12px] text-slate-400 text-center py-6">ไม่มีรายการ</p>
          ) : (
            lines.map((l, i) => (
              <div key={i} className="rounded-xl border border-slate-100 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[12px] font-semibold text-slate-800 flex-1 min-w-0">{l.subSolutionName ?? l.projectName ?? "-"}</p>
                  <span className="tnum text-[12px] font-bold text-[#a11119] shrink-0">{baht(l.transfer)}</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-1 truncate">
                  {l.orderNumber ?? "-"} · {l.customerName ?? l.projectName ?? "-"}
                </p>
                <div className="mt-1 space-y-0.5">
                  <Row label="ยอดงาน" value={baht(l.orderValue)} />
                  <Row label="ค่าบริการร้าน (รวม VAT)" value={baht(l.dealerFee)} />
                  <Row label="ก่อน VAT" value={baht(l.feeExVat)} />
                  <Row label="หัก ณ ที่จ่าย 3%" value={"-" + baht(l.wht)} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function LhsStoreFeeScreen() {
  const { session, ready } = useSession();
  const homeHref = useHomeHref();
  const [summary, setSummary] = useState<StoreFeeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<StoreFeeMonth | null>(null);
  const linked = useLinkedPeriod();
  const [selectedYear, setSelectedYear] = useState<string | null>(linked.year);

  const dealerCode = session ? (session.isAdmin ? session.storeFilter : session.dealer.code) : null;

  useEffect(() => {
    let cancelled = false;
    fetchStoreFeeSummary(dealerCode)
      .then((s) => { if (!cancelled) setSummary(s); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dealerCode]);

  if (!ready || !session) return null;

  const allowed = session.isAdmin || modelFeatures(session.dealer?.model).lhsStoreFee;
  const yf = computeYearFilter(summary?.months ?? [], selectedYear, { includeCurrent: true });
  const months = yf.filtered;
  const total = months.reduce((s, m) => s + m.transfer, 0);
  const totalFee = months.reduce((s, m) => s + m.dealerFee, 0);
  const totalOrder = months.reduce((s, m) => s + m.orderValue, 0);

  return (
    <>
      <header className="flex items-center justify-between py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <div className="flex items-center space-x-2.5">
          <Link href={homeHref} className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:text-[#a11119] active:scale-95 transition">
            <Icon name="arrow_back" className="text-xl" />
          </Link>
          <span className="font-bold text-[16px] text-[#231313]">LHS Commission (ร้าน)</span>
        </div>
      </header>

      <div className="space-y-4 pb-4">
        <ProfileCard />

        {!allowed ? (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 text-center text-[13px] text-slate-500">
            หน้านี้ใช้สำหรับร้านโมเดล SCG Home
          </div>
        ) : (
          <>
            <section className="rounded-3xl bg-gradient-to-br from-[#8f1114] to-[#d32029] p-5 text-white shadow-lg shadow-[#d32029]/25 relative overflow-hidden animate-fade-up">
              <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/10 blur-2xl" />
              <div className="relative">
                <p className="text-[12px] text-red-100/90 flex items-center gap-1.5">
                  <Icon name="roofing" style={{ fontSize: 16 }} />
                  ค่าบริการร้าน สะสม (ยอดโอนหลังหัก ณ ที่จ่าย)
                  {session.isAdmin && !session.storeFilter ? " · ทุกร้าน" : ""}
                </p>
                <p className="tnum text-[36px] font-bold leading-none mt-1">{baht(total)}</p>
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <div className="rounded-xl bg-white/10 border border-white/10 backdrop-blur-md px-3 py-2">
                    <p className="text-[11px] text-red-100/80">ยอดงานรวม</p>
                    <p className="tnum text-[15px] font-bold">{baht(totalOrder)}</p>
                  </div>
                  <div className="rounded-xl bg-white/10 border border-white/10 backdrop-blur-md px-3 py-2">
                    <p className="text-[11px] text-red-100/80">ค่าบริการ (รวม VAT)</p>
                    <p className="tnum text-[15px] font-bold">{baht(totalFee)}</p>
                  </div>
                </div>
              </div>
            </section>

            <YearFilter years={yf.years} activeYear={yf.activeYear} onSelect={setSelectedYear} />

            <section>
              <h3 className="text-[15px] font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
                <Icon name="calendar_month" className="text-lg text-[#d32029]" />
                LHS Commission รายเดือน
                {yf.multiYear && yf.activeYear && (
                  <span className="text-[12px] font-semibold text-slate-400">· ปี {Number(yf.activeYear) + 543}</span>
                )}
              </h3>
              {loading ? (
                <div className="py-8 text-center text-slate-300">
                  <Icon name="progress_activity" className="animate-spin text-3xl" />
                </div>
              ) : months.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 text-center text-[13px] text-slate-500">
                  <EmptyYearNote hasAny={(summary?.months ?? []).length > 0} year={yf.activeYear} fallback="ยังไม่มีข้อมูลค่าบริการร้าน" bare />
                </div>
              ) : (
                <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
                  {months.map((m) => (
                    <button
                      key={m.period}
                      type="button"
                      onClick={() => setDetail(m)}
                      aria-current={m.period === linked.period ? "true" : undefined}
                      className={"w-full text-left bg-white rounded-2xl border shadow-sm p-3.5 active:scale-[0.99] hover:border-red-200 transition " + (m.period === linked.period ? "border-[#d32029] ring-2 ring-red-100" : "border-slate-100")}
                    >
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-slate-900">{periodLabel(m.period)}</p>
                          <p className="text-[11px] text-slate-400">{m.lineCount.toLocaleString()} รายการ</p>
                        </div>
                        <p className="tnum text-[16px] font-bold text-[#a11119] leading-none">{baht(m.transfer)}</p>
                      </div>
                      <div className="mt-2 space-y-0.5">
                        <Row label="ยอดงาน" value={baht(m.orderValue)} />
                        <Row label="ค่าบริการร้าน (รวม VAT)" value={baht(m.dealerFee)} />
                        <Row label="ก่อน VAT" value={baht(m.feeExVat)} />
                        <Row label="หัก ณ ที่จ่าย 3%" value={"-" + baht(m.wht)} />
                      </div>
                      <div className="flex items-center justify-end mt-1.5 text-[10px] text-slate-400 gap-1">
                        ดูรายการงาน
                        <Icon name="chevron_right" style={{ fontSize: 14 }} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <p className="text-[11px] text-slate-400 text-center">
              ค่าบริการร้านจากงานบริการหลังคา (SCG Home) · ข้อมูลตามรอบที่ทีม LHS สรุป
            </p>
          </>
        )}
      </div>

      {detail && <MonthDetailModal dealerCode={dealerCode} month={detail} onClose={() => setDetail(null)} />}
      <BottomNav active="lhsCommission" />
    </>
  );
}
