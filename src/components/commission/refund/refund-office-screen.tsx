"use client";
/* ออฟฟิศจำลองของ Flow คืนเงิน (เรียลไทม์)
   - 1 คำขอ = 1 ตัวละครถือแฟ้ม ยืนหน้าโต๊ะตามสถานะจริง ; สถานะเปลี่ยน = เดินไปโต๊ะใหม่ (poll ทุก 15 วินาที)
   - เส้นทาง Flow เลข ①-⑤ + เส้นย้อนกลับสีแดง ; กดตัวละครเพื่อดูเส้นทางที่งานนั้นผ่านมา + ไทม์ไลน์
   - ธีมฉาก (อัตโนมัติ/กลางวัน/เย็น/กลางคืน เก็บใน localStorage) ; ป้ายเกิน SLA ; พลุตอนโอนเงิน/ปิดงาน
   - ตัวกรอง: งานของฉัน / เกิน SLA / กลุ่มงาน
   - ข้อมูลมาจาก /api/refund เดิม (ขอบเขตตามสิทธิ์) ไม่มีตารางใหม่ */
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import {
  baht2, dateTh, fetchRefund, fetchRefundList, groupLabel, JOB_GROUPS, STATUS_META, STEPS, stepIndex,
  type JobGroup, type RefundEventRow, type RefundListItem, type RefundRole, type RefundStatus,
} from "@/lib/commission/refund-store";
import { card } from "../boq/boq-shared";
import { canSwitchView, RefundViewSwitch } from "./refund-view-switch";

/* ---------- ผังออฟฟิศ (พิกัด % ของฉาก ; ฉากอัตราส่วน 3:2 -> viewBox 150x100) ---------- */
type SpotKey = "sales" | "approver" | "finance" | "accounting" | "door";
const SPOTS: Record<SpotKey, { x: number; y: number; label: string; color: string }> = {
  sales: { x: 12, y: 58, label: "พนักงานขาย", color: "#d32029" },
  approver: { x: 33, y: 28, label: "ผู้อนุมัติ", color: "#f59e0b" },
  finance: { x: 63, y: 28, label: "Finance", color: "#4f46e5" },
  accounting: { x: 87, y: 52, label: "บัญชี", color: "#7c3aed" },
  door: { x: 50, y: 72, label: "ลูกค้า", color: "#059669" },
};
const SPOT_OF: Partial<Record<RefundStatus, SpotKey>> = {
  pending_approval: "approver", returned: "sales", finance_returned: "sales",
  pending_finance: "finance", finance_working: "finance", pending_transfer: "accounting",
  transferred: "sales", closed: "door",
};
const FOLDER: Record<string, string> = {
  pending_approval: "#f59e0b", returned: "#f97316", finance_returned: "#e11d48", pending_finance: "#0ea5e9",
  finance_working: "#4f46e5", pending_transfer: "#7c3aed", transferred: "#10b981", closed: "#94a3b8",
};
type Edge = { id: string; from: SpotKey; to: SpotKey; n: number | null; label: string; ctrl?: [number, number]; back?: boolean };
const EDGES: Edge[] = [
  { id: "e1", from: "sales", to: "approver", n: 1, label: "ส่งคำขอ + เอกสาร" },
  { id: "e2", from: "approver", to: "finance", n: 2, label: "อนุมัติ · 0 วัน" },
  { id: "e3", from: "finance", to: "accounting", n: 3, label: "Finance ผ่าน · 3 วัน" },
  { id: "e4", from: "accounting", to: "sales", n: 4, label: "โอนเงิน · 7 วัน", ctrl: [62, 58] }, // โค้งเหนือประตูลูกค้า ไม่ให้ป้ายถูกภาพตัวละครบัง
  { id: "e5", from: "sales", to: "door", n: 5, label: "แจ้งลูกค้า" },
  { id: "r1", from: "approver", to: "sales", n: null, label: "ตีกลับให้แก้", ctrl: [10, 36], back: true },
  { id: "r2", from: "finance", to: "sales", n: null, label: "Finance แจ้งแก้", ctrl: [30, 52], back: true },
];
/** เส้นที่งานนี้ผ่านแล้ว / เส้นย้อนกลับที่กำลังเกิด ตามสถานะ */
const DONE: Record<RefundStatus, string[]> = {
  pending_approval: ["e1"], returned: ["e1"], finance_returned: ["e1", "e2"],
  pending_finance: ["e1", "e2"], finance_working: ["e1", "e2"], pending_transfer: ["e1", "e2", "e3"],
  transferred: ["e1", "e2", "e3", "e4"], closed: ["e1", "e2", "e3", "e4", "e5"], rejected: ["e1"], cancelled: [],
};
const BACK_OF: Partial<Record<RefundStatus, string>> = { returned: "r1", finance_returned: "r2" };

