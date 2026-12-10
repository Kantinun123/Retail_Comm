"use client";
/* ออฟฟิศ BOQ DECAAR (เรียลไทม์) — ทำจาก Mock /mock/boq-office (ผู้ใช้ยืนยันผังเลนห้องแบบ)
   ผังเดินซ้าย -> ขวา: พนักงานขาย (เริ่ม) -> งานใหม่ -> ห้องแบบ (1 เลน / คน ตามคนที่มีงานจริง สูงสุด 4) -> ตรวจ BOQ -> ลูกค้า -> Win / Loss
   - 1 คำขอ = 1 ตัวละครถือแฟ้ม ; สถานะเปลี่ยน = เดินไปจุดใหม่ (โหลดทุก 15 วินาที)
   - ข้อมูลจาก /api/boq เดิม (ขอบเขตตามสิทธิ์) ; เกิน SLA = ค่าที่ server คำนวณ (boqStageInfo)
   - ฉาก / ธีม / ตัวละครเดิน ใช้ร่วมจาก refund-office-screen */
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import {
  autoTheme, BURST_COLORS, Courier, Decor, getThemePref, PREFS, setThemePref, Stack, subscribeTheme, THEMES,
  type ThemeKey, type ThemePref,
} from "../refund/refund-office-screen";
import { baht, dateTh, fetchBoq, fetchBoqList, needLabel, STATUS_META, STEPS, type BoqListItem, type BoqRole, type BoqStatus } from "@/lib/commission/boq-store";
import { BoqHeader, card } from "./boq-shared";
import { BoqViewSwitch, canSwitchBoqView } from "./boq-view-switch";
import { designerLook, shortName } from "./boq-people";

const POLL_MS = 15000;
const WALK_MS = 1800;
const CLOSED_DAYS = 7;
const MAX_LANES = 4;
type Ev = { at: string; actor_name: string | null; kind: string; text: string; tone: "warn" | "ok" | "bad" | null };

/* ---------- ผัง (พิกัด % ของฉาก 3:2 ; viewBox 150x100) ---------- */
type FixedKey = "salesA" | "inbox" | "salesB" | "customer" | "win" | "loss";
const FIXED: Record<FixedKey, { x: number; y: number; label: string; color: string }> = {
  salesA: { x: 9, y: 50, label: "พนักงานขาย", color: "#d32029" },
  inbox: { x: 21, y: 66, label: "งานใหม่", color: "#f59e0b" },
  salesB: { x: 65, y: 50, label: "ตรวจ BOQ", color: "#d32029" },
  customer: { x: 81, y: 50, label: "ลูกค้า", color: "#059669" },
  win: { x: 93, y: 24, label: "Win", color: "#16a34a" },
  loss: { x: 93, y: 72, label: "Loss", color: "#64748b" },
};
type Lane = { key: string; id: string | null; name: string; img: string | null; color: string; x: number; y: number; h: number };
type Spot = { x: number; y: number; label: string; color: string };
const FOLDER: Partial<Record<BoqStatus, string>> = {
  waiting: "#f59e0b", working: "#0ea5e9", revise: "#f97316", need_info: "#e11d48", submitted: "#8b5cf6",
  boq_ok: "#14b8a6", quoted: "#6366f1", win: "#16a34a", loss: "#94a3b8",
};
const MARK: Partial<Record<BoqStatus, string>> = { need_info: "?", revise: "!", win: "★", loss: "✕" };
const LEGEND: BoqStatus[] = ["waiting", "working", "need_info", "submitted", "revise", "boq_ok", "quoted", "win", "loss"];

