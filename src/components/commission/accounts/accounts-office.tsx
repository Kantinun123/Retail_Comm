"use client";
/* ออฟฟิศบัญชีแอปของพนักงาน (แนวเดียวกับออฟฟิศ BOQ / คืนเงิน) — ใช้ฉาก ธีม ตัวละครเดิม
   ผังซ้าย -> ขวา: ร้านส่งคำขอพนักงานใหม่ -> เลนผู้ดูแลแอป (Admin / ทีมโย / SSS 4 โต๊ะ ใครกดรับก่อนได้งาน) -> พนักงาน (รับ User + ลงทะเบียน Incentive)
                  -> SSS ตรวจ Incentive -> ครบทุกแอป ; พนักงานพักงาน = เส้นแดงไปที่ปิด User
   1 พนักงาน x 1 ทีม = 1 ตัวละครถือแฟ้ม (ตัวเลขบนตัวละคร = แอปที่เปิดแล้ว / ทั้งหมดของทีมนั้น) ; สถานะเปลี่ยน = เดินไปจุดใหม่ */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { autoTheme, Courier, Decor, getThemePref, PREFS, setThemePref, Stack, subscribeTheme, THEMES, type ThemeKey, type ThemePref } from "@/components/commission/refund/refund-office-screen";

export type TeamKey = "admin" | "yo" | "sss";
export type SssKey = "jus" | "pan" | "icy" | "tee";
/** ผู้ดูแล SSS 4 คน (ระบบกดรับงาน ไม่แยกตามภาค) — ชื่อเล่นตรงกับ app_owners.nick */
export const SSS_PEOPLE: { k: SssKey; nick: string }[] = [
  { k: "jus", nick: "จัส" },
  { k: "pan", nick: "แพน" },
  { k: "icy", nick: "ไอซ์" },
  { k: "tee", nick: "ตี๋" },
];
export const sssKeyOfNick = (nick: string | null | undefined): SssKey | null => SSS_PEOPLE.find((p) => p.nick === nick)?.k ?? null;
export interface OfficeApp { t: string; team: TeamKey; st: "req" | "done" | "close" | "closed"; days?: number }
export interface OfficeEmp { id: string; nick: string; name: string; store: string; region: string; /** คนที่กดรับงาน Q-Chang (null = ยังไม่มีคนรับ) */ claim: SssKey | null; pos: string; active: boolean; apps: OfficeApp[]; reg?: "todo" | "review" | "fix" | "approved" }

