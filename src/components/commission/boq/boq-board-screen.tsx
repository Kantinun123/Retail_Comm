"use client";
/* กระดานงาน BOQ DECAAR (Kanban) — งานอยู่ส่วนงานไหน กี่งาน ใบเสนอราคา/งบเท่าไร ค้างกี่วันทำการ เกิน SLA ห้องแบบกี่งาน + ภาระห้องแบบรายคน
   - ข้อมูลจาก /api/boq เดิม (ขอบเขตตามสิทธิ์) ; อายุงาน + เกิน SLA คำนวณที่ server (boqStageInfo, วันทำการ)
   - การ์ดกดแล้วเปิดหน้ารายละเอียด (ทำ action ที่หน้ารายละเอียดเหมือนเดิม)
   - มือถือ: แถบแท็บส่วนงานติดหัวจอ + เลื่อนชั้นเดียว + สรุปย่อ (board-mobile) */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import { fetchBoqList, type BoqListItem, type BoqRole, type BoqStatus } from "@/lib/commission/boq-store";
import { BoqHeader, card } from "./boq-shared";
import { MobileStageTabs, MobileSummaryToggle, useBoardColumns } from "../board-mobile";
import { BoqViewSwitch, canSwitchBoqView } from "./boq-view-switch";
import { designerLook, shortName } from "./boq-people";

type Col = { key: string; label: string; short: string; statuses: BoqStatus[]; sla: string; color: string; icon: string };
const COLS: Col[] = [
  { key: "waiting", label: "รอห้องแบบรับงาน", short: "รอรับงาน", statuses: ["waiting"], sla: "คนแรกที่กดรับได้งาน · SLA นับจากวันส่งคำขอ", color: "#f59e0b", icon: "inbox" },
  { key: "working", label: "ห้องแบบกำลังทำ", short: "ห้องแบบทำ", statuses: ["working", "revise"], sla: "3 วันทำการ (BOQ+3D 5 วัน) · ขอแก้ 1 วันทำการ", color: "#0ea5e9", icon: "architecture" },
  { key: "need_info", label: "รอพนักงานเติมข้อมูล", short: "เติมข้อมูล", statuses: ["need_info"], sla: "หยุดนับ SLA ห้องแบบระหว่างรอ", color: "#e11d48", icon: "help" },
  { key: "review", label: "พนักงานขายตรวจ BOQ", short: "ตรวจ BOQ", statuses: ["submitted"], sla: "", color: "#8b5cf6", icon: "rule" },
  { key: "boq_ok", label: "รอใบเสนอราคา", short: "รอใบเสนอ", statuses: ["boq_ok"], sla: "", color: "#14b8a6", icon: "request_quote" },
  { key: "quoted", label: "เสนอราคาแล้ว รอผล", short: "รอผล", statuses: ["quoted"], sla: "", color: "#6366f1", icon: "hourglass_top" },
  { key: "closed", label: "Win / Loss (30 วัน)", short: "Win/Loss", statuses: ["win", "loss"], sla: "", color: "#16a34a", icon: "emoji_events" },
];
const CLOSED_DAYS = 30;
const POLL_MS = 30000;
const colOf = (s: BoqStatus) => COLS.find((c) => c.statuses.includes(s));
const ownerOf = (j: BoqListItem): string =>
  j.status === "waiting" ? "ห้องแบบ (ยังไม่มีคนรับ)" : j.status === "working" || j.status === "revise" ? `ห้องแบบ ${shortName(j.designerName)}` : j.status === "quoted" ? `ลูกค้า · ${shortName(j.repName)}` : shortName(j.repName);
const money = (n: number) => (n >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : `฿${Math.round(n).toLocaleString("th-TH")}`);
const ageText = (j: BoqListItem) => (j.ageDays == null ? null : j.ageDays === 0 ? "เข้าขั้นนี้วันนี้" : `ค้าง ${j.ageDays} วันทำการ`);

