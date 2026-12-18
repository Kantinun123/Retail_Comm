"use client";
/* ติดตามงาน (หน้าใหม่ร้านค้า): ตรวจมาตรฐานร้าน -> Lead -> Timeline -> BOQ ของร้าน -> รีวิวเชิงลบ -> ทีมงานใครมีงานค้าง
   การ์ดใช้ตัวเดิมจากหน้าหลัก (ย้ายมาจากท้ายหน้าแรกเดิม) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { useSession } from "@/lib/commission/session";
import { cn } from "@/lib/utils";
import { StoreAuditHomeCard } from "@/components/commission/store-audit/home-card";
import { LeadHomeCard } from "@/components/commission/lead-tracking-screen";
import { TimelineHomeCard } from "@/components/commission/customer-timeline-screen";
import { BoqSummaryCard } from "@/components/commission/boq/boq-summary-card";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { StoreAccessPendingCard } from "@/components/commission/store-access-screen";

interface TeamRow { rep: string; name: string; nickname: string | null; photo: string | null; lead: number; tl: number }
interface Work { ok: boolean; error?: string; team: TeamRow[]; unassigned: { lead: number; tl: number }; csat: { reviews30: number; negative30: number } }

export function useStoreCode() {
  const { session } = useSession();
  if (!session) return null;
  return session.isAdmin ? session.adminViewDealer : session.dealer?.code ?? null;
}

export function DealerWorkScreen() {
  const { session } = useSession();
  const dealer = useStoreCode();
  const [w, setW] = useState<Work | null>(null);
  useEffect(() => {
    if (!dealer) return;
    let stop = false;
    fetch(`/api/dealer-home?dealer=${encodeURIComponent(dealer)}`, { cache: "no-store" }).then((r) => r.json()).then((j: Work) => { if (!stop) setW(j); }).catch(() => {});
    return () => { stop = true; };
  }, [dealer]);
  if (!session || !dealer) return null;
  const busy = (w?.team ?? []).filter((t) => t.lead + t.tl > 0);
  const free = (w?.team ?? []).filter((t) => t.lead + t.tl === 0);
  const un = w?.unassigned ?? { lead: 0, tl: 0 };
  return (
    <>
      <SalesHeader title="ติดตามงาน" />
      {session.isAdmin && <p className="mb-2 rounded-xl bg-violet-50 px-3 py-2 text-[12px] text-violet-800 ring-1 ring-violet-200">กำลังดูมุมมองร้านค้า: <b>{session.dealer.name}</b></p>}

      <StoreAccessPendingCard />
      <SectionTitle icon="bolt" title="งานที่มีกำหนด" />
      <div className="grid gap-2.5 lg:grid-cols-2">
        <StoreAuditHomeCard dealer={dealer} />
        <LeadHomeCard dealer={dealer} />
        {session.role === "dealer" && <TimelineHomeCard />}
        <BoqSummaryCard dealer={dealer} title="BOQ DECAAR ของร้าน" sub="งานที่พนักงานในร้านขอ (ดูอย่างเดียว) · แตะเพื่อดูรายละเอียด" rowsBy="reps" />
      </div>

      <SectionTitle icon="sentiment_dissatisfied" title="เสียงลูกค้า" note="30 วันล่าสุด" />
      <Link href="/app/cust-sat" className={cn(glass, "flex items-center gap-3 p-3.5 transition hover:-translate-y-0.5", (w?.csat.negative30 ?? 0) > 0 && "ring-1 ring-rose-200")}>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", (w?.csat.negative30 ?? 0) > 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600")}><Icon name={(w?.csat.negative30 ?? 0) > 0 ? "sentiment_dissatisfied" : "sentiment_satisfied"} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-slate-900">{!w ? "กำลังโหลด…" : w.csat.negative30 > 0 ? `รีวิวเชิงลบ ${w.csat.negative30} รีวิว` : "ไม่มีรีวิวเชิงลบ"}</p>
          <p className="text-[11px] text-slate-500">{w ? `จากทั้งหมด ${w.csat.reviews30} รีวิว · มีหัวข้อได้ต่ำกว่า 7 = เชิงลบ` : ""}</p>
        </div>
        <Icon name="chevron_right" className="text-slate-300" />
      </Link>

      <SectionTitle icon="groups" title="ทีมงาน · ใครมีงานค้าง" note="Lead ต้องตามด่วน + งาน Timeline ค้างนาน" />
      <section className={cn(glass, "divide-y divide-slate-100")}>
        {!w && <p className="p-4 text-center text-[12px] text-slate-400">กำลังโหลด…</p>}
        {busy.map((t) => (
          <div key={t.rep} className="flex items-center gap-3 px-4 py-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {t.photo ? <img src={t.photo} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-violet-100 text-[13px] font-bold text-violet-700">{(t.nickname ?? t.name).slice(0, 1)}</span>}
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800">{t.nickname ?? t.name} <span className="text-[11px] font-normal text-slate-400">{t.name}</span></span>
            {t.lead > 0 && <Link href="/app/leads" className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">Lead {t.lead}</Link>}
            {t.tl > 0 && <Link href="/app/timeline" className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">Timeline ค้าง {t.tl}</Link>}
          </div>
        ))}
        {w && un.lead + un.tl > 0 && (
          <div className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="help" style={{ fontSize: 18 }} /></span>
            <span className="min-w-0 flex-1 text-[13px] font-semibold text-slate-600">ไม่ทราบผู้รับผิดชอบ <span className="text-[11px] font-normal text-slate-400">ยังไม่ผูกพนักงานในระบบ</span></span>
            {un.lead > 0 && <Link href="/app/leads" className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">Lead {un.lead}</Link>}
            {un.tl > 0 && <Link href="/app/timeline" className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">Timeline ค้าง {un.tl}</Link>}
          </div>
        )}
        {w && free.length > 0 && <p className="px-4 py-2.5 text-[11.5px] text-slate-500">ไม่มีงานค้าง: {free.map((t) => t.nickname ?? t.name.split(/\s+/)[0]).join(" · ")}</p>}
        {w && !w.team.length && un.lead + un.tl === 0 && <p className="p-4 text-center text-[12px] text-slate-400">ยังไม่มีพนักงานในระบบ</p>}
      </section>
      <div className="h-4" />
      <BottomNav active="work" />
    </>
  );
}