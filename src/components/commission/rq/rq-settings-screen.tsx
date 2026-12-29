"use client";
/* ตั้งค่าซื้อเสื้อ (Admin) : ราคา/ตัว รวม VAT + บัญชีรับเงิน + ประวัติการแก้ไข */
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { dtTh, fetchRqSettings, saveRqSettings, type RqBank, type RqSettingsLog } from "@/lib/commission/rq-store";
import { Icon, btn, card, inp } from "./rq-ui";

export function RqSettingsScreen() {
  const [price, setPrice] = useState("");
  const [bank, setBank] = useState<RqBank>({ bank: "", branch: "", accNo: "", accName: "" });
  const [log, setLog] = useState<RqSettingsLog[]>([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    fetchRqSettings().then((s) => {
      if (!live) return;
      setPrice(String(s.price)); if (s.bank) setBank(s.bank); setLog(s.log ?? []); setReady(true);
    }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, [reload]);
  const save = async (body: Parameters<typeof saveRqSettings>[0]) => {
    setBusy(true); setMsg(""); setErr("");
    try { await saveRqSettings(body); setMsg("บันทึกแล้ว · ใบเสนอราคาที่ส่งไปแล้วยังใช้ค่าเดิม"); setReload((n) => n + 1); } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    setBusy(false);
  };
  const f = (k: keyof RqBank, label: string, ph?: string) => <label className="text-[11.5px] font-bold text-slate-500">{label}<input value={bank[k]} placeholder={ph} onChange={(e) => setBank({ ...bank, [k]: e.target.value })} className={cn(inp, "mt-1")} /></label>;
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href="/app/rq" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <h1 className="text-[20px] font-bold">ตั้งค่าซื้อเสื้อ</h1>
      {err && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{err}</p>}
      {msg && <p className="rounded-xl bg-emerald-50 p-3 text-[12.5px] text-emerald-700">{msg}</p>}
      {ready && (
        <>
          <div className={cn(card, "space-y-2 p-4")}>
            <p className="text-[13px] font-bold">ราคาเสื้อ (บาท/ตัว รวม VAT)</p>
            <div className="flex gap-2"><input value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} className={cn(inp, "!w-40")} /><button disabled={busy} onClick={() => void save({ price: Number(price) })} className={cn(btn, "bg-slate-800 text-white")}>บันทึกราคา</button></div>
          </div>
          <div className={cn(card, "space-y-2 p-4")}>
            <p className="text-[13px] font-bold">บัญชีรับเงิน (แสดงในใบเสนอราคาที่ส่งให้ร้าน)</p>
            <div className="grid gap-2 sm:grid-cols-2">{f("bank", "ธนาคาร *", "เช่น ธนาคารไทยพาณิชย์")}{f("branch", "สาขา")}{f("accNo", "เลขที่บัญชี *", "xxx-x-xxxxx-x")}{f("accName", "ชื่อบัญชี *")}</div>
            <button disabled={busy} onClick={() => void save({ bank })} className={cn(btn, "bg-slate-800 text-white")}>บันทึกบัญชี</button>
          </div>
          <div className={cn(card, "p-4")}>
            <p className="text-[13px] font-bold">ประวัติการแก้ไข</p>
            {log.length === 0 && <p className="mt-1 text-[12px] text-slate-400">ยังไม่มีการแก้ไข</p>}
            <ul className="mt-1 space-y-1 text-[12px]">{log.map((l) => <li key={l.id}><span className="text-slate-400">{dtTh(l.at)}</span> · <b>{l.by_name}</b> · {l.key === "bank" ? `บัญชี ${String(l.value.bank ?? "")} ${String(l.value.accNo ?? "")} ${String(l.value.accName ?? "")}` : `ราคา ${String(l.value.price ?? "")} บาท`}</li>)}</ul>
          </div>
        </>
      )}
    </div>
  );
}
