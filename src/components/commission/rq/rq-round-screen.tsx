"use client";
/* รอบสั่งเสื้อโปโลประจำปี : SE ตอบไซส์ · โค้ชอนุมัติรายคน · Admin ตัดรอบสั่ง + Excel โรงงาน + สร้างใบจัดส่ง */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { RqPerson } from "@/lib/commission/rq-store";
import {
  ANSWER_META, fetchRound, roundAction, roundExcelUrl, sizesTotal,
  type AdminStore, type RoundAnswer, type RoundData, type RoundSku, type RoundStore, type SizeQty,
} from "@/lib/commission/rq-round-store";
import { Icon, btn, card, inp } from "./rq-ui";

const sizeName = (skus: RoundSku[], id: string) => { const s = skus.find((x) => x.id === id); return s ? `${s.gender === "หญิง" ? "หญิง" : "ชาย"} ${s.size}` : id; };
const summary = (skus: RoundSku[], s: SizeQty[]) => s.map((x) => `${sizeName(skus, x.sku)} ×${x.qty}`).join(" · ");

function SizePicker({ skus, value, onChange, max }: { skus: RoundSku[]; value: SizeQty[]; onChange: (v: SizeQty[]) => void; max: number }) {
  const qty = (id: string) => value.find((v) => v.sku === id)?.qty ?? 0;
  const total = sizesTotal(value);
  const set = (id: string, n: number) => onChange([...value.filter((v) => v.sku !== id), ...(n > 0 ? [{ sku: id, qty: n }] : [])]);
  return (
    <div className="space-y-2">
      {["ชาย", "หญิง"].map((g) => (
        <div key={g}>
          <p className="mb-1 text-[11.5px] font-bold text-slate-500">เสื้อ{g}</p>
          <div className="flex flex-wrap gap-1.5">
            {skus.filter((s) => s.gender === g).map((s) => {
              const n = qty(s.id);
              return (
                <div key={s.id} className={cn("w-[74px] rounded-xl border p-1.5 text-center", n > 0 ? "border-indigo-400 bg-indigo-50" : "border-slate-200 bg-white")}>
                  <p className="text-[12.5px] font-bold">{s.size}</p>
                  <div className="mt-1 flex items-center justify-between">
                    <button type="button" onClick={() => set(s.id, n - 1)} disabled={n === 0} className="h-6 w-6 rounded-lg bg-slate-100 font-bold disabled:opacity-30">−</button>
                    <span className="text-[13px] font-bold">{n}</span>
                    <button type="button" onClick={() => set(s.id, n + 1)} disabled={total >= max} className="h-6 w-6 rounded-lg bg-slate-100 font-bold disabled:opacity-30">+</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <p className={cn("text-[12px] font-bold", total === 0 ? "text-slate-400" : "text-indigo-700")}>เลือกแล้ว {total} / {max} ตัว</p>
    </div>
  );
}

function StatusPill({ a }: { a: RoundAnswer }) {
  const m = ANSWER_META[a.status];
  return <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", m.cls)}>{m.label}</span>;
}

function SeView({ d, reload }: { d: RoundData; reload: () => void }) {
  const [val, setVal] = useState<SizeQty[]>(d.answer?.sizes ?? []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const me = d.me as RqPerson | null | undefined;
  const a = d.answer;
  const locked = !!a && ["approved", "ordered", "distributed"].includes(a.status);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setMsg(""); try { await fn(); reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } setBusy(false); };
  if (!me || !me.canShirt) return <div className={cn(card, "p-4 text-[13px] text-slate-500")}>บัญชีนี้ไม่อยู่ในกลุ่มที่ได้โควตาเสื้อ</div>;
  return (
    <div className="space-y-3">
      <div className={cn(card, "space-y-1 p-4")}>
        <p className="text-[13px] font-bold">{me.name}{me.nickname ? ` (${me.nickname})` : ""}</p>
        <p className="text-[12.5px] text-slate-600">โควตาเสื้อฟรีปีนี้ {me.quota} ตัว{me.isNew ? " (พนักงานใหม่)" : ""} · ใช้ไปแล้ว {me.used} · เหลือ {me.remaining}</p>
        {a && <p className="pt-1"><StatusPill a={a} /></p>}
        {a?.note && <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">โค้ช: {a.note}</p>}
      </div>
      {locked ? (
        <div className={cn(card, "p-4 text-[13px]")}>ไซส์ที่ยืนยัน: <b>{summary(d.skus ?? [], a!.sizes)}</b><p className="mt-1 text-[12px] text-slate-400">ล็อกแล้ว แก้ไขไม่ได้ หากใส่ไม่ได้ให้แจ้งโค้ชขอเปลี่ยนไซส์</p></div>
      ) : d.round?.status !== "open" ? (
        <div className={cn(card, "p-4 text-[13px] text-slate-500")}>รอบนี้ปิดรับแล้ว</div>
      ) : (
        <div className={cn(card, "space-y-3 p-4")}>
          <p className="text-[13px] font-bold">เลือกไซส์ที่ต้องการ</p>
          <SizePicker skus={d.skus ?? []} value={val} onChange={setVal} max={a ? me.remaining : me.remaining} />
          {msg && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{msg}</p>}
          <div className="flex gap-2">
            <button disabled={busy || sizesTotal(val) === 0} onClick={() => void run(() => roundAction("answer", { sizes: val }))} className={cn(btn, "flex-1 bg-[#d32029] text-white")}><Icon name="send" style={{ fontSize: 17 }} />{a ? "บันทึกใหม่ · ส่งให้โค้ช" : "ส่งให้โค้ชอนุมัติ"}</button>
            {a?.status === "answered" && <button disabled={busy} onClick={() => void run(() => roundAction("withdraw"))} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ยกเลิกคำตอบ</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function CoachView({ d, reload, readOnly }: { d: RoundData; reload: () => void; readOnly: boolean }) {
  const stores = (d.stores ?? []) as RoundStore[];
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ rep: string; dealer: string; mode: "fill" | "later" | "skip" } | null>(null);
  const [val, setVal] = useState<SizeQty[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setMsg(""); try { await fn(); setEdit(null); setVal([]); setNote(""); reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } setBusy(false); };
  const skus = d.skus ?? [];
  const closed = d.round?.status !== "open";
  const miss = (p: RoundStore["people"][number]) => !p.answer || (p.answer.status === "answered" && p.answer.sizes.length === 0);
  return (
    <div className="space-y-2">
      {msg && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{msg}</p>}
      {stores.length === 0 && <div className={cn(card, "p-4 text-[13px] text-slate-500")}>ไม่พบร้านที่คุณดูแล</div>}
      {stores.map((s) => {
        const pending = s.people.filter((p) => p.answer?.status === "answered" && p.answer.sizes.length > 0).length;
        const missing = s.people.filter(miss).length;
        return (
          <div key={s.code} className={cn(card, "overflow-hidden")}>
            <button onClick={() => setOpen(open === s.code ? null : s.code)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
              <span className="min-w-0 flex-1 text-[13px] font-bold">{s.code} {s.name}</span>
              {missing > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">ยังไม่ตอบ {missing}</span>}
              {pending > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">รออนุมัติ {pending}</span>}
              <Icon name={open === s.code ? "expand_less" : "expand_more"} />
            </button>
            {open === s.code && (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {!readOnly && !closed && pending > 0 && <div className="bg-amber-50/60 px-4 py-2"><button disabled={busy} onClick={() => void run(() => roundAction("approve_all", { dealerCode: s.code }))} className={cn(btn, "bg-emerald-600 text-white")}><Icon name="done_all" style={{ fontSize: 17 }} />อนุมัติทุกคนที่ตอบแล้ว ({pending})</button></div>}
                {s.people.map((p) => {
                  const a = p.answer;
                  const editing = edit?.rep === p.repCode;
                  const locked = !!a && ["ordered", "distributed"].includes(a.status);
                  return (
                    <div key={p.repCode} className={cn("space-y-1.5 px-4 py-2.5", miss(p) && "bg-rose-50/60")}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 text-[13px] font-bold">{p.name}{p.nickname ? ` (${p.nickname})` : ""}<span className="ml-2 text-[11px] font-normal text-slate-400">โควตา {p.quota} · เหลือ {p.remaining}</span></span>
                        {a ? <StatusPill a={a} /> : <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">ยังไม่ตอบ</span>}
                      </div>
                      {a && a.sizes.length > 0 && <p className="text-[12.5px] text-slate-700">{summary(skus, a.sizes)}{a.answered_by_coach ? " · โค้ชกรอกแทน" : ""}</p>}
                      {a?.note && <p className="text-[12px] text-slate-500">เหตุผล: {a.note}</p>}
                      {!readOnly && !closed && !locked && !editing && (
                        <div className="flex flex-wrap gap-1.5">
                          {a?.status !== "approved" && a && a.sizes.length > 0 && <button disabled={busy} onClick={() => void run(() => roundAction("approve", { dealerCode: s.code, repCode: p.repCode }))} className={cn(btn, "!py-1 bg-emerald-600 text-white")}>อนุมัติ</button>}
                          <button onClick={() => { setEdit({ rep: p.repCode, dealer: s.code, mode: "fill" }); setVal(a?.sizes ?? []); }} className={cn(btn, "!py-1 bg-white text-slate-700 ring-1 ring-slate-200")}>{a?.sizes.length ? "แก้ไซส์" : "กรอกแทน"}</button>
                          <button onClick={() => { setEdit({ rep: p.repCode, dealer: s.code, mode: "later" }); setNote(""); }} className={cn(btn, "!py-1 bg-white text-sky-700 ring-1 ring-sky-200")}>ตามหลัง</button>
                          <button onClick={() => { setEdit({ rep: p.repCode, dealer: s.code, mode: "skip" }); setNote(""); }} className={cn(btn, "!py-1 bg-white text-slate-500 ring-1 ring-slate-200")}>ข้ามรอบนี้</button>
                        </div>
                      )}
                      {editing && edit.mode === "fill" && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <SizePicker skus={skus} value={val} onChange={setVal} max={a && ["answered", "approved"].includes(a.status) ? p.remaining + sizesTotal(a.sizes) : p.remaining} />
                          <div className="flex gap-2">
                            <button disabled={busy || sizesTotal(val) === 0} onClick={() => void run(() => roundAction("answer_for", { dealerCode: s.code, repCode: p.repCode, sizes: val }))} className={cn(btn, "bg-indigo-600 text-white")}>บันทึก (แล้วกดอนุมัติ)</button>
                            <button onClick={() => setEdit(null)} className={cn(btn, "bg-white ring-1 ring-slate-200")}>ยกเลิก</button>
                          </div>
                        </div>
                      )}
                      {editing && edit.mode !== "fill" && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={edit.mode === "later" ? "เหตุผล เช่น ยังไม่ผ่านทดลองงาน / ยังไม่วัดไซส์" : "เหตุผลที่ข้ามรอบนี้"} className={inp} />
                          <div className="flex gap-2">
                            <button disabled={busy || !note.trim()} onClick={() => void run(() => roundAction(edit.mode, { dealerCode: s.code, repCode: p.repCode, note }))} className={cn(btn, "bg-slate-800 text-white")}>{edit.mode === "later" ? "ตามหลัง" : "ข้ามรอบนี้"}</button>
                            <button onClick={() => setEdit(null)} className={cn(btn, "bg-white ring-1 ring-slate-200")}>ยกเลิก</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function AdminView({ d, reload }: { d: RoundData; reload: () => void }) {
  const r = d.round;
  const [title, setTitle] = useState("");
  const [cut, setCut] = useState(r?.final_cutoff ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setMsg(""); try { await fn(); reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); } setBusy(false); };
  const c = d.counts;
  const stores = (d.stores ?? []) as AdminStore[];
  if (!r || r.status === "closed") {
    return (
      <div className="space-y-3">
        {r && <div className={cn(card, "p-4 text-[13px] text-slate-600")}>รอบล่าสุด “{r.title}” ปิดแล้ว <button disabled={busy} onClick={() => void run(() => roundAction("reopen"))} className="ml-2 font-bold text-indigo-600">เปิดรอบเดิมอีกครั้ง</button></div>}
        <div className={cn(card, "space-y-3 p-4")}>
          <p className="text-[13px] font-bold">เปิดรอบสั่งเสื้อใหม่</p>
          <label className="block text-[11.5px] font-bold text-slate-500">ชื่อรอบ<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`รอบสั่งเสื้อโปโล ${new Date().getFullYear()}`} className={cn(inp, "mt-1")} /></label>
          <label className="block text-[11.5px] font-bold text-slate-500">วันปิดรอบสุดท้าย (ไม่บังคับ)<input type="date" value={cut} onChange={(e) => setCut(e.target.value)} className={cn(inp, "mt-1")} /></label>
          {msg && <p className="text-[12.5px] text-rose-700">{msg}</p>}
          <button disabled={busy} onClick={() => void run(() => roundAction("open", { title, finalCutoff: cut }))} className={cn(btn, "w-full bg-[#d32029] text-white")}>เปิดรอบ + แจ้ง SE และโค้ชทุกคน</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className={cn(card, "space-y-3 p-4")}>
        <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 text-[14px] font-bold">{r.title}</p><button disabled={busy} onClick={() => void run(() => roundAction("close"))} className={cn(btn, "!py-1 bg-white text-slate-600 ring-1 ring-slate-200")}>ปิดรอบ</button></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {([["ตอบแล้ว รออนุมัติ", c?.answered, "text-amber-700"], ["อนุมัติแล้ว", c?.approved, "text-emerald-700"], ["ตามหลัง", c?.later, "text-sky-700"], ["ข้ามรอบ", c?.skipped, "text-slate-500"], ["ตัดรอบแล้ว", c?.ordered, "text-violet-700"]] as const).map(([l, n, cl]) => (
            <div key={l} className="rounded-xl bg-slate-50 p-2.5 text-center"><p className={cn("text-[20px] font-bold", cl)}>{n ?? 0}</p><p className="text-[11px] text-slate-500">{l}</p></div>
          ))}
        </div>
        <p className="text-[12px] text-slate-500">พนักงานในเกณฑ์ {d.eligible ?? 0} คน · ยอดเสื้อที่ตอบ (ไม่รวมตามหลัง/ข้าม) {c?.qty ?? 0} ตัว</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11.5px] font-bold text-slate-500">วันปิดรอบสุดท้าย<input type="date" value={cut} onChange={(e) => setCut(e.target.value)} className={cn(inp, "mt-1 !w-auto")} /></label>
          <button disabled={busy} onClick={() => void run(() => roundAction("cutoff", { finalCutoff: cut }))} className={cn(btn, "bg-white ring-1 ring-slate-200")}>บันทึกวัน</button>
          <button disabled={busy || !c?.approved} onClick={() => { if (confirm(`ตัดรอบสั่ง: ${c?.approved} คนที่โค้ชอนุมัติแล้วจะถูกล็อก แก้ไม่ได้`)) void run(() => roundAction("cut")); }} className={cn(btn, "bg-indigo-600 text-white")}><Icon name="content_cut" style={{ fontSize: 17 }} />ตัดรอบสั่ง ({c?.approved ?? 0} คน)</button>
        </div>
        {msg && <p className="rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{msg}</p>}
      </div>
      {(d.batchInfo ?? []).length > 0 && (
        <div className={cn(card, "divide-y divide-slate-100")}>
          {(d.batchInfo ?? []).map((b) => (
            <div key={b.no} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <span className="min-w-0 flex-1 text-[13px]"><b>รอบสั่งที่ {b.no}{b.no > 1 ? " (มัดเสริม)" : ""}</b> · {b.people} คน · {b.qty} ตัว{b.distributed ? ` · สร้างใบจัดส่งแล้ว ${b.distributed}/${b.people}` : ""}</span>
              <a href={roundExcelUrl(b.no)} className={cn(btn, "!py-1 bg-white text-emerald-700 ring-1 ring-emerald-200")}><Icon name="download" style={{ fontSize: 17 }} />Excel โรงงาน</a>
              <button disabled={busy || b.distributed >= b.people} onClick={() => void run(() => roundAction("distribute", { batchNo: b.no }))} className={cn(btn, "!py-1 bg-slate-800 text-white")}>สร้างใบจัดส่ง</button>
            </div>
          ))}
        </div>
      )}
      <div className={cn(card, "overflow-x-auto")}>
        <table className="w-full text-[12.5px]">
          <thead><tr className="border-b border-slate-100 text-left text-[11px] text-slate-400"><th className="px-3 py-2">ร้าน</th><th className="px-2 text-right">คน</th><th className="px-2 text-right">รออนุมัติ</th><th className="px-2 text-right">อนุมัติ</th><th className="px-2 text-right">ตามหลัง/ข้าม</th><th className="px-2 text-right">ตัดรอบ</th></tr></thead>
          <tbody>
            {stores.map((s) => {
              const none = s.total - s.answered - s.approved - s.later - s.skipped - s.ordered;
              return <tr key={s.code} className="border-b border-slate-50"><td className="px-3 py-1.5">{s.code} {s.name}</td><td className="px-2 text-right">{s.total}</td><td className="px-2 text-right">{s.answered || ""}</td><td className="px-2 text-right">{s.approved || ""}</td><td className="px-2 text-right">{s.later + s.skipped || ""}</td><td className="px-2 text-right">{s.ordered || (none > 0 ? <span className="text-rose-500">ยังไม่ตอบ {none}</span> : "")}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RqRoundScreen() {
  const [d, setD] = useState<RoundData | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => { fetchRound().then(setD).catch((e) => setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ")); }, []);
  useEffect(() => {
    let live = true;
    fetchRound().then((r) => { if (live) setD(r); }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, []);
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href="/app/rq" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <h1 className="text-[20px] font-bold">รอบสั่งเสื้อโปโลประจำปี</h1>
      {err && <div className={cn(card, "p-4 text-[13px] text-rose-700")}>{err}</div>}
      {!d && !err && <div className={cn(card, "p-4 text-[13px] text-slate-400")}>กำลังโหลด…</div>}
      {d && !d.enabled && <div className={cn(card, "p-4 text-[13px] text-slate-500")}>ยังไม่เปิดใช้งาน</div>}
      {d?.enabled && d.role === "admin" && <AdminView d={d} reload={load} />}
      {d?.enabled && d.role !== "admin" && !d.round && <div className={cn(card, "p-4 text-[13px] text-slate-500")}>ตอนนี้ยังไม่มีรอบสั่งเสื้อที่เปิดอยู่</div>}
      {d?.enabled && d.round && d.role === "se" && <>{d.round.final_cutoff && <p className="text-[12.5px] text-slate-500">ปิดรอบสุดท้าย {d.round.final_cutoff}</p>}<SeView key={d.answer?.status ?? "none"} d={d} reload={load} /></>}
      {d?.enabled && d.round && (d.role === "coach" || d.role === "area") && <>{d.round.final_cutoff && <p className="text-[12.5px] text-slate-500">ปิดรอบสุดท้าย {d.round.final_cutoff}</p>}{d.role === "area" && <p className="rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-500">Area ดูเพื่อทราบ · โค้ชเป็นผู้อนุมัติ</p>}<CoachView d={d} reload={load} readOnly={d.role === "area"} /></>}
    </div>
  );
}
