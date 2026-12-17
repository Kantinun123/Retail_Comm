"use client";
/* =============================================================
   Timeline ลูกค้า — /app/timeline (?g=roof|smart|qchang &q=)
   ค้นทีเดียวทุกงานในขอบเขต แยก 3 กลุ่ม Solution ตาม Flow ของแต่ละกลุ่ม
   ข้อมูล: customer_timeline_jobs (Rudy + App Script + Sheet BA + CRM + กลุ่ม Line) sync วันละหลายรอบ
   ============================================================= */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { TimelineFilters, applySel, EMPTY_SEL, type TlSel } from "./timeline-filters";
import { useHomeHref, useSession } from "@/lib/commission/session";
import {
  crmOppUrl, fetchTimeline, rudyProjectUrl, tlDone, TL_GROUPS, TL_LATE, TL_META, TL_QUIET_DAYS, TL_SALES,
  type TlFilters, type TlGroup, type TlJob, type TlResult, type TlSort,
} from "@/lib/commission/customer-timeline-store";
import { cn } from "@/lib/utils";

const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dTh = (s?: string | null) => (s ? `${Number(s.slice(8, 10))} ${TH_M[Number(s.slice(5, 7)) - 1]} ${(Number(s.slice(0, 4)) + 543) % 100}${s.length > 11 && !/T(09:00|00:00)/.test(s) && /T\d\d:\d\d/.test(s) ? ` ${s.slice(11, 16)}` : ""}` : "");
const card = "bg-white rounded-2xl border border-slate-100 shadow-sm";
const GROUP_CHIP: Record<TlGroup, string> = { roof: "bg-red-50 text-[#b21e1e]", smart: "bg-sky-50 text-sky-700", qchang: "bg-violet-50 text-violet-700" };
const groupLabel = (g: TlGroup) => TL_GROUPS.find((x) => x.key === g)?.label ?? g;

