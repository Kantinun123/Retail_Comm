"use client";
/* ซื้อเสื้อ : ใบเสนอราคา + แผงงานของ Admin (ยืนยันสต็อก) / โค้ช (ส่งใบ) / ร้าน (โอน+สลิป+ข้อมูลใบกำกับ) / บัญชี (ตรวจสลิป+แนบใบเสร็จ) */
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { bahtText, dtTh, money, rqFileUrl, uploadRqFile, vatSplit, type RqDetail, type UploadedRqFile } from "@/lib/commission/rq-store";
import { Icon, btn, card, inp } from "./rq-ui";

const thDate = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });

export function BuyQuote({ d }: { d: RqDetail }) {
  const it = d.item;
  const price = Number(it.price ?? 0);
  const qty = d.lines.reduce((a, l) => a + l.qty, 0);
  const a = vatSplit(qty * price);
  const bank = it.bank;
  return (
    <div className="rq-quote overflow-hidden rounded-2xl border border-slate-300 bg-white text-[12.5px] shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-[13px] font-bold">บริษัท เอสซีจี ลีฟวิ่ง แอนด์ เฮาส์ซิ่ง โซลูชัน จำกัด (สำนักงานใหญ่)</p>
        <p className="text-[11px] text-slate-500">เลขที่ 1 ถนนปูนซิเมนต์ไทย แขวงบางซื่อ เขตบางซื่อ กรุงเทพฯ 10800 · เลขประจำตัวผู้เสียภาษี 0105561176543</p>
      </div>
      <div className="px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[15px] font-bold">ใบเสนอราคา เสื้อโปโล</p>
          <p className="text-[12px]">เลขที่ <b className="font-mono">{it.req_no}</b> · วันที่ <b>{thDate(it.created_at)}</b></p>
        </div>
        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
          <p className="border-b border-slate-100 py-1"><span className="text-slate-500">ลูกค้า (ร้านค้า): </span><b>{it.store_label}</b></p>
          <p className="border-b border-slate-100 py-1"><span className="text-slate-500">ผู้รับเสื้อ: </span>{it.buyer_name ?? "-"}</p>
          <p className="border-b border-slate-100 py-1"><span className="text-slate-500">ผู้เสนอราคา: </span>{it.requester_name}</p>
          <p className="border-b border-slate-100 py-1"><span className="text-slate-500">ยืนราคา/กันสินค้าถึง: </span>{it.hold_until ? thDate(it.hold_until) : "นับจากวันที่ส่งใบ 7 วัน"}</p>
        </div>
        <table className="mt-3 w-full text-[12px]">
          <thead><tr className="bg-slate-100 text-slate-600"><th className="w-10 px-2 py-1 text-center">ลำดับ</th><th className="px-2 py-1 text-left">รายการ</th><th className="w-14 px-2 py-1 text-center">จำนวน</th><th className="w-24 px-2 py-1 text-right">ราคา/ตัว</th><th className="w-24 px-2 py-1 text-right">จำนวนเงิน</th></tr></thead>
          <tbody>{d.lines.map((l, i) => (
            <tr key={l.id} className="border-b border-slate-100"><td className="px-2 py-1 text-center">{i + 1}</td><td className="px-2 py-1">{l.name}</td><td className="px-2 py-1 text-center">{l.qty}</td><td className="px-2 py-1 text-right tabular-nums">{money(price)}</td><td className="px-2 py-1 text-right tabular-nums">{money(price * l.qty)}</td></tr>
          ))}</tbody>
        </table>
        <div className="ml-auto mt-2 w-full max-w-xs space-y-0.5 text-[12px]">
          <div className="flex justify-between"><span>จำนวนเงินก่อนภาษีมูลค่าเพิ่ม</span><span className="tabular-nums">{money(a.pre)}</span></div>
          <div className="flex justify-between"><span>ภาษีมูลค่าเพิ่ม 7%</span><span className="tabular-nums">{money(a.vat)}</span></div>
          <div className="flex justify-between border-t border-slate-300 pt-1 text-[13.5px] font-bold"><span>จำนวนเงินรวมสุทธิ</span><span className="tabular-nums">฿{money(a.net)}</span></div>
          <p className="text-right text-[11px] text-slate-500">({bahtText(a.net)})</p>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">ราคารวมภาษีมูลค่าเพิ่มแล้ว · ไม่มีค่าจัดส่ง · ไม่หักภาษี ณ ที่จ่าย</p>
        {bank ? (
          <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[12px]">
            <p className="font-bold text-emerald-800">ชำระโดยโอนเข้าบัญชี</p>
            <p>{bank.bank}{bank.branch ? ` สาขา${bank.branch}` : ""} · เลขที่ <b className="font-mono">{bank.accNo}</b></p>
            <p>ชื่อบัญชี {bank.accName}</p>
          </div>
        ) : <p className="mt-2 text-[11.5px] text-slate-400">บัญชีรับเงินจะแสดงเมื่อโค้ชส่งใบเสนอราคาให้ร้าน</p>}
      </div>
    </div>
  );
}

