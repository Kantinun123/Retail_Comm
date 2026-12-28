"use client";
/* ชิ้นส่วน UI ร่วมของหน้าแจ้งทำแบบประมาณการ GT */
import { useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { STATUS_META, dTh, dtTh, type Status } from "@/lib/commission/gt-store";
import type { GtItem } from "@/lib/commission/gt-store";

export const card = "rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-14px_rgba(15,23,42,.18)]";
export const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-bold transition active:scale-[.98] disabled:opacity-40";
export const inp = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-rose-300";
export const lbl = "text-[11.5px] font-bold text-slate-500";

export function Pill({ s }: { s: Status }) {
  const m = STATUS_META[s];
  return <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap", m.cls)}>{m.label}</span>;
}
export function Money({ it }: { it: Pick<GtItem, "useCode" | "fee"> }) {
  return it.useCode ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">ใช้โค้ดฟรี</span> : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">฿{it.fee.toLocaleString("th-TH")}</span>;
}
export function Radio({ opts, value, onChange }: { opts: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mt-1 flex flex-wrap gap-2">
      {opts.map((o) => <button key={o} type="button" onClick={() => onChange(o)} className={cn("rounded-xl px-3 py-1.5 text-left text-[12px] font-bold", value === o ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{o}</button>)}
    </div>
  );
}
export function SubBox({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3"><p className="text-[12px] font-bold text-indigo-800">{title}</p>{children}</div>;
}
/** ช่องจำนวน: พิมพ์ได้ + ปุ่ม − / + */
export function Stepper({ value, onChange, min = 1, max = 20, className }: { value: number; onChange: (n: number) => void; min?: number; max?: number; className?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className={cn("mt-1 inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white", className)}>
      <button type="button" onClick={() => { setTxt(null); onChange(clamp(value - 1)); }} disabled={value <= min} className="px-3 py-2 text-[15px] font-bold text-slate-600 disabled:opacity-30">−</button>
      <input inputMode="numeric" value={txt ?? String(value)} onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); setTxt(d); if (d !== "") onChange(clamp(Number(d))); }} onBlur={() => setTxt(null)} onFocus={(e) => e.target.select()} className="w-14 border-x border-slate-200 py-2 text-center text-[13px] tabular-nums outline-none" />
      <button type="button" onClick={() => { setTxt(null); onChange(clamp(value + 1)); }} disabled={value >= max} className="px-3 py-2 text-[15px] font-bold text-slate-600 disabled:opacity-30">+</button>
    </div>
  );
}

/* ---------- Rudy: ปุ่มเปิดงาน + สถานะที่ sync เข้ามา (ใช้ตรวจเทียบ ไม่ปิดงานอัตโนมัติ) ---------- */
export function RudyOpen({ it, show = true }: { it: Pick<GtItem, "rudyNo" | "rudyLink">; show?: boolean }) {
  const [c, setC] = useState(false);
  if (!it.rudyNo || !show) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {it.rudyLink ? <a href={it.rudyLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11.5px] font-bold text-white" onClick={(e) => e.stopPropagation()}>เปิดใน Rudy ↗</a> : <span className="text-[11px] text-amber-700">ยังไม่มีลิงก์ Rudy</span>}
      <button type="button" onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(it.rudyNo ?? ""); setC(true); }} className="rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">{c ? "คัดลอกแล้ว" : "คัดลอกเลข RD"}</button>
    </span>
  );
}
export type RudyState = "na" | "pending" | "notfound" | "open_ok" | "open_warn" | "closed_ok" | "closed_diff" | "closed_early";
const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
export function rudyState(r: Pick<GtItem, "status" | "rudy" | "closeDate">): RudyState {
  if (!["sa_doing", "closed", "billed"].includes(r.status)) return "na";
  const s = r.rudy;
  if (!s) return "pending";
  if (!s.found) return "notfound";
  if (!s.closed) return r.status === "sa_doing" ? "open_ok" : "open_warn";
  if (r.status === "sa_doing") return "closed_early";
  return r.closeDate && s.closedDate && !sameDay(r.closeDate, s.closedDate) ? "closed_diff" : "closed_ok";
}
export const RUDY_WARN: RudyState[] = ["notfound", "open_warn", "closed_early", "closed_diff"];
export function RudyChip({ it, full }: { it: Pick<GtItem, "status" | "rudy" | "closeDate">; full?: boolean }) {
  const st = rudyState(it);
  if (st === "na") return null;
  const s = it.rudy;
  const m: Record<Exclude<RudyState, "na">, [string, string]> = {
    pending: ["รอข้อมูลจาก Rudy", "bg-slate-100 text-slate-600"],
    notfound: ["ไม่พบเลข RD นี้ใน Rudy", "bg-rose-100 text-rose-700"],
    open_ok: ["Rudy: ยังไม่ปิดขาย", "bg-fuchsia-50 text-fuchsia-700"],
    open_warn: ["Rudy ยังไม่ปิดขาย · แอปจบงานแล้ว (ควรตรวจ)", "bg-amber-100 text-amber-800"],
    closed_early: ["Rudy ปิดขายแล้ว · แอปยังไม่จบงาน (ให้ Sale Admin อัปเดต)", "bg-amber-100 text-amber-800"],
    closed_diff: [`Rudy ปิดขาย ${s?.closedDate ? dTh(s.closedDate) : "-"} ≠ แอป ${it.closeDate ? dTh(it.closeDate) : "-"}`, "bg-amber-100 text-amber-800"],
    closed_ok: [`Rudy ปิดขายแล้ว ${s?.closedDate ? dTh(s.closedDate) : ""}`, "bg-emerald-100 text-emerald-700"],
  };
  const [text, cls] = m[st];
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", cls)}>{text}</span>
      {full && <span className="text-[10.5px] text-slate-400">{s ? `ข้อมูลล่าสุด ${dtTh(s.syncedAt)}` : "ยังไม่มีข้อมูลจากรอบ sync"}</span>}
    </span>
  );
}
export const ageDays = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
export { Icon };
