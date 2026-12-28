"use client";
/* รายละเอียดคำขอลิงก์ชำระเงิน + การกระทำตามบทบาท
   Sale Admin: รับงาน (+ เปิด Sfinpay) / คัดลอกสำหรับ Sfinpay (bookmarklet) / วางลิงก์ส่ง SE / ปล่อยงาน
   SE: คัดลอกลิงก์ / ส่ง LINE / ชำระสำเร็จ (แนบหลักฐาน) / ขอลิงก์ใหม่ / ขอลิงก์งวดถัดไป / ยกเลิก
   ร้านค้า / Area: ดูสถานะอย่างเดียว (ไม่เห็นลิงก์ + หลักฐาน) */
import { useEffect, useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import {
  LINK_DAYS, METHOD_LABEL, RELINK_NEED_MSG, checkExpiry, defaultExpiry, sfinLinkWarn, RELINK_REASONS, SFINPAY_BOOKMARKLET, SFINPAY_FIELDS, SFINPAY_QUICK_PAY, baht, dateTh, daysLeft,
  fetchPaylink, netAmount, paylinkAction, sfinpayPayload, uploadPaylinkProof, type PaylinkDetail, type SfinpayPayload,
} from "@/lib/commission/paylink-store";
import { BoqHeader, btn, card, inputCls } from "../boq/boq-shared";
import { PaylinkPill } from "./paylink-list-screen";

function useCopy() {
  const [copied, setCopied] = useState("");
  const copy = (t: string, k: string) => { navigator.clipboard?.writeText(t).then(() => setCopied(k)).catch(() => setCopied("")); };
  return { copied, copy };
}

export function PaylinkDetailScreen({ id }: { id: number }) {
  const [d, setD] = useState<PaylinkDetail | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let stop = false;
    fetchPaylink(id).then((x) => !stop && setD(x)).catch((e) => !stop && setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [id, reload]);
  const act = async (body: Record<string, unknown>, after?: () => void) => {
    setBusy(true); setErr("");
    try { await paylinkAction(id, body); after?.(); setReload((x) => x + 1); } catch (e) { setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); }
    setBusy(false);
  };
  if (!d) return (<><BoqHeader eyebrow="ลิงก์ชำระเงิน · Sfinpay" title="ลิงก์ชำระเงิน" back="/app/paylink" /><p className="py-10 text-center text-[12px] text-slate-400">{err || "กำลังโหลด…"}</p></>);
  const r = d.request;
  const cur = d.links[d.links.length - 1];
  return (
    <>
      <BoqHeader eyebrow="ลิงก์ชำระเงิน · Sfinpay" title={r.reqNo} sub={`${r.saleTypeLabel} · ${r.soNo}`} back="/app/paylink" />
      <div className="space-y-3 pb-24">
        <div className={cn(card, "p-4")}>
          <div className="flex flex-wrap items-center gap-2">
            <PaylinkPill status={r.status} />
            {r.isTest && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">ทดสอบ</span>}
            <span className="text-[11.5px] text-slate-500">Sale Admin {r.adminName ?? "-"}</span>
          </div>
          <p className="mt-1 text-[17px] font-bold">{r.custName}</p>
          <div className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 text-[12px] sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <Icon name="storefront" className="mt-0.5 text-slate-400" style={{ fontSize: 17 }} />
              <div><p className="text-[10.5px] text-slate-400">ร้าน</p><p className="font-bold text-slate-800">{d.requester.dealerName ?? "-"} {d.requester.dealerCode && <span className="font-normal text-slate-500">({d.requester.dealerCode})</span>}</p>
                <p className="text-slate-500">{[d.requester.model, d.requester.region && `ภาค${d.requester.region}`, d.requester.areas.length ? `Area ${d.requester.areas.join(", ")}` : null].filter(Boolean).join(" · ")}</p></div>
            </div>
            <div className="flex items-start gap-2">
              <Icon name="person" className="mt-0.5 text-slate-400" style={{ fontSize: 17 }} />
              <div className="min-w-0"><p className="text-[10.5px] text-slate-400">พนักงานขายที่ขอ</p><p className="font-bold text-slate-800">{d.requester.name ?? "-"}</p>
                <p className="flex flex-wrap gap-x-3 text-slate-500">{d.requester.phone ? <a href={`tel:${d.requester.phone.replace(/\D/g, "")}`} className="text-sky-700 underline">{d.requester.phone}</a> : <span className="text-amber-700">ยังไม่มีเบอร์ในระบบ</span>}<span className="truncate">{d.requester.email}</span></p></div>
            </div>
          </div>
          <div className="mt-3 flex gap-1.5">
            {r.pcts.map((p, i) => {
              const paid = d.links.some((l) => l.inst === i && l.paidAt);
              const now = i === r.inst && !paid && r.status !== "closed" && r.status !== "cancelled";
              return (
                <div key={i} className={cn("flex-1 rounded-xl border p-2", paid ? "border-emerald-200 bg-emerald-50" : now ? "border-indigo-200 bg-indigo-50" : "border-slate-200 bg-slate-50")} style={{ flexGrow: Math.max(p, 15) }}>
                  <p className="text-[10.5px] text-slate-500">งวดที่ {i + 1} · {p}%</p>
                  <p className="text-[13px] font-bold tabular-nums">{baht(r.amounts[i])}</p>
                  <p className={cn("text-[10.5px] font-bold", paid ? "text-emerald-700" : now ? "text-indigo-700" : "text-slate-400")}>{paid ? "ชำระแล้ว" : now ? "งวดปัจจุบัน" : "ยังไม่ถึง"}</p>
                </div>
              );
            })}
          </div>
        </div>

        {err && <p className="rounded-xl bg-rose-50 p-3 text-[12px] text-rose-700">{err}</p>}
        {d.caps.claim && (
          <div className={cn(card, "flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50/60 p-4")}>
            <p className="flex-1 text-[12.5px] text-amber-900">ยังไม่มีคนรับงาน · คนแรกที่กดรับได้งาน</p>
            <button disabled={busy} onClick={() => { window.open(SFINPAY_QUICK_PAY, "_blank", "noopener"); act({ action: "claim" }); }} className={cn(btn, "flex items-center gap-1.5 bg-emerald-600 text-white")}><Icon name="front_hand" style={{ fontSize: 17 }} />รับงาน + เปิด Sfinpay</button>
            <button disabled={busy} onClick={() => act({ action: "claim" })} className={cn(btn, "bg-white text-emerald-700 ring-1 ring-emerald-200")}>รับงานอย่างเดียว</button>
          </div>
        )}
        {d.role === "sale_admin" && r.status === "working" && !d.caps.sendLink && <p className={cn(card, "p-3 text-[12.5px] text-slate-500")}>Sale Admin {r.adminName ?? "อีกคน"} รับงานนี้แล้ว (ดูอย่างเดียว)</p>}
        {d.caps.sendLink && cur && <AdminPanel d={d} busy={busy} act={act} />}
        {(d.caps.paid || d.caps.relink) && cur?.link && <SePanel d={d} busy={busy} act={act} setErr={setErr} />}
        {d.caps.fixLink && cur?.link && !cur.paidAt && <FixLinkBox busy={busy} act={act} dueDate={r.dueDate} />}
        {d.caps.next && (
          <div className={cn(card, "flex flex-wrap items-center gap-3 border-violet-200 bg-violet-50/60 p-4")}>
            <p className="flex-1 text-[12.5px] text-violet-900">งวดที่ {r.inst + 1} ชำระแล้ว · งวดถัดไป {baht(r.amounts[r.inst + 1])} ({r.pcts[r.inst + 1]}%) ขอลิงก์ได้ทันที</p>
            <button disabled={busy} onClick={() => act({ action: "next" })} className={cn(btn, "flex items-center gap-1.5 bg-violet-600 text-white")}><Icon name="link" style={{ fontSize: 17 }} />ขอลิงก์งวดที่ {r.inst + 2}</button>
          </div>
        )}
        {r.status === "waiting" && d.role === "sales" && <p className={cn(card, "p-3 text-[12.5px] text-slate-500")}>รอ Sale Admin รับงาน · แจ้งเตือน Sale Admin ทุกคนแล้ว</p>}
        {d.caps.cancel && <CancelBox busy={busy} onCancel={(msg) => act({ action: "cancel", msg })} />}
        {!d.sensitive && <p className="rounded-xl bg-slate-50 p-2.5 text-[11.5px] text-slate-500">ดูอย่างเดียว · ลิงก์ชำระเงินและหลักฐานเห็นเฉพาะพนักงานขายเจ้าของงาน + Sale Admin</p>}

        <InfoTable d={d} />
        <div className="grid gap-3 md:grid-cols-2">
          <div className={cn(card, "p-4")}>
            <p className="text-[13px] font-bold">ลิงก์ทุกรอบ</p>
            <ul className="mt-2 space-y-2">
              {d.links.map((l, i) => (
                <li key={l.id} className="rounded-xl bg-slate-50 p-2.5 text-[11.5px]">
                  <p className="font-bold text-slate-700">รอบที่ {l.round} · งวดที่ {l.inst + 1} · {baht(l.amount)} {l.kind === "relink" && <span className="text-rose-600">· ออกใหม่ ({l.reason})</span>}{l.kind === "next" && <span className="text-violet-600">· งวดถัดไป</span>}</p>
                  <p className="font-mono text-slate-500">Reference ID {l.ref}</p>
                  {l.msg && <p className="text-slate-600">“{l.msg}”</p>}
                  {l.link && l.link !== "hidden" && <p className="break-all font-mono text-indigo-700">{l.link}</p>}
                  {!l.link && <p className="text-slate-400">ยังไม่ได้ลิงก์</p>}
                  <p className="text-slate-500">{l.sentAt && `ส่ง ${dateTh(l.sentAt, true)}`}{l.expiresAt && ` · หมดอายุ ${dateTh(l.expiresAt)}`}{l.paidAt && <b className="text-emerald-700"> · ชำระแล้ว {dateTh(l.paidAt, true)}</b>}</p>
                  {l.proof && <a href={l.proof.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-emerald-700 underline"><Icon name="attach_file" style={{ fontSize: 14 }} />{l.proof.name}</a>}
                  {!l.paidAt && l.link && i < d.links.length - 1 && <p className="text-slate-400">ไม่ใช้แล้ว (มีลิงก์รอบใหม่)</p>}
                </li>
              ))}
            </ul>
          </div>
          <div className={cn(card, "p-4")}>
            <p className="text-[13px] font-bold">ไทม์ไลน์</p>
            <ol className="mt-2 space-y-2 border-l-2 border-slate-100 pl-3">
              {[...d.events].reverse().map((e, i) => (
                <li key={i} className="text-[11.5px]"><p className="text-slate-400">{dateTh(e.at, true)} · {e.who}</p><p className={cn(e.tone === "bad" ? "text-rose-700" : e.tone === "warn" ? "text-amber-700" : e.tone === "ok" ? "text-emerald-700" : "text-slate-700")}>{e.text}</p></li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------- Sale Admin: แก้ลิงก์ที่ส่งผิด (Reference ID เดิม) ---------- */
/** ช่องวันหมดอายุของลิงก์ (ตามหน้า Sfinpay) + ตรวจ/เตือนก่อนส่ง */
function ExpiryField({ value, onChange, dueDate }: { value: string; onChange: (v: string) => void; dueDate: string }) {
  const chk = checkExpiry(value, dueDate);
  return (
    <div className="mt-2">
      <label className="text-[11.5px] font-bold text-slate-700">วันหมดอายุของลิงก์ (ดูจากหน้า Sfinpay) *</label>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "mt-1")} />
      <p className="mt-1 text-[10.5px] text-slate-400">ตั้งต้นให้เป็นวันนี้ + {LINK_DAYS} วัน · แก้ให้ตรงกับที่ Sfinpay แสดง · ระบบเตือน SE และ Sale Admin ก่อนหมดอายุ</p>
      {chk.error && <p className="mt-1 text-[11.5px] font-bold text-rose-600">{chk.error}</p>}
      {!chk.error && chk.warns.map((w) => <p key={w} className="mt-1 text-[11.5px] font-bold text-amber-600">⚠ {w}</p>)}
    </div>
  );
}
/** ตรวจก่อนส่ง: error = บล็อก ; เตือน = ถามยืนยัน */
function confirmLink(link: string, day: string, dueDate: string): boolean {
  const chk = checkExpiry(day, dueDate);
  if (chk.error) return false;
  const warns = [...chk.warns, ...(sfinLinkWarn(link) ? [sfinLinkWarn(link) as string] : [])];
  return warns.length === 0 || confirm(`${warns.map((w) => `• ${w}`).join("\n")}\n\nยืนยันส่งลิงก์นี้?`);
}

function FixLinkBox({ busy, act, dueDate }: { busy: boolean; act: (b: Record<string, unknown>, after?: () => void) => Promise<void>; dueDate: string }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState("");
  const [exp, setExp] = useState(() => defaultExpiry());
  const okLink = /^https:\/\/\S{6,}$/.test(link) && !checkExpiry(exp, dueDate).error;
  if (!open) return (
    <button onClick={() => setOpen(true)} className={cn(btn, "flex w-full items-center justify-center gap-1.5 bg-white text-amber-700 ring-1 ring-amber-200")}><Icon name="edit" style={{ fontSize: 17 }} />แก้ลิงก์ (ส่งผิด)</button>
  );
  return (
    <div className={cn(card, "border-amber-200 bg-amber-50/50 p-4")}>
      <p className="text-[13px] font-bold text-amber-900">แก้ลิงก์ที่ส่งผิด</p>
      <p className="mt-1 text-[11.5px] text-amber-800">ใช้ Reference ID เดิม · ลิงก์เดิมจะถูกแทนที่ และนับวันหมดอายุใหม่ · ระบบแจ้ง SE ให้ใช้ลิงก์ใหม่</p>
      <input value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="ลิงก์ที่ถูกต้อง https://…" className={cn(inputCls, "mt-2 font-mono")} />
      <ExpiryField value={exp} onChange={setExp} dueDate={dueDate} />
      <input value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={200} placeholder="เหตุผลที่แก้ * (เช่น วางลิงก์ของงานอื่น)" className={cn(inputCls, "mt-2")} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button disabled={busy || !okLink || msg.trim().length < 3} onClick={() => { if (confirmLink(link, exp, dueDate)) act({ action: "fix_link", link, expiresOn: exp, msg: msg.trim() }, () => { setOpen(false); setLink(""); setMsg(""); }); }} className={cn(btn, "inline-flex items-center gap-1.5 bg-amber-600 text-white")}><Icon name="send" style={{ fontSize: 17 }} />บันทึกลิงก์ใหม่ + แจ้ง SE</button>
        <button disabled={busy} onClick={() => setOpen(false)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิก</button>
      </div>
    </div>
  );
}

/* ---------- Sale Admin: ออกลิงก์ ---------- */
function AdminPanel({ d, busy, act }: { d: PaylinkDetail; busy: boolean; act: (b: Record<string, unknown>, after?: () => void) => Promise<void> }) {
  const r = d.request;
  const cur = d.links[d.links.length - 1];
  const [link, setLink] = useState("");
  const [exp, setExp] = useState(() => defaultExpiry());
  const { copied, copy } = useCopy();
  const inst = cur.inst;
  const pl: SfinpayPayload = {
    ref: cur.ref, due: r.dueDate,
    desc: `${r.saleTypeLabel}${r.pcts.length > 1 ? ` งวดที่ ${inst + 1}/${r.pcts.length} (${r.pcts[inst]}%)` : ""} · Rudy Project ${r.projectNo}`,
    name: r.custName, phone: r.custPhone.replace(/\D/g, ""), email: d.requester.email ?? "",
    item: `${r.saleTypeLabel} · ${r.solution} · งวดที่ ${inst + 1}/${r.pcts.length} (${r.pcts[inst]}%)`, amount: cur.amount.toFixed(2),
  };
  return (
    <div className={cn(card, "border-sky-200 p-4")}>
      {cur.kind !== "first" && (
        <div className="mb-3 rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-800">
          <b>{cur.kind === "next" ? `SE ขอลิงก์งวดที่ ${inst + 1}` : `SE ขอลิงก์ใหม่ (รอบที่ ${cur.round})`}</b>{cur.reason && ` · ${cur.reason}`}{cur.msg && <><br />“{cur.msg}”</>}
        </div>
      )}
      <p className="text-[13px] font-bold">ออกลิงก์ในระบบ Sfinpay {r.pcts.length > 1 && `· งวดที่ ${inst + 1}/${r.pcts.length}`}</p>
      <p className="mt-1 text-[12px] text-slate-600">ยอดที่ต้องใส่ในลิงก์ <b className="text-[16px] text-[#d32029] tabular-nums">{baht(cur.amount)}</b> {r.wht && <span className="text-[11px]">(หัก ณ ที่จ่าย 3% แล้ว)</span>}</p>

      <p className="mt-3 text-[12px] font-bold text-slate-700">① เปิด Sfinpay Quick Pay</p>
      <a href={SFINPAY_QUICK_PAY} target="_blank" rel="noopener noreferrer" className={cn(btn, "mt-1.5 inline-flex items-center gap-1.5 bg-slate-900 text-white")}><Icon name="open_in_new" style={{ fontSize: 17 }} />เปิด Sfinpay Quick Pay</a>

      <p className="mt-3 text-[12px] font-bold text-slate-700">② คัดลอกครั้งเดียว แล้วกดบุ๊กมาร์ก “วางข้อมูล Retail Comm” ในหน้า Quick Pay</p>
      <div className="mt-1.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
        <button onClick={() => copy(sfinpayPayload(pl), "pay")} className={cn(btn, "inline-flex items-center gap-1.5 bg-emerald-600 text-white")}><Icon name={copied === "pay" ? "check" : "content_copy"} style={{ fontSize: 17 }} />{copied === "pay" ? "คัดลอกแล้ว · ไปกดบุ๊กมาร์กในหน้า Quick Pay" : "คัดลอกสำหรับ Sfinpay"}</button>
        <table className="mt-2 w-full text-[11.5px]"><tbody>
          {SFINPAY_FIELDS.map((f) => (
            <tr key={f.key} className="border-t border-emerald-100 first:border-0">
              <td className="w-[34%] py-1 pr-2 align-top text-slate-500">{f.title}</td>
              <td className="py-1 font-bold text-slate-700">{f.key === "due" ? dateTh(r.dueDate) : pl[f.key]} <button onClick={() => copy(f.key === "due" ? r.dueDate.split("-").reverse().join("/") : pl[f.key], f.key)} className="align-middle text-slate-300 hover:text-slate-500"><Icon name={copied === f.key ? "check" : "content_copy"} style={{ fontSize: 14 }} /></button></td>
            </tr>
          ))}
          <tr className="border-t border-emerald-100"><td className="py-1 pr-2 text-slate-500">ผู้ขาย / ผู้รับเงิน · ช่องเลือกสินค้า</td><td className="py-1 text-amber-700">เลือกเองใน Sfinpay</td></tr>
        </tbody></table>
      </div>
      <BookmarkletSetup />

      <p className="mt-3 text-[12px] font-bold text-slate-700">③ วางลิงก์ที่ได้จาก Quick Pay แล้วส่งให้ SE</p>
      <input value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="https://…" className={cn(inputCls, "mt-1.5 font-mono")} />
      <p className="mt-1 text-[10.5px] text-slate-400">ต้องขึ้นต้น https:// · ควรเป็นลิงก์จาก sfinpay.com</p>
      <ExpiryField value={exp} onChange={setExp} dueDate={r.dueDate} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button disabled={busy || !/^https:\/\/\S{6,}$/.test(link) || !!checkExpiry(exp, r.dueDate).error} onClick={() => { if (confirmLink(link, exp, r.dueDate)) act({ action: "send_link", link, expiresOn: exp }, () => setLink("")); }} className={cn(btn, "inline-flex items-center gap-1.5 bg-sky-600 text-white")}><Icon name="send" style={{ fontSize: 17 }} />ส่งลิงก์ให้ SE</button>
        <button disabled={busy} onClick={() => { if (confirm("ปล่อยงานคืนกองรอรับ ให้ Sale Admin คนอื่นรับแทน?")) act({ action: "release" }); }} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ปล่อยงาน</button>
      </div>
    </div>
  );
}
function BookmarkletSetup() {
  const { copied, copy } = useCopy();
  return (
    <details className="mt-2 rounded-xl border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-[12px] font-bold text-slate-700">ติดตั้งปุ่ม “วางข้อมูล Retail Comm” (ทำครั้งแรกครั้งเดียว · ใช้บนคอมพิวเตอร์)</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[11.5px] text-slate-600">
        <li>เปิดแถบบุ๊กมาร์กของเบราว์เซอร์ (Chrome / Edge กด Ctrl+Shift+B)</li>
        <li>ลากปุ่มสีแดงนี้ไปวางบนแถบบุ๊กมาร์ก (ห้ามกดในหน้านี้)
          <div className="mt-1.5">
            <a ref={(el) => { el?.setAttribute("href", SFINPAY_BOOKMARKLET); }} onClick={(e) => e.preventDefault()} draggable className="inline-flex cursor-grab items-center gap-1.5 rounded-xl bg-[#d32029] px-3 py-1.5 text-[12px] font-bold text-white">
              <Icon name="bookmark_add" style={{ fontSize: 16 }} />วางข้อมูล Retail Comm
            </a>
          </div>
        </li>
        <li>ลากไม่ได้: กด <button onClick={() => copy(SFINPAY_BOOKMARKLET, "bm")} className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">{copied === "bm" ? "คัดลอกแล้ว" : "คัดลอกโค้ดบุ๊กมาร์ก"}</button> → คลิกขวาที่แถบบุ๊กมาร์ก → “เพิ่มหน้า…” → ชื่อ = วางข้อมูล Retail Comm · URL = วาง (Ctrl+V) → บันทึก</li>
        <li>ทุกงาน: กด “คัดลอกสำหรับ Sfinpay” → หน้า Quick Pay → กดบุ๊กมาร์ก → ช่องที่กรอกให้ขึ้นสีเขียว · เลือก ผู้รับเงิน / รายการสินค้า เอง แล้วกด “สร้างรายการชำระเงิน”</li>
      </ol>
      <p className="mt-2 text-[10.5px] text-slate-400">ปุ่มนี้ทำงานในเครื่องของคุณเท่านั้น: อ่านข้อความที่คัดลอกแล้วกรอกลงฟอร์ม ไม่ส่งข้อมูลไปที่ไหน · บนมือถือใช้ปุ่มคัดลอกทีละช่องในตารางด้านบนแทน</p>
    </details>
  );
}

/* ---------- SE: ส่งลิงก์ให้ลูกค้า + อัปเดตผล ---------- */
function SePanel({ d, busy, act, setErr }: { d: PaylinkDetail; busy: boolean; act: (b: Record<string, unknown>, after?: () => void) => Promise<void>; setErr: (s: string) => void }) {
  const r = d.request;
  const cur = d.links[d.links.length - 1];
  const { copied, copy } = useCopy();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [relink, setRelink] = useState<{ reason: string; msg: string } | null>(null);
  const left = cur.expiresAt ? daysLeft(cur.expiresAt) : null;
  const inst = cur.inst;
  const last = inst >= r.pcts.length - 1;
  const shareText = `เรียนคุณ${r.custName.replace(/^คุณ/, "")}\nลิงก์ชำระเงิน ${r.saleTypeLabel}${r.pcts.length > 1 ? ` งวดที่ ${inst + 1}/${r.pcts.length}` : ""} ยอด ${baht(cur.amount)}\n${cur.link}\nกรุณาชำระภายใน ${cur.expiresAt ? dateTh(cur.expiresAt) : dateTh(r.dueDate)}\nสอบถาม ${d.requester.name ?? ""}${d.requester.phone ? ` ${d.requester.phone}` : ""}`;
  const confirmPaid = async () => {
    if (!file) return;
    setUploading(true); setErr("");
    try { const up = await uploadPaylinkProof(file, r.id); await act({ action: "paid", path: up.path, name: up.name }, () => setFile(null)); }
    catch (e) { setErr(e instanceof Error ? e.message : "แนบหลักฐานไม่สำเร็จ"); }
    setUploading(false);
  };
  return (
    <div className={cn(card, "border-indigo-200 p-4")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-bold">ลิงก์ชำระเงิน {r.pcts.length > 1 && `งวดที่ ${inst + 1}`} · {baht(cur.amount)}</p>
        {left !== null && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", left <= 1 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>หมดอายุ {dateTh(cur.expiresAt)} ({left < 0 ? "หมดแล้ว" : `อีก ${left} วัน`})</span>}
      </div>
      <p className="mt-1 break-all rounded-xl bg-slate-50 p-2 font-mono text-[12px] text-indigo-700">{cur.link}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button onClick={() => copy(cur.link ?? "", "link")} className={cn(btn, "inline-flex items-center gap-1.5 bg-slate-900 text-white")}><Icon name="content_copy" style={{ fontSize: 16 }} />{copied === "link" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
        <button onClick={() => copy(shareText, "msg")} className={cn(btn, "inline-flex items-center gap-1.5 bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="chat" style={{ fontSize: 16 }} />{copied === "msg" ? "คัดลอกแล้ว" : "คัดลอกข้อความพร้อมส่ง"}</button>
        <a href={`https://line.me/R/share?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className={cn(btn, "bg-[#06c755] text-white")}>ส่งเข้า LINE</a>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
          <p className="text-[12.5px] font-bold text-emerald-800">ลูกค้าชำระสำเร็จ</p>
          <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-white px-3 py-2 text-[12px] text-emerald-700">
            <Icon name="attach_file" style={{ fontSize: 17 }} /><span className="truncate">{file?.name ?? "แนบสลิป / ภาพหน้าจอ Sfinpay (บังคับ)"}</span>
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <button disabled={!file || busy || uploading} onClick={confirmPaid} className={cn(btn, "mt-2 flex w-full items-center justify-center gap-1.5 bg-emerald-600 text-white")}><Icon name="check_circle" style={{ fontSize: 17 }} />{uploading ? "กำลังแนบ…" : last ? "ยืนยันชำระสำเร็จ · ปิดงาน" : `ยืนยันชำระงวดที่ ${inst + 1}`}</button>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
          <p className="text-[12.5px] font-bold text-rose-800">ต้องออกลิงก์ใหม่</p>
          {!relink ? (
            <button onClick={() => setRelink({ reason: left !== null && left < 0 ? "ลิงก์หมดอายุ" : "", msg: "" })} className={cn(btn, "mt-2 flex w-full items-center justify-center gap-1.5 bg-white text-rose-700 ring-1 ring-rose-200")}><Icon name="autorenew" style={{ fontSize: 17 }} />ขอลิงก์ใหม่</button>
          ) : (
            <>
              <select value={relink.reason} onChange={(e) => setRelink({ ...relink, reason: e.target.value })} className={cn(inputCls, "mt-2")}><option value="">เลือกเหตุผล *</option>{RELINK_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
              <textarea value={relink.msg} onChange={(e) => setRelink({ ...relink, msg: e.target.value })} rows={2} placeholder={RELINK_NEED_MSG.includes(relink.reason) ? "รายละเอียด (บังคับ) เช่น ยอดใหม่ + เหตุผล" : "ข้อความถึง Sale Admin"} className={cn(inputCls, "mt-1.5")} />
              <button disabled={busy || !relink.reason || (RELINK_NEED_MSG.includes(relink.reason) && !relink.msg.trim())} onClick={() => act({ action: "relink", reason: relink.reason, msg: relink.msg }, () => setRelink(null))} className={cn(btn, "mt-1.5 w-full bg-rose-600 text-white")}>ส่งให้ Sale Admin {r.adminName ?? ""}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
function CancelBox({ busy, onCancel }: { busy: boolean; onCancel: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  if (!open) return <button onClick={() => setOpen(true)} className="text-[12px] font-bold text-slate-400 underline">ยกเลิกคำขอ</button>;
  return (
    <div className={cn(card, "space-y-2 p-3")}>
      <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="เหตุผลที่ยกเลิก (ถ้ามี)" className={inputCls} />
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => onCancel(msg)} className={cn(btn, "bg-rose-600 text-white")}>ยืนยันยกเลิก</button>
        <button onClick={() => setOpen(false)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ไม่ยกเลิก</button>
      </div>
    </div>
  );
}

/* ---------- ตารางข้อมูลที่ส่งให้ Sale Admin ---------- */
function InfoTable({ d }: { d: PaylinkDetail }) {
  const r = d.request;
  const { copied, copy } = useCopy();
  const na = netAmount(r.total, r.wht);
  const rows: [string, string][] = [
    ["Reference ID", `Rudy Project ${r.projectNo}\nRudy SO ${r.soNo}`],
    ["ชำระภายในวันที่", dateTh(r.dueDate)],
    ["ประเภทงาน", r.saleTypeLabel],
    ["โซลูชั่น", r.solution],
    ["ชื่อ-นามสกุลลูกค้า", r.custName],
    ["เบอร์โทรศัพท์ลูกค้า", r.custPhone],
    ["ร้าน", `${d.requester.dealerName ?? "-"}${d.requester.dealerCode ? ` (${d.requester.dealerCode})` : ""}`],
    ["พนักงานขาย (SE)", `${d.requester.name ?? "-"}${d.requester.phone ? ` · ${d.requester.phone}` : ""}`],
    ["อีเมล SE", d.requester.email ?? "-"],
    ["รูปแบบการชำระเงิน", METHOD_LABEL[r.method]],
    ["หัก ณ ที่จ่าย", r.wht ? `หัก 3% (${baht(na.whtAmt)})${r.taxId ? ` · เลขผู้เสียภาษี ${r.taxId}` : ""}` : "ไม่หัก"],
    ["ใบเสนอราคา (บาทรวม VAT)", baht(r.total)],
    ["ชำระกี่งวด + %", r.pcts.length === 1 ? "1 งวด = 100%" : `${r.pcts.length} งวด = ${r.pcts.map((p, i) => `งวดที่ ${i + 1} = ${p}% (${baht(r.amounts[i])})`).join(" , ")}`],
  ];
  const canCopy = d.role === "sale_admin" || d.role === "admin";
  return (
    <div className={cn(card, "overflow-hidden")}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
        <p className="text-[13px] font-bold">ข้อมูลที่ส่งให้ Sale Admin เพื่อออกลิงก์ชำระเงิน</p>
        {canCopy && <button onClick={() => copy(rows.map(([k, v]) => `${k}: ${v.replace(/\n/g, " / ")}`).join("\n"), "all")} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold text-slate-700"><Icon name="content_copy" style={{ fontSize: 15 }} />{copied === "all" ? "คัดลอกแล้ว" : "คัดลอกทั้งหมด"}</button>}
      </div>
      <table className="w-full text-[12.5px]"><tbody>
        {rows.map(([k, v]) => (
          <tr key={k} className="border-t border-slate-100 first:border-0">
            <td className="w-[38%] bg-slate-50/60 px-4 py-2 align-top font-bold text-slate-500">{k}</td>
            <td className={cn("whitespace-pre-line px-4 py-2", k === "Reference ID" && "font-mono text-sky-700")}>{v}</td>
          </tr>
        ))}
      </tbody></table>
    </div>
  );
}