function buildLanes(items: BoqListItem[]): Lane[] {
  const m = new Map<string, { name: string; n: number }>();
  for (const j of items) if (j.designerId && j.designerName) {
    const cur = m.get(j.designerId) ?? { name: j.designerName, n: 0 };
    if (j.status === "working" || j.status === "revise") cur.n++;
    m.set(j.designerId, cur);
  }
  // คนที่มีงานทำอยู่มากก่อน แล้วเรียงชื่อ ; เกิน MAX_LANES ตัดคนที่ไม่มีงานค้างออก
  const ppl = [...m.entries()].sort((a, b) => b[1].n - a[1].n || a[1].name.localeCompare(b[1].name, "th")).slice(0, MAX_LANES)
    .sort((a, b) => a[1].name.localeCompare(b[1].name, "th"));
  const list = ppl.length ? ppl.map(([id, v]) => ({ id, name: v.name })) : [{ id: null as string | null, name: "ห้องแบบ" }];
  const n = list.length;
  const ys = n === 1 ? [50] : list.map((_, i) => 20 + (i * 58) / (n - 1));
  const h = n === 1 ? 26 : Math.min(22, 58 / (n - 1) - 2);
  return list.map((p, i) => ({ key: `lane${i}`, id: p.id, name: p.name, ...designerLook(p.id ? p.name : null, i), x: 38, y: ys[i], h }));
}
type Edge = { id: string; from: string; to: string; n: number | null; label: string | null; ctrl?: [number, number]; back?: boolean; color?: string; lane?: string };
function buildEdges(lanes: Lane[]): Edge[] {
  const top = lanes[0];
  return [
    { id: "e1", from: "salesA", to: "inbox", n: 1, label: "ขอ BOQ" },
    ...lanes.flatMap((l): Edge[] => {
      const first = l === top, low = l.y > 60;
      return [
        { id: `claim-${l.key}`, from: "inbox", to: l.key, n: null, label: null, color: l.color, lane: l.key },
        { id: `send-${l.key}`, from: l.key, to: "salesB", n: first ? 2 : null, label: first ? "ส่ง BOQ · 3 วัน (3D 5 วัน)" : null, color: l.color, lane: l.key },
        { id: `need-${l.key}`, from: l.key, to: "salesA", n: null, label: first ? "ขอข้อมูลเพิ่ม (หยุด SLA)" : null, ctrl: [14, l.y + (low ? 12 : -16)], back: true, lane: l.key },
        { id: `revise-${l.key}`, from: "salesB", to: l.key, n: null, label: first ? "ขอแก้ BOQ · 1 วัน" : null, ctrl: [56, l.y + (low ? 14 : -16)], back: true, lane: l.key },
      ];
    }),
    { id: "e3", from: "salesB", to: "customer", n: 3, label: "เสนอราคา" },
    { id: "e4", from: "customer", to: "win", n: 4, label: "Win" },
    { id: "e5", from: "customer", to: "loss", n: null, label: "Loss" },
  ];
}
const laneOfJob = (j: BoqListItem, lanes: Lane[]) => lanes.find((l) => l.id && l.id === j.designerId) ?? (lanes[0].id === null ? lanes[0] : null);
function spotKeyOf(j: BoqListItem, lanes: Lane[]): string | undefined {
  if (j.status === "waiting") return "inbox";
  if (j.status === "working" || j.status === "revise") return laneOfJob(j, lanes)?.key ?? lanes[lanes.length - 1].key;
  if (j.status === "need_info") return "salesA";
  if (j.status === "submitted" || j.status === "boq_ok") return "salesB";
  if (j.status === "quoted") return "customer";
  if (j.status === "win") return "win";
  if (j.status === "loss") return "loss";
  return undefined;
}
function doneOf(j: BoqListItem, lanes: Lane[]): { done: Set<string>; back?: string } {
  const l = laneOfJob(j, lanes);
  const s = new Set<string>(["e1"]);
  if (l && j.status !== "waiting") s.add(`claim-${l.key}`);
  if (l && ["revise", "submitted", "boq_ok", "quoted", "win", "loss"].includes(j.status)) s.add(`send-${l.key}`);
  if (["quoted", "win", "loss"].includes(j.status)) s.add("e3");
  if (j.status === "win") s.add("e4");
  if (j.status === "loss") s.add("e5");
  const back = l && j.status === "need_info" ? `need-${l.key}` : l && j.status === "revise" ? `revise-${l.key}` : undefined;
  return { done: s, back };
}
function slot(spot: Spot, key: string, i: number, isLane: boolean): [number, number] {
  if (isLane) { const col = i % 4, row = Math.floor(i / 4); return [spot.x + 6.5 + col * 3.4, spot.y - 3 + row * 7]; }
  if (key === "win" || key === "loss") return [spot.x - 6 + (i % 3) * 3.6, spot.y + 15];
  const col = i % 3, row = Math.floor(i / 3);
  return [spot.x - 3.6 + col * 3.6, spot.y + (key === "inbox" ? 14 : 17) + row * 8];
}

