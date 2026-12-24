"use client";
/* หัวข้อ "โปรโมชั่น" (หน้าเครื่องมือทุกบทบาท + หน้า BOQ ของ Marketing)
   ลิงก์เปิดผ่าน /api/promo/go เพื่อนับการกด ; Admin / Marketing เห็นสถิติ 30 วัน (ไม่นับบัญชีทดสอบ / โหมดดูในฐานะ)
   รายการที่ส่งต่อได้ (share) มีปุ่ม คัดลอกลิงก์ / ส่ง LINE ให้ลูกค้า — คัดลอกลิงก์ตรงของเว็บ (ลูกค้าเปิดได้โดยไม่ต้อง login) */
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { SectionTitle, glass } from "@/components/commission/sales-home/shared";

interface Promo { key: string; title: string; subtitle: string; url: string; share?: string }
interface PromoStat { key: string; clicks: number; users: number; stores: number; shares?: number; byRole: { role: string; label: string; users: number }[] }

const logShare = (key: string, a: "copy" | "line") => { fetch(`/api/promo/go?k=${encodeURIComponent(key)}&a=${a}`, { cache: "no-store" }).catch(() => {}); };

export function PromotionsSection({ className }: { className?: string }) {
  const [items, setItems] = useState<Promo[] | null>(null);
  const [stats, setStats] = useState<PromoStat[] | null>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    let stop = false;
    fetch("/api/promotions", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (stop || !j.ok) return; setItems(j.items ?? []); setStats(j.stats ?? null); })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!items?.length) return null;
  const copy = (p: Promo, what: "link" | "msg") => {
    navigator.clipboard?.writeText(what === "link" ? p.url : p.share ?? p.url).then(() => { setCopied(`${p.key}:${what}`); logShare(p.key, "copy"); }).catch(() => {});
  };
  return (
    <div className={className}>
      <SectionTitle icon="sell" title="โปรโมชั่น" note="เปิดแท็บใหม่" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((p) => {
          const st = stats?.find((s) => s.key === p.key);
          const family = p.key === "scgfamily";
          return (
            <div key={p.key} className={cn(glass, "overflow-hidden")}>
              <a href={`/api/promo/go?k=${encodeURIComponent(p.key)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-3 transition hover:-translate-y-0.5">
                <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", family ? "bg-sky-50 text-sky-700" : "bg-rose-50 text-[#d32029]")}><Icon name={family ? "card_membership" : "local_offer"} /></span>
                <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">{p.title}</p><p className="truncate text-[11.5px] text-slate-500">{p.subtitle}</p></div>
                <Icon name="open_in_new" className="text-slate-300" style={{ fontSize: 18 }} />
              </a>
              {p.share && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-3 py-2">
                  <button type="button" onClick={() => copy(p, "link")} className={cn("inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold", copied === `${p.key}:link` ? "bg-emerald-600 text-white" : "bg-slate-900 text-white")}>
                    <Icon name={copied === `${p.key}:link` ? "check" : "content_copy"} style={{ fontSize: 15 }} />{copied === `${p.key}:link` ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
                  </button>
                  <button type="button" onClick={() => copy(p, "msg")} className={cn("inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold ring-1", copied === `${p.key}:msg` ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-slate-700 ring-slate-200")}>
                    <Icon name={copied === `${p.key}:msg` ? "check" : "chat"} style={{ fontSize: 15 }} />{copied === `${p.key}:msg` ? "คัดลอกแล้ว" : "คัดลอกข้อความ"}
                  </button>
                  <a href={`https://line.me/R/share?text=${encodeURIComponent(p.share)}`} target="_blank" rel="noopener noreferrer" onClick={() => logShare(p.key, "line")} className="inline-flex items-center gap-1 rounded-lg bg-[#06c755] px-2.5 py-1.5 text-[11.5px] font-bold text-white">ส่ง LINE</a>
                </div>
              )}
              {st && (
                <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
                  <p><b className="text-slate-700">30 วัน:</b> กด {st.clicks.toLocaleString("th-TH")} ครั้ง · {st.users} คน · {st.stores} ร้าน{p.share ? ` · ส่งให้ลูกค้า ${(st.shares ?? 0).toLocaleString("th-TH")} ครั้ง` : ""}</p>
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