export function CustomerTimelineScreen() {
  const { session, ready } = useSession();
  const sp = useSearchParams();
  const homeHref = useHomeHref();
  const [group, setGroup] = useState<TlGroup | null>(() => (["roof", "smart", "qchang"].includes(sp.get("g") ?? "") ? (sp.get("g") as TlGroup) : null));
  const [input, setInput] = useState(sp.get("q") ?? "");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [next, setNext] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [late, setLate] = useState(false);
  const [sort, setSort] = useState<TlSort>("long");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ key: string; t: TlResult | null; error: string | null; jobs: TlJob[] } | null>(null);
  const [open, setOpen] = useState<TlJob | null>(null);
  // ตัวกรองโมเดล / ภาค / ร้าน / ผู้ดูแล (จำไว้ใน URL เพื่อแชร์ลิงก์มุมมองเดียวกันได้)
  const [sel, setSel] = useState<TlSel>(() => ({ model: sp.get("model") ?? "", region: sp.get("region") ?? "", store: sp.get("store") ?? "", sup: sp.get("sup") ?? "" }));
  const [filterOpts, setFilterOpts] = useState<TlFilters | null>(null);
  // Admin / หัวหน้า Area ที่เปิด "ดูในฐานะ" ร้านค้า/พนักงาน หรือ Area ที่เปิดดูรายร้าน -> ล็อกที่ร้านนั้น ซ่อนตัวกรองร้านอื่น (เหมือนที่ร้านค้านั้นเห็น)
  const lockedStore = session ? ((session.adminViewMode !== "admin" ? session.adminViewDealer : session.areaViewDealer) ?? null) : null;
  const selEff: TlSel = lockedStore ? { ...EMPTY_SEL, store: lockedStore } : sel;
  const key = `${group ?? ""}|${q}|${next ?? ""}|${mine}|${late}|${sort}|${selEff.model}|${selEff.region}|${selEff.store}|${selEff.sup}`;
  useEffect(() => {
    const u = new URL(window.location.href);
    (Object.keys(EMPTY_SEL) as (keyof TlSel)[]).forEach((k) => (sel[k] ? u.searchParams.set(k, sel[k]) : u.searchParams.delete(k)));
    window.history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
  }, [sel]);
  useEffect(() => {
    if (!ready || !session) return;
    let cancelled = false;
    fetchTimeline({ group, q, next, mine, late, sort, page, ...selEff }).then((r) => {
      if (cancelled) return;
      if (r.ok && r.filters) setFilterOpts(r.filters);
      if (!r.ok) { setData({ key, t: null, error: r.status === 401 ? "ต้องเข้าสู่ระบบด้วยบัญชีจริงจึงจะใช้งานได้" : r.status === 403 ? "ไม่มีสิทธิ์ดูข้อมูลนี้" : r.error, jobs: [] }); return; }
      setData((d) => ({ key, t: r, error: null, jobs: page > 0 && d?.key === key ? [...d.jobs, ...r.jobs] : r.jobs }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sel อยู่ใน key แล้ว
  }, [ready, session, group, q, next, mine, late, sort, page, key]);
  if (!ready || !session) return null;
  const t = data?.key === key ? data.t : null;
  const loading = !data || data.key !== key;
  const jobs = data?.key === key ? data.jobs : [];
  const reset = () => setPage(0);
  const changeSel = (patch: Partial<TlSel>) => { setSel((cur) => applySel(filterOpts, cur, patch)); setNext(null); reset(); };
  const canMine = session.isSales || (!session.isAdmin && !session.isArea);
  return (
    <>
      <header className="flex items-center justify-between gap-2 py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <div className="flex items-center space-x-2.5 min-w-0">
          <Link href={homeHref} aria-label="กลับ" className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95 transition shrink-0"><Icon name="arrow_back" className="text-xl" /></Link>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-[15px] text-[#231313] leading-tight truncate">Timeline ลูกค้า</span>
            <span className="text-[11px] font-semibold text-[#b21e1e] truncate">{t ? `${t.scope.label} · ${t.total.toLocaleString()} งาน · เปิดตั้งแต่ 1 ม.ค. 69` : "งาน ROOF / SMART / Qchang"}</span>
          </div>
        </div>
      </header>
      <div className="space-y-3 pb-24">
        <form onSubmit={(e) => { e.preventDefault(); setQ(input.trim()); reset(); }} className="relative">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={{ fontSize: 18 }} />
          <input value={input} onChange={(e) => setInput(e.target.value)} onBlur={() => { if (input.trim() !== q) { setQ(input.trim()); reset(); } }} placeholder="ค้นชื่อลูกค้า / เลขงาน (RD… / Q…) / เลข Opp / ร้าน / พนักงาน — ค้นทุกกลุ่ม" className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-20 py-2.5 text-[13px]" />
          <button type="submit" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg bg-slate-900 px-3 py-1.5 text-[11.5px] font-bold text-white">ค้นหา</button>
        </form>
        {!lockedStore && <TimelineFilters filters={filterOpts} sel={sel} onChange={changeSel} />}
        {/* แท็บกลุ่ม Solution */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {[{ key: null, label: "ทุกกลุ่ม", icon: "apps", desc: "รวมทุก Solution" }, ...TL_GROUPS].map((g) => (
            <button key={g.key ?? "all"} type="button" onClick={() => { setGroup(g.key as TlGroup | null); setNext(null); reset(); }} className={cn("rounded-2xl border p-2.5 text-left transition", group === g.key ? "border-[#d32029] bg-red-50" : "border-slate-100 bg-white hover:border-slate-300")}>
              <div className="flex items-center gap-1.5"><Icon name={g.icon} className={group === g.key ? "text-[#d32029]" : "text-slate-400"} style={{ fontSize: 18 }} /><b className="text-[12.5px] text-slate-900">{g.label}</b><span className="ml-auto tnum text-[12px] font-bold text-slate-600">{t ? (g.key ? t.groups[g.key as TlGroup] : t.total).toLocaleString() : "…"}</span></div>
              <p className="text-[10px] text-slate-500 mt-0.5 leading-tight line-clamp-2">{g.desc}</p>
            </button>
          ))}
        </div>
        {data?.error && data.key === key && <p className={cn(card, "p-6 text-center text-[13px] text-slate-500")}>{data.error}</p>}
        {t && (
          <section className={cn(card, "p-3")}>
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              <p className="text-[12.5px] font-bold text-slate-800 mr-auto">งานตอนนี้รออะไร{group ? <span className="font-normal text-slate-500"> · Flow ของ {groupLabel(group)}</span> : null}{q ? <span className="font-normal text-slate-500"> · ค้น &quot;{q}&quot;</span> : null}</p>
              {canMine && <button type="button" onClick={() => { setMine(!mine); reset(); }} className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", mine ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700")}>รอทีมขาย {t.salesTurn.toLocaleString()}</button>}
              <button type="button" onClick={() => { setLate(!late); reset(); }} className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", late ? "bg-red-600 text-white" : "bg-red-50 text-red-700")}>ค้างนาน {t.late.toLocaleString()}</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[...t.buckets.map((b) => ({ key: b.key, n: b.n, label: TL_META[b.key]?.wait ?? b.key })), { key: "done", n: t.done, label: "ครบทุกขั้น" }, { key: "quiet", n: t.quiet, label: `เงียบ / น่าจะหลุด (ไม่ขยับ > ${TL_QUIET_DAYS} วัน)` }, { key: "cancelled", n: t.cancelled, label: "ยกเลิก / Loss" }].filter((b) => b.n > 0).map((b) => (
                <button key={b.key} type="button" onClick={() => { setNext(next === b.key ? null : b.key); reset(); }} className={cn("rounded-xl border px-2.5 py-1.5 text-left", next === b.key ? "border-[#d32029] bg-red-50" : "border-slate-100 bg-slate-50 hover:border-slate-300")}>
                  <span className="tnum text-[14px] font-bold text-slate-900 mr-1">{b.n.toLocaleString()}</span><span className="text-[11px] text-slate-600">{b.label}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 mt-1.5">ค้างนาน = รอห้องแบบขีดแนวเกิน {TL_LATE.aseBack} วัน หรือขั้นอื่นไม่ขยับเกิน {TL_LATE.other} วัน (ไม่นับงานเงียบเกิน {TL_QUIET_DAYS} วัน ซึ่งไม่แสดงในรายการหลักแต่ค้นหาได้) · แตะกล่องเพื่อกรอง{canMine ? " · \"รอทีมขาย\" = ขั้นถัดไปเป็นหน้าที่ทีมขาย" : ""}</p>
          </section>
        )}
        {loading && <div className={cn(card, "h-32 animate-pulse")} />}
        {t && (
          <>
            <div className="flex flex-wrap items-center gap-1.5 px-1">
              <p className="mr-auto text-[11px] text-slate-500">{t.matched.toLocaleString()} งาน</p>
              <span className="text-[11px] text-slate-400">เรียง</span>
              {([["long", "ค้างนานสุดก่อน", "south"], ["recent", "เพิ่งขยับก่อน", "north"]] as const).map(([k, label, arrow]) => (
                <button key={k} type="button" aria-pressed={sort === k} onClick={() => { setSort(k); reset(); }} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-bold transition", sort === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300")}>
                  <Icon name={arrow === "south" ? "arrow_downward" : "arrow_upward"} style={{ fontSize: 13 }} />{label}
                </button>
              ))}
            </div>
            <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-2">{jobs.map((j) => <JobRow key={j.id} j={j} showGroup={!group} onOpen={() => setOpen(j)} />)}</div>
            {jobs.length === 0 && <p className={cn(card, "p-6 text-center text-[12px] text-slate-400")}>ไม่มีงาน</p>}
            {jobs.length < t.matched && <button type="button" onClick={() => setPage(page + 1)} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-[12.5px] font-bold text-slate-700">โหลดเพิ่ม ({(t.matched - jobs.length).toLocaleString()} งาน)</button>}
            <p className="text-[10.5px] text-slate-400 text-center">ข้อมูลจาก Rudy · App Script · Sheet BA · CRM · กลุ่ม Line{t.syncedAt ? ` · อัปเดต ${dTh(t.syncedAt.slice(0, 16).replace(" ", "T"))}` : ""} · ขั้นที่ข้ามไปแล้วแต่ไม่มีข้อมูล = &quot;ไม่มีข้อมูลในระบบ&quot;</p>
          </>
        )}
      </div>
      {open && <TimelineSheet j={open} onClose={() => setOpen(null)} />}
      <BottomNav active={session.isArea ? "areaHome" : "home"} />
    </>
  );
}

