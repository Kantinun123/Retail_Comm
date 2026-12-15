"use client";
/* ตั้งค่า (Admin): โหมดทดลอง/ใช้จริง + ล้างข้อมูลทดลอง */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { auditAdminAction, fetchAuditAdmin } from "@/lib/commission/store-audit-client";
import { Banner } from "./ui";

type Info = Awaited<ReturnType<typeof fetchAuditAdmin>>;

export function StoreAuditAdminScreen() {
  const [info, setInfo] = useState<Info | null>(null);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"cleanup" | "go-live" | null>(null);

  useEffect(() => {
    let stop = false;
    fetchAuditAdmin().then((d) => { if (!stop) setInfo(d); });
    return () => { stop = true; };
  }, [tick]);

  async function rotate() {
    setBusy(true); setMsg(null);
    const r = await auditAdminAction("rotate-pass");
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: `สร้างรหัสใหม่แล้ว: ${r.thirdPass}` } : { ok: false, text: r.error ?? "ไม่สำเร็จ" });
    setTick((n) => n + 1);
  }
  async function run(a: "cleanup" | "go-live" | "back-to-trial") {
    setBusy(true); setMsg(null);
    const r = await auditAdminAction(a);
    setBusy(false); setConfirm(null);
    setMsg(r.ok ? { ok: true, text: a === "cleanup" ? `ล้างแล้ว: ฉบับตรวจ ${r.deleted?.submissions ?? 0} · ไฟล์รูป ${r.deleted?.files ?? 0}` : a === "go-live" ? "เปลี่ยนเป็นโหมดใช้จริงแล้ว" : "กลับเป็นโหมดทดลองแล้ว" } : { ok: false, text: r.error ?? "ไม่สำเร็จ" });
    setTick((n) => n + 1);
  }

  if (!info) return <div className="py-16 text-center"><Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" /></div>;
  if (!info.ok) return <Banner tone="rose">{info.error === "forbidden" ? "เฉพาะผู้ดูแลระบบ (ต้องเข้าสู่ระบบด้วยบัญชีจริง)" : info.error ?? "โหลดไม่สำเร็จ"}</Banner>;
  const trial = info.mode === "trial";
  const n = info.trial.submissions;

  return (
    <div className="space-y-3 pb-8">
      <header className="py-2"><h1 className="text-[18px] font-bold text-[#231313]">ตั้งค่า · ตรวจมาตรฐานร้าน</h1><p className="text-[12px] text-slate-500">ประเมินร้านค้า 2027 · ร้าน + Area/Coach + คนนอก</p></header>
      <div className={cn("rounded-2xl p-4 ring-1", trial ? "bg-amber-50 ring-amber-200" : "bg-emerald-50 ring-emerald-200")}>
        <p className="text-[12px] text-slate-600">โหมดปัจจุบัน</p>
        <p className="text-[22px] font-bold">{trial ? "ทดลอง" : "ใช้จริง"}</p>
        <p className="mt-1 text-[12px] text-slate-600">{trial ? `ทุกบทบาทคีย์ทดลองได้ · ข้อมูลไม่นับคะแนนจริง · ลบก่อนเริ่มใช้จริง ${info.liveFrom.split("-").reverse().join("/")}` : "ข้อมูลที่คีย์นับเป็นผลจริง"}</p>
      </div>
      {msg && <Banner tone={msg.ok ? "emerald" : "rose"}>{msg.text}</Banner>}

      <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="text-[14px] font-bold">ทีมส่วนกลาง (ตรวจแบบไม่ระบุตัว · QR กลาง)</h2>
        <p className="text-[12px] text-slate-500">ลิงก์สำหรับทำ QR: <b className="break-all text-slate-700">/audit</b> (เช่น https://retail-comm.vercel.app/audit) · แจกรหัสนี้ให้ทีมเท่านั้น แนะนำเปลี่ยนทุกต้นเดือน เมื่อเปลี่ยนรหัส โทเค็นเดิมใช้ไม่ได้ทันที</p>
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-3"><span className="text-[12px] text-slate-500">รหัสปัจจุบัน</span><b className="text-[18px] tracking-widest">{info.thirdPass || "— ยังไม่ได้สร้าง —"}</b></div>
        <button disabled={busy} onClick={rotate} className="w-full rounded-xl bg-slate-800 py-2.5 text-[13px] font-bold text-white">{info.thirdPass ? "สร้างรหัสใหม่ (เปลี่ยนรหัส)" : "สร้างรหัสผ่านทีมส่วนกลาง"}</button>
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="text-[14px] font-bold">ข้อมูลทดลองที่มีอยู่</h2>
        <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[20px] font-bold">{n}</p><p className="text-slate-500">ฉบับตรวจ</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[20px] font-bold">{info.trial.photos}</p><p className="text-slate-500">รูปหลักฐาน</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[20px] font-bold">{info.trial.findings}</p><p className="text-slate-500">ข้อที่รอแก้ไข</p></div>
        </div>
        {confirm === "cleanup" ? (
          <div className="rounded-xl bg-rose-50 p-3 ring-1 ring-rose-200">
            <p className="text-[12.5px] font-semibold text-rose-900">ลบข้อมูลทดลองทั้งหมด (คำตอบ รูป ผลตรวจ) ย้อนกลับไม่ได้ ยืนยันไหม</p>
            <div className="mt-2 flex gap-2"><button disabled={busy} onClick={() => run("cleanup")} className="rounded-xl bg-rose-600 px-4 py-2 text-[12.5px] font-bold text-white">ยืนยันลบ</button><button onClick={() => setConfirm(null)} className="rounded-xl bg-white px-4 py-2 text-[12.5px] font-semibold ring-1 ring-slate-200">ยกเลิก</button></div>
          </div>
        ) : <button disabled={busy || n === 0} onClick={() => setConfirm("cleanup")} className={cn("w-full rounded-xl py-2.5 text-[13px] font-bold text-white", n > 0 ? "bg-rose-600" : "bg-slate-300")}>ล้างข้อมูลทดลอง</button>}
      </section>

      <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="text-[14px] font-bold">เปิดใช้จริง</h2>
        <p className="text-[12px] text-slate-500">ต้องล้างข้อมูลทดลองให้หมดก่อน จากนั้นข้อมูลที่คีย์จะนับเป็นผลจริง (แนะนำทำวันที่ 31 ธ.ค. 2569 หรือ 1 ม.ค. 2570) บัญชีทดสอบจะยังคีย์เป็นข้อมูลทดลองต่อไปตลอด</p>
        {trial ? (
          confirm === "go-live" ? (
            <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200"><p className="text-[12.5px] font-semibold">ยืนยันเปลี่ยนเป็นโหมดใช้จริง</p><div className="mt-2 flex gap-2"><button disabled={busy} onClick={() => run("go-live")} className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-bold text-white">ยืนยัน</button><button onClick={() => setConfirm(null)} className="rounded-xl bg-white px-4 py-2 text-[12.5px] font-semibold ring-1 ring-slate-200">ยกเลิก</button></div></div>
          ) : <button disabled={busy || n > 0} onClick={() => setConfirm("go-live")} className={cn("w-full rounded-xl py-2.5 text-[13px] font-bold text-white", n === 0 ? "bg-emerald-600" : "bg-slate-300")}>{n === 0 ? "เปลี่ยนเป็นโหมดใช้จริง" : `เปิดใช้จริงไม่ได้ · ยังมีข้อมูลทดลอง ${n} ฉบับ`}</button>
        ) : <button disabled={busy} onClick={() => run("back-to-trial")} className="w-full rounded-xl bg-slate-700 py-2.5 text-[13px] font-bold text-white">กลับเป็นโหมดทดลอง</button>}
      </section>
      <Link href="/app/store-audit" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#d32029]"><Icon name="arrow_back" style={{ fontSize: 16 }} />กลับรายการร้าน</Link>
    </div>
  );
}