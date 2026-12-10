"use client";
/* ส่วนเสริมกระดานงานบนมือถือ (กระดานคืนเงินหน้าจริง + หน้า Mock กระดานคืนเงิน / BOQ)
   - แถบแท็บส่วนงานติดหัวจอ: แตะเพื่อกระโดดไปคอลัมน์ ; ปัดกระดานแล้วแท็บเปลี่ยนตาม
   - ปุ่มสรุปแบบย่อ: แสดงตัวเลขแถวเดียว แตะเพื่อเปิดสรุปเต็ม
   แสดงเฉพาะจอเล็ก (lg:hidden) ; จอใหญ่ใช้กระดานแบบเดิม */
import { useId, useState, type ReactNode, type UIEvent } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";

/** ตามคอลัมน์ที่กำลังดู ; หา element ด้วย id / data-col ใน event handler (ไม่ใช้ ref เพราะกฎ react-hooks/refs ไม่ให้ส่ง ref ผ่าน hook ไปใช้ตอน render) */
export function useBoardColumns() {
  const uid = useId().replace(/:/g, "");
  const boardId = `board-${uid}`;
  const tabId = (i: number) => `${boardId}-tab-${i}`;
  const [active, setActive] = useState(0);
  const showTab = (i: number) => document.getElementById(tabId(i))?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  const colsOf = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(":scope > [data-col]")];
  /** ปัดกระดาน -> หาคอลัมน์ที่ขอบซ้ายใกล้ตำแหน่งเลื่อนที่สุด */
  const onBoardScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    let best = 0, dist = Infinity;
    colsOf(el).forEach((c, i) => {
      const d = Math.abs(c.offsetLeft - el.offsetLeft - el.scrollLeft);
      if (d < dist) { dist = d; best = i; }
    });
    if (best !== active) { setActive(best); showTab(best); }
  };
  /** แตะแท็บ -> เลื่อนกระดานไปคอลัมน์นั้น ; ถ้าเลื่อนหน้าลงไปลึกแล้ว พากลับไปหัวกระดาน (ไม่งั้นจะเริ่มดูคอลัมน์ใหม่จากกลางรายการ) */
  const goCol = (i: number) => {
    const el = document.getElementById(boardId);
    const c = el ? colsOf(el)[i] : undefined;
    if (!el || !c) return;
    el.scrollTo({ left: c.offsetLeft - el.offsetLeft, behavior: "smooth" });
    const top = el.getBoundingClientRect().top + window.scrollY - 64;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "smooth" });
    setActive(i);
    showTab(i);
  };
  return { boardId, onBoardScroll, goCol, active, tabId };
}

export type StageTab = { key: string; label: string; count: number; late: number; color: string };

export function MobileStageTabs({ items, active, onPick, tabId }: { items: StageTab[]; active: number; onPick: (i: number) => void; tabId: (i: number) => string }) {
  return (
    <div className="lg:hidden sticky top-0 z-30 -mx-4 px-4 py-2 bg-[#f6f4f2]/95 backdrop-blur border-b border-slate-200">
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="ส่วนงาน">
        {items.map((t, i) => (
          <button key={t.key} id={tabId(i)} type="button" role="tab" aria-selected={active === i} onClick={() => onPick(i)}
            className={cn("shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition", active === i ? "text-white border-transparent shadow-sm" : "bg-white text-slate-600 border-slate-200")}
            style={active === i ? { background: t.color } : undefined}>
            {active !== i && <span className="w-2 h-2 rounded-full" style={{ background: t.color }} />}
            {t.label}
            <span className={cn("rounded-full px-1.5 text-[11px]", active === i ? "bg-white/25" : "bg-slate-100 text-slate-700")}>{t.count}</span>
            {t.late > 0 && <span className={cn("w-1.5 h-1.5 rounded-full", active === i ? "bg-white" : "bg-red-600")} title={`เกิน SLA ${t.late}`} />}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-slate-400">แตะส่วนงานเพื่อดู · ปัดซ้ายขวาบนกระดานก็ได้ · จุดแดง = มีงานเกิน SLA</p>
    </div>
  );
}

/** แถวสรุปย่อบนมือถือ: แตะเพื่อเปิด/ปิดสรุปเต็ม */
export function MobileSummaryToggle({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="lg:hidden w-full flex items-center gap-2 rounded-2xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 text-left">
      <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-slate-600">{children}</span>
      <span className="shrink-0 inline-flex items-center text-[11px] font-semibold text-slate-500">{open ? "ซ่อนสรุป" : "ดูสรุป"}<Icon name={open ? "expand_less" : "expand_more"} style={{ fontSize: 18 }} /></span>
    </button>
  );
}