function Dots({ j }: { j: TlJob }) {
  return <div className="flex items-center gap-0.5 mt-1.5">{j.steps.filter((s) => !s.skip).map((s) => <span key={s.key} title={TL_META[s.key]?.label} className={cn("h-1.5 flex-1 rounded-full", tlDone(s) ? "bg-emerald-500" : "bg-slate-200")} />)}</div>;
}
function JobRow({ j, showGroup, onOpen }: { j: TlJob; showGroup: boolean; onOpen: () => void }) {
  const m = j.nextKey ? TL_META[j.nextKey] : null;
  const lastDone = [...j.steps].filter((s) => !s.skip && tlDone(s)).at(-1);
  return (
    <button type="button" onClick={onOpen} className={cn(card, "w-full text-left p-3 hover:border-red-200 active:scale-[0.99] transition")}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-bold text-slate-900 truncate">{j.customer ?? "(ไม่มีชื่อลูกค้า)"}</p>
          <p className="text-[10.5px] text-slate-500 truncate">{j.id} · {j.storeName ?? j.dealerCode}{j.salesName ? ` · ${j.salesName}` : ""}</p>
          <p className="mt-0.5 flex flex-wrap gap-1">{showGroup && <span className={cn("rounded-full px-1.5 py-0.5 text-[9.5px] font-bold", GROUP_CHIP[j.group])}>{groupLabel(j.group)}</span>}{j.sub && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 truncate max-w-[200px]">{j.sub}</span>}</p>
        </div>
        {j.cancelled ? <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ยกเลิก / Loss</span>
          : j.quiet ? <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">เงียบ {j.waitDays} วัน</span>
          : m ? <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold", j.late ? "bg-red-100 text-red-700" : m.owner === TL_SALES ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600")}>{m.wait}</span>
            : <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">ครบทุกขั้น</span>}
      </div>
      <Dots j={j} />
      {m && !j.cancelled && <p className={cn("text-[10.5px] mt-1", j.late ? "text-red-600 font-bold" : "text-slate-500")}>{j.quiet ? `${m.wait} · ` : ""}ค้างที่ {m.owner}{j.waitDays != null ? ` · ${j.waitDays} วัน` : ""}{lastDone ? ` (หลัง${TL_META[lastDone.key]?.label.split(" (")[0]}${lastDone.at ? ` ${dTh(lastDone.at)}` : ""})` : ""}</p>}
    </button>
  );
}
function TimelineSheet({ j, onClose }: { j: TlJob; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const live = j.steps.filter((s) => !s.skip);
  const lastIdx = live.reduce((acc, s, i) => (tlDone(s) ? i : acc), -1);
  const missing = new Set(live.slice(0, Math.max(0, lastIdx)).filter((s) => !tlDone(s) && s.key !== "line").map((s) => s.key));
  const summary = `สรุปสถานะงาน คุณ${j.customer ?? ""} (${j.id})\n` + live.filter((x) => x.at).map((x) => `✓ ${TL_META[x.key]?.label.split(" (")[0]} ${dTh(x.at).split(" ").slice(0, 3).join(" ")}`).join("\n") + (j.nextKey && !j.cancelled ? `\n▶ ขั้นต่อไป: ${TL_META[j.nextKey]?.label.split(" (")[0]}` : "");
  const btns = [!!j.oppId, !!j.rudyProjectId, !!(j.trackingUrl || j.folderUrl)].filter(Boolean).length + 1;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="ปิด" onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500">{j.id}</p>
            <h3 className="text-[17px] font-bold text-slate-900 break-words">{j.customer ?? "(ไม่มีชื่อลูกค้า)"}</h3>
            <p className="text-[11px] text-slate-500 truncate">{j.storeName ?? j.dealerCode}{j.province ? ` · ${j.district ?? ""} ${j.province}` : ""}{j.salesName ? ` · ${j.salesName}` : ""}</p>
          </div>
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold", GROUP_CHIP[j.group])}>{groupLabel(j.group)}</span>
        </div>
        <p className="text-[11px] text-slate-500 mt-1 truncate">{[j.sub, j.solution].filter(Boolean).join(" · ")}</p>
        {j.cancelled && <p className="mt-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600">ยกเลิก / Loss{j.lostReason ? `: ${j.lostReason}` : ""}</p>}
        <div className={cn("grid gap-1.5 mt-3", btns >= 4 ? "grid-cols-2" : btns === 3 ? "grid-cols-3" : btns === 2 ? "grid-cols-2" : "grid-cols-1")}>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(summary); setCopied(true); }} className="py-2 rounded-xl bg-violet-600 text-white text-[12px] font-bold flex items-center justify-center gap-1"><Icon name="content_copy" style={{ fontSize: 16 }} />{copied ? "คัดลอกแล้ว" : "สรุปส่งลูกค้า"}</button>
          {j.oppId && <a href={crmOppUrl(j.oppId)} target="_blank" rel="noopener noreferrer" className="py-2 rounded-xl bg-indigo-600 text-white text-[12px] font-bold flex items-center justify-center gap-1"><Icon name="open_in_new" style={{ fontSize: 16 }} />เปิด Opp ใน CRM</a>}
          {j.rudyProjectId && <a href={rudyProjectUrl(j.rudyProjectId)} target="_blank" rel="noopener noreferrer" className="py-2 rounded-xl bg-[#d32029] text-white text-[12px] font-bold flex items-center justify-center gap-1"><Icon name="open_in_new" style={{ fontSize: 16 }} />เปิดใน Rudy</a>}
          {j.trackingUrl ? <a href={j.trackingUrl} target="_blank" rel="noopener noreferrer" className="py-2 rounded-xl border border-slate-200 text-slate-700 text-[12px] font-bold flex items-center justify-center gap-1"><Icon name="open_in_new" style={{ fontSize: 16 }} />ติดตามงาน Q-Chang</a>
            : j.folderUrl ? <a href={j.folderUrl} target="_blank" rel="noopener noreferrer" className="py-2 rounded-xl border border-slate-200 text-slate-700 text-[12px] font-bold flex items-center justify-center gap-1"><Icon name="folder_open" style={{ fontSize: 16 }} />โฟลเดอร์งาน (Drive)</a> : null}
        </div>
        <ol className="mt-4">
          {j.steps.map((st, i) => {
            const m = TL_META[st.key];
            const done = tlDone(st);
            const isNext = !j.cancelled && j.nextKey === st.key;
            return (
              <li key={st.key} className="relative pl-9 pb-4">
                {i < j.steps.length - 1 && <span className={cn("absolute left-[13px] top-7 bottom-0 w-0.5", done ? "bg-emerald-300" : "bg-slate-200")} />}
                <span className={cn("absolute left-0 top-0 w-7 h-7 rounded-full flex items-center justify-center", st.skip ? "bg-slate-50 text-slate-300" : done ? "bg-emerald-500 text-white" : isNext ? "bg-amber-400 text-white ring-4 ring-amber-100" : "bg-slate-100 text-slate-300")}><Icon name={done ? "check" : m.icon} style={{ fontSize: 15 }} /></span>
                <div className="flex items-start justify-between gap-2">
                  <p className={cn("text-[12.5px] font-bold", st.skip ? "text-slate-300 line-through" : done || isNext ? "text-slate-900" : "text-slate-400")}>{m.label}</p>
                  <span className="shrink-0 rounded-full bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-400">{m.src}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {st.skip ? "ไม่มีขั้นนี้ในงานนี้" : st.at ? `${dTh(st.at)} · ${m.owner}` : done ? m.owner : isNext ? `ค้างที่ ${m.owner}${j.waitDays != null ? ` · รอมา ${j.waitDays} วัน` : ""}` : missing.has(st.key) ? "ไม่มีข้อมูลในระบบ (ขั้นถัดไปทำแล้ว)" : "ยังไม่ถึง"}
                  {st.note ? ` · ${st.note}` : ""}
                  {st.ref && (/^OP\d{6,}$/.test(st.ref) ? <> · <a href={crmOppUrl(st.ref)} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-700 underline">{st.ref}</a></> : ` · ${st.ref}`)}
                </p>
                {!!st.files?.length && (
                  <ul className="mt-1 flex flex-wrap gap-1">
                    {st.files.map((f, k) => {
                      const href = f.src === "rudy" ? (j.rudyProjectId ? rudyProjectUrl(j.rudyProjectId) : null) : f.url ?? null;
                      const body = <><Icon name="description" style={{ fontSize: 13 }} />{f.type}{f.at ? ` · ${dTh(f.at).split(" ").slice(0, 2).join(" ")}` : ""}<span className={cn("ml-0.5 rounded px-1 text-[9px] font-bold", f.src === "rudy" ? "bg-red-50 text-[#b21e1e]" : "bg-sky-50 text-sky-700")}>{f.src === "rudy" ? "Rudy" : f.src === "neo" ? "NEO" : "Drive"}</span></>;
                      return <li key={k}>{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] text-slate-700 hover:border-sky-300">{body}</a> : <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] text-slate-700">{body}</span>}</li>;
                    })}
                  </ul>
                )}
              </li>
            );
          })}
          {j.group !== "qchang" && (
            <li className="relative pl-9 pb-3">
              <span className="absolute left-0 top-0 w-7 h-7 rounded-full flex items-center justify-center border border-dashed border-slate-300 text-slate-300"><Icon name="verified_user" style={{ fontSize: 15 }} /></span>
              <p className="text-[12.5px] font-bold text-slate-300">รับประกัน / งานหลังขาย</p><p className="text-[10.5px] text-slate-400">รอเชื่อมข้อมูล (เฟสถัดไป)</p>
            </li>
          )}
        </ol>
        <p className="text-[10.5px] text-slate-400">ลิงก์ CRM / Rudy / Drive / Q-Chang ต้อง login ระบบนั้น · ข้อมูลอัปเดตตามรอบ sync</p>
        <button type="button" onClick={onClose} className="mt-3 w-full py-2.5 rounded-xl border border-slate-200 text-[13px] font-bold text-slate-700">ปิด</button>
      </div>
    </div>
  );
}

