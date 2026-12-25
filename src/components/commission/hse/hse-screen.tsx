"use client";
/* HSE Rewarding · หน้า /app/hse
   - Admin: รอบ 4 ขั้น (ร่าง/ตรวจสอบ/ล็อกผล/เผยแพร่) + คำนวณใหม่ + ตารางรายร้าน + ปรับรายร้าน (บังคับเหตุผล) + ประวัติ + Excel
   - Area / Coach / หัวหน้า Area: ตารางร้านที่ดูแล อ่านอย่างเดียว (ตั้งแต่ขั้นตรวจสอบ) + เจาะดูที่มา
   - ร้านค้า: เห็นผลของร้านตัวเองหลัง Admin กดเผยแพร่เท่านั้น */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { STAGES, baht, daysLeft, fetchHse, hseAction, mb, nearNext, previewFinal, stepLabel, thDate, thDay, type HseData, type LogRow, type Override, type PayStatus, type Rules, type Stage, type StoreRow } from "./hse-client";
import { HseDetailModal, type DetTab } from "./hse-detail-modal";

const card = "rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-14px_rgba(15,23,42,.18)]";
const STATUS_META: Record<PayStatus, { label: string; cls: string }> = {
  pay: { label: "จ่าย", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  nopay: { label: "ไม่จ่าย", cls: "bg-slate-100 text-slate-500 ring-slate-200" },
  hold: { label: "ระงับไว้ก่อน", cls: "bg-amber-50 text-amber-700 ring-amber-200" },
};
const stepCls = (k: number) => (k === 2 ? "bg-emerald-500 text-white" : k === 1 ? "bg-sky-500 text-white" : "bg-slate-100 text-slate-500");
const pctCls = (v: number | null, t: number) => (v === null ? "text-slate-300" : v >= t ? "text-emerald-600" : "text-rose-600");

export function HseScreen() {
  const [data, setData] = useState<HseData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [det, setDet] = useState<{ code: string; tab: DetTab } | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 3500); };
  useEffect(() => {
    let stop = false;
    fetchHse().then((r) => { if (stop) return; if (r.ok) { setData(r); setErr(null); } else setErr(r.status === 401 ? "ต้อง login ด้วยบัญชีจริง" : r.error); });
    return () => { stop = true; };
  }, [reload]);
  const run = useCallback(async (label: string, body: Record<string, unknown>, done?: string) => {
    setBusy(label);
    const r = await hseAction({ round: data?.round?.code, ...body });
    setBusy(null);
    if (!r.ok) { say(r.error); return false; }
    say(done ?? "บันทึกแล้ว");
    setReload((n) => n + 1);
    return true;
  }, [data?.round?.code]);

  if (err) return <Shell><p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{err}</p></Shell>;
  if (!data) return <Shell><p className="py-16 text-center text-[13px] text-slate-400">กำลังโหลด…</p></Shell>;
  if (!data.visible || !data.round) return <Shell><Empty icon="visibility_off" t="ยังไม่มีข้อมูลให้ดู" s="ผลโครงการจะแสดงเมื่อทีมตรวจสอบและเผยแพร่แล้ว" /></Shell>;
  const round = data.round, access = data.access!, stores = data.stores ?? [];
  const selRow = sel ? stores.find((s) => s.code === sel) ?? null : null;
  const detRow = det ? stores.find((s) => s.code === det.code) ?? null : null;

  return (
    <Shell wide={access === "dealer" ? "mid" : true}>
      {access === "dealer" ? <DealerView s={stores[0]} rules={round.rules} round={round} prelim={!!data.prelim} showMoney={data.showMoney !== false} onDetail={(tab) => stores[0] && setDet({ code: stores[0].code, tab })} /> : (
        <>
          <StageBar round={round} admin={access === "admin"} busy={busy} onStage={(k, label) => {
            const msg = k === "published" ? "เผยแพร่ให้ร้านค้าเห็นผลและยอดเงินตอนนี้?" : k === "locked" && round.stage === "review" ? "ล็อกผล? หลังล็อกจะคำนวณใหม่และปรับไม่ได้จนกว่าจะย้อนกลับ" : `เปลี่ยนเป็นขั้น "${label}"?`;
            if (window.confirm(msg)) void run("stage", { action: "stage", stage: k }, `เปลี่ยนเป็นขั้น "${label}" แล้ว`);
          }} onRecompute={() => { if (window.confirm("คำนวณใหม่จากข้อมูลล่าสุด? (การปรับของทีมยังอยู่)")) void run("recompute", { action: "recompute" }, "คำนวณใหม่แล้ว"); }} />
          {access === "admin" && round.stage !== "published" && (
            <DealerViewSwitch round={round} busy={busy} onSet={(p) => {
              const msg = p.progress === true ? `ให้ร้านค้าเห็นความคืบหน้าของร้านตัวเอง (ค่าระบบ ไม่รวมการปรับ) ตั้งแต่ตอนนี้?` : p.progress === false ? "ปิด ร้านค้าจะไม่เห็นจนกว่าจะเผยแพร่?" : p.money ? "แสดงประมาณการเงินให้ร้านค้าเห็นด้วย?" : "ซ่อนตัวเลขเงิน (ร้านเห็นแค่ความคืบหน้า)?";
              if (window.confirm(msg)) void run("dealer_view", { action: "dealer_view", ...p }, "บันทึกแล้ว");
            }} />
          )}
          {access === "viewer" && (
            <p className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
              <Icon name="fact_check" style={{ fontSize: 18 }} />{round.stage === "published" ? "เผยแพร่ให้ร้านค้าแล้ว" : round.dealer_progress ? `ร้านค้าเห็นความคืบหน้าของร้านตัวเอง${round.dealer_money ? " + ประมาณการเงิน" : ""} (ค่าระบบ ยังไม่ใช่ผลจริง)` : "ช่วงตรวจข้อมูล: ร้านค้ายังไม่เห็น"} · ผลร้านที่คุณดูแล (อ่านอย่างเดียว) · พบตัวเลขผิดให้แจ้ง Admin
            </p>
          )}
          {stores.length === 0 ? <Empty icon="hourglass_empty" t="ยังไม่มีผลคำนวณ" s={access === "admin" ? "กด \"คำนวณใหม่\" ด้านบน" : "รอ Admin คำนวณ"} /> : (
            <MainView rows={stores} round={round} admin={access === "admin"} canEdit={!!data.canEdit} log={data.log ?? []} busy={busy}
              onOpen={setSel} onDetail={(code, tab) => setDet({ code, tab })}
              onNotify={(v) => void run("notify", { action: "notify", value: v }, v ? "จะส่ง push ตอนเผยแพร่" : "ไม่ส่ง push ตอนเผยแพร่")} />
          )}
        </>
      )}
      {selRow && (
        <StoreDrawer s={selRow} rules={round.rules} admin={access === "admin"} editable={!!data.canEdit} round={round.code} log={(data.log ?? []).filter((l) => l.dealer_code === selRow.code && l.action === "override")}
          onClose={() => setSel(null)} onDetail={(tab) => setDet({ code: selRow.code, tab })}
          onSave={async (o, reason) => { if (await run("override", { action: "override", dealer: selRow.code, k1: o.k1, k2: o.k2, k3: o.k3, r3Amount: o.r3_amount, status: o.status, reason }, "บันทึกการปรับแล้ว")) setSel(null); }} />
      )}
      {detRow && det && <HseDetailModal s={detRow} tab={det.tab} round={round.code} canExcel={access === "admin"} dealer={access === "dealer"} prelim={!!data.prelim && round.stage === "review"} onClose={() => setDet(null)} />}
      {toast && <div className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[12.5px] text-white shadow-lg lg:bottom-6">{toast}</div>}
    </Shell>
  );
}

