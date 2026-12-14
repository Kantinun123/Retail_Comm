"use client";
/* ติดตามงาน (หน้าแรกพนักงานขาย, หน้าใหม่) — งานทีละชิ้นจาก Lead / Timeline / Opp / กลุ่ม Line / BOQ / คืนเงิน / รีวิวลูกค้า
   2 มุมมอง: กระดาน (4 คอลัมน์ตามความเร่ง) | รายการ (ค้นหา + เรียง) ; เริ่มต้นตามจอ มือถือ = รายการ, ≥768px = กระดาน ; เลือกเองแล้วจำไว้
   ระบบจัดคอลัมน์ให้อัตโนมัติ (ลากย้ายไม่ได้ เพราะสถานะจริงอยู่ใน CRM / Rudy / App Script) */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { useSession } from "@/lib/commission/session";
import { cn } from "@/lib/utils";
import { SalesHeader, baht, glass } from "./shared";
import { QuotePlanHomeCard } from "@/components/commission/quote-plan/quote-plan-card";
import { WorkNavChips } from "@/components/commission/work-nav";

type Col = "today" | "week" | "wait" | "done";
interface Item { id: string; col: Col; type: string; title: string; sub: string; days: number | null; action: string | null; href: string | null; external?: boolean }
interface WorkData { ok: boolean; error?: string; today: string; items: Item[]; monthNow: { period: string; product: number; service: number }; flags: { boq: boolean; boqCreate: boolean; refund: boolean } }

const COLS: { k: Col; t: string; s: string; tone: string }[] = [
  { k: "today", t: "ด่วนวันนี้", s: "เกินกำหนด / ต้องตอบ", tone: "bg-rose-500" },
  { k: "week", t: "สัปดาห์นี้", s: "ทำให้เสร็จก่อนศุกร์", tone: "bg-amber-400" },
  { k: "wait", t: "รอคนอื่น", s: "ห้องแบบ / ทีมสำรวจ / Finance", tone: "bg-sky-500" },
  { k: "done", t: "เสร็จล่าสุด", s: "7 วันที่ผ่านมา", tone: "bg-emerald-500" },
];
const COL_RANK: Record<Col, number> = { today: 0, week: 1, wait: 2, done: 3 };
const TYPE: Record<string, { t: string; i: string; c: string }> = {
  lead: { t: "Lead", i: "person_search", c: "bg-violet-50 text-violet-700" },
  sla: { t: "Timeline", i: "timer", c: "bg-rose-50 text-rose-700" },
  opp: { t: "Opp CRM", i: "update", c: "bg-slate-100 text-slate-700" },
  line: { t: "กลุ่ม Line", i: "forum", c: "bg-emerald-50 text-emerald-700" },
  boq: { t: "BOQ", i: "design_services", c: "bg-sky-50 text-sky-700" },
  refund: { t: "คืนเงิน", i: "currency_exchange", c: "bg-teal-50 text-teal-700" },
  csat: { t: "รีวิวลูกค้า", i: "sentiment_dissatisfied", c: "bg-orange-50 text-orange-700" },
};

/* ---------- มุมมองที่เลือก (localStorage ; ยังไม่เลือก = ตามขนาดจอ) ---------- */
type View = "board" | "list";
const VIEW_KEY = "salesWorkView";
const viewListeners = new Set<() => void>();
function subscribeView(f: () => void) {
  viewListeners.add(f);
  const mq = window.matchMedia("(min-width: 768px)");
  mq.addEventListener("change", f);
  return () => { viewListeners.delete(f); mq.removeEventListener("change", f); };
}
function readView(): View {
  try { const v = localStorage.getItem(VIEW_KEY); if (v === "board" || v === "list") return v; } catch { /* */ }
  return window.matchMedia("(min-width: 768px)").matches ? "board" : "list";
}
const pickView = (v: View) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* */ } viewListeners.forEach((f) => f()); };

