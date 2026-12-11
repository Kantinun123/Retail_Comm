"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
/* การ์ดหน้าหลัก: อัปเดตใบเสนอราคา (ส่งทีมวางแผนผลิตวันที่ 11) — แสดงเมื่อมีสิทธิ์และมีใบในขอบเขต */
interface CardData { ok: boolean; view: string; todo: number; need: number; round: string; close: string; send: string }
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thD = (s: string) => `${+s.slice(8, 10)} ${TH_M[+s.slice(5, 7) - 1]} ${String(+s.slice(0, 4) + 543).slice(2)}`;
const card = "rounded-2xl border border-slate-200/70 bg-white shadow-sm";
export function QuotePlanHomeCard() {
  const [d, setD] = useState<CardData | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/quote-plan?mode=card").then((r) => r.json()).then((j: CardData) => { if (!cancelled && j.ok) setD(j); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  if (!d || !d.need) return null;
  const key = d.view === "se" || d.view === "coach";
  const pct = d.need ? Math.round(((d.need - d.todo) / d.need) * 100) : 100;
  return (
    <Link href="/app/quote-plan" className={cn(card, "block p-3.5 hover:-translate-y-0.5 transition-all", d.todo ? "border-indigo-200 hover:border-indigo-400" : "hover:border-slate-300")}>
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Icon name="request_quote" className="text-2xl" /></div>
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-bold text-slate-900">{key ? "อัปเดตใบเสนอราคา" : "ติดตามการอัปเดตใบเสนอราคา"}</p>
          <p className="text-[11px] text-slate-500 truncate">แจ้งความต้องการสินค้าให้ทีมวางแผนผลิต · ปิดรับ {thD(d.close)} · ส่ง {thD(d.send)}</p>
        </div>
        <Icon name="chevron_right" className="text-slate-300 text-xl" />
      </div>
      <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-center">
        <div className={cn("rounded-xl py-1.5", d.todo ? "bg-rose-50" : "bg-emerald-50")}><p className={cn("tnum text-[15px] font-bold", d.todo ? "text-rose-600" : "text-emerald-700")}>{d.todo.toLocaleString()}</p><p className="text-[9.5px] text-slate-500">{key ? "ใบที่ต้องอัปเดต" : "ใบที่ทีมขายยังค้าง"}</p></div>
        <div className="rounded-xl bg-slate-50 py-1.5"><p className="tnum text-[15px] font-bold text-slate-900">{pct}%</p><p className="text-[9.5px] text-slate-500">อัปเดตแล้ว ({(d.need - d.todo).toLocaleString()}/{d.need.toLocaleString()} ใบ)</p></div>
      </div>
    </Link>
  );
}
