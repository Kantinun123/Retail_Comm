"use client";
/* หัวข้อ "โปรโมชั่น" (หน้าเครื่องมือทุกบทบาท + หน้า BOQ ของ Marketing)
   ลิงก์เปิดผ่าน /api/promo/go เพื่อนับการกด ; Admin / Marketing เห็นสถิติ 30 วัน (ไม่นับบัญชีทดสอบ / โหมดดูในฐานะ) */
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { SectionTitle, glass } from "@/components/commission/sales-home/shared";

interface Promo { key: string; title: string; subtitle: string; url: string }
interface PromoStat { key: string; clicks: number; users: number; stores: number; byRole: { role: string; label: string; users: number }[] }

export function PromotionsSection({ className }: { className?: string }) {
  const [items, setItems] = useState<Promo[] | null>(null);
  const [stats, setStats] = useState<PromoStat[] | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/promotions", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (stop || !j.ok) return; setItems(j.items ?? []); setStats(j.stats ?? null); })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!items?.length) return null;
  return (
    <div className={className}>
      <SectionTitle icon="sell" title="โปรโมชั่น" note="เปิดแท็บใหม่" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((p) => {
          const st = stats?.find((s) => s.key === p.key);
          return (
            <div key={p.key} className={cn(glass, "overflow-hidden")}>
              <a href={`/api/promo/go?k=${encodeURIComponent(p.key)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 transition hover:-translate-y-0.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name="local_offer" /></span>
                <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">{p.title}</p><p className="truncate text-[11.5px] text-slate-500">{p.subtitle}</p></div>
                <Icon name="open_in_new" className="text-slate-300" style={{ fontSize: 18 }} />
              </a>
              {st && (
                <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
                  <p><b className="text-slate-700">30 วัน:</b> กด {st.clicks.toLocaleString("th-TH")} ครั้ง · {st.users} คน · {st.stores} ร้าน</p>
                  {st.byRole.length > 0 && <p className="mt-0.5 truncate">{st.byRole.map((r) => `${r.label} ${r.users}`).join(" · ")}</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