/* ---------- ข้อมูล: แสดงชุดล่าสุดทันทีเมื่อกลับมาหน้านี้ แล้วโหลดใหม่เบื้องหลัง ---------- */
let cache: WorkData | null = null;
function useWork() {
  const [d, setD] = useState<WorkData | null>(cache);
  useEffect(() => {
    let stop = false;
    fetch("/api/sales-home?part=work", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "โหลดไม่สำเร็จ" })).then((x: WorkData) => {
      if (x.ok) cache = x;
      if (!stop && (x.ok || !cache)) setD(x);
    });
    return () => { stop = true; };
  }, []);
  return d;
}

function TypeChips({ f, setF, all }: { f: string | null; setF: (v: string | null) => void; all: Item[] }) {
  const types = [...new Set(all.map((b) => b.type))];
  const chip = (on: boolean) => cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", on ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200");
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <button onClick={() => setF(null)} className={chip(!f)}>ทั้งหมด {all.length}</button>
      {types.map((t) => <button key={t} onClick={() => setF(f === t ? null : t)} className={chip(f === t)}>{TYPE[t]?.t ?? t} {all.filter((b) => b.type === t).length}</button>)}
    </div>
  );
}
function TypeTag({ b }: { b: Item }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-bold", TYPE[b.type]?.c)}><Icon name={TYPE[b.type]?.i ?? "task"} style={{ fontSize: 12 }} />{TYPE[b.type]?.t ?? b.type}</span>;
}
function Days({ b }: { b: Item }) {
  if (b.days == null || b.col === "done") return null;
  return <span className={cn("whitespace-nowrap text-[10.5px] font-bold", b.days > 7 ? "text-rose-600" : "text-slate-400")}>{b.days} วัน</span>;
}
/** ปุ่ม/ลิงก์ทำต่อ — ลิงก์นอกแอป (CRM) เปิดแท็บใหม่ */
function Go({ b, className, children }: { b: Item; className: string; children: React.ReactNode }) {
  if (!b.href) return <div className={className}>{children}</div>;
  return b.external
    ? <a href={b.href} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>
    : <Link href={b.href} className={className}>{children}</Link>;
}
const actionCls = "mt-1.5 inline-flex items-center gap-0.5 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700";

function Board({ all, focus, onFocus }: { all: Item[]; focus: Col | null; onFocus: (c: Col | null) => void }) {
  const [f, setF] = useState<string | null>(null);
  const mcol: Col = focus ?? "today";
  const items = all.filter((b) => !f || b.type === f);
  const colItems = (k: Col) => items.filter((b) => b.col === k).sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const Column = ({ c }: { c: (typeof COLS)[number] }) => (
    <div className={cn("flex min-w-0 flex-col rounded-2xl bg-slate-100/80 p-2 transition", focus === c.k && "md:ring-2 md:ring-indigo-400", focus && focus !== c.k && "md:opacity-45")}>
      <div className="mb-2 flex items-center gap-2 px-1">
        <i className={cn("h-2.5 w-2.5 shrink-0 rounded-full", c.tone)} />
        <b className="shrink-0 whitespace-nowrap text-[13px] text-slate-800">{c.t}</b>
        <span className="shrink-0 rounded-full bg-white px-1.5 text-[11px] font-bold text-slate-600">{colItems(c.k).length}</span>
        <span title={c.s} className="ml-auto min-w-0 truncate text-[10.5px] text-slate-400">{c.s}</span>
      </div>
      <div className="space-y-2">
        {colItems(c.k).map((b) => (
          <Go key={b.id} b={b} className={cn("block rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200/70 transition hover:-translate-y-0.5", c.k === "done" && "opacity-70")}>
            <div className="flex items-center gap-1.5"><TypeTag b={b} /><span className="ml-auto"><Days b={b} /></span></div>
            <p className="mt-1 truncate text-[12.5px] font-bold text-slate-800">{b.title}</p>
            <p className="line-clamp-2 text-[11px] text-slate-500">{b.sub}</p>
            {b.action && <span className={actionCls}>{b.action}<Icon name={b.external ? "open_in_new" : "chevron_right"} style={{ fontSize: 14 }} /></span>}
          </Go>
        ))}
        {!colItems(c.k).length && <p className="px-1 py-4 text-center text-[11px] text-slate-400">ไม่มีงาน</p>}
      </div>
    </div>
  );
  return (
    <>
      <TypeChips f={f} setF={setF} all={all} />
      <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl bg-white p-1 ring-1 ring-slate-200 md:hidden">
        {COLS.map((c) => <button key={c.k} onClick={() => onFocus(c.k)} className={cn("rounded-lg py-1.5 text-[11px] font-bold", mcol === c.k ? "bg-indigo-600 text-white" : "text-slate-600")}>{c.t} {colItems(c.k).length}</button>)}
      </div>
      <div className="md:hidden">{Column({ c: COLS.find((c) => c.k === mcol)! })}</div>
      <div className="hidden gap-3 md:grid md:grid-cols-4">{COLS.map((c) => <Column key={c.k} c={c} />)}</div>
      <p className="mt-2 text-[10.5px] text-slate-400">ระบบจัดคอลัมน์ให้อัตโนมัติจากข้อมูล (ลากย้ายไม่ได้ เพราะสถานะอยู่ใน CRM / Rudy / App Script) · กดการ์ดเพื่อทำต่อ</p>
    </>
  );
}

