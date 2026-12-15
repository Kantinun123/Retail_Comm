"use client";
/* หน้าประเมินร้าน 1 ร้าน: ตรวจ (ร้าน / Area-Coach) + ผลคะแนน */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { fetchAudit, monthTH, saveAudit, type AuditData } from "@/lib/commission/store-audit-client";
import { Banner } from "./ui";
import { AuditForm } from "./audit-form";
import { AuditResult } from "./audit-result";
import { FindingsPanel } from "./findings-panel";


export function StoreAuditScreen({ code }: { code: string }) {
  const router = useRouter();
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<AuditData | null>(null);
  const [tab, setTab] = useState<"form" | "result" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    fetchAudit(code, period).then((d) => { if (!stop) setData(d); });
    return () => { stop = true; };
  }, [code, period, tick]);

  if (!data) return <div className="py-16 text-center"><Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" /></div>;
  if (!data.ok) return <div className="space-y-3 py-6"><Banner tone="rose">{data.error === "forbidden" ? "ไม่มีสิทธิ์ดูร้านนี้" : data.error ?? "โหลดไม่สำเร็จ"}</Banner><Link href="/app/store-audit" className="text-[13px] font-semibold text-[#d32029]">กลับ</Link></div>;

  const side = data.side;
  const canKey = (side === "dealer" || side === "area" || side === "admin") && !data.closed;
  const source: "dealer" | "area" = side === "dealer" ? "dealer" : "area";
  const mySub = source === "dealer" ? data.dealerSub : data.areaSub;
  const locked = source === "area" && !!data.areaSub && !data.areaSub.mine && side !== "admin";
  const submitted = mySub?.status === "submitted";
  const view = tab ?? (canKey && !submitted && !locked ? "form" : "result");

  async function reopen() {
    setBusy(true);
    await saveAudit({ dealer: code, period: data!.period, source, action: "reopen" });
    setBusy(false); setTab("form"); setTick((n) => n + 1);
  }
  const periods = [data.canPrev ? data.prevPeriod : null, new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7)].filter(Boolean) as string[];

  return (
    <div className="space-y-3 pb-8">
      <header className="flex items-center gap-2 py-2">
        <button type="button" onClick={() => router.back()} aria-label="ย้อนกลับ" className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:scale-95"><Icon name="arrow_back" className="text-xl" /></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-bold leading-tight text-[#231313]">ตรวจมาตรฐานร้าน</h1>
          <p className="truncate text-[12px] text-slate-500">{data.dealer.name} · {data.dealer.model ?? ""} {data.dealer.region ? `· ${data.dealer.region}` : ""}</p>
        </div>
      </header>

      {data.trial && <Banner tone="amber"><b>โหมดทดลอง</b> · ข้อมูลที่คีย์ตอนนี้จะถูกลบก่อนเริ่มใช้จริง 1 ม.ค. 2570 และไม่นำไปคิดคะแนนจริง</Banner>}

      <div className="flex flex-wrap items-center gap-2">
        {periods.map((p) => <button key={p} type="button" onClick={() => { setPeriod(p); setTab(null); }} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1", data.period === p ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-200")}>{monthTH(p)}</button>)}
        <span className="ml-auto text-[11.5px] text-slate-500">ปิดรับ {data.closesOn.split("-").reverse().join("/")}{data.closed ? " (ปิดแล้ว)" : ""}</span>
      </div>

      {side !== "se" && <FindingsPanel data={data} onChanged={() => setTick((n) => n + 1)} />}

      {side !== "se" && (
        <div className="flex gap-1.5">
          {([["form", "ตรวจ"], ["result", "ผลคะแนน"]] as const).filter(([k]) => k === "result" || canKey).map(([k, t]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={cn("flex-1 rounded-xl py-2 text-[13px] font-bold ring-1", view === k ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{t}</button>
          ))}
        </div>
      )}

      {view === "form" && canKey ? (
        locked ? (
          <Banner tone="sky"><b>{data.areaSub?.by}</b> เริ่มตรวจร้านนี้แล้ว (ใครคนใดคนหนึ่งตรวจก็พอ) · คุณไม่ต้องตรวจซ้ำ</Banner>
        ) : submitted ? (
          <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
            <Icon name="check_circle" className="text-5xl text-emerald-500" />
            <p className="mt-2 text-[15px] font-bold">ส่งผลตรวจแล้ว</p>
            <p className="mt-1 text-[12px] text-slate-500">แก้ไขได้ถึงวันที่ {data.closesOn.split("-").reverse().join("/")} · {source === "dealer" ? "ผลจะรวมกับผล Area/Coach เมื่อปิดรอบ" : "ผลของร้านเปิดให้ดูแล้วในแท็บผลคะแนน"}</p>
            <div className="mt-3 flex justify-center gap-2">
              <button type="button" disabled={busy} onClick={reopen} className="rounded-xl bg-slate-100 px-4 py-2 text-[12.5px] font-semibold">แก้ไขคำตอบ</button>
              <button type="button" onClick={() => setTab("result")} className="rounded-xl bg-[#d32029] px-4 py-2 text-[12.5px] font-bold text-white">ดูผลคะแนน</button>
            </div>
          </div>
        ) : (
          <AuditForm key={`${data.dealer.code}-${data.period}-${source}`} data={data} source={source} onDone={() => { setTab("result"); setTick((n) => n + 1); }} />
        )
      ) : (
        <AuditResult data={data} />
      )}
    </div>
  );
}