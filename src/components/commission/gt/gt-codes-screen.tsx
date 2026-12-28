"use client";
/* โค้ดส่วนลดค่าทำแบบ GT
   - ร้าน: โค้ดของร้านตัวเอง + คัดลอก · SE ณุ: ขอโค้ดให้ร้าน / ส่งโค้ดซ้ำ / ยกเลิกคำขอ
   - Area (ผู้อนุมัติ) / Admin: อนุมัติ (ปรับจำนวนครั้งได้) / ไม่อนุมัติ (ต้องมีเหตุผล) · Admin ออกโค้ดให้ร้านเองและยกเลิกโค้ดได้ */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { dTh, fetchGtCodes, gtCodeAction, type GtCode, type GtRole } from "@/lib/commission/gt-store";
import { Stepper, btn, card, inp, lbl } from "./gt-ui";

const DAYS = [14, 30, 60, 90];
const STATUS: Record<GtCode["status"], { t: string; c: string }> = {
  pending: { t: "รออนุมัติ", c: "bg-amber-50 text-amber-700" },
  active: { t: "ใช้งานได้", c: "bg-emerald-50 text-emerald-700" },
  rejected: { t: "ไม่อนุมัติ", c: "bg-rose-50 text-rose-700" },
  cancelled: { t: "ยกเลิก", c: "bg-slate-100 text-slate-500" },
};

