"use client";
/* ฟอร์มขอลิงก์ชำระเงิน (SE) : ค้น Rudy SO / Project -> เติมข้อมูล -> งวดชำระ -> ส่งให้ Sale Admin */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import {
  MAX_INST, METHOD_LABEL, SALE_TYPE_LABEL, baht, createPaylink, defaultPcts, instAmounts, lookupPaylink, netAmount,
  type LookupOrder, type Method, type SaleType,
} from "@/lib/commission/paylink-store";
import { BoqHeader, btn, card, inputCls, labelCls } from "../boq/boq-shared";

const plusDays = (n: number) => { const d = new Date(Date.now() + n * 86400000 + 7 * 3600000); return d.toISOString().slice(0, 10); };
export function PaylinkFormScreen() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<LookupOrder[] | null>(null);
  const [pick, setPick] = useState<LookupOrder | null>(null);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [f, setF] = useState({ projectNo: "", soNo: "", saleType: "" as SaleType | "", solution: "", custName: "", custPhone: "", custType: "person" as "person" | "company", taxId: "", dueDate: plusDays(7), method: "qr" as Method, wht: false, total: "", pcts: [100] as number[] });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const search = async () => {
    const k = q.trim().toUpperCase().replace(/\s+/g, "");
    setNote(""); setPick(null);
    if (!/^RD\d{6,}$/.test(k)) { setHits([]); setNote("พิมพ์เลข Rudy SO หรือ Project ให้ครบ (ขึ้นต้น RD)"); return; }
    setSearching(true);
    try { setHits((await lookupPaylink(k)).orders); } catch (e) { setHits([]); setNote(e instanceof Error ? e.message : "ค้นไม่สำเร็จ"); }
    setSearching(false);
  };
  const choose = (o: LookupOrder) => {
    if (o.saleType === "survey") { setNote("SO นี้เป็นงานสำรวจ — ฟอร์มนี้ใช้กับค่าเตรียมการ / ค่าบริการติดตั้งเท่านั้น"); return; }
    setNote(""); setPick(o);
    const n = Math.max(1, Math.min(MAX_INST, o.planInstallment || 1));
    set({
      projectNo: o.project, soNo: o.so, saleType: o.saleType ?? "", solution: o.solution ?? "", custName: o.custName ?? "", custPhone: o.phone ?? "",
      custType: o.custType, taxId: o.taxId ?? "", wht: false, total: o.amount != null ? String(o.amount) : "", pcts: defaultPcts(n),
    });
  };
  const total = Number(f.total) || 0;
  const sum = f.pcts.reduce((a, b) => a + b, 0);
  const amts = instAmounts(total, f.wht, f.pcts);
  const na = netAmount(total, f.wht);
  const phone = f.custPhone.replace(/\D/g, "");
  const problems = [
    !/^RD\d{6,}$/.test(f.projectNo.trim()) && "เลข Project", !/^RD\d{6,}$/.test(f.soNo.trim()) && "เลข SO", !f.saleType && "ประเภทงาน", !f.solution.trim() && "โซลูชั่น",
    !f.custName.trim() && "ชื่อลูกค้า", !(phone.length >= 9 && phone.length <= 10 && phone[0] === "0") && "เบอร์ลูกค้า", !(total > 0) && "ยอดรวม VAT",
    sum !== 100 && "สัดส่วนงวดต้องรวม 100%", f.wht && f.taxId.replace(/\D/g, "").length !== 13 && "เลขผู้เสียภาษี 13 หลัก",
  ].filter(Boolean) as string[];
  const submit = async () => {
    setSaving(true); setErr("");
    try {
      const r = await createPaylink({ ...f, projectNo: f.projectNo.trim(), soNo: f.soNo.trim(), total, custPhone: phone, taxId: f.taxId.replace(/\D/g, "") });
      router.replace(`/app/paylink/${r.id}`);
    } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); setSaving(false); }
  };

  return (
    <>
      <BoqHeader eyebrow="ลิงก์ชำระเงิน · Sfinpay" title="ขอลิงก์ชำระเงิน Sfinpay" sub="ส่งให้ Sale Admin ออกลิงก์ · ค่าเตรียมการ / ค่าบริการติดตั้ง SCG LHS" back="/app/paylink" />
      <div className="space-y-3 pb-24">
        <div className={cn(card, "p-4")}>
          <p className="text-[13px] font-bold">1. ค้นจาก Rudy</p>
          <div className="mt-2 flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="เลข Rudy SO (RD…001) หรือ Project (RD…)" className={cn(inputCls, "font-mono")} />
            <button onClick={search} disabled={searching} className={cn(btn, "shrink-0 bg-indigo-600 text-white")}>{searching ? "กำลังค้น…" : "ค้นหา"}</button>
          </div>
          {note && <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-[12px] text-amber-800">{note}</p>}
          {hits && hits.length === 0 && !note && <p className="mt-2 rounded-xl bg-slate-50 p-2.5 text-[12px] text-slate-600">ไม่พบในข้อมูล Rudy ของร้าน (SO อาจเพิ่งออก ยังไม่ sync) · กรอกเองด้านล่างได้</p>}
          {hits && hits.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {hits.length > 1 && <p className="text-[11.5px] text-slate-500">พบ {hits.length} SO · เลือก SO ที่จะขอลิงก์</p>}
              {hits.map((o) => (
                <button key={o.so} onClick={() => choose(o)} className={cn("flex w-full items-center gap-3 rounded-xl border p-2.5 text-left", pick?.so === o.so ? "border-rose-300 bg-rose-50" : "border-slate-200 bg-white")}>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[12.5px] font-bold">{o.so}</p>
                    <p className="truncate text-[11.5px] text-slate-500">{o.rudySaleType ?? "ไม่ระบุประเภทใน Rudy"} · {o.custName ?? "-"} · {o.amount != null ? baht(o.amount) : "ไม่มียอด"}</p>
                  </div>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", o.saleType === "survey" ? "bg-slate-200 text-slate-500" : "bg-emerald-50 text-emerald-700")}>{o.saleType === "survey" ? "ไม่อยู่ในขอบเขต" : "เลือก"}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className={cn(card, "p-4")}>
          <p className="text-[13px] font-bold">2. ข้อมูลสำหรับออกลิงก์ <span className="text-[11px] font-normal text-slate-400">(เติมจาก Rudy · แก้ได้ทุกช่อง)</span></p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label><span className={labelCls}>Rudy Project *</span><input value={f.projectNo} onChange={(e) => set({ projectNo: e.target.value.toUpperCase() })} className={cn(inputCls, "font-mono")} /></label>
            <label><span className={labelCls}>Rudy SO *</span><input value={f.soNo} onChange={(e) => set({ soNo: e.target.value.toUpperCase() })} className={cn(inputCls, "font-mono")} /></label>
            <label><span className={labelCls}>ประเภทงาน * {pick?.rudySaleType && <span className="font-normal text-emerald-600">· จาก Rudy: {pick.rudySaleType}</span>}</span>
              <select value={f.saleType} onChange={(e) => set({ saleType: e.target.value as SaleType })} className={inputCls}><option value="">เลือก</option><option value="deposit">{SALE_TYPE_LABEL.deposit}</option><option value="install">{SALE_TYPE_LABEL.install}</option></select>
            </label>
            <label><span className={labelCls}>ชำระภายในวันที่ *</span><input type="date" min={plusDays(0)} value={f.dueDate} onChange={(e) => set({ dueDate: e.target.value })} className={inputCls} /></label>
            <label className="sm:col-span-2"><span className={labelCls}>โซลูชั่น *</span><input value={f.solution} onChange={(e) => set({ solution: e.target.value })} className={inputCls} /></label>
            <label><span className={labelCls}>ชื่อ-นามสกุลลูกค้า *</span><input value={f.custName} onChange={(e) => set({ custName: e.target.value })} className={inputCls} /></label>
            <label><span className={labelCls}>เบอร์โทรศัพท์ลูกค้า * {pick && (pick.phone ? <span className="font-normal text-emerald-600">· จากคำขอเดิม</span> : <span className="font-normal text-amber-600">· Rudy ไม่มีเบอร์ กรอกเอง</span>)}</span><input inputMode="tel" value={f.custPhone} onChange={(e) => set({ custPhone: e.target.value.replace(/[^\d-]/g, "") })} placeholder="08xxxxxxxx" className={inputCls} /></label>
            <div><span className={labelCls}>ประเภทลูกค้า</span>
              <div className="flex gap-2">{(["person", "company"] as const).map((t) => <button key={t} type="button" onClick={() => set({ custType: t, wht: t === "company" ? f.wht : false })} className={cn("flex-1 rounded-xl border px-3 py-2 text-[12.5px] font-bold", f.custType === t ? "border-rose-300 bg-rose-50 text-[#d32029]" : "border-slate-200 text-slate-600")}>{t === "person" ? "บุคคลธรรมดา" : "นิติบุคคล"}</button>)}</div>
            </div>
            <div><span className={labelCls}>รูปแบบการชำระเงิน *</span>
              <div className="flex gap-2">{(["qr", "card"] as Method[]).map((m) => <button key={m} type="button" onClick={() => set({ method: m })} className={cn("flex-1 rounded-xl border px-3 py-2 text-[12.5px] font-bold", f.method === m ? "border-rose-300 bg-rose-50 text-[#d32029]" : "border-slate-200 text-slate-600")}>{METHOD_LABEL[m]}</button>)}</div>
            </div>
            <label><span className={labelCls}>ใบเสนอราคา (บาทรวม VAT) * {pick?.amount != null && <span className="font-normal text-emerald-600">· จาก Rudy</span>}</span><input inputMode="decimal" value={f.total} onChange={(e) => set({ total: e.target.value.replace(/[^\d.]/g, "") })} className={cn(inputCls, "text-right tabular-nums")} /></label>
            <div><span className={labelCls}>หัก ณ ที่จ่าย *</span>
              <div className="flex gap-2">{[false, true].map((w) => <button key={String(w)} type="button" disabled={w && f.custType !== "company"} onClick={() => set({ wht: w })} className={cn("flex-1 rounded-xl border px-3 py-2 text-[12.5px] font-bold disabled:opacity-40", f.wht === w ? (w ? "border-rose-300 bg-rose-50 text-[#d32029]" : "border-emerald-300 bg-emerald-50 text-emerald-700") : "border-slate-200 text-slate-600")}>{w ? "หัก 3%" : "ไม่หัก"}</button>)}</div>
              {f.custType !== "company" && <p className="mt-1 text-[10.5px] text-slate-400">หัก ณ ที่จ่ายได้เฉพาะลูกค้านิติบุคคล</p>}
            </div>
            {f.wht && <label><span className={labelCls}>เลขประจำตัวผู้เสียภาษี *</span><input inputMode="numeric" value={f.taxId} onChange={(e) => set({ taxId: e.target.value.replace(/[^\d-]/g, "") })} placeholder="13 หลัก" className={cn(inputCls, "font-mono")} /></label>}
          </div>
        </div>

        <div className={cn(card, "p-4")}>
          <p className="text-[13px] font-bold">3. งวดชำระ {pick && <span className="text-[11px] font-normal text-emerald-600">· Rudy วางแผนไว้ {pick.planInstallment} งวด</span>}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Array.from({ length: MAX_INST }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => set({ pcts: defaultPcts(n) })} className={cn("rounded-full px-3 py-1 text-[12px] font-bold", f.pcts.length === n ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{n} งวด</button>)}
          </div>
          <div className="mt-2 overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-[12.5px]">
              <thead className="bg-slate-50 text-[11px] text-slate-500"><tr><th className="px-3 py-1.5 text-left">งวด</th><th className="px-3 py-1.5 text-right">%</th><th className="px-3 py-1.5 text-right">ยอดในลิงก์</th></tr></thead>
              <tbody>
                {f.pcts.map((p, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-3 py-1.5">งวดที่ {i + 1}</td>
                    <td className="px-3 py-1.5 text-right"><input inputMode="numeric" value={p} onChange={(e) => { const v = Math.max(0, Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0)); set({ pcts: f.pcts.map((x, j) => (j === i ? v : x)) }); }} className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-right tabular-nums" /></td>
                    <td className="px-3 py-1.5 text-right font-bold tabular-nums">{baht(amts[i] ?? 0)}</td>
                  </tr>
                ))}
                <tr className={cn("border-t border-slate-200 text-[11.5px]", sum === 100 ? "text-slate-500" : "bg-rose-50 text-rose-700")}><td className="px-3 py-1.5">รวม</td><td className="px-3 py-1.5 text-right font-bold">{sum}%</td><td className="px-3 py-1.5 text-right font-bold">{baht(na.net)}</td></tr>
              </tbody>
            </table>
          </div>
          {total > 0 && <p className="mt-1.5 text-[11px] text-slate-500">ยอดรวม VAT {baht(total)} = ก่อน VAT {baht(na.base)} + VAT {baht(na.vat)}{f.wht && <> · หัก ณ ที่จ่าย 3% ของยอดก่อน VAT <b className="text-[#d32029]">−{baht(na.whtAmt)}</b></>} · <b>ยอดชำระทั้งหมด {baht(na.net)}</b></p>}
        </div>

        {problems.length > 0 && <p className="text-[11.5px] text-amber-700">ยังขาด: {problems.join(" · ")}</p>}
        {err && <p className="rounded-xl bg-rose-50 p-3 text-[12px] text-rose-700">{err}</p>}
        <button disabled={problems.length > 0 || saving} onClick={submit} className={cn(btn, "flex w-full items-center justify-center gap-1.5 bg-[#d32029] text-white")}><Icon name="send" style={{ fontSize: 17 }} />{saving ? "กำลังส่ง…" : "ส่งให้ Sale Admin ออกลิงก์"}</button>
      </div>
    </>
  );
}