function Desk({ k, lane }: { k: string; lane?: Lane }) {
  const imgCls = "h-12 sm:h-[4.5rem] lg:h-20 w-auto select-none drop-shadow-sm";
  if (lane) {
    return lane.img
      // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public
      ? <img src={lane.img} alt="" title={`ห้องแบบ ${shortName(lane.name)}`} draggable={false} className="h-10 sm:h-14 lg:h-16 w-auto select-none drop-shadow-sm" />
      : <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-full grid place-items-center text-white shadow" style={{ background: lane.color }}><Icon name="architecture" style={{ fontSize: 22 }} /></span>;
  }
  // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public
  if (k === "salesA" || k === "salesB") return <img src="/refund-office/sales.png" alt="" draggable={false} className={imgCls} />;
  // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public
  if (k === "customer") return <img src="/refund-office/customer.png" alt="" draggable={false} className={imgCls} />;
  if (k === "inbox") {
    return (
      <svg viewBox="0 0 60 50" className="h-9 sm:h-12 lg:h-14 w-auto drop-shadow-sm" aria-hidden>
        <path d="M6 22h48l-5 24H11z" fill="#fde68a" stroke="#b45309" strokeWidth="1.5" />
        <path d="M6 22l8-14h32l8 14" fill="none" stroke="#b45309" strokeWidth="1.5" />
        <rect x="16" y="12" width="28" height="14" rx="1.5" fill="#fff" stroke="#94a3b8" />
        <path d="M20 17h20M20 21h14" stroke="#94a3b8" strokeWidth="1.4" />
        <path d="M22 30h16v5H22z" fill="#f59e0b" />
      </svg>
    );
  }
  if (k === "win") {
    return (
      <svg viewBox="0 0 60 70" className="h-11 sm:h-14 lg:h-[4.5rem] w-auto drop-shadow-sm" aria-hidden>
        <path d="M18 8h24v14c0 10-6 17-12 17s-12-7-12-17z" fill="#facc15" stroke="#b45309" strokeWidth="1.5" />
        <path d="M18 12H9c0 9 5 13 10 13M42 12h9c0 9-5 13-10 13" fill="none" stroke="#b45309" strokeWidth="2" />
        <rect x="26" y="38" width="8" height="12" fill="#eab308" /><rect x="16" y="50" width="28" height="10" rx="2" fill="#92400e" />
        <path d="M30 14l2 4 4 .5-3 3 .8 4-3.8-2-3.8 2 .8-4-3-3 4-.5z" fill="#fff" opacity=".9" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 60 70" className="h-11 sm:h-14 lg:h-[4.5rem] w-auto drop-shadow-sm" aria-hidden>
      <path d="M14 18h32l-4 46H18z" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
      <rect x="10" y="12" width="40" height="7" rx="2" fill="#64748b" />
      <path d="M24 26v32M30 26v32M36 26v32" stroke="#475569" strokeWidth="1.2" opacity=".6" />
    </svg>
  );
}
function Burst({ spot }: { spot: Spot }) {
  return (
    <div className="absolute z-30 pointer-events-none" style={{ left: `${spot.x}%`, top: `${spot.y + 2}%` }} aria-hidden>
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2, r = 28 + (i % 3) * 14;
        return <span key={i} className="rc-particle absolute rounded-full" style={{ width: 7, height: 7, background: BURST_COLORS[i % BURST_COLORS.length], ["--dx" as string]: `${Math.cos(a) * r}px`, ["--dy" as string]: `${Math.sin(a) * r - 10}px` }} />;
      })}
    </div>
  );
}

type Trace = { id: number; events: Ev[] | null; error?: string };

