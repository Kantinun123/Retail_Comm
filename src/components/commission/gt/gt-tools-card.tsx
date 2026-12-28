"use client";
/* ทางลัดแจ้งทำแบบประมาณการ GT: แสดงเฉพาะบทบาทที่เกี่ยวข้อง (ร้าน GT / Area ผู้อนุมัติโค้ด / Admin) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchGtList } from "@/lib/commission/gt-store";
import { Icon } from "./gt-ui";

export function GtToolsCard({ className }: { className?: string }) {
  const [n, setN] = useState<number | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    fetchGtList(true).then((r) => { if (!live || !r.show || !r.enabled) return; setShow(true); setN(r.items.filter((j) => ["returned", "waiting", "working", "sa_wait"].includes(j.status)).length); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!show) return null;
  return (
    <Link href="/app/gt" className={className ?? "flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3 shadow-sm transition hover:-translate-y-0.5"}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon name="architecture" /></span>
      <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">แจ้งทำแบบประมาณการ GT</p><p className="truncate text-[11.5px] text-slate-500">{n ? `มีงานที่ยังดำเนินการ ${n} รายการ` : "แจ้งงาน · ติดตามสถานะ · โค้ดส่วนลด"}</p></div>
      <Icon name="chevron_right" className="text-slate-300" />
    </Link>
  );
}