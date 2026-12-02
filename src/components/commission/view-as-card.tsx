"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { fetchViewAsStatus } from "@/lib/commission/view-as";

/** การ์ดในหน้า admin: แสดงเฉพาะบัญชีที่ได้รับอนุญาตให้ "ดูในฐานะผู้ใช้" */
export function ViewAsCard() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    fetchViewAsStatus().then((s) => setAllowed(!!s?.allowed));
  }, []);
  if (!allowed) return null;
  return (
    <Link href="/app/view-as" className="rounded-2xl border border-amber-200 bg-white shadow-sm p-3.5 flex items-center gap-3 active:scale-[0.99] hover:border-amber-400 hover:-translate-y-0.5 transition-all">
      <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
        <Icon name="visibility" className="text-2xl" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[14.5px] font-bold text-slate-900">ดูในฐานะผู้ใช้</p>
        <p className="text-[11px] text-slate-500">เปิดแอปตามสิทธิ์ของผู้ใช้รายคน · อ่านอย่างเดียว · ใช้ตรวจปัญหาที่ทีมแจ้ง</p>
      </div>
      <Icon name="chevron_right" className="text-slate-300 text-xl shrink-0" />
    </Link>
  );
}
