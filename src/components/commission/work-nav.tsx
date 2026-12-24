"use client";
/* เมนูย่อยใต้ "ติดตามงาน" (พนักงานขาย): เว็บ = รายการใต้เมนูข้าง ; มือถือ = แถบชิปบนสุดของหน้าติดตามงาน
   ตัวเลข = งานที่รอคุณ ; สี = ความเร่ง ; เรียงด่วนก่อน ; ปักหมุดได้ (จำในเครื่อง) ; โหลดซ้ำทุก 60 วินาทีเมื่อเปลี่ยนหน้า */
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";

type Tone = "red" | "amber" | "grey";
export interface NavItem { k: string; icon: string; t: string; n: number; tone: Tone; hint: string; href: string }

/* ---------- ข้อมูล (ใช้ร่วมเมนูข้าง + ชิป) ---------- */
let cache: { at: number; items: NavItem[] } | null = null;
let inflight = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
function refresh(force = false) {
  if (inflight || (!force && cache && Date.now() - cache.at < 60_000)) return;
  inflight = true;
  fetch("/api/work-nav").then((r) => r.json()).then((j) => { cache = { at: Date.now(), items: j.ok ? (j.items as NavItem[]) : [] }; }).catch(() => { cache = { at: Date.now(), items: cache?.items ?? [] }; }).finally(() => { inflight = false; emit(); });
}
const subscribe = (f: () => void) => { listeners.add(f); refresh(); return () => { listeners.delete(f); }; };
const snap = () => cache?.items ?? null;
/** ให้หน้าอื่นสั่งโหลดใหม่ (เช่น หลังบันทึกคำตอบ) */
export const refreshWorkNav = () => refresh(true);

/* ---------- ปักหมุด ---------- */
const PIN_KEY = "workNavPins";
const pinListeners = new Set<() => void>();
let pinRaw: string | null = null;
const pinSnap = () => { if (typeof window === "undefined") return ""; pinRaw = localStorage.getItem(PIN_KEY) ?? ""; return pinRaw; };
const pinSub = (f: () => void) => { pinListeners.add(f); return () => { pinListeners.delete(f); }; };
function togglePin(k: string) {
  const s = new Set((localStorage.getItem(PIN_KEY) ?? "").split(",").filter(Boolean));
  if (s.has(k)) s.delete(k); else s.add(k);
  localStorage.setItem(PIN_KEY, [...s].join(","));
  pinListeners.forEach((f) => f());
}

const RANK: Record<Tone, number> = { red: 0, amber: 1, grey: 2 };
/** ความเร่งเท่ากัน = งานที่มีกำหนดส่ง / คนอื่นรออยู่ ขึ้นก่อน */
const ORDER = ["quote", "paylink", "refund", "boq", "lead", "timeline"];
const TONE = {
  red: { dot: "bg-rose-500", badge: "bg-rose-500 text-white", text: "text-rose-600", chip: "bg-rose-50 ring-rose-200" },
  amber: { dot: "bg-amber-400", badge: "bg-amber-400 text-white", text: "text-amber-700", chip: "bg-amber-50 ring-amber-200" },
  grey: { dot: "bg-slate-300", badge: "bg-slate-200 text-slate-500", text: "text-slate-400", chip: "bg-white ring-slate-200" },
};
function useNav() {
  const items = useSyncExternalStore(subscribe, snap, () => null);
  const raw = useSyncExternalStore(pinSub, pinSnap, () => "");
  const pins = new Set(raw.split(",").filter(Boolean));
  const sorted = items ? [...items].sort((a, b) => Number(pins.has(b.k)) - Number(pins.has(a.k)) || RANK[a.tone] - RANK[b.tone] || ORDER.indexOf(a.k) - ORDER.indexOf(b.k)) : null;
  return { items: sorted, pins };
}

/** เมนูข้าง: รายการย่อยใต้ "ติดตามงาน" */
export function WorkNavSub({ pathname }: { pathname: string }) {
  const { items, pins } = useNav();
  if (!items?.length) return null;
  return (
    <ul className="ml-4 mt-1 mb-1 space-y-0.5 border-l border-slate-200 pl-2">
      {items.map((it) => {
        const T = TONE[it.tone], active = pathname === it.href || pathname.startsWith(it.href + "/"), pinned = pins.has(it.k);
        return (
          <li key={it.k} className="group relative">
            <Link href={it.href} className={cn("flex items-start gap-2 rounded-lg px-2 py-1.5", active ? "bg-red-50" : "hover:bg-slate-50")}>
              <span className="relative mt-0.5 shrink-0"><Icon name={it.icon} className={active ? "text-[#d32029]" : "text-slate-500"} style={{ fontSize: 17 }} /><i className={cn("absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-white", T.dot)} /></span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5"><span className={cn("truncate text-[12px] font-semibold", active ? "text-[#d32029]" : it.tone === "grey" ? "text-slate-500" : "text-slate-800")}>{it.t}</span>{it.n > 0 && <span className={cn("ml-auto rounded-full px-1.5 text-[10px] font-bold", T.badge)}>{it.n}</span>}</span>
                <span className={cn("block truncate text-[10px]", T.text)}>{it.hint}</span>
              </span>
            </Link>
            <button type="button" onClick={() => togglePin(it.k)} title={pinned ? "เลิกปักหมุด" : "ปักหมุดไว้บนสุด"} className={cn("absolute -left-[22px] top-2 transition", pinned ? "text-amber-500" : "text-slate-300 opacity-0 group-hover:opacity-100")}><Icon name="star" style={{ fontSize: 13 }} fill={pinned} /></button>
          </li>
        );
      })}
    </ul>
  );
}

/** มือถือ / แท็บเล็ต (ไม่มีเมนูข้าง): แถบชิปเลื่อนแนวนอน */
export function WorkNavChips() {
  const { items, pins } = useNav();
  if (!items?.length) return null;
  return (
    <div className="-mx-4 mb-3 lg:hidden">
      <p className="mb-1.5 px-4 text-[10.5px] text-slate-400">งานที่รอคุณ · แตะเพื่อเข้าหน้านั้น · กดค้างเพื่อปักหมุด</p>
      <div className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {items.map((it) => {
          const T = TONE[it.tone];
          return (
            <Link key={it.k} href={it.href} onContextMenu={(e) => { e.preventDefault(); togglePin(it.k); }} className={cn("relative w-[136px] shrink-0 rounded-2xl px-2.5 py-2 ring-1", T.chip)}>
              {pins.has(it.k) && <Icon name="star" className="absolute right-1.5 top-1.5 text-amber-500" style={{ fontSize: 12 }} fill />}
              <span className="flex items-center gap-1.5"><Icon name={it.icon} className="text-slate-600" style={{ fontSize: 17 }} />{it.n > 0 ? <b className={cn("rounded-full px-1.5 text-[11px]", T.badge)}>{it.n}</b> : <span className="text-[10px] text-slate-400">ไม่มีงานรอ</span>}</span>
              <span className="mt-1 block truncate text-[11.5px] font-bold text-slate-800">{it.t}</span>
              <span className={cn("block truncate text-[10px]", T.text)}>{it.hint}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