type SortKey = "urgency" | "type" | "title" | "days";
function WorkList({ all, focus }: { all: Item[]; focus: Col | null }) {
  const [f, setF] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showDoneRaw, setShowDone] = useState(false);
  const [sort, setSort] = useState<{ k: SortKey; asc: boolean }>({ k: "urgency", asc: true });
  const showDone = showDoneRaw || focus === "done";
  const qn = q.trim().toLowerCase();
  const doneCount = all.filter((b) => b.col === "done").length;
  const rows = all
    .filter((b) => (!f || b.type === f) && (!focus || b.col === focus) && (showDone || b.col !== "done") && (!qn || `${b.title} ${b.sub}`.toLowerCase().includes(qn)))
    .sort((a, b) => {
      const byUrg = COL_RANK[a.col] - COL_RANK[b.col] || (b.days ?? -1) - (a.days ?? -1);
      const d = sort.k === "urgency" ? byUrg
        : sort.k === "type" ? (TYPE[a.type]?.t ?? a.type).localeCompare(TYPE[b.type]?.t ?? b.type, "th") || byUrg
        : sort.k === "title" ? a.title.localeCompare(b.title, "th")
        : (a.days ?? -1) - (b.days ?? -1);
      return sort.asc ? d : -d;
    });
  const colOf = (k: Col) => COLS.find((c) => c.k === k)!;
  const th = (k: SortKey, t: string, cls = "") => (
    <th className={cn("px-3 py-2 text-left font-bold", cls)}>
      <button onClick={() => setSort((s) => ({ k, asc: s.k === k ? !s.asc : k !== "days" }))} className="inline-flex items-center gap-0.5 hover:text-slate-800">
        {t}{sort.k === k && <Icon name={sort.asc ? "arrow_upward" : "arrow_downward"} style={{ fontSize: 13 }} />}
      </button>
    </th>
  );
  return (
    <>
      <TypeChips f={f} setF={setF} all={all} />
      <div className="mb-2 flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
          <Icon name="search" style={{ fontSize: 18 }} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อลูกค้า หรือเลขงาน (BOQ / RF / OP …)" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
          {q && <button onClick={() => setQ("")} className="text-slate-400" aria-label="ล้าง"><Icon name="close" style={{ fontSize: 16 }} /></button>}
        </label>
        {doneCount > 0 && !focus && <button onClick={() => setShowDone(!showDone)} className={cn("whitespace-nowrap rounded-xl px-3 py-2 text-[11.5px] font-bold ring-1", showDone ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-white text-slate-600 ring-slate-200")}>{showDone ? "ซ่อน" : "แสดง"}งานที่เสร็จ {doneCount}</button>}
      </div>
      <div className={cn("hidden overflow-hidden md:block", glass)}>
        <table className="w-full text-[12px]">
          <thead className="bg-slate-50 text-[11px] text-slate-500"><tr>{th("urgency", "ความเร่ง", "w-[130px]")}{th("type", "ประเภท", "w-[130px]")}{th("title", "ลูกค้า / งาน")}{th("days", "ค้าง", "w-[70px]")}<th className="w-[150px] px-3 py-2" /></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className={cn("border-t border-slate-100 hover:bg-slate-50/70", b.col === "done" && "opacity-60")}>
                <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-semibold text-slate-700"><i className={cn("h-2.5 w-2.5 rounded-full", colOf(b.col).tone)} />{colOf(b.col).t}</span></td>
                <td className="px-3 py-2"><TypeTag b={b} /></td>
                <td className="max-w-0 px-3 py-2"><p className="truncate font-bold text-slate-800">{b.title}</p><p className="truncate text-[11px] text-slate-500">{b.sub}</p></td>
                <td className="px-3 py-2"><Days b={b} /></td>
                <td className="px-3 py-2 text-right">{b.action && <Go b={b} className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700">{b.action}<Icon name={b.external ? "open_in_new" : "chevron_right"} style={{ fontSize: 14 }} /></Go>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="py-6 text-center text-[12px] text-slate-400">ไม่พบงาน</p>}
      </div>
      <div className={cn("divide-y divide-slate-100 overflow-hidden md:hidden", glass)}>
        {rows.map((b) => (
          <Go key={b.id} b={b} className={cn("flex items-center gap-2.5 px-3 py-2.5", b.col === "done" && "opacity-60")}>
            <i className={cn("h-2.5 w-2.5 shrink-0 rounded-full", colOf(b.col).tone)} title={colOf(b.col).t} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5"><TypeTag b={b} /><p className="min-w-0 truncate text-[12.5px] font-bold text-slate-800">{b.title}</p></div>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">{b.sub}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1"><Days b={b} />{b.href ? <Icon name={b.external ? "open_in_new" : "chevron_right"} className="text-indigo-500" style={{ fontSize: 18 }} /> : null}</div>
          </Go>
        ))}
        {!rows.length && <p className="py-6 text-center text-[12px] text-slate-400">ไม่พบงาน</p>}
      </div>
      <p className="mt-2 text-[10.5px] text-slate-400">เรียงจากด่วนสุดก่อน แล้วตามจำนวนวันที่ค้าง · บนเว็บไซต์กดหัวคอลัมน์เพื่อเรียงใหม่ · ปุ่ม <Icon name="open_in_new" style={{ fontSize: 12 }} /> เปิด CRM ในแท็บใหม่</p>
    </>
  );
}

export function SalesWorkScreen() {
  const { session } = useSession();
  const router = useRouter();
  const d = useWork();
  const view = useSyncExternalStore(subscribeView, readView, (): View => "list");
  const [focus, setFocus] = useState<Col | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const nick = (session?.repName ?? session?.me?.name ?? "").replace(/^\[ทดสอบ\]\s*/, "").split(/\s+/)[0] ?? "";
  const all = d?.ok ? d.items : [];
  const urgent = all.filter((b) => b.col === "today").length;
  const forms = [
    ...(d?.flags.boqCreate ? [{ i: "design_services", t: "ขอ BOQ DECAAR", s: "ให้ห้องแบบทำ BOQ / 3D", href: "/app/boq/new" }] : []),
    ...(d?.flags.refund ? [{ i: "currency_exchange", t: "ขอคืนเงินลูกค้า", s: "WHT / คืนเต็ม / คืนบางส่วน", href: "/app/refund/new" }] : []),
  ];
  return (
    <>
      <SalesHeader title="ติดตามงาน" />
      <WorkNavChips />
      <section className="relative mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-5 text-white">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="relative">
          <div className="text-[12px] text-white/80">{new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" })}</div>
          <h2 className="mt-1 text-[20px] font-bold leading-snug">สวัสดีค่ะ คุณ{nick} {d?.ok ? `วันนี้มี ${urgent} เรื่องเร่งด่วน` : ""}</h2>
          <p className="mt-1 text-[12.5px] text-white/85">{urgent ? "เริ่มจากคอลัมน์ ด่วนวันนี้ ก่อน" : "วันนี้ไม่มีงานเกินกำหนด"} · กดตัวเลขด้านล่างเพื่อดูเฉพาะกลุ่มนั้น</p>
        </div>
      </section>

      {!d && <p className="py-12 text-center text-[12.5px] text-slate-400">กำลังโหลดงาน…</p>}
      {d && !d.ok && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">โหลดงานไม่สำเร็จ: {d.error}</p>}
      {d?.ok && (
        <>
          <div className="mb-3 grid grid-cols-4 gap-2">
            {COLS.map((c) => {
              const n = all.filter((b) => b.col === c.k).length, on = focus === c.k;
              return (
                <button key={c.k} onClick={() => setFocus(on ? null : c.k)} className={cn("rounded-2xl bg-white px-2 py-2.5 text-left shadow-sm ring-1 transition hover:-translate-y-0.5", on ? "ring-2 ring-indigo-500" : "ring-slate-200")}>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><i className={cn("h-2 w-2 shrink-0 rounded-full", c.tone)} /><span className="truncate">{c.t}</span></span>
                  <b className={cn("mt-0.5 block text-[22px] leading-none", c.k === "today" && n ? "text-rose-600" : "text-slate-900")}>{n}</b>
                </button>
              );
            })}
          </div>
          <div className="mb-3 hidden empty:hidden lg:block"><QuotePlanHomeCard /></div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button onClick={() => router.push("/app/home-staff/perf")} className="inline-flex min-w-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-[12px] shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5">
              <Icon name="trending_up" className="text-indigo-600" style={{ fontSize: 17 }} />
              <span className="truncate text-slate-600">ยอดของฉันเดือนนี้ <b className="text-slate-900">{baht(d.monthNow.product)}</b> สินค้า · <b className="text-slate-900">{baht(d.monthNow.service)}</b> บริการ</span>
              <span className="whitespace-nowrap font-bold text-indigo-700">ดูผลงาน ›</span>
            </button>
            <div className="ml-auto flex items-center gap-2">
              {forms.length > 0 && (
                <div className="relative">
                  <button onClick={() => setNewOpen(!newOpen)} className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-[12px] font-bold text-white shadow-sm"><Icon name="add" style={{ fontSize: 17 }} />คำขอใหม่</button>
                  {newOpen && (
                    <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
                      {forms.map((x) => (
                        <Link key={x.t} href={x.href} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-slate-50">
                          <Icon name={x.i} className="text-indigo-600" style={{ fontSize: 19 }} />
                          <span><b className="block text-[12.5px] text-slate-800">{x.t}</b><span className="text-[11px] text-slate-400">{x.s}</span></span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="flex rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200">
                {([["board", "view_kanban", "กระดาน"], ["list", "list", "รายการ"]] as const).map(([k, i, t]) => (
                  <button key={k} onClick={() => pickView(k)} className={cn("inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-bold", view === k ? "bg-indigo-600 text-white" : "text-slate-600")}><Icon name={i} style={{ fontSize: 16 }} />{t}</button>
                ))}
              </div>
            </div>
          </div>
          {all.length === 0
            ? <p className={cn(glass, "p-6 text-center text-[12.5px] text-slate-500")}>ยังไม่มีงานค้าง 🎉</p>
            : view === "board" ? <Board all={all} focus={focus} onFocus={setFocus} /> : <WorkList all={all} focus={focus} />}
        </>
      )}
      <BottomNav active="work" />
    </>
  );
}
