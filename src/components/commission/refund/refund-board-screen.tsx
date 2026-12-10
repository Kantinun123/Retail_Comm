"use client";
/* กระดานงานคืนเงิน (Kanban) — งานอยู่ส่วนงานไหน กี่งาน ยอดเท่าไร ค้างกี่วันทำการ เกิน SLA กี่งาน
   - ข้อมูลจาก /api/refund เดิม (ขอบเขตตามสิทธิ์) ; อายุงาน + เกิน SLA คำนวณที่ server (refundStageInfo, วันทำการ)
   - การ์ดกดแล้วเปิดหน้ารายละเอียด (ทำ action ที่หน้ารายละเอียดเหมือนเดิม ไม่มีปุ่มเลื่อนงานบนกระดาน)
   - มือถือ: แถบแท็บส่วนงานติดหัวจอ + เลื่อนชั้นเดียว + สรุปย่อ (board-mobile) */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import { baht2, fetchRefundList, groupLabel, JOB_GROUPS, STATUS_META, type JobGroup, type RefundListItem, type RefundRole, type RefundStatus } from "@/lib/commission/refund-store";
import { card } from "../boq/boq-shared";
import { MobileStageTabs, MobileSummaryToggle, useBoardColumns } from "../board-mobile";
import { canSwitchView, RefundViewSwitch } from "./refund-view-switch";

type Col = { key: string; label: string; short: string; statuses: RefundStatus[]; sla: string; color: string; icon: string };
const COLS: Col[] = [
  { key: "sales", label: "พนักงานขาย (แก้ไข)", short: "แก้ไข", statuses: ["returned", "finance_returned"], sla: "ไม่นับ SLA ระหว่างรอแก้", color: "#d32029", icon: "edit_note" },
  { key: "approver", label: "รออนุมัติ", short: "รออนุมัติ", statuses: ["pending_approval"], sla: "อนุมัติภายในวันที่ส่ง", color: "#f59e0b", icon: "approval" },
  { key: "finance", label: "Finance", short: "Finance", statuses: ["pending_finance", "finance_working"], sla: "3 วันทำการหลังอนุมัติ", color: "#4f46e5", icon: "fact_check" },
  { key: "accounting", label: "บัญชีโอนเงิน", short: "รอโอน", statuses: ["pending_transfer"], sla: "7 วันทำการหลัง Finance ผ่าน", color: "#7c3aed", icon: "account_balance" },
  { key: "inform", label: "รอแจ้งลูกค้า", short: "แจ้งลูกค้า", statuses: ["transferred"], sla: "2 วันทำการหลังโอน", color: "#10b981", icon: "campaign" },
  { key: "closed", label: "ปิดงาน (30 วัน)", short: "ปิดงาน", statuses: ["closed"], sla: "", color: "#94a3b8", icon: "task_alt" },
];
const CLOSED_DAYS = 30;
const POLL_MS = 30000;
const colOf = (s: RefundStatus) => COLS.find((c) => c.statuses.includes(s));

const ownerOf = (j: RefundListItem): string => {
  if (j.status === "pending_approval") return j.approverName ?? "ผู้อนุมัติ";
  if (j.status === "pending_finance") return "Finance (ยังไม่มีคนรับ)";
  if (j.status === "finance_working") return j.financeName ?? "Finance";
  if (j.status === "pending_transfer") return "บัญชี";
  return j.requesterName;
};
const money = (n: number) => (n >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : `฿${Math.round(n).toLocaleString("th-TH")}`);
const ageText = (j: RefundListItem) => (j.ageDays == null ? null : j.ageDays === 0 ? "เข้าขั้นนี้วันนี้" : `ค้าง ${j.ageDays} วันทำการ`);

