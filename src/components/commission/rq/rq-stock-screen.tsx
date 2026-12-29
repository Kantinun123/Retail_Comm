"use client";
/* สต็อกสินค้า (Admin): รับเข้า / ตั้งยอดนับจริง / ขั้นต่ำ + สต็อกการ์ด */
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { dtTh, fetchRqStock, rqStockAction, type RqMove, type RqSku } from "@/lib/commission/rq-store";
import { Icon, Stepper, btn, card, tab } from "./rq-ui";

export function RqStockScreen() {
  const [skus, setSkus] = useState<RqSku[] | null>(null);
  const [moves, setMoves] = useState<RqMove[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"stock" | "ledger">("stock");
  const [v, setV] = useState<Record<string, number>>({});
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    fetchRqStock().then((x) => { if (live) { setSkus(x.skus); setMoves(x.moves); } }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, [reload]);
  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg(""); setError("");
    try { await rqStockAction(body); setMsg(ok); setReload((n) => n + 1); } catch (e) { setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); } finally { setBusy(false); }
  };
  if (error && !skus) return <div className="mx-auto max-w-4xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!skus) return <div className="mx-auto max-w-4xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  const nameOf = new Map(skus.map((s) => [s.id, s.name]));
  const low = skus.filter((s) => s.available <= s.minStock).length;
  return (
    <div className="mx-auto max-w-4xl space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/app/rq" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
        <h1 className="text-[18px] font-bold">สต็อกสินค้า</h1>
        {low > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11.5px] font-bold text-amber-800">ต่ำกว่าขั้นต่ำ {low} รายการ</span>}
        <div className="ml-auto flex gap-1.5"><button onClick={() => setView("stock")} className={tab(view === "stock")}>สต็อก</button><button onClick={() => setView("ledger")} className={tab(view === "ledger")}>สต็อกการ์ด</button></div>
      </div>
      {msg && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] font-bold text-emerald-700">{msg}</p>}
      {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12.5px] font-bold text-rose-700">{error}</p>}
      {view === "stock" ? (
        <div className={cn(card, "overflow-x-auto")}>
          <table className="w-full text-[12.5px]">
            <thead><tr className="bg-slate-50 text-left text-[11.5px] text-slate-500"><th className="px-3 py-2">สินค้า</th><th className="px-3 py-2 text-right">คงเหลือ</th><th className="px-3 py-2 text-right">กันไว้</th><th className="px-3 py-2 text-right">พร้อมเบิก</th><th className="px-3 py-2 text-right">ขั้นต่ำ</th><th className="px-3 py-2">รับเข้า / นับจริง</th></tr></thead>
            <tbody>
              {skus.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{s.name}{s.available <= 0 ? <span className="ml-2 rounded-full bg-rose-100 px-2 text-[10.5px] font-bold text-rose-700">หมด</span> : s.available <= s.minStock ? <span className="ml-2 rounded-full bg-amber-100 px-2 text-[10.5px] font-bold text-amber-800">ต่ำกว่าขั้นต่ำ</span> : null}</td>
                  <td className="px-3 py-2 text-right font-bold">{s.onHand}</td><td className="px-3 py-2 text-right text-slate-500">{s.reserved}</td>
                  <td className={cn("px-3 py-2 text-right font-bold", s.available <= 0 ? "text-rose-600" : "text-emerald-600")}>{s.available}</td>
                  <td className="px-3 py-2 text-right"><button disabled={busy} title="แก้ขั้นต่ำ" onClick={() => { const n = window.prompt(`จำนวนขั้นต่ำของ ${s.name}`, String(s.minStock)); if (n !== null && n.trim() !== "" && Number.isFinite(Number(n))) void run({ action: "min", sku: s.id, min: Number(n) }, "บันทึกขั้นต่ำแล้ว"); }} className="font-bold text-slate-500 underline decoration-dotted">{s.minStock}</button></td>
                  <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5"><Stepper value={v[s.id] ?? 0} onChange={(n) => setV((x) => ({ ...x, [s.id]: n }))} />
                    <button disabled={busy || !(v[s.id] > 0)} onClick={() => { void run({ action: "in", sku: s.id, qty: v[s.id] }, `รับเข้า ${s.name} +${v[s.id]}`); setV((x) => ({ ...x, [s.id]: 0 })); }} className={cn(btn, "bg-emerald-600 !px-2.5 !py-1.5 text-white")}>รับเข้า</button>
                    <button disabled={busy} onClick={() => { void run({ action: "adjust", sku: s.id, target: v[s.id] ?? 0 }, `ตั้งยอด ${s.name} = ${v[s.id] ?? 0}`); setV((x) => ({ ...x, [s.id]: 0 })); }} className={cn(btn, "bg-white !px-2.5 !py-1.5 text-slate-600 ring-1 ring-slate-200")}>ตั้งยอดนับจริง</button></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={cn(card, "overflow-x-auto")}>
          <table className="w-full text-[12.5px]"><thead><tr className="bg-slate-50 text-left text-[11.5px] text-slate-500"><th className="px-3 py-2">เวลา</th><th className="px-3 py-2">สินค้า</th><th className="px-3 py-2">ประเภท</th><th className="px-3 py-2 text-right">จำนวน</th><th className="px-3 py-2">อ้างอิง</th><th className="px-3 py-2">ผู้ทำ</th></tr></thead>
            <tbody>
              {moves.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">ยังไม่มีความเคลื่อนไหว</td></tr>}
              {moves.map((m) => <tr key={m.id} className="border-t border-slate-100"><td className="px-3 py-2 whitespace-nowrap">{dtTh(m.at)}</td><td className="px-3 py-2">{nameOf.get(m.sku_id) ?? m.sku_id}</td><td className="px-3 py-2">{m.type}{m.is_test && <span className="ml-1 text-[10.5px] text-slate-400">(ทดสอบ)</span>}</td><td className={cn("px-3 py-2 text-right font-bold", m.delta < 0 ? "text-rose-600" : "text-emerald-600")}>{m.delta > 0 ? "+" : ""}{m.delta}</td><td className="px-3 py-2 font-mono">{m.ref ?? "-"}</td><td className="px-3 py-2">{m.by_name}</td></tr>)}
            </tbody></table>
        </div>
      )}
    </div>
  );
}