function Uploader({ files, setFiles, max, label }: { files: UploadedRqFile[]; setFiles: (f: UploadedRqFile[]) => void; max: number; label: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const add = async (fl: FileList | null) => {
    if (!fl) return;
    setBusy(true); setErr("");
    const out = [...files];
    for (const f of Array.from(fl).slice(0, max - files.length)) {
      try { out.push(await uploadRqFile(f)); } catch (e) { setErr(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    }
    setFiles(out); setBusy(false);
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {files.map((f, i) => <span key={f.path} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11.5px]">{f.name}<button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="font-bold text-slate-500">×</button></span>)}
        {files.length < max && (
          <label className={cn(btn, "cursor-pointer bg-white !px-3 text-slate-700 ring-1 ring-slate-200")}>
            <Icon name="attach_file" style={{ fontSize: 17 }} />{busy ? "กำลังอัปโหลด…" : `${label} (${files.length}/${max})`}
            <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </div>
      {err && <p className="text-[12px] text-rose-600">{err}</p>}
    </div>
  );
}

type Run = (action: string, body?: Record<string, unknown>) => Promise<boolean>;

export function BuyPanels({ d, busy, run }: { d: RqDetail; busy: boolean; run: Run }) {
  const { item: it, caps, role } = d;
  const [tax, setTax] = useState({ name: it.tax_name ?? "", id: it.tax_id ?? "", branch: it.tax_branch ?? "สำนักงานใหญ่", addr: it.tax_addr ?? "", phone: it.tax_phone ?? "" });
  const [slips, setSlips] = useState<UploadedRqFile[]>([]);
  const [rcpt, setRcpt] = useState<UploadedRqFile[]>([]);
  const [bad, setBad] = useState<string | null>(null);
  const total = d.lines.reduce((a, l) => a + l.qty, 0) * Number(it.price ?? 0);
  const filesOf = (k: string) => d.files.filter((f) => f.kind === k);
  const taxId = tax.id.replace(/[^0-9]/g, "");
  const expired = it.status === "buy_sent" && !!it.hold_until && new Date(it.hold_until).getTime() < Date.now();
  return (
    <div className="space-y-3">
      <style>{"@media print{body *{visibility:hidden}.rq-quote,.rq-quote *{visibility:visible}.rq-quote{position:absolute;left:0;top:0;width:100%;border:0;box-shadow:none}}"}</style>
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] font-bold">ใบเสนอราคา</p>
        <button onClick={() => window.print()} className={cn(btn, "!py-1 bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="print" style={{ fontSize: 17 }} />พิมพ์ / บันทึก PDF</button>
      </div>
      <BuyQuote d={d} />
      {it.slip_note && it.status === "buy_sent" && <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">บัญชีแจ้งสลิปไม่ผ่าน: {it.slip_note}</p>}
      {expired && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">เลยกำหนดกันสินค้าแล้ว ({dtTh(it.hold_until!)}) · สต็อกไม่ได้กันไว้ให้ร้านแล้ว โค้ชกด “ส่งอีกครั้ง” เพื่อต่อเวลาได้</p>}

      {caps.stockOk && (
        <div className={cn(card, "space-y-2 border-rose-200 p-4")}>
          <p className="text-[13px] font-bold">สต็อกในระบบไม่พอ · ตรวจของจริงในคลัง</p>
          <p className="text-[12px] text-slate-500">ถ้ามีของจริง ให้ “รับเข้า” หรือ “ตั้งยอดนับจริง” ที่หน้าสต็อกก่อน แล้วกลับมากดยืนยัน · ถ้าไม่มีของ ปล่อยค้างไว้จนกว่าของเข้า (หรือยกเลิกใบ)</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/app/rq/stock" className={cn(btn, "bg-white text-indigo-700 ring-1 ring-indigo-200")}><Icon name="inventory_2" style={{ fontSize: 17 }} />ไปหน้าสต็อก</Link>
            <button disabled={busy} onClick={() => void run("stock_ok")} className={cn(btn, "bg-emerald-600 text-white")}>ยืนยันสต็อกจริงแล้ว</button>
          </div>
        </div>
      )}
      {caps.sendQuote && (
        <div className={cn(card, "space-y-2 border-amber-200 p-4")}>
          <p className="text-[13px] font-bold">{it.status === "buy_sent" ? "ส่งใบเสนอราคาอีกครั้ง" : "ส่งใบเสนอราคาให้ร้าน"}</p>
          <p className="text-[12px] text-slate-500">ร้านจะได้แจ้งเตือน เห็นใบเสนอราคาพร้อมบัญชีรับเงิน · ระบบกันสินค้าไว้ 7 วัน</p>
          <button disabled={busy} onClick={() => void run("send_quote")} className={cn(btn, "bg-[#d32029] text-white")}><Icon name="send" style={{ fontSize: 17 }} />{it.status === "buy_sent" ? "ส่งอีกครั้ง + ต่อเวลา 7 วัน" : "ยืนยันส่งใบเสนอราคาให้ร้าน"}</button>
        </div>
      )}
      {caps.pay && (
        <div className={cn(card, "space-y-3 border-sky-200 p-4")}>
          <p className="text-[13px] font-bold">ชำระเงิน {money(total)} บาท · แนบสลิป + ข้อมูลออกใบกำกับภาษี</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11.5px] font-bold text-slate-500 sm:col-span-2">ชื่อนิติบุคคล/บุคคลที่ออกใบกำกับ *<input value={tax.name} onChange={(e) => setTax({ ...tax, name: e.target.value })} className={cn(inp, "mt-1")} /></label>
            <label className="text-[11.5px] font-bold text-slate-500">เลขประจำตัวผู้เสียภาษี (13 หลัก) *<input value={tax.id} inputMode="numeric" onChange={(e) => setTax({ ...tax, id: e.target.value })} className={cn(inp, "mt-1 font-mono")} />{taxId && taxId.length !== 13 && <span className="text-[11px] text-rose-600">ตอนนี้ {taxId.length} หลัก</span>}</label>
            <label className="text-[11.5px] font-bold text-slate-500">สาขา<input value={tax.branch} onChange={(e) => setTax({ ...tax, branch: e.target.value })} className={cn(inp, "mt-1")} /></label>
            <label className="text-[11.5px] font-bold text-slate-500 sm:col-span-2">ที่อยู่ *<textarea rows={2} value={tax.addr} onChange={(e) => setTax({ ...tax, addr: e.target.value })} className={cn(inp, "mt-1")} /></label>
            <label className="text-[11.5px] font-bold text-slate-500">เบอร์ติดต่อ<input value={tax.phone} onChange={(e) => setTax({ ...tax, phone: e.target.value })} className={cn(inp, "mt-1")} /></label>
          </div>
          <Uploader files={slips} setFiles={setSlips} max={3} label="แนบสลิป" />
          <button disabled={busy || !tax.name.trim() || !tax.addr.trim() || taxId.length !== 13 || !slips.length} onClick={() => void run("pay", { tax, files: slips })} className={cn(btn, "w-full bg-sky-600 text-white")}>ส่งสลิปให้บัญชีตรวจ</button>
        </div>
      )}
      {(it.tax_name || filesOf("slip").length > 0) && role !== "coach" && (
        <div className={cn(card, "space-y-1 p-4 text-[12.5px]")}>
          <p className="text-[13px] font-bold">ข้อมูลใบกำกับภาษี + สลิป</p>
          <p>{it.tax_name} · เลขผู้เสียภาษี <span className="font-mono">{it.tax_id}</span> · {it.tax_branch}</p>
          <p className="text-slate-600">{it.tax_addr}{it.tax_phone ? ` · โทร ${it.tax_phone}` : ""}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">{filesOf("slip").map((f) => <a key={f.id} href={rqFileUrl(f.id)} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-100 px-2 py-1 text-[11.5px] font-bold text-indigo-700">สลิป {f.name}</a>)}</div>
          {it.verified_at && <p className="text-[12px] text-emerald-700">ตรวจสลิปแล้วโดย {it.verified_by} · {dtTh(it.verified_at)}</p>}
        </div>
      )}
      {caps.verify && (
        <div className={cn(card, "space-y-2 border-violet-200 p-4")}>
          <p className="text-[13px] font-bold">ตรวจสลิป · ยอดที่ต้องได้รับ {money(total)} บาท</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => void run("verify_ok")} className={cn(btn, "bg-emerald-600 text-white")}>ยอดถูกต้อง · ส่งต่อ Admin จัดส่ง</button>
            <button disabled={busy} onClick={() => setBad(bad === null ? "" : null)} className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")}>สลิปไม่ผ่าน</button>
          </div>
          {bad !== null && <div className="space-y-1.5"><textarea rows={2} value={bad} onChange={(e) => setBad(e.target.value)} placeholder="เหตุผล เช่น ยอดไม่ตรง / สลิปไม่ชัด (บังคับ)" className={inp} /><button disabled={busy || !bad.trim()} onClick={() => void run("verify_bad", { note: bad.trim() })} className={cn(btn, "bg-rose-600 text-white")}>ส่งกลับให้ร้านแนบใหม่</button></div>}
        </div>
      )}
      {caps.receipt && (
        <div className={cn(card, "space-y-2 border-emerald-200 p-4")}>
          <p className="text-[13px] font-bold">แนบใบเสร็จรับเงิน / ใบกำกับภาษี</p>
          <Uploader files={rcpt} setFiles={setRcpt} max={3} label="แนบไฟล์" />
          <button disabled={busy || !rcpt.length} onClick={() => void run("receipt", { files: rcpt })} className={cn(btn, "bg-emerald-600 text-white")}>บันทึก · แจ้งร้านและโค้ช</button>
        </div>
      )}
      {filesOf("receipt").length > 0 && (
        <div className={cn(card, "p-4 text-[12.5px]")}>
          <p className="text-[13px] font-bold">ใบเสร็จ / ใบกำกับภาษี</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{filesOf("receipt").map((f) => <a key={f.id} href={rqFileUrl(f.id)} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-50 px-2 py-1 text-[11.5px] font-bold text-emerald-700">{f.name}</a>)}</div>
        </div>
      )}
    </div>
  );
}