export function RefundBoardScreen() {
  const { session, ready } = useSession();
  const [data, setData] = useState<{ role: RefundRole; me: string; items: RefundListItem[] } | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [group, setGroup] = useState<JobGroup | "">("");
  const [owner, setOwner] = useState("");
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
      fetchRefundList()
        .then((d) => { if (off) return; setData({ role: d.role, me: d.me, items: d.items }); setUpdated(new Date()); setError(""); })
        .catch((e) => !off && setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    };
    load();
    const iv = setInterval(load, POLL_MS);
    return () => { off = true; clearInterval(iv); };
  }, [ready]);

  const role = data?.role, me = data?.me;
  const cutoff = (updated?.getTime() ?? 0) - CLOSED_DAYS * 86400000;
  const items = useMemo(() => (data?.items ?? []).filter((j) => colOf(j.status) && (j.status !== "closed" || new Date(j.stageAt ?? j.updatedAt).getTime() >= cutoff)), [data, cutoff]);
  const mine = (j: RefundListItem) =>
    j.requesterId === me || j.approverId === me || j.financeId === me ||
    (role === "finance" && j.status === "pending_finance") || (role === "accounting" && j.status === "pending_transfer");
  const owners = useMemo(() => [...new Set(items.filter((j) => j.status !== "closed").map(ownerOf))].sort(), [items]);
  const kw = q.trim().toLowerCase();
  const shown = items.filter((j) => (!group || j.group === group) && (!owner || ownerOf(j) === owner) && (!lateOnly || j.overdue) && (!mineOnly || mine(j)) &&
    (!kw || `${j.reqNo} ${j.custName} ${j.projectNo} ${j.soNo ?? ""} ${j.requesterName} ${j.dealerName ?? ""}`.toLowerCase().includes(kw)));
  const active = shown.filter((j) => j.status !== "closed");
  const stats = COLS.map((c) => {
    const list = shown.filter((j) => c.statuses.includes(j.status)).sort((a, b) => (a.stageAt ?? a.createdAt).localeCompare(b.stageAt ?? b.createdAt));
    const late = list.filter((j) => j.overdue).length;
    const avg = list.length ? list.reduce((s, j) => s + (j.ageDays ?? 0), 0) / list.length : 0;
    return { c, list, late, avg, sum: list.reduce((s, j) => s + j.amount, 0) };
  });
  const openCols = stats.filter((s) => s.c.key !== "closed");
  const bottleneck = [...openCols].filter((s) => s.list.length).sort((a, b) => b.late - a.late || b.avg - a.avg)[0];
  const lateTotal = active.filter((j) => j.overdue).length;
  const filtered = !!(group || owner || lateOnly || mineOnly || q);

  if (!ready || !session) return null;
  const chip = (on: boolean) => cn("shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition", on ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200");
  const sel = "shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 outline-none";

  return (
    <>
      <header className="flex items-center justify-between gap-2 py-3 lg:py-5">
        <div className="flex items-center gap-2 min-w-0">
          {!canSwitchView(role) && (
            <Link href="/app/refund" className="w-9 h-9 rounded-full bg-white border border-slate-200 grid place-items-center shrink-0" aria-label="กลับรายการ"><Icon name="arrow_back" style={{ fontSize: 18 }} /></Link>
          )}
          <div className="min-w-0">
            <p className="text-[10px] text-slate-500 leading-tight">ขอคืนเงินลูกค้า กรณีลูกค้าจ่ายเงินตรง SCG</p>
            <h1 className="font-bold text-[16px] lg:text-[22px] text-[#231313] leading-tight">กระดานงานคืนเงิน</h1>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {canSwitchView(role) && <RefundViewSwitch current="board" />}
          <p className="text-[11px] text-slate-500">{updated ? `อัปเดต ${updated.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}` : "กำลังโหลด..."}</p>
        </div>
      </header>

      {error && <p className="rounded-xl bg-red-50 border border-red-200 p-3 text-[12px] text-red-700 mb-3">โหลดไม่สำเร็จ: {error}</p>}
      {!data && !error && <p className="text-center text-[12px] text-slate-400 py-10">กำลังโหลด...</p>}

      {data && (
        <div className="pb-6">
          <MobileSummaryToggle open={showSum} onToggle={() => setShowSum((v) => !v)}>
            <span>ยังไม่ปิด <b className="text-slate-900">{active.length}</b></span>
            <span>เกิน SLA <b className={lateTotal ? "text-red-600" : "text-emerald-600"}>{lateTotal}</b></span>
            <span>รอคืน <b className="text-[#d32029]">{money(active.reduce((s, j) => s + j.amount, 0))}</b></span>
            {bottleneck ? <span>คอขวด <b style={{ color: bottleneck.c.color }}>{bottleneck.c.short}</b></span> : null}
          </MobileSummaryToggle>
          <div className={cn("grid grid-cols-2 lg:grid-cols-4 gap-2.5", showSum ? "mt-2.5 lg:mt-0" : "hidden lg:grid")}>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">งานที่ยังไม่ปิด</p><p className="text-[24px] font-bold text-slate-900">{active.length} <span className="text-[12px] font-semibold text-slate-400">งาน</span></p></div>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">ยอดรอคืนรวม</p><p className="text-[24px] font-bold text-[#d32029]">{money(active.reduce((s, j) => s + j.amount, 0))}</p></div>
            <div className={cn(card, "p-3")}><p className="text-[11px] text-slate-500">เกิน SLA</p><p className={cn("text-[24px] font-bold", lateTotal ? "text-red-600" : "text-emerald-600")}>{lateTotal} <span className="text-[12px] font-semibold text-slate-400">งาน</span></p></div>
            <div className={cn(card, "p-3")}>
              <p className="text-[11px] text-slate-500">คอขวดตอนนี้</p>
              {bottleneck ? (
                <><p className="text-[16px] font-bold mt-1" style={{ color: bottleneck.c.color }}>{bottleneck.c.label}</p><p className="text-[11px] text-slate-500">{bottleneck.list.length} งาน · เกิน SLA {bottleneck.late} · ค้างเฉลี่ย {bottleneck.avg.toFixed(1)} วันทำการ</p></>
              ) : <p className="text-[14px] font-semibold text-slate-400 mt-1">-</p>}
            </div>
          </div>
          {active.length > 0 && (
            <div className={cn(card, "p-3 mt-2.5", !showSum && "hidden lg:block")}>
              <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
                {openCols.map((s) => s.list.length > 0 && <div key={s.c.key} style={{ width: `${(s.list.length / active.length) * 100}%`, background: s.c.color }} title={`${s.c.label} ${s.list.length}`} />)}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {openCols.map((s) => <span key={s.c.key} className="flex items-center gap-1.5 text-[11.5px] text-slate-600"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.c.color }} />{s.c.label} <b>{s.list.length}</b></span>)}
              </div>
            </div>
          )}

          <div className="flex gap-1.5 overflow-x-auto py-3 -mx-1 px-1 items-center">
            <div className="relative shrink-0">
              <Icon name="search" className="absolute left-2.5 top-2 text-slate-400" style={{ fontSize: 17 }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เลขที่ / ลูกค้า / Project / ร้าน" className="w-60 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-[12px] outline-none" />
            </div>
            <button type="button" onClick={() => setMineOnly((v) => !v)} className={chip(mineOnly)}>งานของฉัน</button>
            <button type="button" onClick={() => setLateOnly((v) => !v)} className={chip(lateOnly)}>เฉพาะเกิน SLA</button>
            <select value={group} onChange={(e) => setGroup(e.target.value as JobGroup | "")} className={sel} aria-label="กลุ่มงาน">
              <option value="">ทุกกลุ่มงาน</option>
              {JOB_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
            </select>
            <select value={owner} onChange={(e) => setOwner(e.target.value)} className={sel} aria-label="ผู้รับผิดชอบ">
              <option value="">ผู้รับผิดชอบทุกคน</option>
              {owners.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            {filtered && <button type="button" onClick={() => { setGroup(""); setOwner(""); setLateOnly(false); setMineOnly(false); setQ(""); }} className="shrink-0 text-[12px] font-semibold text-slate-500 underline px-2">ล้างตัวกรอง</button>}
          </div>

          {items.length === 0 ? (
            <p className={cn(card, "text-center text-[12.5px] text-slate-500 py-10")}>ยังไม่มีคำขอคืนเงินในขอบเขตของคุณ</p>
          ) : (
            <>
              <MobileStageTabs items={stats.map(({ c, list, late }) => ({ key: c.key, label: c.short, count: list.length, late, color: c.color }))} active={bc.active} onPick={bc.goCol} tabId={bc.tabId} />
              {/* มือถือ: ปัดซ้ายขวาทีละคอลัมน์ เลื่อนขึ้นลงทั้งหน้าชั้นเดียว ; จอกว้าง (xl) แสดงครบ 6 คอลัมน์ ; lg เลื่อนในคอลัมน์ */}
              <div id={bc.boardId} onScroll={bc.onBoardScroll} className="flex items-start lg:items-stretch gap-2.5 overflow-x-auto snap-x snap-mandatory pt-2 lg:pt-0 pb-2 -mx-1 px-1">
                {stats.map(({ c, list, late, avg, sum }, ci) => (
                  <section key={c.key} data-col={ci} className="snap-start shrink-0 w-[86vw] sm:w-64 xl:w-auto xl:flex-1 xl:min-w-0 rounded-2xl bg-slate-100/80 border border-slate-200 flex flex-col lg:max-h-[72vh]">
                    <div className="p-2.5 border-b border-slate-200 bg-white rounded-t-2xl" style={{ borderTop: `4px solid ${c.color}` }}>
                      <div className="flex items-center gap-1.5">
                        <Icon name={c.icon} style={{ fontSize: 18, color: c.color }} />
                        <p className="text-[13px] font-bold text-slate-800 leading-tight">{c.label}</p>
                        <span className="ml-auto text-[13px] font-bold text-white rounded-full px-2 shrink-0" style={{ background: c.color }}>{list.length}</span>
                      </div>
                      <p className="text-[10.5px] text-slate-500 mt-1">{c.key === "closed" ? `ยอดรวม ${money(sum)}` : <>{money(sum)} · ค้างเฉลี่ย {avg.toFixed(1)} วันทำการ</>}</p>
                      {c.sla && <p className="text-[10px] text-slate-400 mt-0.5">SLA: {c.sla}</p>}
                      {c.key === "finance" && <p className="text-[10px] text-slate-400 mt-0.5">รอรับ {list.filter((j) => j.status === "pending_finance").length} · กำลังตรวจ {list.filter((j) => j.status === "finance_working").length}</p>}
                      {late > 0 && <p className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-red-600 bg-red-50 rounded-full px-2 py-0.5"><Icon name="schedule" style={{ fontSize: 12 }} />เกิน SLA {late}</p>}
                    </div>
                    <div className="p-2 space-y-2 lg:overflow-y-auto">
                      {(c.key === "closed" ? [...list].reverse() : list).map((j) => (
                        <Link key={j.id} href={`/app/refund/${j.id}`} className={cn("block rounded-xl bg-white border p-2.5 hover:-translate-y-0.5 transition-all", j.overdue ? "border-red-300" : "border-slate-200", c.key === "closed" && "opacity-75")}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">{j.reqNo}</span>
                            {j.round > 1 && <span className="text-[9.5px] font-semibold px-1 rounded bg-rose-50 text-rose-700 whitespace-nowrap">รอบ {j.round}</span>}
                            <span className="ml-auto text-[9.5px] font-semibold px-1.5 rounded bg-slate-100 text-slate-500 truncate min-w-0">{groupLabel(j.group)}</span>
                          </div>
                          <p className="text-[12.5px] font-bold text-slate-800 mt-1 truncate">{j.custName}</p>
                          <div className="flex items-end justify-between gap-1 mt-1">
                            <span className="text-[10.5px] text-slate-500 truncate">{c.key === "closed" ? `ผู้ขอ ${j.requesterName}` : ownerOf(j)}</span>
                            <span className="text-[12.5px] font-bold text-[#d32029] shrink-0">{baht2(j.amount)}</span>
                          </div>
                          {c.key !== "closed" && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                              {ageText(j) && <span className={cn("rounded px-1.5 py-0.5", j.overdue ? "bg-red-600 text-white" : "bg-slate-100 text-slate-500")}>{j.overdue ? `เกิน SLA · ${ageText(j)}` : ageText(j)}</span>}
                              {(j.status === "returned" || j.status === "finance_returned") && <span className="rounded px-1.5 py-0.5 bg-rose-50 text-rose-700">{STATUS_META[j.status].label}</span>}
                              {j.status === "pending_finance" && <span className="rounded px-1.5 py-0.5 bg-sky-50 text-sky-700">รอรับงาน</span>}
                              {(c.key === "finance" || c.key === "accounting") && <span className={cn("rounded px-1.5 py-0.5", j.docsReceived ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{j.docsReceived ? "ได้รับตัวจริงแล้ว" : j.hasParcel ? "ตัวจริงกำลังมา" : "ยังไม่ส่งตัวจริง"}</span>}
                            </div>
                          )}
                        </Link>
                      ))}
                      {list.length === 0 && <p className="text-center text-[11px] text-slate-400 py-6">ไม่มีงาน</p>}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
          <p className="mt-3 text-[11px] text-slate-400">การ์ดเรียงจากเข้าขั้นนานที่สุดก่อน · ขอบแดง = เกิน SLA · ค้าง = วันทำการนับจากวันที่เข้าขั้นนั้น (ข้ามเสาร์-อาทิตย์และวันหยุด) · ระหว่างรอพนักงานขายแก้ไม่นับ SLA · ไม่แสดงคำขอที่ยกเลิก / ไม่อนุมัติ · กดการ์ดเพื่อเปิดรายละเอียดและดำเนินการ</p>
        </div>
      )}
    </>
  );
}