export function BoqBoardScreen() {
  const { session, ready } = useSession();
  const [data, setData] = useState<{ role: BoqRole; me: string; items: BoqListItem[] } | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [designer, setDesigner] = useState("");
  const [need, setNeed] = useState<"" | "boq" | "boq_3d">("");
  const [lateOnly, setLateOnly] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  const [q, setQ] = useState("");
  const [showSum, setShowSum] = useState(false);
  const bc = useBoardColumns();

  useEffect(() => {
    if (!ready) return;
    let off = false;
    const load = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchBoqList()
        .then((d) => { if (off) return; setData({ role: d.role, me: d.me, items: d.items }); setUpdated(new Date()); setError(""); })
        .catch((e) => !off && setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    };
    load();
    const iv = setInterval(load, POLL_MS);
    return () => { off = true; clearInterval(iv); };
  }, [ready]);

  const role = data?.role, me = data?.me;
  const cutoff = (updated?.getTime() ?? 0) - CLOSED_DAYS * 86400000;
  const items = useMemo(() => (data?.items ?? []).filter((j) => colOf(j.status) && (!["win", "loss"].includes(j.status) || new Date(j.closedAt ?? j.stageAt ?? j.createdAt).getTime() >= cutoff)), [data, cutoff]);
  // ภาระห้องแบบ: ทุกคนที่ปรากฏในงาน (ทำอยู่ = working / revise)
  const designers = useMemo(() => {
    const m = new Map<string, string>();
    for (const j of data?.items ?? []) if (j.designerId && j.designerName) m.set(j.designerId, j.designerName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "th")).map(([id, name], i) => ({ id, name, ...designerLook(name, i) }));
  }, [data]);
  const kw = q.trim().toLowerCase();
  const shown = items.filter((j) => (!designer || j.designerId === designer) && (!need || j.need === need) && (!lateOnly || j.overdue) && (!mineOnly || j.designerId === me) &&
    (!kw || `${j.reqNo} ${j.customerName} ${j.dealerName} ${j.repName} ${j.province ?? ""}`.toLowerCase().includes(kw)));
  const active = shown.filter((j) => !["win", "loss"].includes(j.status));
  const stats = COLS.map((c) => {
    const list = shown.filter((j) => c.statuses.includes(j.status)).sort((a, b) => (a.stageAt ?? a.createdAt).localeCompare(b.stageAt ?? b.createdAt));
    const late = list.filter((j) => j.overdue).length;
    const avg = list.length ? list.reduce((s, j) => s + (j.ageDays ?? 0), 0) / list.length : 0;
    return { c, list, late, avg, sum: list.reduce((s, j) => s + (j.quoteAmount ?? j.budget), 0) };
  });
  const openCols = stats.filter((s) => s.c.key !== "closed");
  const bottleneck = [...openCols].filter((s) => s.list.length).sort((a, b) => b.late - a.late || b.list.length - a.list.length)[0];
  const lateTotal = active.filter((j) => j.overdue).length;
  const pipeline = shown.filter((j) => j.status === "quoted").reduce((s, j) => s + (j.quoteAmount ?? 0), 0);
  const wins = shown.filter((j) => j.status === "win").length, losses = shown.filter((j) => j.status === "loss").length;
  const load = designers.map((d) => {
    const mine = (data?.items ?? []).filter((j) => j.designerId === d.id && (j.status === "working" || j.status === "revise"));
    return { ...d, n: mine.length, late: mine.filter((j) => j.overdue).length };
  });
  const filtered = !!(designer || need || lateOnly || mineOnly || q);

  if (!ready || !session) return null;
  const chip = (on: boolean) => cn("shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition", on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200");
  const sel = "shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 outline-none";

  return (
    <>
      <BoqHeader title="กระดานงาน BOQ" back={canSwitchBoqView(role) ? undefined : "/app/boq"} right={canSwitchBoqView(role) ? <BoqViewSwitch current="board" /> : undefined} />
      {error && <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-[12px] text-red-700 mb-3">โหลดไม่สำเร็จ: {error}</p>}
      {!data && !error && <p className="text-center text-[12px] text-slate-400 py-10">กำลังโหลด...</p>}

      {data && (
        <div className="pb-6">
          <MobileSummaryToggle open={showSum} onToggle={() => setShowSum((v) => !v)}>
            <span>ยังไม่ปิด <b className="text-slate-900">{active.length}</b></span>
            <span>เกิน SLA <b className={lateTotal ? "text-red-600" : "text-emerald-600"}>{lateTotal}</b></span>
            <span>รอผล <b className="text-[#d32029]">{money(pipeline)}</b></span>
            {bottleneck ? <span>คอขวด <b style={{ color: bottleneck.c.color }}>{bottleneck.c.short}</b></span> : null}
          </MobileSummaryToggle>
          <div className={cn("grid grid-cols-2 lg:grid-cols-5 gap-2.5", showSum ? "mt-2.5 lg:mt-0" : "hidden lg:grid")}>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">งานที่ยังไม่ปิด</p><p className="text-[24px] font-bold text-slate-900">{active.length} <span className="text-[12px] font-semibold text-slate-400">งาน</span></p></div>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">ใบเสนอราคารอผล</p><p className="text-[24px] font-bold text-[#d32029]">{money(pipeline)}</p></div>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">ห้องแบบเกิน SLA</p><p className={cn("text-[24px] font-bold", lateTotal ? "text-red-600" : "text-emerald-600")}>{lateTotal} <span className="text-[12px] font-semibold text-slate-400">งาน</span></p></div>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">Win rate (30 วัน)</p><p className="text-[24px] font-bold text-emerald-600">{wins + losses ? `${Math.round((wins / (wins + losses)) * 100)}%` : "-"}</p><p className="text-[10.5px] text-slate-400">Win {wins} · Loss {losses}</p></div>
            <div className={cn(card, "p-3 col-span-2 lg:col-span-1")}>
              <p className="text-[11px] text-slate-500">คอขวดตอนนี้</p>
              {bottleneck ? (<><p className="text-[15px] font-bold mt-1" style={{ color: bottleneck.c.color }}>{bottleneck.c.label}</p><p className="text-[11px] text-slate-500">{bottleneck.list.length} งาน · เกิน SLA {bottleneck.late} · ค้างเฉลี่ย {bottleneck.avg.toFixed(1)} วันทำการ</p></>) : <p className="text-[14px] text-slate-400 mt-1">-</p>}
            </div>
          </div>
          <div className={cn("grid gap-2.5 mt-2.5", load.length ? "lg:grid-cols-[1fr_420px]" : "", !showSum && "hidden lg:grid")}>
            {active.length > 0 ? (
              <div className={cn(card, "p-3")}>
                <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
                  {openCols.map((s) => s.list.length > 0 && <div key={s.c.key} style={{ width: `${(s.list.length / active.length) * 100}%`, background: s.c.color }} title={`${s.c.label} ${s.list.length}`} />)}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {openCols.map((s) => <span key={s.c.key} className="flex items-center gap-1.5 text-[11.5px] text-slate-600"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.c.color }} />{s.c.label} <b>{s.list.length}</b></span>)}
                </div>
              </div>
            ) : <div />}
            {load.length > 0 && (
              <div className={cn(card, "p-3")}>
                <p className="text-[11px] font-bold text-slate-700 mb-1.5">ภาระงานห้องแบบตอนนี้ (กดเพื่อกรอง)</p>
                <div className="flex gap-2 overflow-x-auto">
                  {load.map((l) => (
                    <button key={l.id} type="button" onClick={() => setDesigner((v) => (v === l.id ? "" : l.id))} className={cn("flex-1 min-w-[7.5rem] flex items-center gap-1.5 rounded-xl border px-1.5 py-1 text-left transition", designer === l.id ? "bg-slate-50" : "")} style={{ borderColor: designer === l.id ? l.color : "#e2e8f0" }}>
                      {l.img
                        // eslint-disable-next-line @next/next/no-img-element -- ภาพเล็กในโฟลเดอร์ public
                        ? <img src={l.img} alt="" className="h-11 w-auto shrink-0" />
                        : <span className="w-9 h-9 rounded-full grid place-items-center text-white shrink-0" style={{ background: l.color }}><Icon name="architecture" style={{ fontSize: 18 }} /></span>}
                      <span className="min-w-0">
                        <span className="block text-[12px] font-bold truncate" style={{ color: l.color }}>{shortName(l.name)}</span>
                        <span className="block text-[10.5px] text-slate-500">ทำอยู่ {l.n} งาน{l.late > 0 && <span className="text-red-600 font-semibold"> · เกิน {l.late}</span>}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto py-3 -mx-1 px-1 items-center">
            <div className="relative shrink-0">
              <Icon name="search" className="absolute left-2.5 top-2 text-slate-400" style={{ fontSize: 17 }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เลขที่ / ลูกค้า / ร้าน / พนักงาน" className="w-64 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-[12px] outline-none" />
            </div>
            {role === "designer" && <button type="button" onClick={() => setMineOnly((v) => !v)} className={chip(mineOnly)}>งานของฉัน</button>}
            <button type="button" onClick={() => setLateOnly((v) => !v)} className={chip(lateOnly)}>เฉพาะเกิน SLA</button>
            <select value={need} onChange={(e) => setNeed(e.target.value as "" | "boq" | "boq_3d")} className={sel} aria-label="ความต้องการ">
              <option value="">BOQ ทุกแบบ</option><option value="boq">ทำ BOQ</option><option value="boq_3d">BOQ + 3D</option>
            </select>
            {designers.length > 0 && (
              <select value={designer} onChange={(e) => setDesigner(e.target.value)} className={sel} aria-label="ห้องแบบ">
                <option value="">ห้องแบบทุกคน</option>
                {designers.map((d) => <option key={d.id} value={d.id}>{shortName(d.name)}</option>)}
              </select>
            )}
            {filtered && <button type="button" onClick={() => { setDesigner(""); setNeed(""); setLateOnly(false); setMineOnly(false); setQ(""); }} className="shrink-0 text-[12px] font-semibold text-slate-500 underline px-2">ล้างตัวกรอง</button>}
            <span className="ml-auto shrink-0 text-[11px] text-slate-400 pl-2">{updated ? `อัปเดต ${updated.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
          </div>

          {items.length === 0 ? (
            <p className={cn(card, "text-center text-[12.5px] text-slate-500 py-10")}>ยังไม่มีคำขอ BOQ ในขอบเขตของคุณ</p>
          ) : (
            <>
              <MobileStageTabs items={stats.map(({ c, list, late }) => ({ key: c.key, label: c.short, count: list.length, late, color: c.color }))} active={bc.active} onPick={bc.goCol} tabId={bc.tabId} />
              <div id={bc.boardId} onScroll={bc.onBoardScroll} className="flex items-start lg:items-stretch gap-2.5 overflow-x-auto snap-x snap-mandatory pt-2 lg:pt-0 pb-2 -mx-1 px-1">
                {stats.map(({ c, list, late, avg, sum }, ci) => (
                  <section key={c.key} data-col={ci} className="snap-start shrink-0 w-[86vw] sm:w-64 xl:w-auto xl:flex-1 xl:min-w-0 rounded-2xl bg-slate-100/80 border border-slate-200 flex flex-col lg:max-h-[72vh]">
                    <div className="p-2.5 border-b border-slate-200 bg-white rounded-t-2xl" style={{ borderTop: `4px solid ${c.color}` }}>
                      <div className="flex items-center gap-1.5">
                        <Icon name={c.icon} style={{ fontSize: 18, color: c.color }} />
                        <p className="text-[12.5px] font-bold text-slate-800 leading-tight">{c.label}</p>
                        <span className="ml-auto text-[13px] font-bold text-white rounded-full px-2 shrink-0" style={{ background: c.color }}>{list.length}</span>
                      </div>
                      <p className="text-[10.5px] text-slate-500 mt-1">{c.key === "closed" ? `Win ${list.filter((j) => j.status === "win").length} · Loss ${list.filter((j) => j.status === "loss").length}` : <>{money(sum)} · ค้างเฉลี่ย {avg.toFixed(1)} วันทำการ</>}</p>
                      {c.sla && <p className="text-[10px] text-slate-400 mt-0.5">SLA: {c.sla}</p>}
                      {c.key === "working" && <p className="text-[10px] text-slate-400 mt-0.5">กำลังแก้ {list.filter((j) => j.status === "revise").length}</p>}
                      {late > 0 && <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-red-600 bg-red-50 rounded-full px-2 py-0.5"><Icon name="schedule" style={{ fontSize: 12 }} />เกิน SLA {late}</p>}
                    </div>
                    <div className="p-2 space-y-2 lg:overflow-y-auto">
                      {(c.key === "closed" ? [...list].reverse() : list).map((j) => {
                        const look = j.designerId ? designerLook(j.designerName, designers.findIndex((d) => d.id === j.designerId)) : null;
                        return (
                          <Link key={j.id} href={`/app/boq/${j.id}`} className={cn("block rounded-xl bg-white border p-2.5 hover:-translate-y-0.5 transition-all", j.overdue ? "border-red-300" : "border-slate-200", c.key === "closed" && "opacity-75")}>
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10px] text-slate-400 whitespace-nowrap">{j.reqNo}</span>
                              {j.versions > 1 && <span className="text-[9.5px] font-semibold px-1 rounded bg-orange-50 text-orange-700">v{j.versions}</span>}
                              {(j.unread ?? 0) > 0 && <span className="text-[9.5px] font-semibold px-1 rounded bg-red-600 text-white">แชท {j.unread}</span>}
                              {j.need === "boq_3d" && <span className="ml-auto text-[9.5px] font-semibold px-1.5 rounded bg-sky-50 text-sky-700">3D</span>}
                            </div>
                            <p className="text-[12.5px] font-bold text-slate-800 mt-1 truncate">{j.customerName}</p>
                            <p className="text-[10.5px] text-slate-500 truncate">{j.dealerName}</p>
                            <div className="flex items-end justify-between gap-1 mt-1">
                              <span className="text-[10.5px] text-slate-500 truncate flex items-center gap-1">
                                {look && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: look.color }} />}{ownerOf(j)}
                              </span>
                              <span className="text-[12px] font-bold text-[#d32029] shrink-0">{money(j.finalAmount ?? j.quoteAmount ?? j.budget)}</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                              {c.key === "closed" ? (
                                <span className={cn("rounded px-1.5 py-0.5", j.status === "win" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600")}>{j.status === "win" ? "Win" : `Loss${j.lossReason ? ` · ${j.lossReason.replace(/^Lost - /, "")}` : ""}`}</span>
                              ) : ageText(j) && (
                                <span className={cn("rounded px-1.5 py-0.5", j.overdue ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500")}>{j.overdue ? `เกิน SLA · ${ageText(j)}` : ageText(j)}</span>
                              )}
                              {j.status === "revise" && <span className="rounded px-1.5 py-0.5 bg-orange-50 text-orange-700">ขอแก้ไข</span>}
                            </div>
                          </Link>
                        );
                      })}
                      {list.length === 0 && <p className="text-center text-[11px] text-slate-400 py-6">ไม่มีงาน</p>}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
          <p className="mt-3 text-[11px] text-slate-400">การ์ดเรียงจากเข้าขั้นนานที่สุดก่อน · ขอบแดง = เกิน SLA ห้องแบบ · ค้าง = วันทำการนับจากวันที่เข้าขั้นนั้น (ข้ามเสาร์-อาทิตย์และวันหยุด) · ยอดบนการ์ด = ยอดปิดจริง / ใบเสนอราคา / งบลูกค้า · ไม่แสดงงานที่ยกเลิก · กดการ์ดเพื่อเปิดรายละเอียดและดำเนินการ</p>
        </div>
      )}
    </>
  );
}