const CLOSED_DAYS = 7;
const MAX_PER_SPOT = 10;
const POLL_MS = 15000;
const WALK_MS = 1800;
const MARK: Partial<Record<RefundStatus, string>> = { returned: "!", finance_returned: "!", transferred: "฿", closed: "✓" };
const NOT_OVERDUE: RefundStatus[] = ["transferred", "closed", "rejected", "cancelled"];
/** เกิน SLA: ใช้ค่าที่ server คำนวณ (ตามกติกาเดิม วันทำการ) ; ข้อมูล Mock ไม่มีค่านี้ -> ใช้ dueAt */
const lateOf = (j: RefundListItem, nowMs: number) => j.overdue ?? (!!j.dueAt && nowMs > 0 && !NOT_OVERDUE.includes(j.status) && new Date(j.dueAt).getTime() < nowMs);

/* ---------- ธีมฉาก ---------- */
export type ThemeKey = "day" | "evening" | "night";
export type ThemePref = ThemeKey | "auto";
export const THEMES: Record<ThemeKey, { bg: string; grid: string; sky: string; wall: string; dark: boolean; line: string; label: string }> = {
  day: { bg: "linear-gradient(180deg,#f8fafc 0%,#eef2f7 100%)", grid: "#e2e8f0", sky: "#bae6fd", wall: "#e0e7ef", dark: false, line: "#94a3b8", label: "กลางวัน" },
  evening: { bg: "linear-gradient(180deg,#fff7ed 0%,#fde6cf 100%)", grid: "#fed7aa", sky: "#fb923c", wall: "#f6d9bd", dark: false, line: "#c2855a", label: "เย็น" },
  night: { bg: "linear-gradient(180deg,#0f172a 0%,#1e293b 100%)", grid: "#2b3a52", sky: "#1e1b4b", wall: "#1a2437", dark: true, line: "#64748b", label: "กลางคืน" },
};
export const PREFS: ThemePref[] = ["auto", "day", "evening", "night"];
const THEME_KEY = "refundOfficeTheme";
const themeSubs = new Set<() => void>();
export const subscribeTheme = (cb: () => void) => { themeSubs.add(cb); window.addEventListener("storage", cb); return () => { themeSubs.delete(cb); window.removeEventListener("storage", cb); }; };
export const getThemePref = (): ThemePref => { try { const v = localStorage.getItem(THEME_KEY) as ThemePref | null; return v && PREFS.includes(v) ? v : "auto"; } catch { return "auto"; } };
export const setThemePref = (t: ThemePref) => { try { localStorage.setItem(THEME_KEY, t); } catch { /* ไม่มี storage ก็ใช้ค่าเดิม */ } themeSubs.forEach((f) => f()); };
export const autoTheme = (hour: number): ThemeKey => (hour >= 6 && hour < 16 ? "day" : hour >= 16 && hour < 19 ? "evening" : "night");

