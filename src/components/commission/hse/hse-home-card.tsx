"use client";
/* การ์ดทางเข้า HSE Rewarding — แสดงเฉพาะคนที่ API อนุญาต (admin / Area / Coach / หัวหน้า Area ตั้งแต่ขั้นตรวจสอบ ;
   ร้านค้าหลังเผยแพร่ หรือระหว่างรอบเมื่อ Admin เปิดความคืบหน้า -> การ์ดแบบ 3 KPI) */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { STAGES, baht, daysLeft, fetchHse, mb, thDay, type HseData } from "./hse-client";

export function HseHomeCard() {
  const [d, setD] = useState<HseData | null>(null);
  useEffect(() => {
    let stop = false;
    fetchHse().then((r) => { if (!stop && r.ok) setD(r); });
    return () => { stop = true; };
  }, []);
  if (!d?.visible || !d.round) return null;
  const stores = d.stores ?? [];
  const dealer = d.access === "dealer";
  if (dealer && d.prelim && stores[0]) return <DealerPrelimCard d={d} />;
  const paid = stores.filter((s) => s.final.total > 0);
  const total = stores.reduce((n, s) => n + s.final.total, 0);
  const stage = STAGES.find((s) => s.k === d.round!.stage)?.label ?? d.round.stage;
  return (
    <Link href="/app/hse" className="flex items-center gap-3 rounded-2xl border border-red-100 bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-red-300 active:scale-[0.99]">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-[#d32029]"><Icon name="military_tech" className="text-2xl" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="text-[14.5px] font-bold text-slate-900">HSE Rewarding</p>
          {!dealer && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">{stage}</span>}
        </div>
        <p className="truncate text-[11px] text-slate-500">
          {dealer ? `ผลประโยชน์ของร้าน ${baht(total)}` : `${d.round.name} · ได้รับ ${paid.length}/${stores.length} ร้าน · ${baht(total)}`}
        </p>
      </div>
      <Icon name="chevron_right" className="shrink-0 text-xl text-slate-300" />
    </Link>
  );
}

/** ร้านค้าระหว่างรอบ: ประมาณการ (ถ้าเปิดเงิน) + 3 KPI บอกว่าขาดอีกเท่าไร */
function DealerPrelimCard({ d }: { d: HseData }) {
  const round = d.round!, R = round.rules, s = d.stores![0], m = s.metrics, f = s.final;
  const locked = round.stage === "locked";
  const needResp = m.served > 0 ? Math.max(0, Math.ceil(m.served * R.quality.resp) - m.csat) : 0;
  const respPct = m.served > 0 ? (m.csat / m.served) * 100 : null;
  const tile = (t: string, v: string, ok: boolean, tag: string) => (
    <div className="min-w-0 rounded-lg bg-slate-50 p-2">
      <p className="truncate text-[10.5px] text-slate-500">{t}</p>
      <p className="text-[12.5px] font-bold text-slate-900">{v}</p>
      <span className={cn("mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold", ok ? "bg-emerald-500 text-white" : "bg-amber-100 text-amber-800")}>{tag}</span>
    </div>
  );
  return (
    <Link href="/app/hse" className="col-span-2 block rounded-2xl border border-red-100 bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-red-300 active:scale-[0.99]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13.5px] font-bold text-slate-900"><Icon name="military_tech" className="text-[#d32029]" style={{ fontSize: 18 }} />{round.name}</p>
          <p className="text-[11px] text-slate-400">ข้อมูลถึง {thDay(round.computed_at)}{locked ? " · ปิดรอบแล้ว" : ` · เหลือ ${daysLeft(round.period_to)} วัน`}</p>
        </div>
        <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">{locked ? "รอประกาศผล" : "ระหว่างรอบ · ยังไม่ใช่ผลจริง"}</span>
      </div>
      {d.showMoney && <p className="mt-1.5 text-[22px] font-bold text-[#a11119]">{baht(f.total)} <span className="text-[11px] font-normal text-slate-400">ประมาณการ</span></p>}
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {tile("แบบรับเข้า", `${m.intake.toLocaleString("th-TH")}/${R.intake.s2}`, f.k1 > 0, f.k1 ? `Step ${f.k1}` : `ขาด ${R.intake.s1 - m.intake} แบบ`)}
        {tile("ตอบแบบประเมิน", respPct === null ? "–" : `${respPct.toFixed(1)}%`, f.k2, f.k2 ? "ผ่าน" : needResp > 0 ? `ขาด ${needResp} คน` : "ยังไม่ผ่าน")}
        {tile("ยอดขาย", mb(m.sales), f.k3 > 0, f.k3 ? `Step ${f.k3}` : `ขาด ${mb(R.sales.s1 - m.sales)}`)}
      </div>
      <p className="mt-2 text-right text-[11px] font-semibold text-[#d32029]">ดูรายละเอียด ›</p>
    </Link>
  );
}
