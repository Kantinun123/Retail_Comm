"use client";
import type { ReactNode } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

export const glass = "rounded-2xl border border-slate-200/70 bg-white/90 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-14px_rgba(15,23,42,.18)]";
export type Tone = "red" | "amber" | "green" | "gray";
export const TONE: Record<Tone, { dot: string; chip: string; text: string; bar: string }> = {
  red: { dot: "bg-rose-500", chip: "bg-rose-50 text-rose-700 border-rose-100", text: "text-rose-600", bar: "bg-rose-500" },
  amber: { dot: "bg-amber-400", chip: "bg-amber-50 text-amber-700 border-amber-100", text: "text-amber-600", bar: "bg-amber-400" },
  green: { dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-700 border-emerald-100", text: "text-emerald-600", bar: "bg-emerald-500" },
  gray: { dot: "bg-slate-300", chip: "bg-slate-50 text-slate-500 border-slate-100", text: "text-slate-500", bar: "bg-slate-300" },
};
export const num = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("th-TH"));
export function baht(n: number) {
  if (Math.abs(n) >= 1e6) return `฿${(n / 1e6).toLocaleString("th-TH", { maximumFractionDigits: 2 })} ล้าน`;
  if (Math.abs(n) >= 1e4) return `฿${(n / 1e3).toLocaleString("th-TH", { maximumFractionDigits: 0 })}K`;
  return `฿${Math.round(n).toLocaleString("th-TH")}`;
}
/** % ถึงเป้าเทียบกับ % ของเดือนที่ผ่านไป */
export function paceTone(pct: number | null, monthPct: number): Tone {
  if (pct === null) return "gray";
  if (pct >= monthPct) return "green";
  if (pct >= monthPct * 0.8) return "amber";
  return "red";
}
export const countTone = (n: number | null, red = 1, amber = 1): Tone => (n === null ? "gray" : n >= red ? "red" : n >= amber ? "amber" : "green");

export function Card({ icon, title, tone, sub, children, action, tag }: { icon: string; title: string; tone: Tone; sub?: string; children: ReactNode; action?: string; tag?: string }) {
  return (
    <section className={cn(glass, "flex min-w-0 flex-col p-4 transition hover:-translate-y-0.5 hover:shadow-lg")}>
      <header className="mb-3 flex items-start gap-3">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">
          <Icon name={icon} style={{ fontSize: 21 }} />
          <span className={cn("absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-white", TONE[tone].dot)} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[14px] font-bold text-slate-900">{title}</h3>
            {tag && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">{tag}</span>}
          </div>
          {sub && <p className="text-[11.5px] text-slate-500">{sub}</p>}
        </div>
      </header>
      <div className="flex-1">{children}</div>
      {action && (
        <button className="mt-3 inline-flex items-center gap-1 self-start rounded-lg px-1 text-[12px] font-bold text-indigo-600 hover:text-indigo-800">
          {action} <Icon name="chevron_right" style={{ fontSize: 16 }} />
        </button>
      )}
    </section>
  );
}
export function Big({ n, label, tone = "gray" }: { n: ReactNode; label: string; tone?: Tone }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <div className={cn("text-[20px] font-bold leading-tight", tone === "gray" ? "text-slate-900" : TONE[tone].text)}>{n}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}
export function Bar({ pct, monthPct }: { pct: number | null; monthPct: number }) {
  const t = paceTone(pct, monthPct);
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={cn("h-full rounded-full", TONE[t].bar)} style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
      <div className="absolute top-0 h-full w-0.5 bg-slate-500/60" style={{ left: `${Math.min(100, monthPct)}%` }} title="เดือนที่ผ่านไป" />
    </div>
  );
}
export function Row({ left, right, sub }: { left: ReactNode; right?: ReactNode; sub?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 border-t border-slate-100 py-1.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-slate-800">{left}</div>
        {sub && <div className="truncate text-[11px] text-slate-400">{sub}</div>}
      </div>
      {right && <div className="shrink-0 text-[11.5px] font-semibold">{right}</div>}
    </li>
  );
}
export function SectionTitle({ icon, title, note }: { icon: string; title: string; note?: string }) {
  return (
    <div className="mb-2 mt-6 flex items-end justify-between gap-2 first:mt-0">
      <h2 className="flex items-center gap-1.5 text-[15px] font-bold text-slate-900"><Icon name={icon} style={{ fontSize: 19 }} />{title}</h2>
      {note && <span className="text-[11px] text-slate-400">{note}</span>}
    </div>
  );
}