export function BoqOfficeScreen() {
  const { session, ready } = useSession();
  const [data, setData] = useState<{ role: BoqRole; me: string; items: BoqListItem[] } | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [moving, setMoving] = useState<Set<number>>(new Set());
  const [log, setLog] = useState<{ at: number; text: string }[]>([]);
  const [bursts, setBursts] = useState<{ k: number }[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [lateOnly, setLateOnly] = useState(false);
  const [need, setNeed] = useState<"" | "boq" | "boq_3d">("");
  const [lane, setLane] = useState("");
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => "auto" as ThemePref);
  const prev = useRef<Map<number, BoqStatus> | null>(null);
  const selRef = useRef<number | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (!ready) return;
    let off = false;
    const load = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchBoqList()
        .then((d) => {
          if (off) return;
          const before = prev.current;
          if (before) {
            const changed = d.items.filter((j) => before.has(j.id) && before.get(j.id) !== j.status);
            const fresh = d.items.filter((j) => !before.has(j.id));
            if (changed.length || fresh.length) {
              const now = Date.now();
              setMoving(new Set(changed.map((j) => j.id)));
              setTimeout(() => setMoving(new Set()), WALK_MS + 200);
              setLog((l) => [
                ...changed.map((j) => ({ at: now, text: `${j.reqNo} ${j.customerName}: ${STATUS_META[before.get(j.id)!].label} → ${STATUS_META[j.status].label}` })),
                ...fresh.map((j) => ({ at: now, text: `${j.reqNo} ${j.customerName}: คำขอใหม่เข้าระบบ` })),
                ...l,
              ].slice(0, 12));
              if (changed.some((j) => j.status === "win")) {
                const k = ++seq.current;
                setTimeout(() => setBursts((b) => [...b, { k }]), WALK_MS - 300);
                setTimeout(() => setBursts((b) => b.filter((x) => x.k !== k)), WALK_MS + 1500);
              }
              const s = selRef.current;
              if (s != null && changed.some((j) => j.id === s)) fetchBoq(s).then((r) => setTrace((t) => (t?.id === s ? { id: s, events: r.item.events } : t))).catch(() => {});
            }
          }
          prev.current = new Map(d.items.map((j) => [j.id, j.status] as const));
          setData({ role: d.role, me: d.me, items: d.items });
          setUpdated(new Date());
          setError("");
        })
        .catch((e) => !off && setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    };
    load();
    const iv = setInterval(load, POLL_MS);
    return () => { off = true; clearInterval(iv); };
  }, [ready]);

  const hour = updated?.getHours() ?? 12, minute = updated?.getMinutes() ?? 0;
  const theme: ThemeKey = pref === "auto" ? autoTheme(hour) : pref;
  const T = THEMES[theme];
  const all = data?.items ?? [];
  const cutoff = (updated?.getTime() ?? 0) - CLOSED_DAYS * 86400000;
  const lanes = buildLanes(all);
  const EDGES = buildEdges(lanes);
  const spots: Record<string, Spot> = { ...FIXED };
  for (const l of lanes) spots[l.key] = { x: l.x, y: l.y, label: `ห้องแบบ ${shortName(l.name)}`, color: l.color };
  const isLane = (k: string) => k.startsWith("lane");

  const groups = new Map<string, BoqListItem[]>();
  const out: { j: BoqListItem; x: number; y: number }[] = [];
  for (const j of all) {
    const k = spotKeyOf(j, lanes);
    if (!k) continue;
    if ((j.status === "win" || j.status === "loss") && new Date(j.closedAt ?? j.stageAt ?? j.createdAt).getTime() < cutoff) continue;
    if ((lateOnly && !j.overdue) || (need && j.need !== need) || (lane && laneOfJob(j, lanes)?.key !== lane)) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(j);
  }
  for (const [k, list] of groups) {
    list.sort((a, b) => (a.stageAt ?? a.createdAt).localeCompare(b.stageAt ?? b.createdAt));
    const shown = k === "win" || k === "loss" ? list.slice(-3) : list.slice(0, 8);
    shown.forEach((j, i) => { const [x, y] = slot(spots[k], k, i, isLane(k)); out.push({ j, x, y }); });
  }

  const selected = sel != null ? all.find((j) => j.id === sel) ?? null : null;
  const tr = selected ? doneOf(selected, lanes) : null;
  const here = selected ? spotKeyOf(selected, lanes) : undefined;
  const visited = new Set<string>(tr ? ["salesA", ...EDGES.filter((e) => tr.done.has(e.id)).map((e) => e.to)] : []);
  const open = all.filter((j) => !["win", "loss", "cancelled"].includes(j.status));
  const lateCount = open.filter((j) => j.overdue).length;
  const visibleEdges = EDGES.filter((e) => {
    if (lane && e.lane && e.lane !== lane) return false;
    if (!e.back) return true;
    if (tr) return tr.back === e.id;
    return e.lane === (lane || lanes[0].key);
  });
  const laneLoad = lanes.map((l) => {
    const mine = all.filter((j) => l.id && j.designerId === l.id && (j.status === "working" || j.status === "revise"));
    return { ...l, n: mine.length, late: mine.filter((j) => j.overdue).length };
  });
  const pt = (k: string): [number, number] => [spots[k].x * 1.5, spots[k].y];
  const edgePath = (e: Edge): { d: string; mid: [number, number] } => {
    const [x1, y1] = pt(e.from), [x2, y2] = pt(e.to);
    if (!e.ctrl) return { d: `M${x1} ${y1} L${x2} ${y2}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
    const cx = e.ctrl[0] * 1.5, cy = e.ctrl[1];
    return { d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, mid: [0.25 * x1 + 0.5 * cx + 0.25 * x2, 0.25 * y1 + 0.5 * cy + 0.25 * y2] };
  };
  const clearSel = () => { selRef.current = null; setSel(null); setTrace(null); };
  const pick = (id: number) => {
    if (sel === id) { clearSel(); return; }
    selRef.current = id;
    setSel(id);
    setTrace({ id, events: null });
    fetchBoq(id).then((r) => setTrace((t) => (t?.id === id ? { id, events: r.item.events } : t)))
      .catch((e) => setTrace((t) => (t?.id === id ? { id, events: [], error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" } : t)));
  };

  if (!ready || !session) return null;
  const role = data?.role;
  const chip = (on: boolean) => cn("shrink-0 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border transition", on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200");

  return (
    <>
      <style>{`
        @keyframes rc-bob { from { transform: translateY(0) rotate(-4deg); } to { transform: translateY(-5px) rotate(4deg); } }
        @keyframes rc-blink { 50% { opacity: .35; } }
        @keyframes rc-sweat { from { transform: translateX(-1px); } to { transform: translateX(1px); } }
        @keyframes rc-pulse { 0% { transform: translate(-50%,-50%) scale(.8); opacity: .9; } 100% { transform: translate(-50%,-50%) scale(1.5); opacity: 0; } }
        @keyframes rc-fly { 0% { transform: translate(0,0) scale(1); opacity: 1; } 100% { transform: translate(var(--dx),var(--dy)) scale(.3); opacity: 0; } }
        @keyframes rc-flow { to { stroke-dashoffset: -4; } }
        .rc-walk { animation: rc-bob .3s ease-in-out infinite alternate; }
        .rc-sweat { animation: rc-sweat .12s linear infinite alternate; }
        .rc-blink { animation: rc-blink 1s ease-in-out infinite; }
        .rc-particle { animation: rc-fly 1.5s ease-out forwards; }
        .rc-ring { animation: rc-pulse 1.4s ease-out infinite; }
        .rc-flowing { stroke-dasharray: 2 2; animation: rc-flow .6s linear infinite; }
        .rc-mover { transition: left ${WALK_MS}ms ease-in-out, top ${WALK_MS}ms ease-in-out, opacity .3s; }
        @media (prefers-reduced-motion: reduce) { .rc-walk,.rc-sweat,.rc-blink,.rc-particle,.rc-ring,.rc-flowing { animation: none; } .rc-mover { transition: none; } }
      `}</style>
      <BoqHeader title="ออฟฟิศ BOQ" back={canSwitchBoqView(role) ? undefined : "/app/boq"} right={canSwitchBoqView(role) ? <BoqViewSwitch current="office" /> : undefined} />
      {error && <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-[12px] text-red-700 mb-3">โหลดไม่สำเร็จ: {error}</p>}

      <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1 items-center">
        <button type="button" onClick={() => setLateOnly((v) => !v)} className={chip(lateOnly)}>เกิน SLA <span className="opacity-60">{lateCount}</span></button>
        <select value={need} onChange={(e) => setNeed(e.target.value as "" | "boq" | "boq_3d")} className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-600 outline-none" aria-label="ความต้องการ">
          <option value="">BOQ ทุกแบบ</option><option value="boq">ทำ BOQ</option><option value="boq_3d">BOQ + 3D</option>
        </select>
        {lanes.filter((l) => l.id).map((l) => (
          <button key={l.key} type="button" onClick={() => setLane((v) => (v === l.key ? "" : l.key))} className={cn(chip(lane === l.key), "inline-flex items-center gap-1")}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: l.color }} />{shortName(l.name)}
          </button>
        ))}
        <span className="mx-1 w-px h-5 bg-slate-200 shrink-0" />
        {PREFS.map((p) => <button key={p} type="button" onClick={() => setThemePref(p)} className={chip(pref === p)}>{p === "auto" ? `ธีมอัตโนมัติ (${THEMES[autoTheme(hour)].label})` : THEMES[p].label}</button>)}
        <span className="ml-auto shrink-0 text-[11px] text-slate-400 pl-2"><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1 align-middle animate-pulse" />{updated ? `อัปเดต ${updated.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "กำลังโหลด..."}</span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px] pb-6">
        <div className={cn(card, "relative overflow-hidden aspect-[3/2] transition-colors")} style={{ background: T.bg }} onClick={clearSel}>
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: `linear-gradient(${T.grid} 1px,transparent 1px),linear-gradient(90deg,${T.grid} 1px,transparent 1px)`, backgroundSize: "40px 40px" }} />
          <Decor theme={theme} hour={hour} minute={minute} />
          {lanes.map((l) => (
            <div key={l.key} className="absolute rounded-2xl pointer-events-none transition-opacity" style={{ left: "30%", width: "26%", top: `${l.y - l.h / 2}%`, height: `${l.h}%`, background: `${l.color}${T.dark ? "26" : "12"}`, border: `1px dashed ${l.color}55`, opacity: lane && lane !== l.key ? 0.3 : 1 }} />
          ))}
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 150 100" aria-hidden>
            <defs>
              {[["g", "#16a34a"], ["s", T.line], ["r", "#e11d48"], ...lanes.map((l) => [l.key, l.color])].map(([k, c]) => (
                <marker key={k} id={`bo-arrow-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill={c} /></marker>
              ))}
            </defs>
            {visibleEdges.map((e) => {
              const isDone = !!tr && tr.done.has(e.id), isBack = !!tr && tr.back === e.id;
              const stroke = isBack ? "#e11d48" : isDone ? (e.color ?? "#16a34a") : e.back ? "#fda4af" : e.color ?? T.line;
              const mk = isBack || e.back ? "r" : e.color && e.lane ? e.lane : isDone ? "g" : "s";
              return <path key={e.id} d={edgePath(e).d} fill="none" stroke={stroke} strokeWidth={isDone || isBack ? 1 : 0.55} strokeLinecap="round" opacity={tr && !isDone && !isBack ? 0.18 : e.color && !tr ? 0.75 : 1}
                strokeDasharray={isDone ? undefined : e.back ? "1.4 1.2" : "2 1.6"} className={isBack ? "rc-flowing" : undefined} markerEnd={`url(#bo-arrow-${mk})`} />;
            })}
          </svg>
          {visibleEdges.filter((e) => e.label || e.n != null).map((e) => {
            const [mx, my] = edgePath(e).mid;
            const isDone = !!tr && tr.done.has(e.id), isBack = !!tr && tr.back === e.id;
            return (
              <div key={e.id} className={cn("absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full border px-1 py-0.5 text-[9px] font-semibold shadow-sm whitespace-nowrap pointer-events-none", T.dark ? "bg-slate-800/90 border-slate-600 text-slate-200" : "bg-white/95 border-slate-200 text-slate-600", e.back && "text-rose-600 border-rose-200", isDone && "border-emerald-400", isBack && "border-rose-500", tr && !isDone && !isBack && "opacity-40")} style={{ left: `${(mx / 150) * 100}%`, top: `${my}%` }}>
                {e.n != null && <span className={cn("w-4 h-4 rounded-full grid place-items-center text-white text-[9px]", isDone ? "bg-emerald-600" : "bg-slate-700")}>{e.n}</span>}
                {e.label && <span className={cn(e.n != null && "hidden sm:inline", "pr-1")}>{e.label}</span>}
              </div>
            );
          })}
          {Object.keys(spots).map((k) => {
            const s = spots[k], n = groups.get(k)?.length ?? 0;
            const ln = isLane(k) ? lanes.find((l) => l.key === k) : undefined;
            const ll = ln ? laneLoad.find((l) => l.key === k) : undefined;
            return (
              <div key={k} className={cn("absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity", ln && lane && lane !== k && "opacity-30")} style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                {selected && here === k && <span className="rc-ring absolute left-1/2 top-[40%] w-14 h-14 rounded-full border-2 pointer-events-none" style={{ borderColor: s.color }} />}
                <div className="relative"><Desk k={k} lane={ln} />{(k === "salesA" || k === "salesB" || ln) && <Stack n={n} />}</div>
                <div className="-mt-1 rounded-md px-1.5 py-0.5 text-[8.5px] sm:text-[10px] font-bold text-white shadow-sm whitespace-nowrap flex items-center gap-1" style={{ background: s.color }}>
                  {selected && visited.has(k) && <Icon name="check_circle" style={{ fontSize: 11 }} />}{s.label}{n > 0 && <span className="bg-white/25 rounded px-1">{n}</span>}
                </div>
                {ll && ll.late > 0 && <span className="mt-0.5 rounded bg-red-600 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">เกิน SLA {ll.late}</span>}
                {k === "inbox" && <span className="mt-0.5 hidden sm:block text-[9px] font-semibold text-slate-500">คนแรกที่กดรับได้งาน</span>}
                {k === "salesB" && <span className="mt-0.5 hidden sm:block text-[9px] font-semibold text-slate-500">+ ออกใบเสนอราคา</span>}
                {k === "salesA" && <span className="mt-0.5 rounded bg-emerald-600 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">เริ่ม</span>}
                {k === "win" && <span className="mt-0.5 rounded bg-slate-700 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">จบ</span>}
              </div>
            );
          })}
          {out.map(({ j, x, y }) => {
            const ln = laneOfJob(j, lanes);
            return (
              <button key={j.id} type="button" onClick={(ev) => { ev.stopPropagation(); pick(j.id); }}
                title={`${j.reqNo} · ${j.customerName} · ${STATUS_META[j.status].label}${j.designerName ? ` · ห้องแบบ ${shortName(j.designerName)}` : ""}`}
                className={cn("rc-mover group absolute -translate-x-1/2 -translate-y-1/2 z-10 hover:z-20 focus:outline-none", selected && selected.id !== j.id && "opacity-35")} style={{ left: `${x}%`, top: `${y}%` }}>
                {selected?.id === j.id && <span className="rc-ring absolute left-1/2 top-1/2 w-9 h-9 rounded-full border-2 border-emerald-500 pointer-events-none" />}
                <Courier color={FOLDER[j.status] ?? "#64748b"} walking={moving.has(j.id)} mark={j.need === "boq_3d" && !MARK[j.status] ? "3D" : MARK[j.status] ?? null} overdue={!!j.overdue} />
                {ln && ln.id && !["working", "revise"].includes(j.status) && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full ring-1 ring-white" style={{ background: ln.color }} />}
                <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1 hidden group-hover:block whitespace-nowrap rounded-lg bg-slate-900 text-white text-[10px] px-2 py-1 shadow-lg">{j.reqNo} · {j.customerName}<br />{STATUS_META[j.status].label}{j.overdue ? " · เกิน SLA" : ""}</span>
              </button>
            );
          })}
          {bursts.map((b) => <Burst key={b.k} spot={FIXED.win} />)}
          {data && out.length === 0 && <p className="absolute inset-x-0 top-1/2 text-center text-[12px] text-slate-400">ยังไม่มีคำขอ BOQ ที่ตรงเงื่อนไข</p>}
        </div>

        <aside className="space-y-3">
          {selected ? (
            <div className={cn(card, "p-3")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10.5px] text-slate-400">{selected.reqNo}{selected.versions > 1 ? ` · เวอร์ชัน ${selected.versions}` : ""}</p>
                  <p className="text-[14px] font-bold text-slate-800 truncate">{selected.customerName}</p>
                  <p className="text-[11px] text-slate-500">{selected.dealerName} · {needLabel(selected.need)} · งบ {baht(selected.budget)}</p>
                  <p className="text-[11px] text-slate-500">ห้องแบบ: {selected.designerName ? shortName(selected.designerName) : "ยังไม่มีคนรับ"}{selected.quoteAmount ? ` · ใบเสนอราคา ${baht(selected.quoteAmount)}` : ""}</p>
                </div>
                <span className={cn("shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full", STATUS_META[selected.status].cls)}>{STATUS_META[selected.status].label}</span>
              </div>
              <ol className="mt-3 space-y-1.5">
                {STEPS.map((s, i) => {
                  const idx = STEPS.findIndex((x) => x.match.includes(selected.status));
                  const state = i < idx || (selected.status === "win" && i === idx) ? "done" : i === idx ? "now" : "todo";
                  return (
                    <li key={s.label} className="flex items-center gap-2 text-[11.5px]">
                      <span className={cn("w-5 h-5 rounded-full grid place-items-center text-[10px] font-bold shrink-0", state === "done" ? "bg-emerald-600 text-white" : state === "now" ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400")}>{state === "done" ? "✓" : i + 1}</span>
                      <span className={cn(state === "todo" ? "text-slate-400" : "text-slate-700 font-semibold")}>{s.label}</span>
                      {state === "now" && <span className="text-[10px] text-amber-600">อยู่ขั้นนี้</span>}
                    </li>
                  );
                })}
              </ol>
              {selected.status === "need_info" && <p className="mt-2 rounded-lg bg-rose-50 text-rose-700 text-[11px] p-2">ห้องแบบขอข้อมูลเพิ่ม · หยุดนับ SLA จนพนักงานขายเติมข้อมูล (เส้นสีแดง)</p>}
              {selected.status === "revise" && <p className="mt-2 rounded-lg bg-orange-50 text-orange-700 text-[11px] p-2">พนักงานขายขอแก้ BOQ · ห้องแบบมีเวลา 1 วันทำการ (เส้นสีแดง)</p>}
              {["waiting", "working", "revise"].includes(selected.status) && selected.dueAt && (
                <p className={cn("mt-2 text-[11px] font-semibold", selected.overdue ? "text-red-600" : "text-slate-500")}>{selected.overdue ? "เกินกำหนด · " : "ครบกำหนด · "}{dateTh(selected.dueAt, true)}</p>
              )}
              <p className="text-[11px] font-bold text-slate-700 mt-3 mb-1">ไทม์ไลน์</p>
              {!trace || trace.events === null ? <p className="text-[11px] text-slate-400">กำลังโหลด...</p>
                : trace.error ? <p className="text-[11px] text-red-600">โหลดไทม์ไลน์ไม่สำเร็จ: {trace.error}</p>
                : trace.events.length === 0 ? <p className="text-[11px] text-slate-400">ยังไม่มีเหตุการณ์</p>
                : (
                  <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {trace.events.map((ev, i) => (
                      <li key={i} className="text-[11px] leading-snug text-slate-600 border-l-2 pl-2" style={{ borderColor: ev.tone === "bad" ? "#e11d48" : ev.tone === "warn" ? "#f59e0b" : ev.tone === "ok" ? "#16a34a" : "#cbd5e1" }}>
                        <span className="text-slate-400">{dateTh(ev.at, true)}</span> {ev.actor_name ? <b>{ev.actor_name} </b> : null}{ev.text}
                      </li>
                    ))}
                  </ul>
                )}
              <Link href={`/app/boq/${selected.id}`} className="mt-3 flex items-center justify-center gap-1 rounded-xl bg-slate-900 text-white text-[12px] font-semibold py-2">เปิดรายละเอียดคำขอ <Icon name="chevron_right" style={{ fontSize: 16 }} /></Link>
            </div>
          ) : (
            <div className={cn(card, "p-3")}>
              <p className="text-[12px] font-bold text-slate-700">กำลังดำเนินการ {open.length} งาน{lateCount > 0 && <span className="ml-1 text-red-600">· เกิน SLA {lateCount}</span>}</p>
              {laneLoad.some((l) => l.id) && (
                <div className={cn("mt-2 grid gap-1.5", laneLoad.length >= 3 ? "grid-cols-3" : "grid-cols-2")}>
                  {laneLoad.filter((l) => l.id).map((l) => (
                    <button key={l.key} type="button" onClick={() => setLane((v) => (v === l.key ? "" : l.key))} className={cn("rounded-xl border px-1.5 py-1 text-left", lane === l.key ? "bg-slate-50" : "")} style={{ borderColor: lane === l.key ? l.color : "#e2e8f0" }}>
                      <span className="flex items-center gap-1 text-[11px] font-bold truncate" style={{ color: l.color }}><span className="w-2 h-2 rounded-full shrink-0" style={{ background: l.color }} />{shortName(l.name)}</span>
                      <span className="block text-[10px] text-slate-500">ทำอยู่ {l.n}{l.late > 0 && <span className="text-red-600 font-semibold"> · เกิน {l.late}</span>}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
                {LEGEND.map((s) => <div key={s} className="flex items-center gap-1.5 text-[10.5px] text-slate-600"><span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: FOLDER[s] }} /><span className="truncate">{STATUS_META[s].label}</span></div>)}
              </div>
              <p className="text-[10px] text-slate-400 mt-2">แต่ละเลน = ห้องแบบ 1 คน (เฉพาะคนที่มีงาน) · จุดสีใต้แฟ้ม = ห้องแบบที่ทำ · กดตัวละครเพื่อดูเส้นทาง · ? = ขอข้อมูล · ! = ขอแก้ · 3D = ขอแบบ 3D · นาฬิกาแดง = เกิน SLA ห้องแบบ · Win/Loss แสดง {CLOSED_DAYS} วัน</p>
            </div>
          )}
          <div className={cn(card, "p-3")}>
            <p className="text-[12px] font-bold text-slate-700 mb-1.5">ความเคลื่อนไหวล่าสุด</p>
            {log.length === 0 ? <p className="text-[11px] text-slate-400">รอการเปลี่ยนสถานะ ระบบตรวจทุก {POLL_MS / 1000} วินาที</p> : (
              <ul className="space-y-1.5">{log.map((r, i) => <li key={`${r.at}-${i}`} className="text-[11px] text-slate-600 leading-snug"><span className="text-slate-400">{new Date(r.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span> {r.text}</li>)}</ul>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
