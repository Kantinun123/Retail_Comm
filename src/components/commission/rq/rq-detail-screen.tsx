"use client";
/* รายละเอียดใบเบิก + การกระทำตามบทบาท (อนุมัติ / จัดส่งพร้อมหลักฐาน / ยืนยันรับ) */
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { KIND_LABEL, dtTh, fetchRq, fetchRqSkus, rqAction, rqFileUrl, uploadRqFile, type RqDetail, type RqDetailLine, type RqSku, type UploadedRqFile } from "@/lib/commission/rq-store";
import { Icon, Pill, Stepper, btn, card, inp } from "./rq-ui";
import { BuyPanels } from "./rq-buy-panels";

function ShipPanel({ d, skus, busy, onShip, onNone, onClose }: { d: RqDetail; skus: Record<string, RqSku>; busy: boolean; onShip: (q: Record<string, number>, tracking: string, files: UploadedRqFile[]) => Promise<boolean>; onNone: () => Promise<boolean>; onClose: () => Promise<boolean> }) {
  const open = d.lines.filter((l) => l.qty - l.sent > 0);
  const [q, setQ] = useState<Record<string, number>>(() => {
    const left: Record<string, number> = {};
    return Object.fromEntries(open.map((l) => { const a = Math.max(0, (skus[l.sku]?.available ?? 0) - (left[l.sku] ?? 0)); const n = Math.min(l.qty - l.sent, a); left[l.sku] = (left[l.sku] ?? 0) + n; return [String(l.id), n]; }));
  });
  const [tracking, setTracking] = useState("");
  const [files, setFiles] = useState<{ up: UploadedRqFile; url: string }[]>([]);
  const [upBusy, setUpBusy] = useState(false);
  const [err, setErr] = useState("");
  const total = Object.values(q).reduce((a, b) => a + b, 0);
  const post = d.item.ship_method === "ส่งพัสดุ";
  const short = open.filter((l) => (q[String(l.id)] ?? 0) < l.qty - l.sent);
  const needTrack = post && !tracking.trim();
  const add = async (fl: FileList | null) => {
    if (!fl) return;
    setUpBusy(true); setErr("");
    for (const f of Array.from(fl).slice(0, 3 - files.length)) {
      try { const up = await uploadRqFile(f); setFiles((x) => [...x, { up, url: URL.createObjectURL(f) }]); } catch (e) { setErr(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    }
    setUpBusy(false);
  };
  return (
    <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
      <p className="text-[12.5px] font-bold text-sky-900">จัดส่ง · กรอกจำนวนที่ส่งครั้งนี้ (ค่าเริ่มต้น = เท่าที่มีในสต็อกพร้อมเบิก)</p>
      {open.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="min-w-0 flex-1">{l.name}{l.who ? ` · ${l.who}` : ""} <span className="text-slate-400">· ค้าง {l.qty - l.sent} · พร้อมเบิก {Math.max(0, skus[l.sku]?.available ?? 0)}</span></span>
          <Stepper value={q[String(l.id)] ?? 0} max={l.qty - l.sent} onChange={(n) => setQ((x) => ({ ...x, [String(l.id)]: n }))} />
        </div>
      ))}
      {short.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-[12px] text-amber-800">ส่งไม่ครบ: {short.map((l) => `${l.name} ขาด ${l.qty - l.sent - (q[String(l.id)] ?? 0)}`).join(", ")} · จะเป็น “ค้างส่ง” (backorder) รอส่งเมื่อของเข้า · แนะนำแนบรูปของที่ส่งรอบนี้</p>}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-[12.5px] font-bold text-slate-700">หลักฐานการส่ง</p>
        {post ? <label className="block text-[11.5px] font-bold text-slate-500">เลขพัสดุ *<input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="เช่น TH0123456789" className={cn(inp, "mt-1 font-mono")} /></label>
          : <p className="text-[11.5px] text-slate-500">รับเอง: ไม่บังคับ · ผู้เบิกกด “ได้รับสินค้าแล้ว” ในแอปเป็นหลักฐานหลัก แนบรูปได้ถ้าต้องการเก็บ</p>}
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f, i) => (
            <span key={i} className="relative inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt="หลักฐานการส่ง" className="h-14 w-14 rounded-lg object-cover ring-1 ring-slate-200" />
              <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-slate-800 text-[11px] font-bold text-white">×</button>
            </span>
          ))}
          {files.length < 3 && (
            <label className={cn(btn, "cursor-pointer bg-white !px-3 text-slate-700 ring-1 ring-slate-200")}>
              <Icon name="photo_camera" style={{ fontSize: 17 }} />{upBusy ? "กำลังอัปโหลด…" : `แนบรูป (${files.length}/3)`}
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <p className="text-[11px] text-slate-400">ถ่ายรูปกล่องรวมที่ติดป้ายชื่อโค้ช/ร้านก็พอ ไม่ต้องถ่ายทีละชิ้น · รูปถูกย่อก่อนอัปโหลดและเก็บเป็นไฟล์ส่วนตัว</p>
      </div>
      {err && <p className="text-[12px] text-rose-600">{err}</p>}
      {needTrack && total > 0 && <p className="text-[11.5px] font-bold text-rose-600">กรอกเลขพัสดุก่อนกดส่งมอบ</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || upBusy || total === 0 || needTrack} onClick={() => void onShip(q, tracking.trim(), files.map((f) => f.up))} className={cn(btn, "bg-sky-600 text-white")}><Icon name="local_shipping" style={{ fontSize: 17 }} />ส่งมอบสินค้า ({total})</button>
        {d.caps.none && <button disabled={busy} onClick={() => void onNone()} className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")}>สินค้าไม่พอ/ไม่มีสินค้า (จบงาน)</button>}
        {d.caps.closeShort && <button disabled={busy} onClick={() => void onClose()} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ปิดส่วนที่ค้าง (จบงาน)</button>}
      </div>
    </div>
  );
}

export function RqDetailScreen({ id }: { id: number }) {
  const [d, setD] = useState<RqDetail | null>(null);
  const [skus, setSkus] = useState<Record<string, RqSku>>({});
  const [error, setError] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rej, setRej] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([fetchRq(id), fetchRqSkus().catch(() => null)]).then(([x, s]) => { if (!live) return; setD(x); setError(""); if (s) setSkus(Object.fromEntries(s.skus.map((k) => [k.id, k]))); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, [id, reload]);
  const run = async (action: string, body: Record<string, unknown> = {}) => {
    setBusy(true); setErr("");
    try { await rqAction(id, action, body); setReload((n) => n + 1); return true; } catch (e) { setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return false; } finally { setBusy(false); }
  };
  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!d) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  const { item: it, caps, role } = d;
  const photosOf = (eventId: number) => d.files.filter((f) => f.event_id === eventId);
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href="/app/rq" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <div className={cn(card, "p-4")}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[13px] font-bold text-indigo-700">{it.req_no}</span><Pill s={it.status} />
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">{KIND_LABEL[it.kind]}</span>
          {it.is_test && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ทดสอบ</span>}
        </div>
        <p className="mt-1 text-[16px] font-bold">{it.store_label ?? "-"}</p>
        <p className="text-[12px] text-slate-500">{it.requester_name}{it.central_unit ? ` · ${it.central_unit}` : ""} · {it.ship_method} · “{it.purpose}” · {dtTh(it.created_at)}</p>
        {it.tracking && <p className="mt-1 text-[12px]">เลขพัสดุ <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold">{it.tracking}</span></p>}
        {it.reject_note && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">เหตุผลที่ไม่อนุมัติ: {it.reject_note}</p>}
      </div>
      {err && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{err}</p>}
      {it.kind === "buy" && <BuyPanels key={`${it.status}-${it.updated_at}`} d={d} busy={busy} run={run} />}
      <div className={cn(card, "overflow-hidden", it.kind === "buy" && role === "dealer" && "hidden")}>
        <table className="w-full text-[12.5px]">
          <thead><tr className="bg-slate-50 text-left text-[11px] text-slate-500"><th className="px-3 py-1.5">สินค้า</th><th className="px-3 py-1.5 text-right">ขอ</th><th className="px-3 py-1.5 text-right">ส่งแล้ว</th>{role === "admin" && <th className="px-3 py-1.5 text-right">พร้อมเบิก</th>}</tr></thead>
          <tbody>{d.lines.map((l: RqDetailLine) => (
            <tr key={l.id} className="border-t border-slate-100"><td className="px-3 py-1.5">{l.name}{l.who && <span className="ml-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">{l.who}</span>}</td><td className="px-3 py-1.5 text-right font-bold">{l.qty}</td>
              <td className={cn("px-3 py-1.5 text-right", l.sent < l.qty && l.sent > 0 && "font-bold text-orange-600")}>{l.sent}</td>
              {role === "admin" && <td className={cn("px-3 py-1.5 text-right font-bold", (skus[l.sku]?.available ?? 0) < l.qty - l.sent ? "text-rose-600" : "text-emerald-600")}>{Math.max(0, skus[l.sku]?.available ?? 0)}</td>}</tr>
          ))}</tbody>
        </table>
      </div>
      {caps.approve && (
        <div className={cn(card, "space-y-2 border-amber-200 p-4")}>
          <p className="text-[13px] font-bold">อนุมัติใบเบิกนี้ไหม</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => void run("approve")} className={cn(btn, "bg-emerald-600 text-white")}><Icon name="check_circle" style={{ fontSize: 17 }} />อนุมัติเบิก</button>
            <button disabled={busy} onClick={() => setRej(rej === null ? "" : null)} className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")}>ไม่อนุมัติ</button>
          </div>
          {rej !== null && <div className="space-y-1.5"><textarea rows={2} value={rej} onChange={(e) => setRej(e.target.value)} placeholder="เหตุผลที่ไม่อนุมัติ (บังคับ)" className={inp} /><button disabled={busy || !rej.trim()} onClick={() => void run("reject", { note: rej.trim() })} className={cn(btn, "bg-rose-600 text-white")}>ยืนยันไม่อนุมัติ</button></div>}
        </div>
      )}
      {caps.ship && <ShipPanel d={d} skus={skus} busy={busy} onShip={(q, tracking, files) => run("ship", { qtys: q, tracking, files })} onNone={() => run("none")} onClose={() => run("close_short")} />}
      {caps.receive && <button disabled={busy} onClick={() => void run("receive")} className={cn(btn, "w-full bg-emerald-600 py-2.5 text-white")}><Icon name="inventory" style={{ fontSize: 17 }} />ได้รับสินค้าแล้ว</button>}
      {caps.cancel && <button disabled={busy} onClick={() => void run("cancel")} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิกใบเบิก</button>}
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">ไทม์ไลน์</p>
        <ol className="mt-2 space-y-2">
          {d.events.map((e) => (
            <li key={e.id} className="flex gap-2 text-[12.5px]">
              <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", e.tone === "ok" ? "bg-emerald-500" : e.tone === "warn" ? "bg-orange-500" : e.tone === "bad" ? "bg-rose-500" : "bg-slate-300")} />
              <span><b>{e.actor_name}</b> · {e.text}<span className="block text-[11px] text-slate-400">{dtTh(e.at)}</span>
                {photosOf(e.id).length > 0 && <span className="mt-1 flex flex-wrap gap-1.5">{photosOf(e.id).map((f) => <a key={f.id} href={rqFileUrl(f.id)} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-indigo-700"><Icon name="image" style={{ fontSize: 14 }} className="mr-0.5 align-middle" />{f.kind === "slip" ? "สลิป" : f.kind === "receipt" ? "ใบเสร็จ" : "รูปหลักฐาน"} {f.name ?? ""}</a>)}</span>}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
