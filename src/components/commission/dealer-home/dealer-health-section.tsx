"use client";
/* ส่วนที่ 6 ของ "ผลงานของฉัน" (หน้าใหม่ร้านค้า): สุขภาพร้าน — ยังไม่มีคะแนนรวม (เกณฑ์ยังไม่ยืนยัน)
   แสดงเฉพาะที่มีข้อมูลจริง: ผลตรวจมาตรฐานร้าน (ระบบใหม่) · ความพึงพอใจลูกค้า · ทีมขาย (จำนวน SE ; Level ซ่อนไว้ก่อน) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { fetchAuditList, monthTH, type AuditList } from "@/lib/commission/store-audit-client";
import { useTeamData } from "@/lib/commission/team-data";
import type { CsSummary } from "@/lib/commission/cust-sat-store";

function Tile({ href, icon, tone, title, value, sub }: { href: string; icon: string; tone: string; title: string; value: string; sub: string }) {
  return (
    <Link href={href} className="block rounded-2xl border border-slate-100 bg-white p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-red-200">
      <div className="flex items-center gap-2">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-xl", tone)}><Icon name={icon} style={{ fontSize: 18 }} /></span>
        <p className="text-[12px] font-bold text-slate-700">{title}</p>
      </div>
      <p className="mt-2 text-[22px] font-bold leading-none text-slate-900">{value}</p>
      <p className="mt-1 text-[10.5px] text-slate-500">{sub}</p>
    </Link>
  );
}

export function DealerHealthSection({ dealer, csSum }: { dealer: string; csSum: CsSummary | null }) {
  const [audit, setAudit] = useState<AuditList | null>(null);
  const team = useTeamData(dealer);
  useEffect(() => {
    let stop = false;
    fetchAuditList().then((d) => { if (!stop && d.ok) setAudit(d); }).catch(() => {});
    return () => { stop = true; };
  }, []);
  const mine = audit?.stores.find((s) => s.code === dealer);
  const ses = (team?.roster ?? []).filter((e) => e.isActive && !e.isSupervisor && e.position === "se").length;
  const auditValue = mine?.total != null ? `${Math.round(mine.total * 10) / 10}/100` : mine?.dealerStatus === "submitted" ? "ส่งแล้ว" : "ยังไม่ตรวจ";
  const auditSub = audit ? `${monthTH(audit.period)}${mine?.total == null ? " · คะแนนออกเมื่อปิดรอบ" : ""}${(mine?.openFindings ?? 0) > 0 ? ` · รอแก้ไข ${mine?.openFindings} ข้อ` : ""}` : "กำลังโหลด…";
  return (
    <section id="health" className="scroll-mt-28">
      <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-bold text-[#8f1114]"><Icon name="health_and_safety" style={{ fontSize: 16 }} />สุขภาพร้าน</h3>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Tile href={`/app/store-audit/${dealer}`} icon="fact_check" tone="bg-rose-50 text-[#d32029]" title="ตรวจมาตรฐานร้าน" value={auditValue} sub={auditSub} />
        <Tile href="/app/cust-sat" icon="sentiment_satisfied" tone="bg-emerald-50 text-emerald-700" title="ความพึงพอใจลูกค้า" value={csSum && csSum.count ? `${Math.round(csSum.avgPct * 100)}%` : "–"} sub={csSum ? `${csSum.count.toLocaleString("th-TH")} รีวิว · คะแนนเฉลี่ยทุกด้าน` : "กำลังโหลด…"} />
        <Tile href="/app/member" icon="groups" tone="bg-violet-50 text-violet-700" title="ทีมขาย" value={team ? `SE ${ses} คน` : "–"} sub={ses === 0 && team ? "ยังไม่มีพนักงานตำแหน่ง SE ในระบบ" : "รายชื่ออยู่ที่หน้า ฉัน"} />
      </div>
      <p className="mt-1.5 text-[10.5px] text-slate-400">คะแนนสุขภาพร้านรวมทุกมิติ จะเพิ่มเมื่อเกณฑ์ได้ข้อสรุป</p>
    </section>
  );
}