"use client";
/* รายละเอียดงานแจ้งทำแบบประมาณการ GT + การกระทำตามบทบาท (ร้าน / SE ณุ / Sale Admin / วางบิล / Area / Admin) */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  PLAN_SLOTS, RET_DATA, RET_DOCS, RUDY_RE, STATUS_META, baht, dTh, dtTh, dueFrom, fetchGt, gtAction, gtFileUrl, normRudy, sourceLine, uploadGtFile,
  type GtDetail, type GtFile, type GtItem, type GtReturn, type Status, type UploadedGtFile,
} from "@/lib/commission/gt-store";
import { QuotationDoc } from "./gt-quotation";
import { codeNote, quoteData } from "./gt-doc";
import { Icon, Money, Pill, RudyChip, RudyOpen, ageDays, btn, card, inp, lbl, rudyState } from "./gt-ui";

const STEPS: Status[] = ["waiting", "working", "sa_wait", "closed", "billed"];
const fileLabel = (kind: string) => PLAN_SLOTS.find((p) => p.kind === kind)?.label ?? (kind === "quote_se" ? "ใบเสนอราคา / ประมาณการ (SE)" : "ไฟล์แนบ");

export function GtDetailScreen({ id }: { id: number }) {
  const [d, setD] = useState<GtDetail | null>(null);
  const [error, setError] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showQ, setShowQ] = useState(false);
  const load = useCallback(async () => {
    try { setD(await fetchGt(id)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [id]);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let live = true;
    const go = () => fetchGt(id).then((x) => { if (live) { setD(x); setError(""); } }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    void go(); const t = setInterval(() => void go(), 30000);
    return () => { live = false; clearInterval(t); };
  }, [id]);
  const run = async (action: string, body: Record<string, unknown> = {}) => {
    setBusy(true); setErr("");
    try { await gtAction(id, action, body); await load(); return true; } catch (e) { setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return false; } finally { setBusy(false); }
  };
  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!d) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  const { item: it, caps, role } = d;
  const waitFix = it.status === "returned";
  const due = ["waiting", "working"].includes(it.status) ? dueFrom(it.slaFrom ?? it.createdAt) : null;
  const left = due ? Math.ceil((due.getTime() - now) / 86400000) : null;
  const stepIdx = STEPS.indexOf(["rejected", "cancelled", "returned", "draft", "pending_shop"].includes(it.status) ? "waiting" : it.status === "sa_doing" ? "sa_wait" : it.status);
  const saRet = it.status === "working" ? [...d.returns].reverse().find((x) => x.by_role === "sa" && !x.fixed_at) : undefined;
  const rows: [string, string][] = [
    ["ร้าน", `${it.dealerName ?? ""} (${it.dealerCode})`], ["ลูกค้า", `${it.customerName} · ${it.customerPhone}`],
    ["ประเภทลูกค้า", it.custType === "hbf" ? `Home Builder Focus · ${it.hbfName}` : "ลูกค้าทั่วไป"], ["โครงการ", it.projectName ?? ""],
    ["สถานที่", sourceLine(it)], ["ลิงค์โลโคชั่น", it.mapLink ?? ""], ["ห่างจากทะเล", it.seaDist ?? ""], ["ภูมิประเทศ", it.terrain ?? ""],
    ["กระเบื้อง", it.tilePath.join(" › ") || "-"], ["บริการที่ต้องการ", it.services.join(", ")],
    ...([["บริการที่ใช้ (เฉพาะสินค้า)", it.svcProduct], ["บริการที่ใช้ (เหมามุง)", it.svcLump], ["บริการ Standard", it.svcLumpSub], ["บริการที่ใช้ (Solution)", it.svcSolution], ["Solar Cell", it.solar], ["วัสดุกันความร้อน", it.heat], ["ชนิดไม้เชิงชาย", it.fascia]] as [string, string | null][]).filter(([, v]) => v) as [string, string][],
    ["หมายเหตุ", it.note || "-"], ["ค่าทำแบบ", it.useCode ? `ใช้โค้ดส่วนลดฟรี ${it.code ?? ""} (฿0)` : `${baht(it.fee)} (วางบิลหลังจบงาน)`],
  ];
  const qd = quoteData({
    no: it.reqNo, date: it.createdAt, shopName: it.dealerName ?? it.dealerCode, tel: it.requesterPhone ?? "", email: it.requesterEmail ?? "", customerName: it.customerName ?? "",
    subdistrict: it.subdistrict ?? "", district: it.district ?? "", province: it.province ?? "", projectName: it.projectName ?? "", tilePath: it.tilePath,
    svcProduct: it.svcProduct, svcLump: it.svcLump, svcLumpSub: it.svcLumpSub, svcSolution: it.svcSolution, solar: it.solar, heat: it.heat, fascia: it.fascia,
    credit: it.useCode, fee: it.fee, discountNote: d.codeInfo ? codeNote({ code: it.code, system: d.codeInfo.system, org: d.codeInfo.org, decidedBy: d.codeInfo.decidedBy }) : undefined,
    approvedBy: it.approvedBy ?? undefined, approvedAt: it.approvedAt ?? undefined,
  });

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href="/app/gt" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <div className={cn(card, "p-4")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[14px] font-bold text-indigo-700">{it.reqNo}</span><Pill s={it.status} /><Money it={it} />
          {left !== null && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", left <= 1 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>ครบกำหนด {dTh(due!.toISOString())} ({left < 0 ? `เลย ${-left} วัน` : left === 0 ? "วันนี้" : `อีก ${left} วัน`})</span>}
          {it.isTest && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ข้อมูลทดสอบ</span>}
        </div>
        <p className="mt-1 text-[17px] font-bold">{it.customerName}</p>
        <p className="text-[12px] text-slate-500">{it.dealerName} · {it.projectName}</p>
        <div className="mt-3 flex items-center gap-1 text-[10.5px]">{STEPS.map((s, i) => <span key={s} className={cn("flex-1 rounded-lg px-2 py-1 text-center font-bold", i < stepIdx ? "bg-emerald-100 text-emerald-700" : i === stepIdx ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-400")}>{s === "sa_wait" && it.status === "sa_doing" ? STATUS_META.sa_doing.label : STATUS_META[s].label}</span>)}</div>
      </div>
      {err && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{err}</p>}
      <div className={cn(card, "p-3")}>
        <button onClick={() => setShowQ(!showQ)} className="flex w-full items-center justify-between text-[12.5px] font-bold text-slate-700"><span>ใบเสนอราคา / PO ที่ร้านอนุมัติ{it.approvedAt ? ` · ${dtTh(it.approvedAt)}` : ""}</span><Icon name={showQ ? "expand_less" : "expand_more"} /></button>
        {showQ && <div className="mt-2"><QuotationDoc d={qd} /><Link href={`/app/gt/${id}/po`} target="_blank" className="mt-2 inline-block text-[12px] font-bold text-sky-700 underline">เปิดหน้าพิมพ์ / บันทึกเป็น PDF</Link></div>}
      </div>
      <div className={cn(card, "flex flex-wrap items-center gap-x-5 gap-y-1 p-3 text-[12.5px]")}>
        <span className="font-bold text-slate-500">ผู้แจ้ง (ทีมขายร้าน)</span><span className="font-bold">{it.requesterName}</span>
        {it.requesterPhone && <a href={`tel:${it.requesterPhone}`} className="text-sky-700 underline">{it.requesterPhone}</a>}
        {it.requesterEmail && <a href={`mailto:${it.requesterEmail}`} className="text-sky-700 underline">{it.requesterEmail}</a>}
      </div>
      {saRet && <div className="rounded-2xl border border-orange-300 bg-orange-50/60 p-3 text-[12.5px] text-orange-900"><b>Sale Admin ตีกลับให้ SE ณุ แก้ไข</b> · {dtTh(saRet.created_at)}<br />“{saRet.note}”</div>}
      <ShopApprovalPanel d={d} busy={busy} run={run} />
      <ReturnHistory d={d} busy={busy} onCancel={() => void run("cancel")} />
      {caps.returnShop && <ReturnPanel busy={busy} onSend={(items, note) => run("return", { items, note })} />}
      {caps.accept && <AcceptPanel busy={busy} onAccept={() => void run("accept")} onReject={(reason) => run("reject", { reason })} />}
      {caps.complete && <CompletePanel d={d} busy={busy} onSend={(b) => run("complete", b)} />}
      {(caps.saDownload || caps.saClose) && <SaPanel d={d} busy={busy} run={run} />}
      {role !== "shop" && role !== "staff" && rudyState(it) !== "na" && <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 text-[12.5px] ring-1 ring-slate-200"><b className="text-slate-600">สถานะใน Rudy</b><RudyChip it={it} full /></div>}
      {(role === "bill" || caps.unbill) && <BillPanel d={d} busy={busy} run={run} />}
      {!caps.saDownload && !caps.saClose && it.rudyNo && ["sa_wait", "sa_doing", "closed", "billed"].includes(it.status) && role !== "shop" && role !== "staff" && (
        <div className={cn(card, "flex flex-wrap items-center gap-2 p-3 text-[12.5px]")}><b>เลข Rudy <span className="font-mono">{it.rudyNo}</span></b><RudyOpen it={it} />{it.seNote && <span className="w-full rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-900">หมายเหตุจาก SE ณุ: {it.seNote}</span>}</div>
      )}
      <FilesCard d={d} onLog={(note) => void gtAction(id, "docs_log", { note }).then(load)} />
      {(role === "shop" || role === "staff") && it.rudyNo && ["sa_wait", "sa_doing", "closed", "billed"].includes(it.status) && <div className={cn(card, "p-3 text-[12.5px]")}>ได้รับใบเสนอราคา / ประมาณการแล้ว · เลข Rudy <b className="font-mono">{it.rudyNo}</b>{it.seNote && <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900">หมายเหตุจาก SE ณุ: {it.seNote}</p>}</div>}
      {it.status === "rejected" && <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-[12.5px] text-rose-800">SE ณุ ปฏิเสธงานนี้ · เหตุผล: {it.rejectReason}{it.useCode && ` · คืนสิทธิ์ใช้โค้ด ${it.code} ให้ร้านแล้ว`}</p>}
      <div className={cn(card, "overflow-hidden")}>
        <table className="w-full text-[12.5px]"><tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-slate-100 first:border-0"><td className="w-[30%] bg-slate-50/60 px-4 py-2 align-top font-bold text-slate-500">{k}</td><td className="break-all px-4 py-2">{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer" className="text-sky-700 underline">{v}</a> : v || "-"}</td></tr>)}</tbody></table>
      </div>
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">ไทม์ไลน์</p>
        <ol className="mt-2 space-y-2">
          {d.events.map((e, i) => (
            <li key={i} className="flex gap-2 text-[12.5px]"><span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", e.tone === "ok" ? "bg-emerald-500" : e.tone === "warn" ? "bg-orange-500" : e.tone === "bad" ? "bg-rose-500" : "bg-slate-300")} />
              <span><b>{e.actor_name}</b> · {e.text}<span className="block text-[11px] text-slate-400">{dtTh(e.at)}</span></span></li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ShopApprovalPanel({ d, busy, run }: { d: GtDetail; busy: boolean; run: (action: string, body?: Record<string, unknown>) => Promise<boolean> }) {
  const [rej, setRej] = useState<string | null>(null);
  const { item: it, caps } = d;
  const mine = [...d.returns].reverse().find((x) => x.by_role === "shop" && !x.fixed_at);
  if (it.status === "pending_shop") {
    return (
      <div className={cn(card, "space-y-2 border-yellow-300 bg-yellow-50/70 p-4")}>
        <p className="text-[13px] font-bold text-yellow-900">{caps.shopApprove ? `พนักงาน ${it.requesterName ?? ""} ส่งใบแจ้งทำแบบมา · รอคุณอนุมัติใบเสนอราคา (PO)` : "รอผู้บริหารร้านอนุมัติใบเสนอราคา (PO)"}</p>
        <p className="text-[11.5px] text-slate-600">ยังไม่ส่งถึง SE ณุ และยังไม่นับ SLA จนกว่าจะอนุมัติ</p>
        {caps.shopApprove && (
          <div className="flex flex-wrap items-start gap-2">
            <Link href={`/app/gt/new?edit=${it.id}`} className={cn(btn, "bg-emerald-600 text-white")}><Icon name="fact_check" style={{ fontSize: 17 }} />ตรวจ / แก้ไข / อนุมัติ</Link>
            {rej === null ? <button disabled={busy} onClick={() => setRej("")} className={cn(btn, "bg-white text-orange-700 ring-1 ring-orange-200")}>ตีกลับให้พนักงานแก้ไข</button> : (
              <div className="w-full space-y-1.5">
                <textarea rows={2} value={rej} onChange={(e) => setRej(e.target.value)} placeholder="สิ่งที่ต้องแก้ไข (บังคับ)" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-orange-300" />
                <div className="flex gap-2">
                  <button disabled={busy || !rej.trim()} onClick={async () => { if (await run("shop_return", { note: rej.trim() })) setRej(null); }} className={cn(btn, "bg-orange-600 text-white")}>ส่งตีกลับ</button>
                  <button onClick={() => setRej(null)} className={cn(btn, "bg-slate-100 text-slate-600")}>ยกเลิก</button>
                </div>
              </div>
            )}
          </div>
        )}
        {caps.cancel && <button disabled={busy} onClick={() => void run("cancel")} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิกคำขอ</button>}
      </div>
    );
  }
  if (it.status === "draft") {
    return (
      <div className={cn(card, "space-y-2 border-orange-300 bg-orange-50/60 p-4")}>
        <p className="text-[13px] font-bold text-orange-900">ผู้บริหารร้านตีกลับ · ต้องแก้ไขก่อนส่งอนุมัติใหม่</p>
        {mine && <p className="text-[12.5px] text-slate-700">“{mine.note}” <span className="text-[11px] text-slate-400">· {mine.by_name} · {dtTh(mine.created_at)}</span></p>}
        <div className="flex flex-wrap gap-2">
          {caps.staffResubmit && <Link href={`/app/gt/new?edit=${it.id}`} className={cn(btn, "bg-orange-600 text-white")}><Icon name="edit" style={{ fontSize: 17 }} />แก้ไขและส่งอนุมัติใหม่</Link>}
          {caps.cancel && <button disabled={busy} onClick={() => void run("cancel")} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิกคำขอ</button>}
        </div>
      </div>
    );
  }
  return null;
}

function ReturnHistory({ d, busy, onCancel }: { d: GtDetail; busy: boolean; onCancel: () => void }) {
  const rs = d.returns.filter((x) => x.by_role === "se");
  if (!rs.length) return null;
  const waitFix = d.item.status === "returned";
  return (
    <div className={cn(card, "space-y-2 p-4", waitFix ? "border-orange-300 bg-orange-50/60" : "")}>
      <p className={cn("text-[13px] font-bold", waitFix ? "text-orange-900" : "text-slate-700")}>{waitFix ? `SE ณุ ตีกลับ — ร้านต้องแก้ไข / เพิ่มเติม (ครั้งที่ ${rs.length})` : `ประวัติการตีกลับ (${rs.length} ครั้ง)`}</p>
      {rs.map((x, i) => (
        <div key={x.id} className="rounded-xl bg-white/80 p-2.5 text-[12.5px] ring-1 ring-slate-100">
          <p className="text-[11px] text-slate-400">ครั้งที่ {i + 1} · {dtTh(x.created_at)}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{x.items.map((it) => <span key={it} className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800">{it}</span>)}</div>
          <p className="mt-1 text-slate-700">“{x.note}”</p>
          {x.fixed_at && <p className="mt-1 text-[11.5px] text-emerald-700">✓ ร้านแก้ไขแล้ว {dtTh(x.fixed_at)} · {x.fix_note}</p>}
        </div>
      ))}
      {waitFix && d.caps.resubmit && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Link href={`/app/gt/new?edit=${d.item.id}`} className={cn(btn, "bg-orange-600 text-white")}><Icon name="edit" style={{ fontSize: 17 }} />แก้ไขและส่งกลับ</Link>
          {d.caps.cancel && <button disabled={busy} onClick={onCancel} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิกคำขอ</button>}
        </div>
      )}
      {waitFix && !d.caps.resubmit && <p className="text-[11.5px] text-slate-500">รอร้านแก้ไขและส่งกลับ · หยุดนับ SLA</p>}
    </div>
  );
}

function AcceptPanel({ busy, onAccept, onReject }: { busy: boolean; onAccept: () => void; onReject: (reason: string) => Promise<boolean> }) {
  const [rej, setRej] = useState<string | null>(null);
  return (
    <div className={cn(card, "border-amber-200 bg-amber-50/60 p-4")}>
      <p className="text-[12.5px] text-amber-900">งานใหม่รอคุณรับ · รับแล้วร้านและ Area ได้แจ้งเตือนทันที</p>
      {rej === null ? (
        <div className="mt-2 flex gap-2">
          <button disabled={busy} onClick={onAccept} className={cn(btn, "bg-emerald-600 text-white")}><Icon name="front_hand" style={{ fontSize: 17 }} />รับงาน</button>
          <button disabled={busy} onClick={() => setRej("")} className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")}>ปฏิเสธ</button>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <input value={rej} onChange={(e) => setRej(e.target.value)} placeholder="เหตุผลที่ปฏิเสธ (บังคับ) เช่น ข้อมูลแบบไม่ครบ" className={inp} />
          <div className="flex gap-2"><button disabled={busy || !rej.trim()} onClick={() => void onReject(rej.trim())} className={cn(btn, "bg-rose-600 text-white")}>ยืนยันปฏิเสธ</button><button onClick={() => setRej(null)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิก</button></div>
        </div>
      )}
    </div>
  );
}

function ReturnPanel({ busy, onSend }: { busy: boolean; onSend: (items: string[], note: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  if (!open) return <button onClick={() => setOpen(true)} className={cn(btn, "bg-white text-orange-700 ring-1 ring-orange-200")}><Icon name="undo" style={{ fontSize: 17 }} />ข้อมูล / เอกสารไม่ครบหรือไม่ถูกต้อง → ตีกลับให้ร้านแก้ไข</button>;
  const tog = (x: string) => setItems((a) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]));
  const group = (title: string, list: string[]) => (
    <div><p className="text-[12px] font-bold text-slate-600">{title}</p>
      <div className="mt-1 flex flex-wrap gap-1.5">{list.map((x) => <button key={x} type="button" onClick={() => tog(x)} className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", items.includes(x) ? "bg-orange-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{items.includes(x) ? "☑ " : "☐ "}{x}</button>)}</div></div>
  );
  return (
    <div className={cn(card, "space-y-3 border-orange-200 bg-orange-50/50 p-4")}>
      <p className="text-[13px] font-bold text-orange-900">ตีกลับให้ร้านแก้ไข / เพิ่มเติม</p>
      {group("ข้อมูลที่ต้องแก้ไข", RET_DATA)}
      {group("เอกสารแนบที่ต้องเพิ่ม / เปลี่ยน", RET_DOCS)}
      <label className="block"><span className={lbl}>ระบุสิ่งที่ร้านต้องแก้ไขหรือเพิ่มเติม * (ร้านจะเห็นข้อความนี้)</span><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น เบอร์ลูกค้าไม่ครบ 10 หลัก / ขอแปลนพื้นชั้น 2 เพิ่ม / ไฟล์แนบเป็นแบบของโครงการอื่น" className={inp} /></label>
      <div className="flex gap-2">
        <button disabled={busy || !items.length || !note.trim()} onClick={async () => { if (await onSend(items, note.trim())) setOpen(false); }} className={cn(btn, "bg-orange-600 text-white")}><Icon name="undo" style={{ fontSize: 17 }} />ส่งกลับให้ร้าน</button>
        <button onClick={() => setOpen(false)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิก</button>
      </div>
      <p className="text-[11px] text-slate-500">ระหว่างรอร้านแก้ไข งานนี้หยุดนับ SLA · เมื่อร้านส่งกลับมาแล้วเริ่มนับ 5 วันทำการใหม่ · โค้ดส่วนลด (ถ้ามี) ยังผูกกับงานนี้ ไม่ถูกคืน</p>
    </div>
  );
}

function CompletePanel({ d, busy, onSend }: { d: GtDetail; busy: boolean; onSend: (b: Record<string, unknown>) => Promise<boolean> }) {
  const it = d.item;
  const oldQuote = d.files.find((f) => f.kind === "quote_se");
  const [rudy, setRudy] = useState(it.rudyNo ?? "");
  const [link, setLink] = useState(it.rudyLink ?? "");
  const [file, setFile] = useState<UploadedGtFile | null>(null);
  const [note, setNote] = useState(it.seNote ?? "");
  const [up, setUp] = useState(false);
  const [msg, setMsg] = useState("");
  const linkOk = RUDY_RE.test(normRudy(link));
  const rudyOk = /^RD\d{6,}$/.test(rudy.trim());
  return (
    <div className={cn(card, "border-sky-200 p-4")}>
      <p className="text-[13px] font-bold">ทำแบบเสร็จ → กรอกข้อมูลส่งต่อ</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label><span className={lbl}>เลข Rudy (Project) *</span><input value={rudy} onChange={(e) => setRudy(e.target.value.toUpperCase())} placeholder="RD2569…" className={cn(inp, "font-mono")} />{rudy && !rudyOk && <span className="mt-1 block text-[11px] text-amber-700">เลข Rudy ต้องขึ้นต้น RD ตามด้วยตัวเลข</span>}</label>
        <label><span className={lbl}>ลิงก์งานใน Rudy *</span><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="roof.merudy.com/#/detached_house/279893/detail" className={cn(inp, "font-mono text-[12px]")} /><span className="mt-1 block text-[11px] text-slate-400">คัดลอกจากแถบที่อยู่ (URL) ของหน้างานใน Rudy · Job ID บนหน้านั้นต้องตรงกับเลข RD</span>{link.trim() && !linkOk && <span className="mt-1 block text-[11px] text-rose-600">ไม่ใช่ลิงก์งาน Rudy (ต้องขึ้นต้น roof.merudy.com/#/…/เลขงาน/detail)</span>}<button type="button" onClick={() => { navigator.clipboard?.readText().then((v) => setLink(v)).catch(() => undefined); }} className="mt-1 text-[11.5px] font-bold text-sky-700 underline">วางจากคลิปบอร์ด</button></label>
        <div className="sm:col-span-2"><span className={lbl}>แนบใบเสนอราคา / ประมาณการ *</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-[12px] text-slate-600"><Icon name="attach_file" style={{ fontSize: 16 }} />{up ? "กำลังอัปโหลด…" : file?.name ?? oldQuote?.name ?? "เลือกไฟล์"}
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setUp(true); setMsg(""); try { setFile(await uploadGtFile(f, "quote_se")); } catch (x) { setMsg(x instanceof Error ? x.message : "อัปโหลดไม่สำเร็จ"); } setUp(false); e.target.value = ""; }} /></label>
            {oldQuote && !file && <span className="text-[11px] text-slate-400">ใช้ไฟล์เดิม หรือเลือกไฟล์ใหม่เพื่อแทนที่</span>}
          </div>
        </div>
        <label className="sm:col-span-2"><span className={lbl}>หมายเหตุ (ไม่บังคับ) · เช่น จุดที่อยากให้ร้านเน้นย้ำกับลูกค้า</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ข้อความนี้จะแสดงให้ร้านและ Sale Admin เห็นพร้อมไฟล์ใบเสนอราคา" className={inp} /></label>
      </div>
      {msg && <p className="mt-2 text-[12px] text-rose-700">{msg}</p>}
      <button disabled={busy || up || !rudyOk || !linkOk || !(file || oldQuote)} onClick={() => void onSend({ rudyNo: rudy.trim(), rudyLink: normRudy(link), seNote: note.trim(), file })} className={cn(btn, "mt-3 bg-sky-600 text-white")}><Icon name="send" style={{ fontSize: 17 }} />ส่งใบเสนอราคาให้ร้าน + ส่งต่อ Sale Admin</button>
    </div>
  );
}

/** ดาวน์โหลดทีละไฟล์ต่อกัน (ไม่ต้องสร้างไฟล์รวมฝั่งเซิร์ฟเวอร์) */
function downloadAll(files: GtFile[]) {
  files.forEach((f, i) => setTimeout(() => { const a = document.createElement("a"); a.href = gtFileUrl(f.id, true); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }, i * 700));
}
function FilesCard({ d, onLog }: { d: GtDetail; onLog: (note: string) => void }) {
  const it = d.item;
  const [msg, setMsg] = useState("");
  const quote = d.files.filter((f) => f.kind === "quote_se");
  const plans = d.files.filter((f) => f.kind !== "quote_se");
  const all = [...quote, ...plans];
  const row = (n: string, f: GtFile) => (
    <div key={f.id} className="flex items-center gap-2.5 rounded-xl bg-white p-2.5 ring-1 ring-slate-200">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pink-50 text-[12px] font-bold text-pink-700">{n}</span>
      <div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-bold">{f.name}</p><p className="truncate text-[11px] text-slate-500">{fileLabel(f.kind)}{f.kind === "quote_se" && it.rudyNo ? ` · เลข Rudy ${it.rudyNo}` : ""}</p></div>
      <a href={gtFileUrl(f.id)} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold text-slate-600">เปิดดู</a>
      <a href={gtFileUrl(f.id, true)} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11.5px] font-bold text-white">ดาวน์โหลด</a>
    </div>
  );
  if (!all.length && d.role === "shop") return null;
  return (
    <div className={cn(card, "space-y-2.5 p-4", ["bill", "sa"].includes(d.role) ? "border-pink-200" : "")}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[13px] font-bold">เอกสารของงานนี้</p>
        <Link href={`/app/gt/${it.id}/po`} target="_blank" className={cn(btn, "ml-auto bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="print" style={{ fontSize: 16 }} />ใบ PO (พิมพ์ / บันทึก PDF)</Link>
        {all.length > 1 && <button onClick={() => { downloadAll(all); if (d.role === "bill") onLog("ชุดเอกสารทั้งหมด"); setMsg(`กำลังดาวน์โหลด ${all.length} ไฟล์`); }} className={cn(btn, "bg-pink-600 text-white")}><Icon name="download" style={{ fontSize: 16 }} />ดาวน์โหลดทั้งหมด ({all.length})</button>}
      </div>
      {msg && <p className="text-[11.5px] text-emerald-700">✓ {msg}</p>}
      {all.map((f, i) => row(String(i + 1), f))}
      {!all.length && <p className="text-[12px] text-slate-400">ยังไม่มีไฟล์แนบ</p>}
      {["bill", "sa"].includes(d.role) && <p className="text-[11px] text-slate-400">ทุกการดาวน์โหลดถูกบันทึกในไทม์ไลน์ของงาน</p>}
    </div>
  );
}

function SaPanel({ d, busy, run }: { d: GtDetail; busy: boolean; run: (a: string, b?: Record<string, unknown>) => Promise<boolean> }) {
  const it = d.item;
  const doing = it.status === "sa_doing";
  const [close, setClose] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const [okc, setOkc] = useState(false);
  const [back, setBack] = useState<string | null>(null);
  const age = it.dlAt ? ageDays(it.dlAt) : 0;
  const quote = d.files.filter((f) => f.kind === "quote_se");
  const download = async () => {
    // เปิดไฟล์ของ SE ทีละไฟล์ + บันทึกสถานะ "ดาวน์โหลดแล้ว"
    if (await run("sa_download")) downloadAll(quote);
  };
  return (
    <div className={cn(card, "space-y-3 border-violet-200 p-4")}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[13px] font-bold">{doing ? "ดาวน์โหลดแล้ว · กำลังทำใน Rudy" : "ตรวจเอกสาร → ดาวน์โหลดชุดเอกสาร"}</p>
        {doing && it.dlAt && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", age > 2 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>ดาวน์โหลดเมื่อ {dtTh(it.dlAt)} · ค้าง {age} วัน{age > 2 ? " (เกิน 2 วัน)" : ""}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]"><b>เลข Rudy <span className="font-mono">{it.rudyNo}</span></b><RudyOpen it={it} />{it.seNote && <span className="w-full rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] text-amber-900">หมายเหตุจาก SE ณุ: {it.seNote}</span>}</div>
      <p className="text-[11.5px] text-slate-500">ชุดเอกสารสำหรับแนบใน Rudy: ใบ PO ค่าทำแบบ (กดปุ่ม “ใบ PO” ในการ์ดเอกสารด้านล่างเพื่อพิมพ์ / บันทึก PDF) + ไฟล์ที่ SE ณุ แนบ · ไฟล์แบบแปลนจากร้านเปิดดูอ้างอิงได้ในการ์ดเดียวกัน</p>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={busy} onClick={() => void download()} className={cn(btn, "bg-violet-600 text-white")}><Icon name="download" style={{ fontSize: 17 }} />{doing ? "ดาวน์โหลดไฟล์ของ SE อีกครั้ง" : "ตรวจแล้ว · ดาวน์โหลดไฟล์ของ SE"}</button>
        {back === null && <button onClick={() => setBack("")} className={cn(btn, "bg-white text-orange-700 ring-1 ring-orange-200")}><Icon name="undo" style={{ fontSize: 17 }} />เอกสารมีปัญหา → ตีกลับให้ SE ณุ</button>}
      </div>
      {!doing && <p className="text-[11.5px] text-slate-500">เมื่อกดดาวน์โหลด สถานะเปลี่ยนเป็น “ดาวน์โหลดแล้ว · กำลังทำใน Rudy” อัตโนมัติ และปิดขายได้หลังจากนั้น</p>}
      {back !== null && (
        <div className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/60 p-3">
          <label className="block"><span className={lbl}>ระบุสิ่งที่ SE ณุ ต้องแก้ไข / เพิ่มเติม *</span><textarea rows={2} value={back} onChange={(e) => setBack(e.target.value)} placeholder="เช่น เลข Rudy ไม่ตรงกับโครงการ / ไฟล์ใบเสนอราคาเป็นของงานอื่น" className={inp} /></label>
          <div className="flex gap-2"><button disabled={busy || !back.trim()} onClick={async () => { if (await run("sa_return", { note: back.trim() })) setBack(null); }} className={cn(btn, "bg-orange-600 text-white")}>ส่งกลับให้ SE ณุ</button><button onClick={() => setBack(null)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิก</button></div>
        </div>
      )}
      {doing && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <p className="text-[12.5px] font-bold">แนบเอกสารใน Rudy และปิดขายแล้ว → บันทึกวันที่ปิดขาย</p>
          <div className="flex flex-wrap items-end gap-2">
            <label><span className={lbl}>วันที่ปิดขายใน Rudy *</span><input type="date" value={close} onChange={(e) => setClose(e.target.value)} className={inp} /></label>
            <label className="flex items-center gap-1.5 pb-2 text-[12px]"><input type="checkbox" checked={okc} onChange={(e) => setOkc(e.target.checked)} />ยืนยันว่าแนบเอกสารและปิดขายใน Rudy แล้ว</label>
          </div>
          <button disabled={busy || !close || !okc} onClick={() => void run("sa_close", { closeDate: close, confirm: true })} className={cn(btn, "bg-violet-600 text-white")}>บันทึกวันปิดขาย · จบงาน</button>
        </div>
      )}
    </div>
  );
}

function BillPanel({ d, busy, run }: { d: GtDetail; busy: boolean; run: (a: string, b?: Record<string, unknown>) => Promise<boolean> }) {
  const it = d.item;
  const [date, setDate] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const [no, setNo] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  if (it.status !== "closed" && it.status !== "billed") return null;
  if (it.useCode) return <div className={cn(card, "p-3 text-[12.5px] text-emerald-800")}>ไม่ต้องวางบิล · งานนี้ใช้โค้ดส่วนลดฟรี {it.code}</div>;
  return (
    <div className={cn(card, "space-y-2.5 border-pink-200 p-4")}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[13px] font-bold">สถานะวางบิล</p>
        <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", it.status === "billed" ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-800")}>{it.status === "billed" ? "วางบิลแล้ว" : "ยังไม่วางบิล"}</span>
        {it.status === "billed" && <span className="text-[11.5px] text-slate-500">วางบิล {it.billedAt ? dTh(it.billedAt) : "-"}{it.billNo ? ` · เลขที่ ${it.billNo}` : ""} · โดย {it.billedByName ?? "-"}</span>}
      </div>
      {d.caps.bill && (
        <div className="flex flex-wrap items-end gap-2">
          <label><span className={lbl}>วันที่วางบิล</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inp} /></label>
          <label><span className={lbl}>เลขที่เอกสารวางบิล (ไม่บังคับ)</span><input value={no} onChange={(e) => setNo(e.target.value)} placeholder="เช่น INV-2612-005" className={cn(inp, "w-56")} /></label>
          <button disabled={busy || !date} onClick={() => void run("bill", { billedDate: date, billNo: no.trim() })} className={cn(btn, "bg-pink-600 text-white")}>ทำเครื่องหมายวางบิลแล้ว · {baht(it.fee)}</button>
        </div>
      )}
      {d.caps.unbill && (undo === null ? <button onClick={() => setUndo("")} className="text-[12px] text-slate-500 underline">ยกเลิกการวางบิล (บันทึกผิด)</button> : (
        <div className="flex flex-wrap items-center gap-2">
          <input value={undo} onChange={(e) => setUndo(e.target.value)} placeholder="เหตุผล (บังคับ)" className={cn(inp, "mt-0 w-72")} />
          <button disabled={busy || !undo.trim()} onClick={async () => { if (await run("unbill", { reason: undo.trim() })) setUndo(null); }} className={cn(btn, "bg-rose-600 text-white")}>ยืนยันยกเลิก</button>
          <button onClick={() => setUndo(null)} className="text-[12px] text-slate-500 underline">ปิด</button>
        </div>
      ))}
    </div>
  );
}
export type { GtItem, GtReturn };
