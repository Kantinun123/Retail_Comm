"use client";
/* ชิ้นส่วนหน้าจอกลางของเบิกอุปกรณ์ */
import { cn } from "@/lib/utils";
import { Icon } from "../icon";
import { STATUS_META, type RqStatus } from "@/lib/commission/rq-store";

export const card = "rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-14px_rgba(15,23,42,.18)]";
export const btn = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[12.5px] font-bold transition active:scale-[.98] disabled:opacity-40";
export const inp = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-indigo-300";
export const tab = (on: boolean) => cn("rounded-lg px-3 py-1.5 text-[12.5px] font-bold", on ? "bg-indigo-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200");
export { Icon };

export function Pill({ s }: { s: RqStatus }) {
  const m = STATUS_META[s];
  return <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", m.cls)}>{m.label}</span>;
}

export function Stepper({ value, onChange, max }: { value: number; onChange: (n: number) => void; max?: number }) {
  const set = (n: number) => onChange(Math.max(0, Math.min(max ?? 9999, Math.floor(n) || 0)));
  return (
    <span className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button type="button" onClick={() => set(value - 1)} className="px-2.5 py-1.5 text-[14px] font-bold text-slate-500 hover:bg-slate-50">−</button>
      <input value={value} onChange={(e) => set(Number(e.target.value))} inputMode="numeric" className="w-12 border-x border-slate-200 py-1.5 text-center text-[13px] font-bold outline-none" />
      <button type="button" onClick={() => set(value + 1)} className="px-2.5 py-1.5 text-[14px] font-bold text-slate-500 hover:bg-slate-50">+</button>
    </span>
  );
}
