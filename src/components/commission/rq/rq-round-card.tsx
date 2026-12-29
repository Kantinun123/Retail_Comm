"use client";
/* การ์ดรอบสั่งเสื้อโปโลประจำปี : แสดงเมื่อมีรอบที่เปิดอยู่ (SE / โค้ช / Area / Admin) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchRound } from "@/lib/commission/rq-round-store";
import { Icon } from "./rq-ui";

export function RqRoundCard({ className }: { className?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetchRound().then((r) => {
      if (!live || !r.enabled || !r.round || r.round.status !== "open") return;
      if (r.role === "se") setTxt(!r.answer ? "ยังไม่ได้ตอบไซส์ · กดเพื่อเลือกไซส์" : r.answer.status === "answered" ? "ตอบแล้ว · รอโค้ชอนุมัติ" : "ดูสถานะของคุณ");
      else if (r.role === "admin") setTxt(`ตอบแล้ว ${(r.counts?.answered ?? 0) + (r.counts?.approved ?? 0)} คน · อนุมัติแล้ว ${r.counts?.approved ?? 0}`);
      else setTxt("ตอบไซส์/อนุมัติรายคน");
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!txt) return null;
  return (
    <Link href="/app/rq/round" className={cn(className ?? "flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3 shadow-sm transition hover:-translate-y-0.5")}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600"><Icon name="checkroom" /></span>
      <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">รอบสั่งเสื้อโปโลประจำปี</p><p className="truncate text-[11.5px] text-slate-500">{txt}</p></div>
      <Icon name="chevron_right" className="text-slate-300" />
    </Link>
  );
}