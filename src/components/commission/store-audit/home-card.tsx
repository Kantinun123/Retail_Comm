"use client";
/* การ์ดบนหน้าหลัก: ตรวจมาตรฐานร้านประจำเดือน (ร้าน / Area-Coach / Admin / พนักงานขาย) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { useSession } from "@/lib/commission/session";
import { fetchAuditList, type AuditList } from "@/lib/commission/store-audit-client";
import { cn } from "@/lib/utils";

const dmy = (d: string) => d.split("-").reverse().join("/");

export function StoreAuditHomeCard({ dealer }: { dealer?: string | null }) {
  const { session } = useSession();
  const [d, setD] = useState<AuditList | null>(null);
  useEffect(() => {
    let stop = false;
    fetchAuditList().then((x) => { if (!stop && x.ok) setD(x); }).catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!d || !session) return null;
  const staffLike = !session.isAdmin && !session.isArea;
  const mine = dealer ? d.stores.find((s) => s.code === dealer) : d.stores[0];
  const n = d.stores.length;
  const areaDone = d.stores.filter((s) => s.areaStatus === "submitted").length;
  const dealerDone = d.stores.filter((s) => s.dealerStatus === "submitted").length;
  let title = "ตรวจมาตรฐานร้านประจำเดือน", line = "", href = "/app/store-audit", tone = "border-slate-200", urgent = false;
  if (session.isSales) {
    title = "ผลทักษะของฉัน (ตรวจมาตรฐานร้าน)"; line = "ดูผ่าน/ไม่ผ่านรายข้อ หลังปิดรอบ"; href = mine ? `/app/store-audit/${mine.code}` : href;
  } else if (staffLike) {
    href = mine ? `/app/store-audit/${mine.code}` : href;
    const st = mine?.dealerStatus;
    urgent = st !== "submitted" || (mine?.openFindings ?? 0) > 0;
    line = st === "submitted" ? `ส่งผลตรวจแล้ว ✓${mine?.total != null ? ` · คะแนน ${Math.round(mine.total * 10) / 10}/100` : ""}${(mine?.openFindings ?? 0) > 0 ? ` · รอแก้ไข ${mine?.openFindings} ข้อ` : ""}` : `${st === "draft" ? "กำลังกรอก" : "ยังไม่ได้ตรวจเดือนนี้"} · ปิดรับ ${dmy(d.closesOn)}`;
  } else if (session.isAdmin) {
    line = `ร้านตรวจเองแล้ว ${dealerDone}/${n} · Area/Coach ตรวจแล้ว ${areaDone}/${n} · ปิดรับ ${dmy(d.closesOn)}`;
  } else {
    urgent = areaDone < n;
    line = `ตรวจแล้ว ${areaDone}/${n} ร้าน · ยังไม่ตรวจ ${d.stores.filter((s) => !s.areaStatus).length} · ปิดรับ ${dmy(d.closesOn)}`;
  }
  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-white shadow-sm", urgent ? "border-rose-200" : tone)}>
      <Link href={href} className="flex items-center gap-3 p-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name="fact_check" style={{ fontSize: 21 }} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold leading-snug text-slate-900">{title}{d.trial && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800">ทดลอง</span>}</p>
          <p className={cn("text-[11px]", urgent ? "font-semibold text-rose-600" : "text-slate-500")}>{line}</p>
        </div>
        <Icon name="chevron_right" className="text-slate-300" />
      </Link>
      {(session.isAdmin || session.areaKind === "area_head") && <Link href="/app/store-audit/overview" className="flex items-center gap-1 border-t border-slate-100 px-3.5 py-2 text-[11.5px] font-semibold text-slate-500"><Icon name="insights" style={{ fontSize: 15 }} />ภาพรวมเครือข่าย (คะแนนร้าน × หมวด · เทียบ Area กับคนนอก)</Link>}
      {session.isAdmin && <Link href="/app/store-audit/admin" className="flex items-center gap-1 border-t border-slate-100 px-3.5 py-2 text-[11.5px] font-semibold text-slate-500"><Icon name="settings" style={{ fontSize: 15 }} />ตั้งค่า (โหมดทดลอง / ล้างข้อมูลทดลอง)</Link>}
    </div>
  );
}