function CodeRow({ c, role, canApprove, busy, run }: { c: GtCode; role: GtRole; canApprove: boolean; busy: boolean; run: (action: string, body: Record<string, unknown>, ok: string) => void }) {
  const [uses, setUses] = useState(c.uses);
  const [rej, setRej] = useState("");
  const [showRej, setShowRej] = useState(false);
  const [copied, setCopied] = useState(false);
  const left = c.uses - c.used;
  const copy = () => { if (c.code) void navigator.clipboard?.writeText(c.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };
  return (
    <div className={cn(card, "p-3.5")}>
      <div className="flex flex-wrap items-center gap-1.5">
        {c.code ? <span className="font-mono text-[14px] font-bold tracking-wide text-indigo-700">{c.code}</span> : <span className="text-[12px] font-bold text-slate-400">ยังไม่มีโค้ด</span>}
        <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", STATUS[c.status].c)}>{STATUS[c.status].t}</span>
        {c.system && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">โค้ดตั้งต้น</span>}
        {c.isTest && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ทดสอบ</span>}
      </div>
      {role !== "shop" && <p className="mt-1 text-[12.5px] font-bold">{c.dealerName}</p>}
      <p className="text-[12px] text-slate-600">{c.org} · {c.reason}</p>
      <p className="mt-0.5 text-[11.5px] text-slate-500">
        {c.status === "active" ? `เหลือ ${left}/${c.uses} ครั้ง · หมดอายุ ${c.expiresAt ? dTh(c.expiresAt) : "-"}` : `ขอ ${c.uses} ครั้ง · ${c.days} วัน`}
        {c.requestedByName ? ` · ขอโดย ${c.requestedByName}` : ""}{c.decidedByName ? ` · ${c.status === "rejected" ? "ไม่อนุมัติโดย" : "อนุมัติโดย"} ${c.decidedByName}` : ""}
      </p>
      {c.status === "rejected" && c.note && <p className="mt-1 rounded-lg bg-rose-50 px-2 py-1 text-[11.5px] text-rose-700">เหตุผล: {c.note}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {c.status === "active" && c.code && <button className={cn(btn, "bg-slate-900 text-white")} onClick={copy}>{copied ? "คัดลอกแล้ว" : "คัดลอกโค้ด"}</button>}
        {c.status === "active" && role === "se" && <button disabled={busy} className={cn(btn, "bg-indigo-50 text-indigo-700")} onClick={() => run("resend", { id: c.id }, "ส่งโค้ดให้ร้านอีกครั้งแล้ว")}>ส่งโค้ดให้ร้านอีกครั้ง</button>}
        {c.status === "pending" && role === "se" && <button disabled={busy} className={cn(btn, "bg-slate-100 text-slate-700")} onClick={() => run("cancel_request", { id: c.id }, "ยกเลิกคำขอแล้ว")}>ยกเลิกคำขอ</button>}
        {c.status === "active" && role === "admin" && <button disabled={busy} className={cn(btn, "bg-rose-50 text-rose-700")} onClick={() => { if (confirm("ยกเลิกโค้ดนี้?")) run("cancel", { id: c.id }, "ยกเลิกโค้ดแล้ว"); }}>ยกเลิกโค้ด</button>}
      </div>
      {c.status === "pending" && canApprove && (
        <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold">จำนวนครั้งที่อนุมัติ</span><Stepper value={uses} onChange={setUses} />
            <button disabled={busy} className={cn(btn, "bg-emerald-600 text-white")} onClick={() => run("approve", { id: c.id, uses }, "อนุมัติและส่งโค้ดให้ร้านแล้ว")}>อนุมัติ</button>
            <button disabled={busy} className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")} onClick={() => setShowRej((v) => !v)}>ไม่อนุมัติ</button>
          </div>
          {showRej && (
            <div className="mt-2">
              <textarea className={inp} rows={2} placeholder="เหตุผลที่ไม่อนุมัติ (บังคับ)" value={rej} onChange={(e) => setRej(e.target.value)} />
              <button disabled={busy || !rej.trim()} className={cn(btn, "mt-1.5 bg-rose-600 text-white")} onClick={() => run("reject", { id: c.id, note: rej.trim() }, "บันทึกไม่อนุมัติแล้ว")}>ยืนยันไม่อนุมัติ</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GtCodesScreen() {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchGtCodes>> | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [shop, setShop] = useState("");
  const [org, setOrg] = useState("");
  const [reason, setReason] = useState("");
  const [uses, setUses] = useState(1);
  const [days, setDays] = useState(30);

  useEffect(() => {
    let live = true;
    fetchGtCodes().then((d) => { if (live) setData(d); }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, [reload]);

  const run = useCallback((action: string, body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(""); setErr("");
    gtCodeAction(action, body)
      .then(() => { setMsg(ok); setReload((n) => n + 1); })
      .catch((e) => setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"))
      .finally(() => setBusy(false));
  }, []);

  if (!data) return <p className="p-6 text-[13px] text-slate-400">{err || "กำลังโหลด…"}</p>;
  const role = data.role;
  const canRequest = role === "se" || role === "admin";
  const pending = data.items.filter((c) => c.status === "pending");
  const rest = data.items.filter((c) => c.status !== "pending");

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <div className="flex items-center gap-2">
        <Link href="/app/gt" className="text-[12.5px] font-bold text-indigo-700">← งานแจ้งทำแบบ</Link>
        <h1 className="text-[16px] font-bold">โค้ดส่วนลดค่าทำแบบ</h1>
      </div>
      {msg && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] font-bold text-emerald-700">{msg}</p>}
      {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12.5px] font-bold text-rose-700">{err}</p>}

      {canRequest && (
        <div className={cn(card, "space-y-2 p-3.5")}>
          <p className="text-[13px] font-bold">{role === "admin" ? "ออกโค้ดให้ร้าน (Admin)" : "ขอโค้ดส่วนลด (ฟรีเต็ม 100%)"}</p>
          <label className={lbl}>ร้าน
            <select className={inp} value={shop} onChange={(e) => setShop(e.target.value)}>
              <option value="">เลือกร้าน GT</option>
              {data.shops.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
            </select>
          </label>
          {role === "se" && (
            <>
              <label className={lbl}>หน่วยงานที่ขอ<input className={inp} value={org} onChange={(e) => setOrg(e.target.value)} /></label>
              <label className={lbl}>เหตุผล<textarea className={inp} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[12px] font-bold text-slate-600">จำนวนครั้ง</span><Stepper value={uses} onChange={setUses} />
            <span className="text-[12px] font-bold text-slate-600">อายุโค้ด</span>
            <select className={cn(inp, "!mt-0 !w-auto")} value={days} onChange={(e) => setDays(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>{d} วัน</option>)}</select>
          </div>
          <button
            disabled={busy || !shop || (role === "se" && (!org.trim() || !reason.trim()))}
            className={cn(btn, "bg-indigo-600 text-white")}
            onClick={() => {
              if (role === "admin") run("issue", { dealerCode: shop, uses, days }, "ออกโค้ดและส่งให้ร้านแล้ว");
              else run("request", { dealerCode: shop, org: org.trim(), reason: reason.trim(), uses, days }, "ส่งคำขอให้ผู้อนุมัติแล้ว");
              setOrg(""); setReason(""); setUses(1);
            }}
          >{role === "admin" ? "ออกโค้ด" : "ส่งคำขอ"}</button>
        </div>
      )}

      {pending.length > 0 && <p className="text-[12.5px] font-bold text-amber-700">รออนุมัติ {pending.length} รายการ</p>}
      {pending.map((c) => <CodeRow key={c.id} c={c} role={role} canApprove={data.canApprove} busy={busy} run={run} />)}
      {rest.map((c) => <CodeRow key={c.id} c={c} role={role} canApprove={data.canApprove} busy={busy} run={run} />)}
      {data.items.length === 0 && <p className="py-8 text-center text-[13px] text-slate-400">ยังไม่มีโค้ด</p>}
    </div>
  );
}
