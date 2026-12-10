"use client";
/* ส่วนที่ใช้ร่วมกันของหน้าใหม่พนักงานขาย (ติดตามงาน / ผลงานของฉัน / เครื่องมือ / ฉัน) — หน้าตาตาม Mock /mock/worklist?r=sales */
import type { ReactNode } from "react";
import { Icon } from "@/components/commission/icon";
import { NotificationBell } from "@/components/commission/notification-bell";
import { useSession } from "@/lib/commission/session";

export const glass = "rounded-2xl border border-slate-200/70 bg-white/90 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-14px_rgba(15,23,42,.18)]";
export function baht(n: number) {
  const a = Math.abs(n);
  if (a >= 1e6) return `฿${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `฿${Math.round(n / 1e3)}K`;
  return `฿${Math.round(n).toLocaleString("th-TH")}`;
}
export const TH_MS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const mL = (k: string) => `${TH_MS[+k.slice(5, 7) - 1]} ${String(+k.slice(0, 4) + 543).slice(2)}`;

export function SectionTitle({ icon, title, note }: { icon: string; title: string; note?: string }) {
  return (
    <div className="mb-2 mt-5 flex items-baseline justify-between gap-2 first:mt-0">
      <h2 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name={icon} style={{ fontSize: 18 }} />{title}</h2>
      {note && <span className="truncate text-[11px] text-slate-400">{note}</span>}
    </div>
  );
}

/** หัวหน้า: ชื่อหน้า + ชื่อพนักงาน · ร้าน + กระดิ่ง (มือถือ ; โน้ตบุ๊กมีกระดิ่งในเมนูซ้าย) */
export function SalesHeader({ title, right }: { title: string; right?: ReactNode }) {
  const { session } = useSession();
  const me = session?.repName ?? session?.me?.name ?? null;
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-3 flex items-center gap-2 bg-[#f7f4f4]/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:py-5">
      <div className="min-w-0 flex-1">
        <h1 className="text-[18px] font-bold leading-tight text-[#231313] lg:text-[22px]">{title}</h1>
        <p className="truncate text-[11.5px] text-slate-500">{[me, session?.dealer.name].filter(Boolean).join(" · ")}</p>
      </div>
      {right}
      <div className="lg:hidden"><NotificationBell variant="header" /></div>
    </header>
  );
}