const WALK_MS = 1800;
type LaneKey = "admin" | "yo" | "sss_inbox" | `sss_${SssKey}`;
type SpotKey = "start" | LaneKey | "se" | "review" | "done" | "closed";
const SSS_COLOR: Record<SssKey, string> = { jus: "#f59e0b", pan: "#ec4899", icy: "#14b8a6", tee: "#6366f1" };
const SSS_IMG: Record<SssKey, string> = { jus: "/refund-office/designer-bank.png", pan: "/refund-office/designer-pla.png", icy: "/refund-office/designer-ink.png", tee: "/refund-office/finance.png" };
const SPOTS: Record<SpotKey, { x: number; y: number; label: string; color: string; img?: string; sub?: string }> = {
  start: { x: 8, y: 50, label: "ร้านส่งคำขอพนักงานใหม่", color: "#d32029", img: "/refund-office/customer.png" },
  admin: { x: 36, y: 13, label: "Admin", color: "#7c3aed", img: "/refund-office/approver.png", sub: "Retail Comm · App Script" },
  yo: { x: 36, y: 37, label: "ทีมโย", color: "#0ea5e9", img: "/refund-office/designer-ink.png", sub: "CRM · Rudy · Speedy · RSD" },
  sss_inbox: { x: 9, y: 80, label: "งานใหม่ รอรับ (SSS)", color: "#f59e0b", sub: "คนแรกที่กดรับได้งาน" },
  sss_jus: { x: 26, y: 64, label: "SSS จัส", color: SSS_COLOR.jus, img: SSS_IMG.jus },
  sss_pan: { x: 46, y: 64, label: "SSS แพน", color: SSS_COLOR.pan, img: SSS_IMG.pan },
  sss_icy: { x: 26, y: 88, label: "SSS ไอซ์", color: SSS_COLOR.icy, img: SSS_IMG.icy },
  sss_tee: { x: 46, y: 88, label: "SSS ตี๋", color: SSS_COLOR.tee, img: SSS_IMG.tee },
  se: { x: 68, y: 45, label: "พนักงาน (รับ User)", color: "#d32029", img: "/refund-office/sales.png" },
  review: { x: 82, y: 80, label: "SSS ตรวจ Incentive", color: "#f59e0b", img: "/refund-office/accounting.png" },
  done: { x: 93, y: 26, label: "ครบทุกแอป", color: "#16a34a" },
  closed: { x: 93, y: 58, label: "ปิด User แล้ว", color: "#64748b" },
};
const PERSONS: LaneKey[] = ["sss_jus", "sss_pan", "sss_icy", "sss_tee"];
const LANES: LaneKey[] = ["admin", "yo", "sss_inbox", ...PERSONS];
const isLane = (k: SpotKey): k is LaneKey => (LANES as string[]).includes(k);
/** โต๊ะของทีม: SSS = ยังไม่มีคนรับ -> กองงานรอรับ ; มีคนรับแล้ว -> โต๊ะของคนที่รับ */
const laneOf = (t: TeamKey, e: OfficeEmp): LaneKey => (t === "sss" ? (e.claim ? (`sss_${e.claim}` as LaneKey) : "sss_inbox") : t);
/** เส้นทางที่ผ่านแล้วจนถึงโต๊ะนั้น (req = ส่งคำขอถึงโต๊ะ ; give = เปิด User ส่งให้พนักงานแล้ว) */
const pathReq = (l: LaneKey): string[] => (l === "sss_inbox" ? ["req-sss_inbox"] : l.startsWith("sss_") ? ["req-sss_inbox", `claim-${l}`] : [`req-${l}`]);
const pathGive = (l: LaneKey): string[] => (l === "sss_inbox" ? ["req-sss_inbox"] : [...pathReq(l), `give-${l}`]);
type Edge = { id: string; from: SpotKey; to: SpotKey; n: number | null; label: string | null; ctrl?: [number, number]; back?: boolean; kind?: "close" };
const EDGES: Edge[] = [
  ...(["admin", "yo", "sss_inbox"] as LaneKey[]).map((t, i): Edge => ({ id: `req-${t}`, from: "start", to: t, n: i === 0 ? 1 : null, label: i === 0 ? "ระบบสร้างคำขอ User ตามแอปของตำแหน่ง" : null })),
  ...PERSONS.map((t, i): Edge => ({ id: `claim-${t}`, from: "sss_inbox", to: t, n: i === 0 ? 2 : null, label: i === 0 ? "กดรับงาน" : null })),
  ...LANES.filter((t) => t !== "sss_inbox").map((t, i): Edge => ({ id: `give-${t}`, from: t, to: "se", n: i === 0 ? 3 : null, label: i === 0 ? "เปิด User ส่งให้พนักงาน" : null })),
  { id: "submit", from: "se", to: "review", n: 4, label: "ลงทะเบียน Incentive แล้วส่งตรวจ" },
  { id: "fix", from: "review", to: "se", n: null, label: "ส่งกลับแก้", ctrl: [74, 62], back: true },
  { id: "ok", from: "review", to: "done", n: 5, label: "อนุมัติ" },
  { id: "all", from: "se", to: "done", n: null, label: "ครบ (ไม่มีขั้น Incentive)", ctrl: [80, 28] },
  ...LANES.filter((t) => t !== "sss_inbox").map((t, i): Edge => ({ id: `close-${t}`, from: t, to: "closed", n: null, label: i === 0 ? "พักงาน/ย้ายร้าน → ปิด User" : null, kind: "close", ctrl: [70, SPOTS[t].y < 50 ? 4 : 98] })),
];
const pt = (k: SpotKey): [number, number] => [SPOTS[k].x * 1.5, SPOTS[k].y];
function edgePath(e: Edge): { d: string; mid: [number, number] } {
  const [x1, y1] = pt(e.from), [x2, y2] = pt(e.to);
  if (!e.ctrl) return { d: `M${x1} ${y1} L${x2} ${y2}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
  const cx = e.ctrl[0] * 1.5, cy = e.ctrl[1];
  return { d: `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`, mid: [0.25 * x1 + 0.5 * cx + 0.25 * x2, 0.25 * y1 + 0.5 * cy + 0.25 * y2] };
}

interface Cour { id: string; empId: string; spot: SpotKey; team?: TeamKey; color: string; mark: string | null; late: boolean; trace: string[]; back?: string }
const laneColor = (l: LaneKey) => SPOTS[l].color;
/** แปลงข้อมูลพนักงาน -> ตัวละคร (1 พนักงาน x 1 ทีม) ; ครบทุกอย่างแล้ว = ตัวเดียวที่ "ครบทุกแอป" */
function couriersOf(e: OfficeEmp): Cour[] {
  const byTeam = (["admin", "yo", "sss"] as TeamKey[]).map((t) => ({ t, apps: e.apps.filter((a) => a.team === t) })).filter((x) => x.apps.length > 0);
  if (!e.active) {
    return byTeam.map(({ t, apps }) => {
      const l = laneOf(t, e), pending = apps.some((a) => a.st === "close");
      return { id: `${e.id}:${t}`, empId: e.id, spot: pending ? l : "closed", team: t, color: pending ? "#e11d48" : "#94a3b8", mark: pending ? "ปิด" : "✓", late: false, trace: pending ? pathReq(l) : [...pathGive(l), `close-${l}`] };
    });
  }
  const pendingAny = byTeam.some(({ apps }) => apps.some((a) => a.st === "req"));
  const regOk = !e.reg || e.reg === "approved";
  if (!pendingAny && regOk) {
    return [{ id: `${e.id}:all`, empId: e.id, spot: "done", color: "#16a34a", mark: "★", late: false, trace: [...byTeam.flatMap(({ t }) => pathGive(laneOf(t, e))), ...(e.reg ? ["submit", "ok"] : ["all"])] }];
  }
  return byTeam.map(({ t, apps }) => {
    const l = laneOf(t, e), total = apps.length, done = apps.filter((a) => a.st === "done").length;
    const waiting = apps.some((a) => a.st === "req");
    // ยังไม่มีคนรับเกิน 4 ชม.ทำการ (ตัวอย่าง: วัน >= 1) = เตือน ; มีคนรับแล้ว = เตือนเมื่อค้างเกิน 3 วัน
    const late = apps.some((a) => a.st === "req" && (a.days ?? 0) >= (l === "sss_inbox" ? 1 : 3));
    if (waiting) return { id: `${e.id}:${t}`, empId: e.id, spot: l as SpotKey, team: t, color: laneColor(l), mark: `${done}/${total}`, late, trace: pathReq(l) };
    if (t === "sss" && e.reg === "review") return { id: `${e.id}:${t}`, empId: e.id, spot: "review" as SpotKey, team: t, color: "#8b5cf6", mark: "ตรวจ", late: false, trace: [...pathGive(l), "submit"] };
    if (t === "sss" && (e.reg === "todo" || e.reg === "fix")) return { id: `${e.id}:${t}`, empId: e.id, spot: "se" as SpotKey, team: t, color: e.reg === "fix" ? "#e11d48" : "#f97316", mark: "!", late: false, trace: pathGive(l), back: e.reg === "fix" ? "fix" : undefined };
    return { id: `${e.id}:${t}`, empId: e.id, spot: "se" as SpotKey, team: t, color: "#14b8a6", mark: `${done}/${total}`, late: false, trace: pathGive(l) };
  });
}

const slot = (k: SpotKey, i: number): [number, number] => {
  const s = SPOTS[k];
  if (k === "admin" || k === "yo") { const col = i % 4, row = Math.floor(i / 4); return [s.x + 7 + col * 3.4, s.y - 3 + row * 7]; }
  if (k === "sss_inbox") return [s.x + 5.5 + (i % 2) * 3.4, s.y - 8 + Math.floor(i / 2) * 6];
  if (isLane(k)) { const col = i % 3, row = Math.floor(i / 3); return [s.x + 6.5 + col * 3.4, s.y - 4 + row * 7]; }
  const col = i % 3, row = Math.floor(i / 3);
  return [s.x - 3.6 + col * 3.6, s.y + 15 + row * 8];
};
function Desk({ k }: { k: SpotKey }) {
  const s = SPOTS[k];
  // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public
  if (s.img) return <img src={s.img} alt="" draggable={false} className={cn("w-auto select-none drop-shadow-sm", isLane(k) && k.startsWith("sss") ? "h-9 sm:h-12 lg:h-14" : "h-12 sm:h-[4.5rem] lg:h-20")} />;
  if (k === "sss_inbox") return (
    <svg viewBox="0 0 60 50" className="h-9 sm:h-12 lg:h-14 w-auto drop-shadow-sm" aria-hidden>
      <path d="M6 22h48l-5 24H11z" fill="#fde68a" stroke="#b45309" strokeWidth="1.5" />
      <path d="M6 22l8-14h32l8 14" fill="none" stroke="#b45309" strokeWidth="1.5" />
      <rect x="16" y="12" width="28" height="14" rx="1.5" fill="#fff" stroke="#94a3b8" />
      <path d="M20 17h20M20 21h14" stroke="#94a3b8" strokeWidth="1.4" />
      <path d="M22 30h16v5H22z" fill="#f59e0b" />
    </svg>
  );
  if (k === "done") return (
    <svg viewBox="0 0 60 70" className="h-11 sm:h-14 lg:h-[4.5rem] w-auto drop-shadow-sm" aria-hidden>
      <path d="M18 8h24v14c0 10-6 17-12 17s-12-7-12-17z" fill="#facc15" stroke="#b45309" strokeWidth="1.5" />
      <path d="M18 12H9c0 9 5 13 10 13M42 12h9c0 9-5 13-10 13" fill="none" stroke="#b45309" strokeWidth="2" />
      <rect x="26" y="38" width="8" height="12" fill="#eab308" /><rect x="16" y="50" width="28" height="10" rx="2" fill="#92400e" />
    </svg>
  );
  return (
    <svg viewBox="0 0 60 70" className="h-11 sm:h-14 lg:h-[4.5rem] w-auto drop-shadow-sm" aria-hidden>
      <path d="M14 18h32l-4 46H18z" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
      <rect x="10" y="12" width="40" height="7" rx="2" fill="#64748b" />
      <path d="M24 26v32M30 26v32M36 26v32" stroke="#475569" strokeWidth="1.2" opacity=".6" />
    </svg>
  );
}
const POS = (p: string) => ({ se: "SE", area_mng: "Area", coach: "Coach", store_mgr: "ผู้จัดการร้าน", store_exec: "ผู้บริหารร้าน", sale_floor: "Sale floor" }[p] ?? (p || "พนักงาน"));
const spotTh = (k: SpotKey) => SPOTS[k].label;

export function AppAccountsOffice({ emps }: { emps: OfficeEmp[] }) {
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => "auto" as ThemePref);
  const [sel, setSel] = useState<string | null>(null);
  const [moving, setMoving] = useState<Set<string>>(new Set());
  const [lateOnly, setLateOnly] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const prev = useRef<Map<string, SpotKey> | null>(null);
  const now = new Date();
  const hour = now.getHours(), minute = now.getMinutes();
  const theme: ThemeKey = pref === "auto" ? autoTheme(hour) : pref;
  const T = THEMES[theme];

  const cours = emps.flatMap(couriersOf);
  const sig = cours.map((c) => `${c.id}=${c.spot}`).join("|");
  useEffect(() => {
    const m = new Map(cours.map((c) => [c.id, c.spot] as const));
    const before = prev.current;
    prev.current = m;
    if (!before) return;
    const ch = cours.filter((c) => before.get(c.id) !== undefined && before.get(c.id) !== c.spot);
    const fresh = cours.filter((c) => !before.has(c.id));
    if (!ch.length && !fresh.length) return;
    setMoving(new Set(ch.map((c) => c.id)));
    const t = setTimeout(() => setMoving(new Set()), WALK_MS + 200);
    const nick = (id: string) => emps.find((e) => e.id === id)?.nick ?? "";
    setLog((l) => [...ch.map((c) => `${nick(c.empId)}: ${spotTh(before.get(c.id)!)} → ${spotTh(c.spot)}`), ...fresh.map((c) => `${nick(c.empId)}: คำขอใหม่เข้าระบบ → ${spotTh(c.spot)}`), ...l].slice(0, 10));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- เทียบเฉพาะตำแหน่งตัวละคร (sig)
  }, [sig]);

  const visible = cours.filter((c) => !lateOnly || c.late);
  const groups = new Map<SpotKey, Cour[]>();
  for (const c of visible) (groups.get(c.spot) ?? groups.set(c.spot, []).get(c.spot)!).push(c);
  const out: { c: Cour; x: number; y: number }[] = [];
  for (const [k, list] of groups) list.slice(0, 12).forEach((c, i) => { const [x, y] = slot(k, i); out.push({ c, x, y }); });

  const selC = sel ? cours.find((c) => c.id === sel) ?? null : null;
  const selEmp = selC ? emps.find((e) => e.id === selC.empId) ?? null : null;
  const doneEdges = new Set(selC?.trace ?? []);
  const showClose = (e: Edge) => (selC ? !!selEmp && !selEmp.active && selC.color === "#e11d48" && e.from === selC.spot : e.id === "close-admin");
  const visibleEdges = EDGES.filter((e) => (e.kind === "close" ? showClose(e) : e.back ? (selC ? selC.back === e.id : true) : true));
  const lateCount = cours.filter((c) => c.late).length;
  const load = LANES.map((l) => { const mine = cours.filter((c) => c.spot === l); return { l, n: mine.length, late: mine.filter((c) => c.late).length }; });
  const reviewN = cours.filter((c) => c.spot === "review").length;
  const chip = (on: boolean) => cn("shrink-0 px-3 py-1.5 rounded-full text-[11.5px] font-semibold border transition", on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200");
  const sssNick = (k: SssKey) => SSS_PEOPLE.find((p) => p.k === k)?.nick ?? "—";

  return (
    <>
      <style>{`
        @keyframes rc-bob { from { transform: translateY(0) rotate(-4deg); } to { transform: translateY(-5px) rotate(4deg); } }
        @keyframes rc-blink { 50% { opacity: .35; } }
        @keyframes rc-sweat { from { transform: translateX(-1px); } to { transform: translateX(1px); } }
        @keyframes rc-pulse { 0% { transform: translate(-50%,-50%) scale(.8); opacity: .9; } 100% { transform: translate(-50%,-50%) scale(1.5); opacity: 0; } }
        @keyframes rc-flow { to { stroke-dashoffset: -4; } }
        .rc-walk { animation: rc-bob .3s ease-in-out infinite alternate; }
        .rc-sweat { animation: rc-sweat .12s linear infinite alternate; }
        .rc-blink { animation: rc-blink 1s ease-in-out infinite; }
        .rc-ring { animation: rc-pulse 1.4s ease-out infinite; }
        .rc-flowing { stroke-dasharray: 2 2; animation: rc-flow .6s linear infinite; }
        .rc-mover { transition: left ${WALK_MS}ms ease-in-out, top ${WALK_MS}ms ease-in-out, opacity .3s; }
        @media (prefers-reduced-motion: reduce) { .rc-walk,.rc-sweat,.rc-blink,.rc-ring,.rc-flowing { animation: none; } .rc-mover { transition: none; } }
      `}</style>
      <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1 items-center">
        <button type="button" onClick={() => setLateOnly((v) => !v)} className={chip(lateOnly)}>ค้างเกิน 3 วัน <span className="opacity-60">{lateCount}</span></button>
        <span className="mx-1 w-px h-5 bg-slate-200 shrink-0" />
        {PREFS.map((p) => <button key={p} type="button" onClick={() => setThemePref(p)} className={chip(pref === p)}>{p === "auto" ? `ธีมอัตโนมัติ (${THEMES[autoTheme(hour)].label})` : THEMES[p].label}</button>)}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_300px] pb-6">
        <div className="relative overflow-hidden aspect-[3/2] rounded-2xl border border-slate-200 shadow-sm transition-colors" style={{ background: T.bg }} onClick={() => setSel(null)}>
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: `linear-gradient(${T.grid} 1px,transparent 1px),linear-gradient(90deg,${T.grid} 1px,transparent 1px)`, backgroundSize: "40px 40px" }} />
          <Decor theme={theme} hour={hour} minute={minute} />
          {LANES.map((l) => {
            const big = l === "admin" || l === "yo";
            return <div key={l} className="absolute rounded-2xl pointer-events-none" style={{ left: `${SPOTS[l].x - (big ? 7 : l === "sss_inbox" ? 5 : 6)}%`, width: big ? "24%" : l === "sss_inbox" ? "15%" : "18.5%", top: `${SPOTS[l].y - (big ? 10 : 9)}%`, height: big ? "20%" : "18%", background: `${SPOTS[l].color}${T.dark ? "26" : "12"}`, border: `1px dashed ${SPOTS[l].color}55` }} />;
          })}
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 150 100" aria-hidden>
            <defs>
              {[["g", "#16a34a"], ["s", T.line], ["r", "#e11d48"]].map(([k, c]) => (
                <marker key={k} id={`aa-arrow-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerUnits="userSpaceOnUse" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill={c} /></marker>
              ))}
            </defs>
            {visibleEdges.map((e) => {
              const isDone = doneEdges.has(e.id), isBack = !!selC && selC.back === e.id, isClose = e.kind === "close";
              const stroke = isBack || (isClose && !!selC) ? "#e11d48" : isDone ? "#16a34a" : e.back || isClose ? "#fda4af" : T.line;
              const mk = isBack || e.back || isClose ? "r" : isDone ? "g" : "s";
              return <path key={e.id} d={edgePath(e).d} fill="none" stroke={stroke} strokeWidth={isDone || isBack ? 1 : 0.5} strokeLinecap="round" opacity={selC && !isDone && !isBack && !isClose ? 0.15 : 1}
                strokeDasharray={isDone ? undefined : e.back || isClose ? "1.4 1.2" : "2 1.6"} className={isBack ? "rc-flowing" : undefined} markerEnd={`url(#aa-arrow-${mk})`} />;
            })}
          </svg>
          {visibleEdges.filter((e) => e.label || e.n != null).map((e) => {
            const [mx, my] = edgePath(e).mid;
            const isDone = doneEdges.has(e.id);
            return (
              <div key={e.id} className={cn("absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full border px-1 py-0.5 text-[9px] font-semibold shadow-sm whitespace-nowrap pointer-events-none", T.dark ? "bg-slate-800/90 border-slate-600 text-slate-200" : "bg-white/95 border-slate-200 text-slate-600", (e.back || e.kind === "close") && "text-rose-600 border-rose-200", isDone && "border-emerald-400", selC && !isDone && "opacity-40")} style={{ left: `${(mx / 150) * 100}%`, top: `${my}%` }}>
                {e.n != null && <span className={cn("w-4 h-4 rounded-full grid place-items-center text-white text-[9px]", isDone ? "bg-emerald-600" : "bg-slate-700")}>{e.n}</span>}
                {e.label && <span className={cn(e.n != null && "hidden sm:inline", "pr-1")}>{e.label}</span>}
              </div>
            );
          })}
          {(Object.keys(SPOTS) as SpotKey[]).map((k) => {
            const s = SPOTS[k], n = groups.get(k)?.length ?? 0, ld = load.find((l) => l.l === k);
            return (
              <div key={k} className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                {selC && selC.spot === k && <span className="rc-ring absolute left-1/2 top-[40%] w-14 h-14 rounded-full border-2 pointer-events-none" style={{ borderColor: s.color }} />}
                <div className="relative"><Desk k={k} />{(isLane(k) || k === "se") && <Stack n={n} />}</div>
                <div className="-mt-1 rounded-md px-1.5 py-0.5 text-[8.5px] sm:text-[10px] font-bold text-white shadow-sm whitespace-nowrap flex items-center gap-1" style={{ background: s.color }}>{s.label}{n > 0 && <span className="bg-white/25 rounded px-1">{n}</span>}</div>
                {ld && ld.late > 0 && <span className="mt-0.5 rounded bg-red-600 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">ค้างเกิน 3 วัน {ld.late}</span>}
                {s.sub && <span className="mt-0.5 hidden sm:block text-[9px] font-semibold text-slate-500">{s.sub}</span>}
                {k === "start" && <span className="mt-0.5 rounded bg-emerald-600 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">เริ่ม</span>}
                {k === "se" && <span className="mt-0.5 hidden sm:block text-[9px] font-semibold text-slate-500">! = รอลงทะเบียน Incentive</span>}
                {k === "review" && <span className="mt-0.5 hidden sm:block text-[9px] font-semibold text-slate-500">คนเดียวกับผู้รับงานเปิด User</span>}
                {k === "done" && <span className="mt-0.5 rounded bg-slate-700 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-px">จบ</span>}
              </div>
            );
          })}
          {out.map(({ c, x, y }) => {
            const e = emps.find((q) => q.id === c.empId)!;
            return (
              <button key={c.id} type="button" onClick={(ev) => { ev.stopPropagation(); setSel((v) => (v === c.id ? null : c.id)); }} title={`${e.nick} · ${POS(e.pos)}`}
                className={cn("rc-mover group absolute -translate-x-1/2 -translate-y-1/2 z-10 hover:z-20 focus:outline-none", selC && selC.id !== c.id && "opacity-35")} style={{ left: `${x}%`, top: `${y}%` }}>
                {selC?.id === c.id && <span className="rc-ring absolute left-1/2 top-1/2 w-9 h-9 rounded-full border-2 border-emerald-500 pointer-events-none" />}
                <Courier color={c.color} walking={moving.has(c.id)} mark={c.mark} overdue={c.late} />
                <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-full mb-1 hidden group-hover:block whitespace-nowrap rounded-lg bg-slate-900 text-white text-[10px] px-2 py-1 shadow-lg">{e.nick} · {POS(e.pos)} · ภาค{e.region}<br />{spotTh(c.spot)}{c.late ? " · ค้างเกิน 3 วัน" : ""}</span>
              </button>
            );
          })}
        </div>

        <aside className="space-y-3">
          {selEmp && selC ? (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3">
              <p className="text-[14px] font-bold text-slate-800">{selEmp.name} <span className="font-semibold text-slate-400">({selEmp.nick})</span></p>
              <p className="text-[11px] text-slate-500">{POS(selEmp.pos)} · {selEmp.store} · ภาค{selEmp.region}{!selEmp.active ? " · พักงาน" : ""}</p>
              <p className="mt-1 text-[11.5px] font-semibold text-slate-700">ตอนนี้อยู่ที่: {spotTh(selC.spot)}</p>
              <p className="text-[11px] text-slate-500">ผู้รับงาน Q-Chang: <b>{selEmp.claim ? `SSS ${sssNick(selEmp.claim)}` : "ยังไม่มีคนรับ (อยู่ในกองงานรอรับ)"}</b></p>
              <ul className="mt-2 space-y-1">
                {selEmp.apps.map((a) => (
                  <li key={a.t} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: SPOTS[laneOf(a.team, selEmp)].color }} />
                    <span className="min-w-0 flex-1 truncate text-slate-700">{a.t}</span>
                    <span className={cn("text-[10.5px] font-bold", a.st === "done" ? "text-emerald-600" : a.st === "req" ? ((a.days ?? 0) >= 3 ? "text-rose-600" : "text-amber-600") : "text-slate-400")}>
                      {a.st === "done" ? "มี User แล้ว" : a.st === "req" ? `รอ${a.days ? ` ${a.days} วัน` : ""}` : a.st === "close" ? "รอปิด" : "ปิดแล้ว"}
                    </span>
                  </li>
                ))}
              </ul>
              {selEmp.reg && <p className="mt-2 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] text-indigo-800">ข้อมูลรับค่า Incentive: <b>{{ todo: "ต้องลงทะเบียน", review: "รอ SSS ตรวจ", fix: "ส่งกลับแก้", approved: "อนุมัติแล้ว" }[selEmp.reg]}</b></p>}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3">
              <p className="text-[12px] font-bold text-slate-700">กำลังดำเนินการ {cours.filter((c) => c.spot !== "done" && c.spot !== "closed").length} แฟ้ม{lateCount > 0 && <span className="ml-1 text-red-600">· ค้างเกิน 3 วัน {lateCount}</span>}</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {load.map(({ l, n, late }) => (
                  <div key={l} className="rounded-xl border border-slate-200 px-1.5 py-1">
                    <span className="flex items-center gap-1 text-[11px] font-bold truncate" style={{ color: SPOTS[l].color }}><span className="w-2 h-2 rounded-full shrink-0" style={{ background: SPOTS[l].color }} />{SPOTS[l].label.replace("SSS ", "")}</span>
                    <span className="block text-[10px] text-slate-500">รอ {n}{late > 0 && <span className="text-red-600 font-semibold"> · เกิน {late}</span>}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">รอ SSS ตรวจ Incentive: <b>{reviewN}</b> แฟ้ม</p>
              <p className="text-[10px] text-slate-400 mt-2">1 ตัวละคร = พนักงาน 1 คน x ทีมผู้ดูแล 1 ทีม · SSS 4 โต๊ะ ใครกดรับก่อนได้งาน · ตัวเลขบนตัวละคร = แอปที่เปิดแล้ว/ทั้งหมดของทีมนั้น · ! = รอลงทะเบียน Incentive (แดง = ส่งกลับแก้) · ★ = ครบทุกแอป · “ปิด” = รอปิด User · นาฬิกาแดง = ค้างเกิน 3 วัน · กดตัวละครเพื่อดูเส้นทางและรายการแอป</p>
            </div>
          )}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3">
            <p className="text-[12px] font-bold text-slate-700 mb-1.5">ความเคลื่อนไหวล่าสุด</p>
            {log.length === 0 ? <p className="text-[11px] text-slate-400">ยังไม่มีความเคลื่อนไหวตั้งแต่เปิดหน้านี้ (หน้านี้อัปเดตเองทุก 15 วินาที)</p> : (
              <ul className="space-y-1.5">{log.map((r, i) => <li key={`${i}-${r}`} className="text-[11px] text-slate-600 leading-snug">{r}</li>)}</ul>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
