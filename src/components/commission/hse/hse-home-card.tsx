"use client";
/* การ์ดทางเข้า HSE Rewarding — แสดงเฉพาะคนที่ API อนุญาต (admin / Area / Coach / หัวหน้า Area ตั้งแต่ขั้นตรวจสอบ ; ร้านค้าหลังเผยแพร่) */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { STAGES, baht, fetchHse, type HseData } from "./hse-client";

export function HseHomeCard() {
  const [d, setD] = useState<HseData | null>(null);
  useEffect(() => {
    let stop = false;
    fetchHse().then((r) => { if (!stop && r.ok) setD(r); });
    return () => { stop = true; };
  }, []);
  if (!d?.visible || !d.round) return null;
  const stores = d.stores ?? [];
  const paid = stores.filter((s) => s.final.total > 0);
  const total = stores.reduce((n, s) => n + s.final.total, 0);
  const stage = STAGES.find((s) => s.k === d.round!.stage)?.label ?? d.round.stage;
  const dealer = d.access === "dealer";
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
