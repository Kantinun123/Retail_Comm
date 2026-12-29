"use client";
/* ทางลัดเบิกอุปกรณ์ : โชว์เฉพาะโค้ช / Area / Admin ที่ใช้งานได้ (ซ่อนจนกว่าเปิดใช้) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchRqList } from "@/lib/commission/rq-store";
import { Icon } from "./rq-ui";

export function RqToolsCard({ className }: { className?: string }) {
  const [n, setN] = useState<number | null>(null);
  const [show, setShow] = useState(false);
  const [shop, setShop] = useState(false);
  useEffect(() => {
    let live = true;
    fetchRqList().then((r) => {
      if (!live || !r.enabled) return;
      const shop = r.role === "dealer" || r.role === "billing";
      if (shop && !r.items.length) return;
      setShop(shop); setShow(true);
      setN(r.items.filter((x) => x.caps.approve || x.caps.ship || x.caps.receive || x.caps.pay || x.caps.verify || x.caps.receipt || x.caps.sendQuote || x.caps.stockOk).length);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!show) return null;
  return (
    <Link href="/app/rq" className={cn(className ?? "flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white p-3 shadow-sm transition hover:-translate-y-0.5")}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon name="inventory_2" /></span>
      <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">{shop ? "ซื้อเสื้อโปโล" : "เบิกอุปกรณ์"}</p><p className="truncate text-[11.5px] text-slate-500">{n ? `มีงานรอคุณ ${n} รายการ` : "เบิกป้าย/อุปกรณ์ · ติดตามสถานะ"}</p></div>
      <Icon name="chevron_right" className="text-slate-300" />
    </Link>
  );
}
