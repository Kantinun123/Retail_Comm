"use client";
/* รายการร้านที่ต้องตรวจเดือนนี้ (Area/Coach = ร้านที่ดูแล · Admin/หัวหน้า Area = ทุกร้าน) ; ร้านค้า/พนักงานขายถูกพาไปหน้าร้านตัวเอง */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { useSession } from "@/lib/commission/session";
import { cn } from "@/lib/utils";
import { fetchAuditList, monthTH, type AuditList } from "@/lib/commission/store-audit-client";
import { Banner } from "./ui";

type Filter = "all" | "todo" | "doing" | "done";

export function StoreAuditListScreen() {
  const router = useRouter();
  const { session, ready } = useSession();
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [data, setData] = useState<AuditList | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const staffView = !!session && !session.isAdmin && !session.isArea;
  const own = session?.dealer?.code;

  useEffect(() => { if (ready && staffView && own) router.replace(`/app/store-audit/${own}`); }, [ready, staffView, own, router]);
  useEffect(() => {
    if (!ready || staffView) return;
    let stop = false;
    fetchAuditList(period).then((d) => { if (!stop) setData(d); });
    return () => { stop = true; };
  }, [ready, staffView, period]);

  const rows = useMemo(() => (data?.stores ?? []).filter((s) => {
    const st = s.areaStatus === "submitted" ? "done" : s.areaStatus === "draft" ? "doing" : "todo";
    if (filter !== "all" && st !== filter) return false;
    const t = q.trim().toLowerCase();
    return !t || s.name.toLowerCase().includes(t) || s.code.includes(t);
  }), [data, filter, q]);
  const count = (f: Filter) => (data?.stores ?? []).filter((s) => (f === "all" ? true : f === "done" ? s.areaStatus === "submitted" : f === "doing" ? s.areaStatus === "draft" : !s.areaStatus)).length;

  if (!ready || staffView) return <div className="py-16 text-center"><Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" /></div>;
  if (!data) return <div className="py-16 text-center"><Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" /></div>;
  if (!data.ok) return <Banner tone="rose">{data.error ?? "โหลดไม่สำเร็จ"}</Banner>;

  return (
    <div className="space-y-3 pb-8">
      <header className="flex items-start gap-2 py-2"><div className="flex-1"><h1 className="text-[18px] font-bold text-[#231313]">ตรวจมาตรฐานร้าน</h1><p className="text-[12px] text-slate-500">{monthTH(data.period)} · ปิดรับ {data.closesOn.split("-").reverse().join("/")}</p></div>
        {(session?.isAdmin || session?.areaKind === "area_head") && <Link href="/app/store-audit/overview" className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200"><Icon name="insights" style={{ fontSize: 16 }} />ภาพรวม</Link>}
        {session?.isAdmin && <Link href="/app/store-audit/admin" className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-[12px] font-semibold text-slate-700 ring-1 ring-slate-200"><Icon name="settings" style={{ fontSize: 16 }} />ตั้งค่า</Link>}
      </header>
      {data.trial && <Banner tone="amber"><b>โหมดทดลอง</b> · ข้อมูลที่คีย์ตอนนี้จะถูกลบก่อนเริ่มใช้จริง 1 ม.ค. 2570</Banner>}
      <div className="flex flex-wrap gap-2">
        {[data.prevPeriod, data.period].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).map((p) => <button key={p as string} type="button" onClick={() => setPeriod(p as string)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1", data.period === p ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-200")}>{monthTH(p as string)}</button>)}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {([["all", "ทั้งหมด"], ["todo", "ยังไม่ตรวจ"], ["doing", "กำลังตรวจ"], ["done", "ตรวจแล้ว"]] as const).map(([k, t]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={cn("rounded-2xl p-2.5 text-center ring-1", filter === k ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-700 ring-slate-100")}>
            <p className="text-[20px] font-bold leading-none">{count(k)}</p><p className="mt-1 text-[10.5px]">{t}</p>
          </button>
        ))}
      </div>
      <div className="relative">
        <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อร้าน / รหัสร้าน" className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-[13px] focus:border-[#d32029] focus:outline-none" />
      </div>
      <ul className="space-y-2">
        {rows.map((s) => (
          <li key={s.code}>
            <Link href={`/app/store-audit/${s.code}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100 transition hover:-translate-y-0.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-slate-900">{s.name}</p>
                <p className="text-[11px] text-slate-400">{s.code} · {s.model ?? ""} · {s.region ?? ""}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10.5px] font-semibold">
                  <span className={cn("rounded-full px-2 py-0.5 ring-1", s.dealerStatus === "submitted" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : s.dealerStatus === "draft" ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-slate-50 text-slate-500 ring-slate-200")}>ร้าน: {s.dealerStatus === "submitted" ? "ส่งแล้ว" : s.dealerStatus === "draft" ? "กำลังกรอก" : "ยังไม่ทำ"}</span>
                  <span className={cn("rounded-full px-2 py-0.5 ring-1", s.areaStatus === "submitted" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : s.areaStatus === "draft" ? "bg-sky-50 text-sky-700 ring-sky-200" : "bg-slate-50 text-slate-500 ring-slate-200")}>Area/Coach: {s.areaStatus === "submitted" ? `ตรวจแล้ว (${s.areaBy ?? ""})` : s.areaStatus === "draft" ? `กำลังตรวจโดย ${s.areaBy ?? ""}` : "ยังไม่ตรวจ"}</span>
                  {s.openFindings > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200">รอแก้ไข {s.openFindings}</span>}
                </div>
              </div>
              {s.total !== null && <div className="text-right"><p className="text-[22px] font-bold leading-none">{Math.round(s.total * 10) / 10}</p><p className="text-[10px] text-slate-400">/ 100</p></div>}
              <Icon name="chevron_right" className="text-slate-300" />
            </Link>
          </li>
        ))}
        {rows.length === 0 && <li className="py-8 text-center text-[13px] text-slate-400">ไม่พบร้านที่ตรงกับตัวกรอง</li>}
      </ul>
    </div>
  );
}