const pt = (k: SpotKey): [number, number] => [SPOTS[k].x * 1.5, SPOTS[k].y];
function edgePath(e: Edge): { d: string; mid: [number, number] } {
  const [x1, y1] = pt(e.from), [x2, y2] = pt(e.to);
  if (!e.ctrl) return { d: `M${x1} ${y1} L${x2} ${y2}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
  const cx = e.ctrl[0] * 1.5, cy = e.ctrl[1];
  return { d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, mid: [0.25 * x1 + 0.5 * cx + 0.25 * x2, 0.25 * y1 + 0.5 * cy + 0.25 * y2] };
}

/* ---------- ตัวละคร / ของตกแต่ง ---------- */
/** ภาพตัวละครประจำโต๊ะ (public/refund-office/*.png สร้างด้วย scripts/build-refund-characters.mjs) */
const PERSON_IMG: Record<SpotKey, string> = {
  sales: "/refund-office/sales.png", approver: "/refund-office/approver.png", finance: "/refund-office/finance.png",
  accounting: "/refund-office/accounting.png", door: "/refund-office/customer.png",
};
function Person({ spot }: { spot: SpotKey }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public ไม่ต้องผ่าน next/image
    <img src={PERSON_IMG[spot]} alt="" draggable={false} className="h-14 sm:h-20 lg:h-24 w-auto select-none drop-shadow-sm" />
  );
}
/** กองแฟ้มบนโต๊ะ: สูงขึ้นตามจำนวนงานค้าง */
export function Stack({ n }: { n: number }) {
  const h = Math.min(n, 6);
  if (h === 0) return null;
  return (
    <svg viewBox="0 0 20 30" className="absolute -right-3 sm:-right-4 top-3 sm:top-4 w-3 sm:w-4" aria-hidden>
      {Array.from({ length: h }, (_, i) => <rect key={i} x="1" y={26 - (i + 1) * 4} width="18" height="3.4" rx="1" fill={i % 2 ? "#fde68a" : "#fbbf24"} stroke="#92400e" strokeWidth=".5" />)}
    </svg>
  );
}

export function Courier({ color, walking, mark, overdue }: { color: string; walking: boolean; mark: string | null; overdue: boolean }) {
  return (
    <div className={cn("relative", walking && "rc-walk", overdue && !walking && "rc-sweat")}>
      <svg viewBox="0 0 28 38" className="w-5 sm:w-6 lg:w-7 drop-shadow" aria-hidden>
        <circle cx="14" cy="7" r="5.5" fill="#fcd9b6" />
        <path d="M8.5 6c0-3.5 3-5.5 5.5-5.5S19.5 2.5 19.5 6c-2-2-3.6-2.5-5.5-2.5S10.5 4 8.5 6z" fill="#3b2a20" />
        <rect x="6" y="14" width="16" height="15" rx="5" fill="#334155" />
        <rect x="9" y="19" width="14" height="11" rx="1.5" fill={color} stroke="#fff" strokeWidth="1" />
        <rect x="9" y="17.5" width="6" height="3" rx="1" fill={color} stroke="#fff" strokeWidth="1" />
        <rect x="8" y="30" width="4" height="7" rx="2" fill="#1e293b" />
        <rect x="16" y="30" width="4" height="7" rx="2" fill="#1e293b" />
        {overdue && <path d="M20 3q1.5 3 0 5" stroke="#38bdf8" strokeWidth="1.4" fill="none" strokeLinecap="round" />}
      </svg>
      {mark && <span className="absolute -top-2 -right-2 min-w-4 h-4 px-1 rounded-full bg-white border border-slate-200 text-[9px] font-bold grid place-items-center leading-none shadow-sm text-slate-800">{mark}</span>}
      {overdue && <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-red-600 text-white grid place-items-center shadow-sm rc-blink" title="เกินกำหนด SLA"><Icon name="schedule" style={{ fontSize: 11 }} /></span>}
    </div>
  );
}

export const BURST_COLORS = ["#f59e0b", "#ef4444", "#10b981", "#6366f1", "#ec4899", "#0ea5e9"];
function Burst({ spot, coins }: { spot: SpotKey; coins: boolean }) {
  return (
    <div className="absolute z-30 pointer-events-none" style={{ left: `${SPOTS[spot].x}%`, top: `${SPOTS[spot].y + 4}%` }} aria-hidden>
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2, r = 26 + (i % 3) * 14;
        return <span key={i} className="rc-particle absolute rounded-full" style={{ width: coins ? 9 : 6, height: coins ? 9 : 6, background: coins ? "#fbbf24" : BURST_COLORS[i % BURST_COLORS.length], border: coins ? "1.5px solid #b45309" : undefined, ["--dx" as string]: `${Math.cos(a) * r}px`, ["--dy" as string]: `${Math.sin(a) * r - (coins ? 14 : 0)}px` }} />;
      })}
    </div>
  );
}

export function Decor({ theme, hour, minute }: { theme: ThemeKey; hour: number; minute: number }) {
  const t = THEMES[theme];
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-[10%]" style={{ background: t.wall }} />
      {[8, 22, 70, 84].map((x) => (
        <div key={x} className="absolute rounded-[3px] border border-white/60 overflow-hidden" style={{ left: `${x}%`, top: "1.5%", width: "9%", height: "6.5%", background: t.sky }}>
          {x === 22 && <span className="absolute rounded-full" style={{ right: "18%", top: "18%", width: "30%", aspectRatio: "1", background: theme === "night" ? "#fef9c3" : theme === "evening" ? "#fde68a" : "#fde047", boxShadow: theme === "night" ? "0 0 8px #fef08a" : undefined }} />}
          {theme === "night" && x !== 22 && <><span className="absolute w-0.5 h-0.5 bg-white rounded-full" style={{ left: "20%", top: "30%" }} /><span className="absolute w-0.5 h-0.5 bg-white rounded-full" style={{ left: "60%", top: "55%" }} /></>}
        </div>
      ))}
      <svg className="absolute" style={{ left: "47%", top: "1%", width: "6%" }} viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="18" fill={t.dark ? "#e2e8f0" : "#fff"} stroke={t.dark ? "#64748b" : "#94a3b8"} strokeWidth="2" />
        <line x1="20" y1="20" x2="20" y2="9" stroke="#334155" strokeWidth="2" strokeLinecap="round" transform={`rotate(${(minute / 60) * 360} 20 20)`} />
        <line x1="20" y1="20" x2="20" y2="13" stroke="#0f172a" strokeWidth="2.6" strokeLinecap="round" transform={`rotate(${(((hour % 12) + minute / 60) / 12) * 360} 20 20)`} />
      </svg>
      <svg className="absolute" style={{ right: "2%", bottom: "4%", width: "6%" }} viewBox="0 0 40 50" aria-hidden>
        <path d="M20 30C8 28 4 14 8 6c8 2 12 10 12 24zM20 30c12-2 16-16 12-24-8 2-12 10-12 24z" fill="#22c55e" opacity=".85" />
        <path d="M12 32h16l-2 14H14z" fill="#b45309" />
      </svg>
    </>
  );
}

/** แหล่งข้อมูลแทน API จริง (ใช้ในหน้า Mock /mock/refund-office) ; ฟังก์ชันต้องคงที่ (useCallback) */
export interface OfficeSource {
  list: () => Promise<{ role: RefundRole; me: string; items: RefundListItem[] }>;
  detail: (id: number) => Promise<RefundEventRow[]>;
  pollMs?: number;
}
const realList = () => fetchRefundList();
const realDetail = (id: number) => fetchRefund(id).then((r) => r.item.events);

type LogRow = { at: number; text: string };
type BurstRow = { k: number; spot: SpotKey; coins: boolean };
type Trace = { id: number; events: RefundEventRow[] | null; error?: string };

export function RefundOfficeScreen({ demo }: { demo?: OfficeSource } = {}) {
  const { session, ready: sessionReady } = useSession();
  const ready = sessionReady || !!demo;
  const listFn = demo?.list ?? realList;
  const detailFn = demo?.detail ?? realDetail;
  const pollMs = demo?.pollMs ?? POLL_MS;
  const selRef = useRef<number | null>(null);
  const [data, setData] = useState<{ role: RefundRole; me: string; items: RefundListItem[] } | null>(null);
  const [error, setError] = useState("");
  const [moving, setMoving] = useState<Set<number>>(new Set());
  const [log, setLog] = useState<LogRow[]>([]);
  const [bursts, setBursts] = useState<BurstRow[]>([]);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [group, setGroup] = useState<JobGroup | "">("");
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => "auto" as ThemePref);
  const prev = useRef<Map<number, RefundStatus> | null>(null);
  const burstSeq = useRef(0);

  useEffect(() => {
    if (!ready) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      listFn()
        .then((d) => {
          if (off) return;
          const before = prev.current;
          const next = new Map(d.items.map((j) => [j.id, j.status] as const));
          if (before) {
            const changed = d.items.filter((j) => before.has(j.id) && before.get(j.id) !== j.status);
            const fresh = d.items.filter((j) => !before.has(j.id));
            if (changed.length || fresh.length) {
              const now = Date.now();
              setMoving(new Set(changed.map((j) => j.id)));
              if (timer) clearTimeout(timer);
              timer = setTimeout(() => setMoving(new Set()), WALK_MS + 200);
              const s = selRef.current;
              if (s != null && changed.some((j) => j.id === s)) {
                detailFn(s).then((ev) => setTrace((t) => (t?.id === s ? { id: s, events: ev } : t))).catch(() => {});
              }
              setLog((l) => [
                ...changed.map((j) => ({ at: now, text: `${j.reqNo} ${j.custName}: ${STATUS_META[before.get(j.id)!].label} → ${STATUS_META[j.status].label}` })),
                ...fresh.map((j) => ({ at: now, text: `${j.reqNo} ${j.custName}: คำขอใหม่เข้าระบบ` })),
                ...l,
              ].slice(0, 12));
              const rows: BurstRow[] = changed.filter((j) => j.status === "transferred" || j.status === "closed")
                .map((j) => ({ k: ++burstSeq.current, spot: j.status === "closed" ? "door" : "accounting", coins: j.status === "transferred" }));
              if (rows.length) {
                setBursts((b) => [...b, ...rows]);
                setTimeout(() => setBursts((b) => b.filter((x) => !rows.some((r) => r.k === x.k))), WALK_MS + 1600);
              }
            }
          }
          prev.current = next;
          setData({ role: d.role, me: d.me, items: d.items });
          setUpdated(new Date());
          setError("");
        })
        .catch((e) => !off && setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    };
    load();
    const iv = setInterval(load, pollMs);
    // ไม่ล้าง timer ของการเดิน: หน้า Mock เปลี่ยน listFn ทุกครั้งที่กดปุ่ม (effect รันใหม่) ตัวละครต้องหยุดเดินเองได้
    return () => { off = true; clearInterval(iv); };
  }, [ready, listFn, detailFn, pollMs]);

  const nowMs = updated?.getTime() ?? 0;
  const hour = updated?.getHours() ?? 12;
  const minute = updated?.getMinutes() ?? 0;
  const theme: ThemeKey = pref === "auto" ? autoTheme(hour) : pref;
  const T = THEMES[theme];
  const isOverdue = (j: RefundListItem) => lateOf(j, nowMs);

  // ไม่ใช้ useMemo: React Compiler memo ให้เอง (useMemo เดิมถูกปฏิเสธ preserve-manual-memoization หลังเพิ่ม lateOf)
  const placed = (() => {
    const role = data?.role, me = data?.me;
    const cutoff = nowMs - CLOSED_DAYS * 86400000;
    const mine = (j: RefundListItem) =>
      j.requesterId === me || j.approverId === me || j.financeId === me ||
      (role === "finance" && j.status === "pending_finance") || (role === "accounting" && j.status === "pending_transfer");
    const out: { j: RefundListItem; spot: SpotKey; x: number; y: number; overdue: boolean }[] = [];
    const hidden: Record<string, number> = {};
    const groups = new Map<SpotKey, RefundListItem[]>();
    for (const j of data?.items ?? []) {
      const spot = SPOT_OF[j.status];
      if (!spot) continue; // ยกเลิก / ไม่อนุมัติ ไม่แสดง
      if (j.status === "closed" && new Date(j.updatedAt).getTime() < cutoff) continue;
      if (mineOnly && !mine(j)) continue;
      if (group && j.group !== group) continue;
      if (overdueOnly && !lateOf(j, nowMs)) continue;
      (groups.get(spot) ?? groups.set(spot, []).get(spot)!).push(j);
    }
    for (const [spot, list] of groups) {
      list.sort((a, b) => a.id - b.id);
      list.forEach((j, i) => {
        if (i >= MAX_PER_SPOT) { hidden[spot] = (hidden[spot] ?? 0) + 1; return; }
        const col = i % 5, row = Math.floor(i / 5);
        out.push({ j, spot, x: SPOTS[spot].x + (col - 2) * 4.2, y: SPOTS[spot].y + 20 + row * 9, overdue: lateOf(j, nowMs) });
      });
    }
    return { out, hidden, groups };
  })();

  const selected = sel != null ? (data?.items.find((j) => j.id === sel) ?? null) : null;
  const done = new Set(selected ? DONE[selected.status] : []);
  const backEdge = selected ? BACK_OF[selected.status] : undefined;
  const visited = new Set<SpotKey>(selected ? ["sales", ...EDGES.filter((e) => done.has(e.id)).map((e) => e.to)] : []);
  const here = selected ? SPOT_OF[selected.status] : undefined;

  const clearSel = () => { selRef.current = null; setSel(null); setTrace(null); };
  const pick = (id: number) => {
    if (sel === id) { clearSel(); return; }
    selRef.current = id;
    setSel(id);
    setTrace({ id, events: null });
    detailFn(id)
      .then((ev) => setTrace((t) => (t?.id === id ? { id, events: ev } : t)))
      .catch((e) => setTrace((t) => (t?.id === id ? { id, events: [], error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" } : t)));
  };

  if (!demo && (!ready || !session)) return null;
  const total = placed.out.filter((p) => p.j.status !== "closed").length + Object.values(placed.hidden).reduce((a, b) => a + b, 0);
  const overdueCount = (data?.items ?? []).filter(isOverdue).length;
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
      <header className="flex items-center justify-between gap-2 py-3 lg:py-5">
        <div className="flex items-center gap-2 min-w-0">
          {/* ผู้ที่สลับมุมมองได้ใช้ปุ่มสลับแทนปุ่มกลับ (ปุ่มกลับไป /app/refund จะถูกพากลับมาออฟฟิศตามมุมมองที่จำไว้) */}
          {(demo || !canSwitchView(data?.role)) && (
            <Link href={demo ? "/mock/refund-office" : "/app/refund"} className="w-9 h-9 rounded-full bg-white border border-slate-200 grid place-items-center shrink-0" aria-label="กลับรายการ"><Icon name="arrow_back" style={{ fontSize: 18 }} /></Link>
          )}
          <div className="min-w-0">
            <p className="text-[10px] text-slate-500 leading-tight">ขอคืนเงินลูกค้า กรณีลูกค้าจ่ายเงินตรง SCG</p>
            <h1 className="font-bold text-[16px] lg:text-[22px] text-[#231313] leading-tight">{demo ? "ตัวอย่าง: ออฟฟิศคืนเงิน" : "ออฟฟิศคืนเงิน"}</h1>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {!demo && canSwitchView(data?.role) && <RefundViewSwitch current="office" />}
          <p className="text-[11px] text-slate-500 text-right">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1 align-middle animate-pulse" />
            {updated ? `อัปเดต ${updated.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "กำลังโหลด..."}
          </p>
        </div>
      </header>

      {error && <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-[12px] text-red-700 mb-3">โหลดไม่สำเร็จ: {error}</p>}

      {/* แถบตัวกรอง + ธีม */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1 items-center">
        <button type="button" onClick={() => setMineOnly((v) => !v)} className={chip(mineOnly)}>งานของฉัน</button>
        <button type="button" onClick={() => setOverdueOnly((v) => !v)} className={chip(overdueOnly)}>เกิน SLA <span className="opacity-60">{overdueCount}</span></button>
        <select value={group} onChange={(e) => setGroup(e.target.value as JobGroup | "")} className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-600 outline-none" aria-label="กลุ่มงาน">
          <option value="">ทุกกลุ่มงาน</option>
          {JOB_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
        </select>
        <span className="mx-1 w-px h-5 bg-slate-200 shrink-0" />
        {PREFS.map((p) => <button key={p} type="button" onClick={() => setThemePref(p)} className={chip(pref === p)}>{p === "auto" ? `ธีมอัตโนมัติ (${THEMES[autoTheme(hour)].label})` : THEMES[p].label}</button>)}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px] pb-6">
        <div className={cn(card, "relative overflow-hidden aspect-[3/2] transition-colors")} style={{ background: T.bg }} onClick={clearSel}>
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: `linear-gradient(${T.grid} 1px,transparent 1px),linear-gradient(90deg,${T.grid} 1px,transparent 1px)`, backgroundSize: "40px 40px" }} />
          <Decor theme={theme} hour={hour} minute={minute} />

          {/* เส้นทาง Flow */}
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 150 100" aria-hidden>
            <defs>
              {[["g", "#16a34a"], ["s", T.line], ["r", "#e11d48"]].map(([k, c]) => (
                <marker key={k} id={`rc-arrow-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
                  <path d="M0 1 L9 5 L0 9 z" fill={c} />
                </marker>
              ))}
            </defs>
            {EDGES.map((e) => {
              const { d } = edgePath(e);
              const isDone = !!selected && done.has(e.id);
              const isBack = !!selected && backEdge === e.id;
              const dim = !!selected && !isDone && !isBack;
              const stroke = isBack ? "#e11d48" : isDone ? "#16a34a" : e.back ? "#fda4af" : T.line;
              const mk = isBack || (e.back && !isDone) ? "r" : isDone ? "g" : "s";
              return (
                <path key={e.id} d={d} fill="none" stroke={stroke} strokeWidth={isDone || isBack ? 0.9 : 0.5} strokeLinecap="round" opacity={dim ? 0.25 : 1}
                  strokeDasharray={isDone ? undefined : e.back ? "1.4 1.2" : "2 1.6"} className={isBack ? "rc-flowing" : undefined} markerEnd={`url(#rc-arrow-${mk})`} />
              );
            })}
          </svg>

          {/* ป้ายบนเส้นทาง */}
          {EDGES.map((e) => {
            const [mx, my] = edgePath(e).mid;
            const isDone = !!selected && done.has(e.id);
            const isBack = !!selected && backEdge === e.id;
            return (
              <div key={e.id} className={cn("absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full border px-1 py-0.5 text-[9px] font-semibold shadow-sm whitespace-nowrap pointer-events-none transition-opacity", T.dark ? "bg-slate-800/90 border-slate-600 text-slate-200" : "bg-white/95 border-slate-200 text-slate-600", e.back && "text-rose-600 border-rose-200", isDone && "border-emerald-400", isBack && "border-rose-500", selected && !isDone && !isBack && "opacity-40")} style={{ left: `${(mx / 150) * 100}%`, top: `${my}%` }}>
                {e.n != null && <span className={cn("w-4 h-4 rounded-full grid place-items-center text-white text-[9px]", isDone ? "bg-emerald-600" : "bg-slate-700")}>{e.n}</span>}
                <span className="hidden sm:inline pr-1">{e.label}</span>
              </div>
            );
          })}

          {/* โต๊ะ */}
          {(Object.keys(SPOTS) as SpotKey[]).map((k) => {
            const s = SPOTS[k];
            const n = placed.groups.get(k)?.length ?? 0;
            return (
              <div key={k} className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                {selected && here === k && <span className="rc-ring absolute left-1/2 top-[40%] w-16 h-16 rounded-full border-2 pointer-events-none" style={{ borderColor: s.color }} />}
                <div className="relative"><Person spot={k} />{k !== "door" && <Stack n={n} />}</div>
                <div className="-mt-1 rounded-md px-2 py-0.5 text-[9px] sm:text-[10px] font-bold text-white shadow-sm whitespace-nowrap flex items-center gap-1" style={{ background: s.color }}>
                  {selected && visited.has(k) && <Icon name="check_circle" style={{ fontSize: 11 }} />}
                  {s.label}{n > 0 && <span className="bg-white/25 rounded px-1">{n}</span>}
                </div>
                {k === "sales" && <span className="mt-0.5 rounded bg-emerald-600 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">เริ่ม</span>}
                {k === "door" && <span className="mt-0.5 rounded bg-slate-700 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">จบ</span>}
              </div>
            );
          })}

          {/* ตัวละครแทนคำขอ */}
          {placed.out.map(({ j, x, y, overdue }) => (
            <button
              key={j.id}
              type="button"
              onClick={(ev) => { ev.stopPropagation(); pick(j.id); }}
              title={`${j.reqNo} · ${j.custName} · ${baht2(j.amount)} · ${STATUS_META[j.status].label}`}
              className={cn("rc-mover group absolute -translate-x-1/2 -translate-y-1/2 z-10 hover:z-20 focus:outline-none", selected && selected.id !== j.id && "opacity-35")}
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              {selected?.id === j.id && <span className="rc-ring absolute left-1/2 top-1/2 w-9 h-9 rounded-full border-2 border-emerald-500 pointer-events-none" />}
              <Courier color={FOLDER[j.status] ?? "#64748b"} walking={moving.has(j.id)} mark={MARK[j.status] ?? null} overdue={overdue} />
              <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1 hidden group-hover:block whitespace-nowrap rounded-lg bg-slate-900 text-white text-[10px] px-2 py-1 shadow-lg">
                {j.reqNo} · {j.custName}<br />{baht2(j.amount)} · {STATUS_META[j.status].label}{overdue ? " · เกิน SLA" : ""}
              </span>
            </button>
          ))}

          {Object.entries(placed.hidden).map(([k, n]) => (
            <span key={k} className="absolute -translate-x-1/2 text-[10px] font-bold text-slate-500 bg-white border border-slate-200 rounded-full px-1.5" style={{ left: `${SPOTS[k as SpotKey].x}%`, top: `${SPOTS[k as SpotKey].y + 38}%` }}>+{n}</span>
          ))}

          {bursts.map((b) => <Burst key={b.k} spot={b.spot} coins={b.coins} />)}

          {data && placed.out.length === 0 && <p className={cn("absolute inset-x-0 top-1/2 text-center text-[12px]", T.dark ? "text-slate-400" : "text-slate-400")}>ไม่มีคำขอที่ตรงเงื่อนไข</p>}
        </div>

        <aside className="space-y-3">
          {selected ? (
            <div className={cn(card, "p-3")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10.5px] text-slate-400">{selected.reqNo}{selected.round > 1 ? ` · รอบที่ ${selected.round}` : ""}</p>
                  <p className="text-[14px] font-bold text-slate-800 truncate">{selected.custName}</p>
                  <p className="text-[11px] text-slate-500">{groupLabel(selected.group)} · {baht2(selected.amount)}</p>
                </div>
                <span className={cn("shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full", STATUS_META[selected.status].cls)}>{STATUS_META[selected.status].label}</span>
              </div>
              <ol className="mt-3 space-y-1.5">
                {STEPS.map((s, i) => {
                  const idx = stepIndex(selected.status);
                  const state = i < idx ? "done" : i === idx && selected.status !== "closed" ? "now" : "todo";
                  return (
                    <li key={s} className="flex items-center gap-2 text-[11.5px]">
                      <span className={cn("w-5 h-5 rounded-full grid place-items-center text-[10px] font-bold shrink-0", state === "done" ? "bg-emerald-600 text-white" : state === "now" ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400")}>{state === "done" ? "✓" : i + 1}</span>
                      <span className={cn(state === "todo" ? "text-slate-400" : "text-slate-700 font-semibold")}>{s}</span>
                      {state === "now" && <span className="text-[10px] text-amber-600">อยู่ขั้นนี้</span>}
                    </li>
                  );
                })}
              </ol>
              {BACK_OF[selected.status] && <p className="mt-2 rounded-lg bg-rose-50 text-rose-700 text-[11px] p-2">ถูกตีกลับ รอพนักงานขายแก้ไขแล้วส่งใหม่ (เส้นสีแดง)</p>}
              {selected.dueAt && !NOT_OVERDUE.includes(selected.status) && (
                <p className={cn("mt-2 text-[11px] font-semibold", isOverdue(selected) ? "text-red-600" : "text-slate-500")}>
                  {isOverdue(selected) ? "เกินกำหนด · " : "ครบกำหนด · "}{dateTh(selected.dueAt)}
                </p>
              )}
              <p className="text-[11px] font-bold text-slate-700 mt-3 mb-1">ไทม์ไลน์</p>
              {!trace || trace.events === null ? (
                <p className="text-[11px] text-slate-400">กำลังโหลด...</p>
              ) : trace.error ? (
                <p className="text-[11px] text-red-600">โหลดไทม์ไลน์ไม่สำเร็จ: {trace.error}</p>
              ) : trace.events.length === 0 ? (
                <p className="text-[11px] text-slate-400">ยังไม่มีเหตุการณ์</p>
              ) : (
                <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {trace.events.map((ev, i) => (
                    <li key={i} className="text-[11px] leading-snug text-slate-600 border-l-2 pl-2" style={{ borderColor: ev.tone === "bad" ? "#e11d48" : ev.tone === "warn" ? "#f59e0b" : ev.tone === "ok" ? "#16a34a" : "#cbd5e1" }}>
                      <span className="text-slate-400">{dateTh(ev.at, true)}</span> {ev.actor_name ? <b>{ev.actor_name} </b> : null}{ev.text}
                    </li>
                  ))}
                </ul>
              )}
              <Link href={demo ? "#" : `/app/refund/${selected.id}`} onClick={(e) => { if (demo) e.preventDefault(); }} className="mt-3 flex items-center justify-center gap-1 rounded-xl bg-slate-900 text-white text-[12px] font-semibold py-2">
                เปิดรายละเอียดคำขอ <Icon name="chevron_right" style={{ fontSize: 16 }} />
              </Link>
            </div>
          ) : (
            <div className={cn(card, "p-3")}>
              <p className="text-[12px] font-bold text-slate-700">กำลังดำเนินการ {total} คำขอ{overdueCount > 0 && <span className="ml-1 text-red-600">· เกิน SLA {overdueCount}</span>}</p>
              <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
                {(["pending_approval", "returned", "finance_returned", "pending_finance", "finance_working", "pending_transfer", "transferred", "closed"] as RefundStatus[]).map((s) => (
                  <div key={s} className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: FOLDER[s] }} />
                    <span className="truncate">{STATUS_META[s].label}</span>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 mt-2">แฟ้มสี = สถานะ · <b>กดตัวละคร</b> เพื่อดูเส้นทางที่งานนั้นผ่านมา · ! = ถูกตีกลับ · นาฬิกาแดง = เกิน SLA · เส้นสีแดงประ = ทางตีกลับ · งานที่ปิดแล้วแสดง {CLOSED_DAYS} วัน</p>
            </div>
          )}
          <div className={cn(card, "p-3")}>
            <p className="text-[12px] font-bold text-slate-700 mb-1.5">ความเคลื่อนไหวล่าสุด</p>
            {log.length === 0 ? (
              <p className="text-[11px] text-slate-400">รอการเปลี่ยนสถานะ ระบบตรวจทุก {pollMs / 1000} วินาที</p>
            ) : (
              <ul className="space-y-1.5">
                {log.map((r, i) => (
                  <li key={`${r.at}-${i}`} className="text-[11px] text-slate-600 leading-snug">
                    <span className="text-slate-400">{new Date(r.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span> {r.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