function Shell({ children, wide }: { children: ReactNode; wide?: boolean | "mid" }) {
  return (
    <div className={cn("mx-auto w-full min-w-0 px-3 pb-24 pt-4 md:px-5", wide === "mid" ? "max-w-5xl" : wide ? "max-w-[1440px]" : "max-w-xl")}>
      <div className="mb-3 flex items-center gap-2">
        <Link href="/app/home" aria-label="กลับ" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm"><Icon name="arrow_back" /></Link>
        <h1 className="text-[18px] font-bold text-slate-900">HSE Rewarding</h1>
      </div>
      {children}
    </div>
  );
}

/* ---------- แถบสถานะรอบ ---------- */
function StageBar({ round, admin, busy, onStage, onRecompute }: { round: HseData["round"] & object; admin: boolean; busy: string | null; onStage: (k: Stage, label: string) => void; onRecompute: () => void }) {
  const i = STAGES.findIndex((x) => x.k === round.stage);
  const editable = round.stage === "draft" || round.stage === "review";
  return (
    <section className={cn(card, "mb-4 min-w-0 p-4")}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[17px] font-bold text-slate-900">{round.name}</h2>
          <p className="text-[12px] text-slate-500">Housing Expert ทุกร้าน · {round.period_from} ถึง {round.period_to} · คำนวณล่าสุด {thDate(round.computed_at)} · ข้อมูลสินค้าถึง {round.data_through ?? "–"}</p>
        </div>
        {admin && (
          <div className="flex flex-wrap gap-2">
            {editable && <button onClick={onRecompute} disabled={!!busy} className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[12px] font-bold text-indigo-700 disabled:opacity-50"><Icon name="refresh" style={{ fontSize: 16 }} />{busy === "recompute" ? "กำลังคำนวณ…" : "คำนวณใหม่"}</button>}
            {i > 0 && <button onClick={() => onStage(STAGES[i - 1].k, STAGES[i - 1].label)} disabled={!!busy} className="rounded-xl border border-slate-200 px-3 py-2 text-[12px] font-semibold text-slate-600 disabled:opacity-50">{round.stage === "published" ? "ถอนการเผยแพร่" : "ย้อนกลับ"}</button>}
            {i < STAGES.length - 1 && <button onClick={() => onStage(STAGES[i + 1].k, STAGES[i + 1].label)} disabled={!!busy} className="rounded-xl bg-indigo-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50">{STAGES[i + 1].k === "published" ? "เผยแพร่ให้ร้านค้าเห็น" : `ไปขั้น "${STAGES[i + 1].label}"`}</button>}
          </div>
        )}
      </div>
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {STAGES.map((s, n) => (
          <li key={s.k} className={cn("rounded-xl border px-3 py-2", n === i ? "border-indigo-300 bg-indigo-50" : n < i ? "border-emerald-200 bg-emerald-50/60" : "border-slate-100 bg-slate-50")}>
            <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
              <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[10.5px]", n < i ? "bg-emerald-500 text-white" : n === i ? "bg-indigo-600 text-white" : "bg-slate-200 text-slate-500")}>{n < i ? "✓" : n + 1}</span>
              <span className={n === i ? "text-indigo-800" : "text-slate-700"}>{s.label}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">{s.desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- สวิตช์ให้ร้านค้าเห็นระหว่างรอบ (Admin) ---------- */
function DealerViewSwitch({ round, busy, onSet }: { round: HseData["round"] & object; busy: string | null; onSet: (p: { progress?: boolean; money?: boolean }) => void }) {
  const on = !!round.dealer_progress, money = !!round.dealer_money;
  const live = on && (round.stage === "review" || round.stage === "locked");
  const sw = (v: boolean, click: () => void, disabled?: boolean) => (
    <button onClick={click} disabled={!!busy || disabled} aria-pressed={v} className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40", v ? "bg-emerald-500" : "bg-slate-300")}>
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", v ? "left-[22px]" : "left-0.5")} />
    </button>
  );
  return (
    <section className={cn(card, "mb-4 p-3.5")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
        <div className="flex items-center gap-2.5">{sw(on, () => onSet({ progress: !on }))}<div><p className="text-[13px] font-bold text-slate-800">ให้ร้านค้าเห็นความคืบหน้าระหว่างรอบ</p><p className="text-[11px] text-slate-500">ร้านเห็นเฉพาะร้านตัวเอง · ค่าระบบ ไม่รวมการปรับของทีม · ไม่เห็นที่มา/ชื่อลูกค้า</p></div></div>
        <div className="flex items-center gap-2.5">{sw(money, () => onSet({ money: !money }), !on)}<div><p className="text-[13px] font-bold text-slate-800">แสดงประมาณการเงิน</p><p className="text-[11px] text-slate-500">ปิด = ร้านเห็นแค่ความคืบหน้า KPI</p></div></div>
        <span className={cn("ml-auto rounded-full px-2.5 py-1 text-[11px] font-bold", live ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
          {live ? `ร้านค้ากำลังเห็น${money ? " (มีเงิน)" : ""}` : on ? "เปิดไว้ · ร้านเห็นเมื่อเข้าขั้นตรวจสอบ" : "ร้านค้ายังไม่เห็น"}
        </span>
      </div>
    </section>
  );
}

/* ---------- ตารางรายร้าน ---------- */
type Row = StoreRow;
type GKey = "k1" | "k2" | "k3" | "sum";
interface Col { t: string; right?: boolean; keep?: boolean; sort?: (r: Row) => number; det?: DetTab; cell: (r: Row) => ReactNode; foot?: (rs: Row[]) => ReactNode }
const money = (v: number, on: boolean) => <span className={cn("font-bold", on ? "text-slate-900" : "text-slate-300")}>{on ? baht(v) : "–"}</span>;
const badge = (txt: string, cls: string) => <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", cls)}>{txt}</span>;
const paidSum = (rs: Row[], f: (r: Row) => number) => rs.reduce((n, r) => n + (r.final.status === "pay" ? f(r) : 0), 0);
function groupsOf(R: Rules): { k: GKey; t: string; rule: string; icon: string; head: string; sub: string; cell: string; cols: Col[] }[] {
  const q = R.quality;
  return [
    { k: "k1", t: "1. แบบรับเข้าหลังคา", rule: `${R.intake.s1} / ${R.intake.s2} แบบ`, icon: "architecture", head: "bg-sky-100 text-sky-900", sub: "bg-sky-50 text-sky-700", cell: "bg-sky-50/50 group-hover:bg-sky-100/70", cols: [
      { t: "จำนวน", sort: (r) => r.metrics.intake, det: "intake", cell: (r) => <span className="font-semibold">{r.metrics.intake}</span>, foot: (rs) => `${rs.reduce((n, r) => n + r.metrics.intake, 0).toLocaleString("th-TH")} แบบ` },
      { t: "ผล", keep: true, sort: (r) => r.final.k1, cell: (r) => badge(stepLabel(r.final.k1), stepCls(r.final.k1)), foot: (rs) => `${rs.filter((r) => r.final.k1 > 0).length} ร้าน` },
      { t: "เงิน", right: true, keep: true, sort: (r) => r.final.r1, cell: (r) => money(r.final.r1, r.final.r1 > 0), foot: (rs) => baht(paidSum(rs, (r) => r.final.r1)) },
    ] },
    { k: "k2", t: "2. มาตรฐานร้าน + ความพึงพอใจ", rule: `ทุกข้อ ≥ ${q.std * 100}% / ${q.top2 * 100}% / ${q.resp * 100}%`, icon: "verified", head: "bg-violet-100 text-violet-900", sub: "bg-violet-50 text-violet-700", cell: "bg-violet-50/50 group-hover:bg-violet-100/70", cols: [
      { t: "Store Std.", sort: (r) => r.metrics.std ?? -1, det: "evals", cell: (r) => <span className={cn("font-semibold", pctCls(r.metrics.std, q.std * 100))}>{r.metrics.std ?? "–"}%</span> },
      { t: "Top 2 Box", sort: (r) => r.metrics.top2 ?? -1, det: "csat", cell: (r) => <span className={cn("font-semibold", pctCls(r.metrics.top2, q.top2 * 100))}>{r.metrics.top2 ?? "–"}%</span> },
      { t: "ตอบ / ผู้ใช้บริการ", sort: (r) => r.metrics.resp ?? -1, det: "served", cell: (r) => <span className={pctCls(r.metrics.resp, q.resp * 100)}><span className="font-semibold">{r.metrics.resp ?? "–"}%</span><span className="block text-[10.5px] text-slate-400">{r.metrics.csat}/{r.metrics.served}</span></span> },
      { t: "ผล", keep: true, sort: (r) => Number(r.final.k2), cell: (r) => badge(r.final.k2 ? "ผ่าน" : "ไม่ผ่าน", r.final.k2 ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"), foot: (rs) => `${rs.filter((r) => r.final.k2).length} ร้าน` },
      { t: "เงิน", right: true, keep: true, sort: (r) => r.final.r2, cell: (r) => money(r.final.r2, r.final.r2 > 0), foot: (rs) => baht(paidSum(rs, (r) => r.final.r2)) },
    ] },
    { k: "k3", t: "3. Total Sales Out", rule: `${R.sales.s1 / 1e6} / ${R.sales.s2 / 1e6} MB · ${R.sales.p1 * 100}% / ${R.sales.p2 * 100}%`, icon: "trending_up", head: "bg-emerald-100 text-emerald-900", sub: "bg-emerald-50 text-emerald-700", cell: "bg-emerald-50/50 group-hover:bg-emerald-100/70", cols: [
      { t: "สินค้า HPB", sort: (r) => r.metrics.product, det: "product", cell: (r) => <span className="text-slate-600">{mb(r.metrics.product)}</span>, foot: (rs) => mb(rs.reduce((n, r) => n + r.metrics.product, 0)) },
      { t: "บริการ B2C", sort: (r) => r.metrics.service, det: "service", cell: (r) => <span className="text-slate-600">{mb(r.metrics.service)}</span>, foot: (rs) => mb(rs.reduce((n, r) => n + r.metrics.service, 0)) },
      { t: "รวม · ผล", keep: true, sort: (r) => r.metrics.sales, cell: (r) => <><span className="font-semibold">{mb(r.metrics.sales)}</span><span className="block">{badge(stepLabel(r.final.k3), stepCls(r.final.k3))}</span></>, foot: (rs) => `${rs.filter((r) => r.final.k3 > 0).length} ร้าน` },
      { t: "เงิน", right: true, keep: true, sort: (r) => r.final.r3, cell: (r) => money(r.final.r3, r.final.r3 > 0), foot: (rs) => baht(paidSum(rs, (r) => r.final.r3)) },
    ] },
    { k: "sum", t: "สรุปการจ่าย", rule: "", icon: "payments", head: "bg-indigo-100 text-indigo-900", sub: "bg-indigo-50 text-indigo-700", cell: "bg-indigo-50/60 group-hover:bg-indigo-100/70", cols: [
      { t: "ค่าระบบ", right: true, keep: true, sort: (r) => r.final.sysTotal, cell: (r) => <span className="text-slate-400">{baht(r.final.sysTotal)}</span>, foot: (rs) => <span className="text-slate-500">{baht(rs.reduce((n, r) => n + r.final.sysTotal, 0))}</span> },
      { t: "ที่จ่าย", right: true, keep: true, sort: (r) => r.final.total, cell: (r) => <span className="text-[13px] font-bold text-indigo-700">{baht(r.final.total)}</span>, foot: (rs) => <span className="text-[13px] text-indigo-700">{baht(rs.reduce((n, r) => n + r.final.total, 0))}</span> },
      { t: "สถานะ", keep: true, sort: (r) => (r.final.status === "pay" ? 2 : r.final.status === "hold" ? 1 : 0), cell: (r) => <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1", STATUS_META[r.final.status].cls)}>{STATUS_META[r.final.status].label}</span> },
    ] },
  ];
}
type Filter = "all" | "pay" | "nopay" | "adjusted" | "near";

function MainView(p: { rows: Row[]; round: HseData["round"] & object; admin: boolean; canEdit: boolean; log: LogRow[]; busy: string | null; onOpen: (c: string) => void; onDetail: (c: string, t: DetTab) => void; onNotify: (v: boolean) => void }) {
  const R = p.round.rules;
  const GROUPS = useMemo(() => groupsOf(R), [R]);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [fold, setFold] = useState<Partial<Record<GKey, boolean>>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "sum:ที่จ่าย", dir: -1 });
  const toggleSort = (key: string) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  const sortIcon = (key: string) => (sort.key === key ? <Icon name={sort.dir === 1 ? "arrow_upward" : "arrow_downward"} style={{ fontSize: 13 }} /> : null);
  const vis = GROUPS.map((g) => ({ g, cols: fold[g.k] ? g.cols.filter((c) => c.keep) : g.cols }));
  const sum = (f: (r: Row) => number) => p.rows.reduce((n, r) => n + f(r), 0);
  const paid = p.rows.filter((r) => r.final.total > 0);
  const near = (r: Row) => nearNext(r.metrics, R).length > 0;
  const counts: Record<Filter, number> = { all: p.rows.length, pay: paid.length, nopay: p.rows.length - paid.length, adjusted: p.rows.filter((r) => r.final.adjusted).length, near: p.rows.filter(near).length };
  const shown = p.rows.filter((r) => (filter === "all" || (filter === "pay" && r.final.total > 0) || (filter === "nopay" && r.final.total === 0) || (filter === "adjusted" && r.final.adjusted) || (filter === "near" && near(r))) && (!q || `${r.name} ${r.code}`.toLowerCase().includes(q.toLowerCase())));
  const sortCol = sort.key === "name" ? null : GROUPS.flatMap((g) => g.cols.map((c) => ({ key: `${g.k}:${c.t}`, c }))).find((x) => x.key === sort.key)?.c ?? null;
  const sorted = [...shown].sort((a, b) => (sortCol?.sort ? (sortCol.sort(a) - sortCol.sort(b)) * sort.dir || a.name.localeCompare(b.name, "th") : a.name.localeCompare(b.name, "th") * sort.dir));
  const logs = p.log.filter((l) => l.action !== "download").slice(0, 60);
  const nameOf = (c: string | null) => p.rows.find((r) => r.code === c)?.name ?? c ?? "";
  const excelAll = `/api/hse/excel?round=${encodeURIComponent(p.round.code)}`;

  return (
    <>
      <div className={cn("mb-4 grid min-w-0 gap-3", p.admin && "xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]")}>
        <section className={cn(card, "p-4")}>
          <h2 className="mb-2 flex items-center gap-1.5 text-[14px] font-bold text-slate-900"><Icon name="payments" style={{ fontSize: 19 }} />สรุปการจ่าย{!p.admin && " (ร้านที่ดูแล)"}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="ร้านที่ได้รับ" v={`${paid.length}/${p.rows.length}`} />
            <Tile label="ยอดจ่ายรวม" v={baht(sum((r) => r.final.total))} strong />
            <Tile label="ปรับโดยทีม" v={`${counts.adjusted} ร้าน`} tone={counts.adjusted ? "amber" : undefined} />
            <Tile label="ระงับไว้ก่อน" v={`${p.rows.filter((r) => r.final.status === "hold").length} ร้าน`} />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <KpiSum t="1. แบบรับเข้าหลังคา" sub={`Step 1 ${p.rows.filter((r) => r.final.k1 === 1).length} · Step 2 ${p.rows.filter((r) => r.final.k1 === 2).length} ร้าน`} v={baht(paidSum(p.rows, (r) => r.final.r1))} />
            <KpiSum t="2. Store Standard + Cust Sat" sub={`ผ่าน ${p.rows.filter((r) => r.final.k2).length} ร้าน`} v={baht(paidSum(p.rows, (r) => r.final.r2))} />
            <KpiSum t="3. Total Sales Out" sub={`Step 1 ${p.rows.filter((r) => r.final.k3 === 1).length} · Step 2 ${p.rows.filter((r) => r.final.k3 === 2).length} ร้าน`} v={baht(paidSum(p.rows, (r) => r.final.r3))} />
          </div>
          <div className="mt-3 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/60 p-3 text-[11.5px] leading-relaxed text-indigo-900">
            <b>เกณฑ์</b> · สินค้า HPB = DI ลูกค้า Home Owner + Local Contractor (= ช่องทาง Retail) 5 กลุ่ม ไม่นับ WINDSOR / HOME IMPROVEMENT / สินค้างานบริการ / GL-METAL SHEET
            · งานบริการ B2C 3 กลุ่ม · ผู้ใช้บริการ = Opp CRM (ไม่รวมงานสำรวจ BA) ตัดลูกค้าซ้ำภายในช่วงโปรแกรม · เทียบ Power BI ก่อนล็อกผล
          </div>
        </section>
        {p.admin && (
          <section className={cn(card, "p-4")}>
            <h2 className="mb-2 flex items-center gap-1.5 text-[14px] font-bold text-slate-900"><Icon name="schedule_send" style={{ fontSize: 19 }} />การแสดงผลให้ร้านค้า</h2>
            <div className="rounded-xl bg-slate-50 p-3 text-[12.5px]">
              <div className="flex items-center gap-2 font-semibold text-slate-800">สถานะ: {p.round.stage === "published"
                ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">ร้านค้าเห็นแล้ว · {thDate(p.round.published_at)}</span>
                : <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">ร้านค้ายังไม่เห็น</span>}</div>
              <p className="mt-1 text-[11px] text-slate-500">ล็อกผลหลังข้อมูล ธ.ค. ครบ แล้วกด &quot;เผยแพร่ให้ร้านค้าเห็น&quot; ด้านบน · ก่อนกด API ไม่ส่งข้อมูลให้ร้าน</p>
              <label className="mt-2 flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={p.round.notify_on_publish} disabled={!!p.busy} onChange={(e) => p.onNotify(e.target.checked)} />ส่ง push แจ้งร้านตอนเผยแพร่</label>
            </div>
            <ul className="mt-3 space-y-1 text-[11.5px] text-slate-500">
              <li>• ตั้งแต่ขั้นตรวจสอบ: Area / Coach / หัวหน้า Area เห็นผลร้านที่ดูแล (อ่านอย่างเดียว)</li>
              <li>• ตรวจหน้าร้านก่อนเผยแพร่ได้ด้วย &quot;ดูในฐานะผู้ใช้&quot;</li>
              {p.round.locked_at && <li>• ล็อกผลเมื่อ {thDate(p.round.locked_at)} โดย {p.round.locked_by}</li>}
            </ul>
            <a href={excelAll} className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] font-bold text-emerald-700"><Icon name="download" style={{ fontSize: 17 }} />Excel ชุดตรวจสอบ (ทุกร้าน)</a>
            <p className="mt-1 text-[11px] text-slate-400">9 sheet: สรุปรายร้าน + ที่มาของทุก KPI (นับ / ไม่นับ + เหตุผล) + ประวัติการปรับ + เกณฑ์ · บันทึกผู้ดาวน์โหลด</p>
          </section>
        )}
      </div>

      <section className={cn(card, "min-w-0 p-3 md:p-4")}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-bold text-slate-900">รายร้าน</h2>
          {([["all", "ทั้งหมด"], ["pay", "ได้รับ"], ["nopay", "ไม่ได้รับ"], ["adjusted", "ปรับแล้ว"], ["near", "ใกล้ถึง Step"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1", filter === k ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200")}>{l} {counts[k]}</button>
          ))}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นร้าน" className="ml-auto w-40 rounded-lg border border-slate-200 px-2.5 py-1 text-[12px]" />
          {p.admin && <a href={excelAll} className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-emerald-700"><Icon name="download" style={{ fontSize: 15 }} />Excel</a>}
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <span className="text-slate-500">ย่อ/ขยายกลุ่ม:</span>
          {GROUPS.filter((g) => g.k !== "sum").map((g) => (
            <button key={g.k} onClick={() => setFold((m) => ({ ...m, [g.k]: !m[g.k] }))} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold", g.head)}>
              <Icon name={fold[g.k] ? "unfold_more" : "unfold_less"} style={{ fontSize: 15 }} />{g.t.replace(/^\d\. /, "")}{fold[g.k] ? " (ย่อ)" : ""}
            </button>
          ))}
          <button onClick={() => setFold(fold.k1 && fold.k2 && fold.k3 ? {} : { k1: true, k2: true, k3: true })} className="rounded-full px-2.5 py-0.5 font-semibold text-slate-600 ring-1 ring-slate-200">{fold.k1 && fold.k2 && fold.k3 ? "ขยายทั้งหมด" : "ย่อทั้งหมด (ดูภาพรวม)"}</button>
          <span className="ml-auto text-slate-400">กดหัวคอลัมน์เพื่อเรียง · กดตัวเลขที่ขีดเส้นใต้เพื่อดูที่มา</span>
        </div>
        <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-100">
          <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-[12px]">
            <thead className="sticky top-0 z-10">
              <tr className="text-[11.5px] font-bold">
                <th rowSpan={2} className="sticky left-0 z-20 border-b border-slate-200 bg-white px-3 py-2 text-left text-slate-700"><button onClick={() => toggleSort("name")} className="inline-flex items-center gap-0.5">ร้าน{sortIcon("name")}</button></th>
                {vis.map(({ g, cols }) => (
                  <th key={g.k} colSpan={cols.length} className={cn("border-b border-l-2 border-white px-2 py-1.5 text-left", g.head)}>
                    <span className="inline-flex items-center gap-1"><Icon name={g.icon} style={{ fontSize: 15 }} />{fold[g.k] ? g.t.replace(/^(\d\.).*$/, "$1 KPI") : g.t}</span>
                    {g.rule && !fold[g.k] && <div className="text-[10.5px] font-medium opacity-75">{g.rule}</div>}
                  </th>
                ))}
                <th rowSpan={2} className="border-b border-slate-200 bg-white" />
              </tr>
              <tr className="text-left text-[10.5px] font-semibold">
                {vis.flatMap(({ g, cols }) => cols.map((c, i) => {
                  const key = `${g.k}:${c.t}`;
                  return <th key={key} className={cn("border-b border-slate-200 px-2 py-1", g.sub, i === 0 && "border-l-2 border-l-white", c.right && "text-right")}>{c.sort ? <button onClick={() => toggleSort(key)} className={cn("inline-flex items-center gap-0.5", sort.key === key && "text-slate-900 underline")}>{c.t}{sortIcon(key)}</button> : c.t}</th>;
                }))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.code} onClick={() => p.onOpen(r.code)} className={cn("group cursor-pointer", r.final.adjusted && "[&>td]:!bg-amber-50")}>
                  <td className="sticky left-0 z-[5] border-b border-slate-100 bg-white px-3 py-1.5 group-hover:bg-indigo-50">
                    <div className="max-w-[200px] truncate font-semibold text-slate-800">{r.name}</div>
                    <div className="text-[10.5px] text-slate-400">{r.code} · {r.region ?? "-"}{r.final.adjusted && <span className="ml-1 rounded bg-amber-100 px-1 text-amber-700">ปรับ</span>}</div>
                  </td>
                  {vis.flatMap(({ g, cols }) => cols.map((c, i) => (
                    <td key={`${g.k}:${c.t}`} className={cn("border-b border-slate-100 px-2 py-1.5", g.cell, i === 0 && "border-l-2 border-l-white", c.right && "text-right")}>
                      {c.det ? <button onClick={(e) => { e.stopPropagation(); p.onDetail(r.code, c.det!); }} className="rounded underline decoration-dotted underline-offset-2 hover:bg-white/80" title="ดูที่มาของตัวเลข">{c.cell(r)}</button> : c.cell(r)}
                    </td>
                  )))}
                  <td className="border-b border-slate-100 px-1 text-slate-300"><Icon name="chevron_right" style={{ fontSize: 18 }} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 z-10">
              <tr className="text-[12px] font-bold">
                <td className="sticky left-0 z-20 border-t-2 border-slate-200 bg-white px-3 py-2 text-slate-700">รวม {sorted.length} ร้าน</td>
                {vis.flatMap(({ g, cols }) => cols.map((c, i) => <td key={`${g.k}:${c.t}`} className={cn("border-t-2 border-slate-200 px-2 py-2", g.head, i === 0 && "border-l-2 border-l-white", c.right && "text-right")}>{c.foot?.(sorted) ?? ""}</td>))}
                <td className="border-t-2 border-slate-200 bg-white" />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">กดแถวเพื่อดูรายละเอียด{p.admin ? (p.canEdit ? " / ปรับค่า" : " (ล็อกแล้ว แก้ไม่ได้)") : ""} · แถวสีเหลือง = ทีมปรับจากค่าระบบ</p>
      </section>

      {p.admin && (
        <section className={cn(card, "mt-4 p-4")}>
          <h2 className="mb-2 text-[14px] font-bold text-slate-900">ประวัติ</h2>
          {logs.length === 0 ? <p className="text-[12px] text-slate-400">ยังไม่มีประวัติ</p> : (
            <ul className="space-y-1.5">{logs.map((l) => (
              <li key={l.id} className="rounded-xl bg-slate-50 px-3 py-2 text-[12px]">{l.dealer_code && <b>{nameOf(l.dealer_code)} · </b>}{l.change}<div className="text-[11px] text-slate-500">{l.reason ? `เหตุผล: ${l.reason} · ` : ""}{l.by_email} · {thDate(l.at)}</div></li>
            ))}</ul>
          )}
        </section>
      )}
    </>
  );
}
function Tile({ label, v, strong, tone }: { label: string; v: string; strong?: boolean; tone?: "amber" }) {
  return <div className={cn("rounded-xl px-3 py-2", tone === "amber" ? "bg-amber-50" : "bg-slate-50")}><div className={cn("font-bold leading-tight text-slate-900", strong ? "text-[18px] text-indigo-700" : "text-[16px]")}>{v}</div><div className="text-[11px] text-slate-500">{label}</div></div>;
}
function KpiSum({ t, sub, v }: { t: string; sub: string; v: string }) {
  return <div className="rounded-xl border border-slate-100 px-3 py-2"><div className="text-[12px] font-semibold text-slate-700">{t}</div><div className="text-[11px] text-slate-500">{sub}</div><div className="mt-0.5 text-[14px] font-bold text-slate-900">{v}</div></div>;
}

/* ---------- รายละเอียด + ปรับรายร้าน ---------- */
function StoreDrawer({ s, rules: R, admin, editable, round, log, onClose, onSave, onDetail }: { s: Row; rules: Rules; admin: boolean; editable: boolean; round: string; log: LogRow[]; onClose: () => void; onSave: (o: Override, reason: string) => void; onDetail: (t: DetTab) => void }) {
  const m = s.metrics, o = s.override;
  const [k1, setK1] = useState(o?.k1 === null || o?.k1 === undefined ? "" : String(o.k1));
  const [k2, setK2] = useState(o?.k2 === null || o?.k2 === undefined ? "" : o.k2 ? "1" : "0");
  const [k3, setK3] = useState(o?.k3 === null || o?.k3 === undefined ? "" : String(o.k3));
  const [r3, setR3] = useState(o?.r3_amount === null || o?.r3_amount === undefined ? "" : String(o.r3_amount));
  const [st, setSt] = useState<string>(o?.status ?? "");
  const [reason, setReason] = useState("");
  const draft: Override = { k1: k1 === "" ? null : Number(k1), k2: k2 === "" ? null : k2 === "1", k3: k3 === "" ? null : Number(k3), r3_amount: r3 === "" ? null : Number(r3), status: st === "" ? null : (st as PayStatus) };
  const f = previewFinal(m, R, draft);
  const changed = JSON.stringify([draft.k1, draft.k2, draft.k3, draft.r3_amount, draft.status]) !== JSON.stringify([o?.k1 ?? null, o?.k2 ?? null, o?.k3 ?? null, o?.r3_amount === null || o?.r3_amount === undefined ? null : Number(o.r3_amount), o?.status ?? null]);
  const sel = "w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12.5px] disabled:opacity-50";
  const can = admin && editable;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-start gap-2">
          <div className="min-w-0 flex-1"><h3 className="text-[16px] font-bold text-slate-900">{s.name}</h3><p className="text-[12px] text-slate-500">{s.code} · {s.region ?? "-"}</p></div>
          <button onClick={onClose} aria-label="ปิด"><Icon name="close" /></button>
        </div>
        <div className="mb-3 flex gap-2">
          <button onClick={() => onDetail("intake")} className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 py-2 text-[12px] font-bold text-indigo-700"><Icon name="manage_search" style={{ fontSize: 17 }} />ดูที่มาของตัวเลข</button>
          {admin && <a href={`/api/hse/excel?round=${encodeURIComponent(round)}&dealer=${encodeURIComponent(s.code)}`} className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 py-2 text-[12px] font-bold text-emerald-700"><Icon name="download" style={{ fontSize: 17 }} />Excel ร้านนี้</a>}
        </div>
        <Block t="1. แบบรับเข้าหลังคา" right={badge(`${stepLabel(m.k1)} · ${baht(m.r1)}`, stepCls(m.k1))}>
          <p className="text-[12.5px]"><b>{m.intake}</b> แบบ{R.intake.requireProduct ? ` ที่ระบุสินค้า (ทั้งหมด ${m.intakeAll})` : " (แบบรับเข้าทั้งหมด)"} · Step 1 ≥ {R.intake.s1} · Step 2 ≥ {R.intake.s2}</p>
          <p className="mt-1 text-[11px] text-slate-500">{Object.entries(m.intakeMonths).sort().map(([p, n]) => `${p.slice(5)}/${p.slice(2, 4)}: ${n}`).join(" · ")}</p>
          {can && <Ov label="ปรับ Step"><select value={k1} onChange={(e) => setK1(e.target.value)} className={sel}><option value="">ใช้ค่าระบบ</option><option value="0">ไม่ผ่าน</option><option value="1">Step 1 ({baht(R.intake.r1)})</option><option value="2">Step 2 ({baht(R.intake.r2)})</option></select></Ov>}
        </Block>
        <Block t="2. Store Standard + Customer Satisfaction" right={badge(m.k2 ? `ผ่าน · ${baht(m.r2)}` : "ไม่ผ่าน", m.k2 ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500")}>
          <ul className="space-y-0.5 text-[12.5px]">
            <li>Store Standard เฉลี่ย <b className={pctCls(m.std, R.quality.std * 100)}>{m.std ?? "–"}%</b> <span className="text-[11px] text-slate-400">({m.stdMonths} ครั้ง · ต้อง ≥ {R.quality.std * 100}%)</span></li>
            <li>Top 2 Box (9–10) <b className={pctCls(m.top2, R.quality.top2 * 100)}>{m.top2 ?? "–"}%</b> <span className="text-[11px] text-slate-400">(ต้อง ≥ {R.quality.top2 * 100}%)</span></li>
            <li>ลูกค้าตอบ <b className={pctCls(m.resp, R.quality.resp * 100)}>{m.resp ?? "–"}%</b> <span className="text-[11px] text-slate-400">({m.csat} จากผู้ใช้บริการ {m.served} · ต้อง ≥ {R.quality.resp * 100}%)</span></li>
          </ul>
          {can && <Ov label="ปรับผล"><select value={k2} onChange={(e) => setK2(e.target.value)} className={sel}><option value="">ใช้ค่าระบบ</option><option value="1">ผ่าน ({baht(R.quality.reward)})</option><option value="0">ไม่ผ่าน</option></select></Ov>}
        </Block>
        <Block t="3. Total Sales Out" right={badge(`${stepLabel(m.k3)} · ${baht(m.r3)}`, stepCls(m.k3))}>
          <ul className="space-y-0.5 text-[12.5px]">
            <li>สินค้า HPB <b>{mb(m.product)}</b> <span className="text-[11px] text-slate-400">{Object.entries(m.productG5).map(([g, v]) => `${g} ${mb(v)}`).join(" · ")}</span></li>
            <li>งานบริการ B2C <b>{mb(m.service)}</b> <span className="text-[11px] text-slate-400">{Object.entries(m.serviceBy).map(([g, v]) => `${g} ${mb(v)}`).join(" · ")}</span></li>
            <li>รวม <b>{mb(m.sales)}</b> · Step 1 ≥ {R.sales.s1 / 1e6} MB ({R.sales.p1 * 100}%) · Step 2 ≥ {R.sales.s2 / 1e6} MB ({R.sales.p2 * 100}%)</li>
          </ul>
          {can && (
            <div className="grid grid-cols-2 gap-2">
              <Ov label="ปรับ Step"><select value={k3} onChange={(e) => setK3(e.target.value)} className={sel}><option value="">ใช้ค่าระบบ</option><option value="0">ไม่ผ่าน</option><option value="1">Step 1</option><option value="2">Step 2</option></select></Ov>
              <Ov label="ปรับยอดเงินเอง (บาท)"><input value={r3} onChange={(e) => setR3(e.target.value.replace(/[^\d.]/g, ""))} placeholder={String(m.r3)} className={sel} /></Ov>
            </div>
          )}
        </Block>
        {can && (
          <Block t="สถานะการจ่ายของร้าน">
            <select value={st} onChange={(e) => setSt(e.target.value)} className={sel}><option value="">ใช้ค่าระบบ (มียอด = จ่าย)</option><option value="pay">จ่าย</option><option value="nopay">ไม่จ่าย</option><option value="hold">ระงับไว้ก่อน (เช่น ค้างค่าธรรมเนียม)</option></select>
          </Block>
        )}
        <div className="mt-3 rounded-xl bg-indigo-50 p-3 text-[12.5px]">
          <div className="flex justify-between"><span>ค่าระบบ</span><b>{baht(m.total)}</b></div>
          <div className="flex justify-between text-[14px]"><span>{can ? "ที่จ่ายหลังปรับ" : "ที่จ่าย"}</span><b className="text-indigo-700">{baht(can ? f.total : s.final.total)}</b></div>
          <div className="mt-0.5 text-right text-[11px] text-slate-500">{STATUS_META[can ? f.status : s.final.status].label}</div>
        </div>
        {can && (
          <>
            <label className="mt-3 block text-[12px] font-semibold text-slate-700">เหตุผลการปรับ <span className="text-rose-500">*</span></label>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="เช่น ร้านยังไม่ชำระค่าธรรมเนียม / ข้อมูล CRM ตกหล่น 5 แบบ (มีหลักฐาน)" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px]" />
            <button disabled={!changed || reason.trim().length < 3} onClick={() => onSave(draft, reason.trim())} className="mt-2 w-full rounded-xl bg-indigo-600 py-2.5 text-[13px] font-bold text-white disabled:opacity-40">บันทึกการปรับ</button>
            <p className="mt-1 text-[11px] text-slate-400">ตั้งทุกช่องเป็น &quot;ใช้ค่าระบบ&quot; แล้วบันทึก = ยกเลิกการปรับ</p>
          </>
        )}
        {admin && !editable && <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-500">ล็อกผลแล้ว ปรับไม่ได้ · ต้องย้อนกลับไปขั้นตรวจสอบก่อน</p>}
        {log.length > 0 && <div className="mt-4"><div className="mb-1 text-[12px] font-bold text-slate-700">ประวัติร้านนี้</div>{log.map((l) => <p key={l.id} className="text-[11.5px] text-slate-500">{thDate(l.at)} · {l.change} · {l.reason} · {l.by_email}</p>)}</div>}
      </div>
    </div>
  );
}
function Block({ t, right, children }: { t: string; right?: ReactNode; children: ReactNode }) {
  return <section className="mb-3 rounded-xl border border-slate-100 p-3"><div className="mb-1.5 flex items-center justify-between gap-2"><h4 className="text-[13px] font-bold text-slate-800">{t}</h4>{right}</div>{children}</section>;
}
function Ov({ label, children }: { label: string; children: ReactNode }) {
  return <label className="mt-2 block"><span className="mb-0.5 block text-[11px] text-slate-500">{label}</span>{children}</label>;
}

/* ---------- ร้านค้า (หลังเผยแพร่ / ระหว่างรอบเมื่อ Admin เปิด) ---------- */
function DealerView({ s, rules: R, round, prelim, showMoney, onDetail }: { s: Row | undefined; rules: Rules; round: HseData["round"] & object; prelim: boolean; showMoney: boolean; onDetail: (tab: DetTab) => void }) {
  if (!s) return <Empty icon="visibility_off" t="ไม่พบข้อมูลของร้าน" s="ติดต่อผู้ดูแลระบบ" />;
  const m = s.metrics, f = s.final;
  const left = daysLeft(round.period_to);
  const passed = [f.k1 > 0, f.k2, f.k3 > 0].filter(Boolean).length;
  const needResp = m.served > 0 ? Math.max(0, Math.ceil(m.served * R.quality.resp) - m.csat) : 0;
  const respPct = m.served > 0 ? (m.csat / m.served) * 100 : null;
  const asOf = round.computed_at ? thDay(round.computed_at) : "–";
  const nextIntake = m.intake < R.intake.s1 ? `อีก ${R.intake.s1 - m.intake} แบบ ถึง Step 1` : m.intake < R.intake.s2 ? `อีก ${R.intake.s2 - m.intake} แบบ ถึง Step 2${showMoney ? ` (เพิ่มอีก ${baht(R.intake.r2 - R.intake.r1)})` : ""}` : null;
  const nextSales = m.sales < R.sales.s1 ? `อีก ${mb(R.sales.s1 - m.sales)} ถึง Step 1${showMoney ? ` (ได้ ${R.sales.p1 * 100}% ตั้งแต่บาทแรก ≈ ${baht(R.sales.s1 * R.sales.p1)})` : ""}` : m.sales < R.sales.s2 ? `อีก ${mb(R.sales.s2 - m.sales)} ถึง Step 2${showMoney ? ` (อัตรา ${R.sales.p2 * 100}% ทั้งยอด)` : ""}` : null;
  const lockedWait = prelim && round.stage === "locked";
  const canAct = prelim && !lockedWait; // ระหว่างรอบที่ยังแก้/เพิ่มข้อมูลได้
  // แบบรับเข้าที่ไม่นับเพราะไม่ระบุสินค้า -> แก้ใน CRM ได้ ; บอกว่าแก้กี่แบบถึง Step ถัดไป
  const intakeMiss = Math.max(0, m.intakeAll - m.intake);
  const nextS = m.intake < R.intake.s1 ? { n: 1, at: R.intake.s1, gain: R.intake.r1 } : m.intake < R.intake.s2 ? { n: 2, at: R.intake.s2, gain: R.intake.r2 - R.intake.r1 } : null;
  const intakeFix = nextS && intakeMiss >= nextS.at - m.intake ? nextS.at - m.intake : null;
  const productMiss = Math.max(0, m.productAll - m.product);
  const tip = "mt-2 rounded-xl bg-amber-50 p-2 text-[11.5px] text-amber-900";
  const more = (t: string, tab: DetTab) => (
    <button onClick={() => onDetail(tab)} className="inline-flex items-center gap-0.5 rounded-lg bg-red-50 px-2.5 py-1 text-[11.5px] font-bold text-[#d32029] transition-colors hover:bg-red-100">{t}<Icon name="chevron_right" style={{ fontSize: 15 }} /></button>
  );
  const box = cn(card, "p-4");
  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-gradient-to-br from-[#8f1114] to-[#d32029] p-4 text-white shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="text-[11.5px] text-white/80">{round.name} · {s.name}</div>
          {prelim && <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10.5px] font-bold">{lockedWait ? "รอประกาศผล" : "ระหว่างรอบ · ยังไม่ใช่ผลจริง"}</span>}
        </div>
        {prelim ? (
          showMoney ? (<><div className="mt-1 text-[13px]">ประมาณการผลประโยชน์ ณ {asOf}</div><div className="text-[28px] font-bold">{baht(f.total)}</div></>)
            : (<><div className="mt-1 text-[13px]">ความคืบหน้า ณ {asOf}</div><div className="text-[24px] font-bold">ผ่าน {passed} จาก 3 KPI</div></>)
        ) : (<><div className="mt-1 text-[13px]">ผลประโยชน์ที่ร้านได้รับ</div><div className="text-[28px] font-bold">{baht(f.total)}</div></>)}
        <div className="text-[11.5px] text-white/80">
          {prelim ? (lockedWait ? "ปิดรอบแล้ว · ทีมกำลังตรวจสอบก่อนประกาศยอดจริง" : `เหลือ ${left} วันก่อนปิดรอบ · ตัวเลขเปลี่ยนได้ทุกวันตามข้อมูลที่เข้ามา · ผลจริงประกาศหลังทีมตรวจสอบ`)
            : `${f.status === "hold" ? "ระงับไว้ก่อน · ติดต่อผู้ดูแล" : "จ่ายด้วยใบแจ้งเงินเหลือ"} · ประกาศ ${thDate(round.published_at)}`}
        </div>
      </section>
      <div className="grid gap-3 md:grid-cols-3 md:items-start">
        <section className={box}>
          <Progress t="1. แบบรับเข้าหลังคา" v={m.intake} unit="แบบ" s1={R.intake.s1} s2={R.intake.s2} k={f.k1} money={f.r1} showMoney={showMoney} />
          {canAct && nextIntake && <p className="mt-1 text-[11.5px] font-semibold text-emerald-700">{nextIntake}</p>}
          {intakeMiss > 0 && (
            <p className={tip}>
              <b>มีแบบที่ยังไม่นับ {intakeMiss} แบบ</b> เพราะไม่ระบุสินค้าที่นำเสนอใน CRM
              {canAct && intakeFix !== null && nextS && <> · แก้ให้ครบอีก {intakeFix} แบบ = <b>ได้ Step {nextS.n}{showMoney ? ` (+${baht(nextS.gain)})` : ""}</b></>}
            </p>
          )}
          <div className="mt-2.5">{more("ดูรายการแบบรับเข้า", "intake")}</div>
        </section>
        <section className={box}>
          <div className="flex items-baseline justify-between text-[12.5px]"><b className="text-slate-800">2. มาตรฐานร้าน + ความพึงพอใจ</b>{showMoney && <span className="font-bold">{baht(f.r2)}</span>}</div>
          <ul className="mt-1 space-y-0.5 text-[12px]">
            <Check ok={(m.std ?? 0) >= R.quality.std * 100} t={`Store Standard เฉลี่ย ${m.std ?? "–"}% (ต้อง ${R.quality.std * 100}%)`} />
            <Check ok={(m.top2 ?? 0) >= R.quality.top2 * 100} t={`ลูกค้าให้ 9–10 คะแนน ${m.top2 ?? "–"}% (ต้อง ${R.quality.top2 * 100}%)`} />
            <Check ok={(m.resp ?? 0) >= R.quality.resp * 100} t={`ลูกค้าตอบแบบประเมิน ${m.resp ?? "–"}% (ต้อง ${R.quality.resp * 100}%)`} />
          </ul>
          <div className="mt-2 rounded-xl bg-slate-50 p-2.5 text-[11.5px] text-slate-600">
            ผู้ตอบแบบประเมิน <b>{m.csat.toLocaleString("th-TH")}</b> ÷ ลูกค้าที่เปิด Opp <b>{m.served.toLocaleString("th-TH")}</b> ราย (ตัดลูกค้าซ้ำในรอบ) = <b>{respPct === null ? "–" : `${respPct.toFixed(1)}%`}</b>
            <div className="relative mt-1.5 h-2 rounded-full bg-slate-200">
              <div className={cn("h-full rounded-full", (respPct ?? 0) >= R.quality.resp * 100 ? "bg-emerald-500" : "bg-rose-400")} style={{ width: `${Math.min(100, respPct ?? 0)}%` }} />
              <span className="absolute top-0 h-full w-0.5 bg-slate-500/60" style={{ left: `${R.quality.resp * 100}%` }} />
            </div>
          </div>
          {canAct && needResp > 0 && <p className={tip}><b>ต้องการผู้ตอบเพิ่มอีก {needResp} คน</b> (รวม {Math.ceil(m.served * R.quality.resp)} คน) ก่อนปิดรอบ · ชวนลูกค้าที่มาถอดแบบประมาณการ / ซื้อสินค้า สแกน QR แบบประเมินที่หน้าร้าน</p>}
          <div className="mt-2.5 flex flex-wrap gap-1.5">{more("ผลตรวจร้าน", "evals")}{more("ผู้ตอบแบบประเมิน", "csat")}{more("ลูกค้าที่เปิด Opp", "served")}</div>
        </section>
        <section className={box}>
          <Progress t="3. ยอดขายสินค้า + บริการ" v={m.sales} unit="฿" s1={R.sales.s1} s2={R.sales.s2} k={f.k3} money={f.r3} showMoney={showMoney} />
          <p className="mt-0.5 text-[11px] text-slate-500">สินค้า HPB {mb(m.product)}{productMiss > 0 ? ` (จากทั้งหมด ${mb(m.productAll)})` : ""} + งานบริการ {mb(m.service)}</p>
          {canAct && nextSales && <p className="mt-1 text-[11.5px] font-semibold text-emerald-700">{nextSales}</p>}
          {productMiss > 0 && <p className={tip}>ยอดสินค้า <b>{mb(productMiss)}</b> ไม่นับ (นับเฉพาะลูกค้า Home Owner / Local Contractor ใน 5 กลุ่มสินค้า) · ดูเหตุผลแยกตามกลุ่มในรายการยอดสินค้า</p>}
          <div className="mt-2.5 flex flex-wrap gap-1.5">{more("ยอดสินค้า HPB", "product")}{more("งานบริการ", "service")}</div>
        </section>
      </div>
      {prelim && <p className="text-[10.5px] text-slate-400">ตัวเลขระหว่างรอบคำนวณจากข้อมูลในระบบ ณ {asOf} · ผลจริงอาจต่างจากนี้หลังทีมตรวจสอบ</p>}
    </div>
  );
}
function Progress({ t, v, unit, s1, s2, k, money: amt, showMoney = true }: { t: string; v: number; unit: string; s1: number; s2: number; k: number; money: number; showMoney?: boolean }) {
  const fmt = (n: number) => (unit === "฿" ? mb(n) : `${n.toLocaleString("th-TH")} ${unit}`);
  return (
    <div>
      <div className="flex items-baseline justify-between text-[12.5px]"><b className="text-slate-800">{t}</b>{showMoney && <span className="font-bold">{baht(amt)}</span>}</div>
      <div className="relative mt-1.5 h-2.5 rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full", k === 2 ? "bg-emerald-500" : k === 1 ? "bg-sky-500" : "bg-rose-400")} style={{ width: `${Math.min(100, (v / s2) * 100)}%` }} />
        <span className="absolute top-0 h-full w-0.5 bg-slate-500/60" style={{ left: `${(s1 / s2) * 100}%` }} />
      </div>
      <div className="mt-0.5 flex justify-between text-[11px] text-slate-500"><span>{fmt(v)} · {stepLabel(k)}</span><span>Step 1 {fmt(s1)} · Step 2 {fmt(s2)}</span></div>
    </div>
  );
}
function Check({ ok, t }: { ok: boolean; t: string }) {
  return <li className={cn("flex items-center gap-1.5", ok ? "text-emerald-700" : "text-rose-600")}><Icon name={ok ? "check_circle" : "cancel"} fill style={{ fontSize: 16 }} />{t}</li>;
}
function Empty({ icon, t, s }: { icon: string; t: string; s: string }) {
  return <div className={cn(card, "mx-auto max-w-md p-8 text-center")}><Icon name={icon} className="text-slate-300" style={{ fontSize: 44 }} /><p className="mt-2 text-[14px] font-bold text-slate-700">{t}</p><p className="mt-1 text-[12px] text-slate-500">{s}</p></div>;
}
