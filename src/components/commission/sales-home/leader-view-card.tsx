"use client";
/* ผู้ดูแลร้าน (ผู้บริหาร/ผู้จัดการร้านที่ Admin เปิดสิทธิ์รายคน): ดูข้อมูลร้านในมุมร้านค้า (ระดับ 1) และดูในฐานะพนักงานในร้าน (ระดับ 2)
   อ่านอย่างเดียว · สิทธิ์ตรวจที่เซิร์ฟเวอร์ทุก request · ไม่มีสิทธิ์ = ไม่แสดงการ์ดนี้ */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { fetchLeaderViewAs, startViewAs, type LeaderStaff } from "@/lib/commission/view-as";
import { SectionTitle, glass } from "./shared";

export function LeaderViewCard() {
  const router = useRouter();
  const [info, setInfo] = useState<{ level: 1 | 2; dealerCode: string; staff: LeaderStaff[] } | null>(null);
  const [rep, setRep] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetchLeaderViewAs().then((x) => !stop && setInfo(x)).catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!info) return null;
  const go = async (opts: { dealerCode?: string; repCode?: string }) => {
    setBusy(true); setErr(null);
    const r = await startViewAs("", { ...opts, returnTo: "/app/tools" });
    if (r.ok) router.replace(r.href); else { setErr(r.error); setBusy(false); }
  };
  return (
    <>
      <SectionTitle icon="storefront" title="ข้อมูลร้านของฉัน" note="อ่านอย่างเดียว" />
      <section className={cn(glass, "space-y-3 p-3")}>
        <button type="button" disabled={busy} onClick={() => go({ dealerCode: info.dealerCode })} className="flex w-full items-center gap-3 rounded-xl bg-[#d32029] px-3 py-2.5 text-left text-white transition hover:-translate-y-0.5 disabled:opacity-60">
          <Icon name="visibility" />
          <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold">{busy ? "กำลังเปิด…" : "ดูข้อมูลร้านในมุมร้านค้า"}</span><span className="block text-[11.5px] text-white/80">เห็นเหมือนที่ร้านเห็น · ผลประโยชน์ร้าน ยอดขาย เป้า ตรวจประเมิน</span></span>
        </button>
        {info.level === 2 && (
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="mb-1.5 text-[12px] font-bold text-slate-700">ดูในฐานะพนักงานในร้าน</p>
            {info.staff.length === 0 ? (
              <p className="text-[11.5px] text-slate-400">ยังไม่มีพนักงานในร้านที่มีบัญชีใช้งาน</p>
            ) : (
              <div className="flex items-center gap-2">
                <select value={rep} onChange={(e) => setRep(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12.5px]">
                  <option value="">เลือกพนักงาน</option>
                  {info.staff.map((s) => <option key={s.repCode} value={s.repCode}>{s.nickname ? `${s.name} (${s.nickname})` : s.name}</option>)}
                </select>
                <button type="button" disabled={busy || !rep} onClick={() => go({ repCode: rep })} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">ดู</button>
              </div>
            )}
          </div>
        )}
        {err && <p role="alert" className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700">{err}</p>}
      </section>
    </>
  );
}