/* ---------- การ์ดหน้าหลัก ---------- */
export function TimelineHomeCard() {
  const [state, setState] = useState<TlResult | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    fetchTimeline({ card: true }).then((r) => { if (!cancelled) setState(r.ok ? r : null); });
    return () => { cancelled = true; };
  }, []);
  if (!state) return null;
  return (
    <Link href="/app/timeline" className={cn(card, "block p-3.5 border-red-100 hover:border-red-300 hover:-translate-y-0.5 transition-all")}>
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-red-50 text-[#d32029] flex items-center justify-center shrink-0"><Icon name="timeline" className="text-2xl" /></div>
        <div className="flex-1 min-w-0"><p className="text-[14px] font-bold text-slate-900">Timeline ลูกค้า</p><p className="text-[11px] text-slate-500 truncate">{state.scope.label} · งานอยู่ขั้นไหน ค้างที่ใคร · ค้นงานลูกค้า</p></div>
        <Icon name="chevron_right" className="text-slate-300 text-xl" />
      </div>
      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-center">
        <div className="rounded-xl bg-slate-50 py-1.5"><p className="tnum text-[15px] font-bold text-slate-900">{(state.total - state.cancelled - state.done - state.quiet).toLocaleString()}</p><p className="text-[9.5px] text-slate-500">งานที่ยังเดิน</p></div>
        <div className={cn("rounded-xl py-1.5", state.salesTurn ? "bg-amber-50" : "bg-slate-50")}><p className={cn("tnum text-[15px] font-bold", state.salesTurn ? "text-amber-800" : "text-slate-900")}>{state.salesTurn.toLocaleString()}</p><p className="text-[9.5px] text-slate-500">รอทีมขาย</p></div>
        <div className={cn("rounded-xl py-1.5", state.late ? "bg-red-50" : "bg-slate-50")}><p className={cn("tnum text-[15px] font-bold", state.late ? "text-red-700" : "text-slate-900")}>{state.late.toLocaleString()}</p><p className="text-[9.5px] text-slate-500">ค้างนาน</p></div>
      </div>
    </Link>
  );
}
