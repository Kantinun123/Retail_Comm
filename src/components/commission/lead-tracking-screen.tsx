"use client";
/* =============================================================
   ติดตาม Lead Online — /app/leads (?d=รหัสร้าน)
   ข้อมูลจาก CRM (crm_trn_lead) sync วันละครั้ง · ขอบเขตตาม Power BI Lead Performance (Online)
   - ร้านค้า / พนักงานขาย / Admin-Area ที่เจาะร้าน: รายการ Lead (ต้องตามด่วน) + ติดต่อลูกค้า + เปิดหน้า Lead ใน CRM
   - Area / Coach / หัวหน้า Area: ตารางร้านที่ดูแล (กดร้านเพื่อดูรายการ)
   - Admin: ภาพรวมทุกร้าน + ภาค + รายเดือน + ขายตรง/ทีมอื่น
   ============================================================= */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { useHomeHref, useSession } from "@/lib/commission/session";
import {
  crmLeadUrl,
  fetchLeadTracking,
  isUrgent,
  LEAD_SLA,
  LEAD_ST,
  LEAD_STATUS_ORDER,
  leadPct as pct,
  leadsCsv,
  slaOf,
  STALE_DAYS,
  type LeadAgg,
  type LeadItem,
  type LeadStatus,
  type LeadStoreAgg,
  type LeadTracking,
} from "@/lib/commission/lead-tracking-store";
import { cn } from "@/lib/utils";

const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dLabel = (d: string | null) => (d ? `${Number(d.slice(8, 10))} ${TH_M[Number(d.slice(5, 7)) - 1]} ${(Number(d.slice(0, 4)) + 543) % 100}` : "-");
const yLabel = (y: string) => String(Number(y) + 543);
const pLabel = (p: string) => (p.length === 7 ? `${TH_M[Number(p.slice(5, 7)) - 1]} ${yLabel(p.slice(0, 4))}` : `ปี ${yLabel(p)}`);
const baht = (n: number) => (n >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `฿${Math.round(n / 1e3)}K` : `฿${Math.round(n)}`);
const card = "bg-white rounded-2xl border border-slate-100 shadow-sm";
type Filter = "todo" | "all" | LeadStatus | "stale" | "opp" | "win" | "sla_g" | "sla_y" | "sla_r";
/** ตัวกรองรายการ Lead (รวมตัวกรองจากช่องตัวเลขบน Hero) */
const matchFilter = (l: LeadItem, f: Filter) =>
  f === "todo" ? isUrgent(l)
  : f === "all" ? true
  : f === "stale" ? l.status === "Follow-up" && (l.sinceUpdate ?? 0) > STALE_DAYS
  : f === "opp" ? l.oppCount > 0
  : f === "win" ? l.win > 0
  : f.startsWith("sla_") ? l.status === "New" && l.age != null && slaOf(l.age) === f.slice(4)
  : l.status === f;
const FILTER_NOTE: Partial<Record<Filter, string>> = {
  stale: `กำลังติดตามแต่ไม่อัปเดตเกิน ${STALE_DAYS} วัน`,
  opp: "Lead ที่เปิด Opp แล้ว",
  win: "Lead ที่มี Win Contract (ยอด LHS/Rudy รวม VAT)",
  sla_g: "Lead New ที่ยังอยู่ใน SLA 0-2 วัน",
  sla_y: "Lead New ที่เกิน SLA 3-4 วัน",
  sla_r: "Lead New ที่เกิน SLA มากกว่า 4 วัน",
};

export function LeadTrackingScreen() {
  const { session, ready } = useSession();
  const sp = useSearchParams();
  const homeHref = useHomeHref();
  const urlDealer = /^\d{5,10}$/.test(sp.get("d") ?? "") ? sp.get("d") : null;
  const sessionDealer = session ? (session.isAdmin ? session.storeFilter : session.isArea ? session.areaViewDealer : null) : null;
  const [picked, setPicked] = useState<string | null | undefined>(undefined); // undefined = ใช้ค่าเริ่มต้น (URL/session)
  const dealer = picked !== undefined ? picked : (urlDealer ?? sessionDealer);
  const [period, setPeriod] = useState<string>(() => String(new Date().getFullYear()));
  const [data, setData] = useState<{ key: string; t: LeadTracking | null; error: string | null } | null>(null);
  const [filter, setFilter] = useState<Filter>("todo");
  const [storeSort, setStoreSort] = useState<Filter>("todo");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<LeadItem | null>(null);
  const key = `${period}|${dealer ?? ""}`;
  useEffect(() => {
    if (!ready || !session) return;
    let cancelled = false;
    fetchLeadTracking({ period, dealerCode: dealer }).then((r) => {
      if (cancelled) return;
      if (r.ok) setData({ key, t: r, error: null });
      else setData({ key, t: null, error: r.status === 401 ? "ต้องเข้าสู่ระบบด้วยบัญชีจริงจึงจะใช้งานได้" : r.status === 403 ? "ไม่มีสิทธิ์ดูข้อมูลนี้" : r.error });
    });
    return () => {
      cancelled = true;
    };
  }, [ready, session, period, dealer, key]);
  const t = data?.key === key ? data.t : null;
  const loading = !data || data.key !== key;
  const shown = useMemo(() => {
    if (!t) return [];
    const q = query.trim().toLowerCase();
    return t.leads.filter(
      (l) =>
        matchFilter(l, filter) &&
        (!q || [l.customer, l.phone, l.id, l.topic, l.owner, l.oppId].some((v) => String(v ?? "").toLowerCase().includes(q)))
    );
  }, [t, filter, query]);
  if (!ready || !session) return null;
  const year = period.slice(0, 4);
  const multi = t?.scope.kind === "all" || t?.scope.kind === "stores";
  const canGoBack = picked !== undefined && picked !== null && !urlDealer;
  const scopeText = !t
    ? ""
    : t.scope.kind === "all"
      ? `ร้าน HE + SCG Home ${t.scope.storeCount} ร้าน`
      : t.scope.kind === "stores"
        ? `ร้านที่ดูแล ${t.scope.storeCount} ร้าน`
        : t.scope.kind === "rep"
          ? `Lead ของ ${t.scope.repName ?? "ฉัน"}`
          : (t.scope.dealerName ?? "");
  function download() {
    if (!t) return;
    const blob = new Blob([leadsCsv(filter === "all" && !query ? t.leads : shown)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Lead_${t.scope.dealerCode ?? "ของฉัน"}_${period}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <>
      <header className="flex items-center justify-between gap-2 py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <div className="flex items-center space-x-2.5 min-w-0">
          {canGoBack ? (
            <button type="button" aria-label="กลับภาพรวม" onClick={() => { setPicked(null); setFilter("todo"); setQuery(""); }} className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95 transition shrink-0">
              <Icon name="arrow_back" className="text-xl" />
            </button>
          ) : (
            <Link href={homeHref} aria-label="กลับ" className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95 transition shrink-0">
              <Icon name="arrow_back" className="text-xl" />
            </Link>
          )}
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-[15px] text-[#231313] leading-tight truncate">ติดตาม Lead Online</span>
            <span className="text-[11px] font-semibold text-[#b21e1e] truncate">{scopeText || "CRM"}</span>
          </div>
        </div>
        {t && !multi && t.leads.length > 0 && (
          <button type="button" onClick={download} className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 text-[11.5px] font-bold text-blue-700 px-3 py-1.5 shrink-0">
            <Icon name="download" style={{ fontSize: 16 }} />
            Excel
          </button>
        )}
      </header>
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-1.5">
          {(t?.years ?? [year]).map((y) => (
            <button key={y} type="button" onClick={() => setPeriod(y)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-semibold", year === y && period.length === 4 ? "bg-indigo-700 border-indigo-700 text-white" : year === y ? "bg-indigo-50 border-indigo-200 text-indigo-800" : "bg-white border-slate-200 text-slate-600")}>
              ปี {yLabel(y)}
            </button>
          ))}
          <select aria-label="เลือกเดือน" value={period.length === 7 ? period : ""} onChange={(e) => setPeriod(e.target.value || year)} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-700">
            <option value="">ทั้งปี</option>
            {TH_M.map((m, i) => {
              const p = `${year}-${String(i + 1).padStart(2, "0")}`;
              return t && p > t.today.slice(0, 7) ? null : <option key={p} value={p}>{m} {yLabel(year)}</option>;
            })}
          </select>
        </div>
        {data?.error && data.key === key && <p className={cn(card, "p-6 text-center text-[13px] text-slate-500")}>{data.error}</p>}
        {loading && <div className={cn(card, "h-40 animate-pulse")} />}
        {t && (
          <>
            <Hero
              a={t.total}
              title={pLabel(period)}
              sub={scopeText}
              active={multi ? storeSort : filter}
              hint={multi ? "แตะเพื่อเรียงร้าน" : "แตะเพื่อดูรายการ"}
              onPick={(f) => {
                // ร้านเดียว / พนักงาน = กรองรายการ Lead ; หลายร้าน = เรียงตารางร้าน
                if (multi) setStoreSort(f);
                else setFilter(f);
                setTimeout(() => document.getElementById(multi ? "store-table" : "lead-list")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
              }}
            />
            {!multi && (
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-4 lg:items-start">
                <section id="lead-list" className="space-y-2 scroll-mt-20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-slate-900">รายการ Lead ({shown.length})</h3>
                    <div className="flex gap-1 overflow-x-auto">
                      {([["todo", "ต้องตามด่วน"], ["all", "ทั้งหมด"], ["Follow-up", "กำลังติดตาม"], ["Qualified", "Qualified"], ["Disqualified", "Disqualified"], ["Cancelled", "Cancelled"]] as const).map(([k, lb]) => (
                        <button key={k} type="button" onClick={() => setFilter(k)} className={cn("shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold", filter === k ? "bg-slate-900 border-slate-900 text-white" : "bg-white border-slate-200 text-slate-600")}>
                          {lb}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา ชื่อลูกค้า / เบอร์ / เลข Lead / พนักงาน" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12.5px]" />
                  {filter === "todo" && <p className="text-[10.5px] text-slate-500">ต้องตามด่วน = ยังเป็น New หรือกำลังติดตามแต่ไม่อัปเดตเกิน {STALE_DAYS} วัน</p>}
                  {FILTER_NOTE[filter] && (
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700">
                      กำลังแสดง: {FILTER_NOTE[filter]}
                      <button type="button" onClick={() => setFilter("todo")} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">ล้าง</button>
                    </p>
                  )}
                  {shown.length === 0 && <p className={cn(card, "p-6 text-center text-[12px] text-slate-400")}>{filter === "todo" ? "ไม่มี Lead ที่ต้องตามด่วน 🎉" : "ไม่มีรายการ"}</p>}
                  <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-2">
                    {shown.slice(0, 200).map((l) => (
                      <LeadRow key={l.id} l={l} showOwner={t.scope.kind !== "rep"} onOpen={() => setOpen(l)} />
                    ))}
                  </div>
                  {shown.length > 200 && <p className="text-[11px] text-slate-500 text-center">แสดง 200 รายการแรก · ใช้ค้นหา/ตัวกรอง หรือดาวน์โหลด Excel</p>}
                </section>
                <div className="space-y-4">
                  <StatusBlock a={t.total} />
                  {t.scope.kind === "store" && t.reps.length > 0 && (
                    <section className={cn(card, "p-4")}>
                      <h3 className="text-[13px] font-bold text-slate-900 mb-2">แยกตามพนักงาน · {pLabel(period)}</h3>
                      <ul className="divide-y divide-slate-50 text-[12px]">
                        {t.reps.map((r) => (
                          <li key={r.key} className="py-1.5 flex items-center gap-2">
                            <span className="flex-1 truncate text-slate-800">{r.name}</span>
                            <span className="tnum text-slate-500">{r.total} Lead</span>
                            <span className={cn("tnum w-14 text-right font-bold", r.by.New ? "text-red-600" : "text-slate-300")}>New {r.by.New}</span>
                            <span className="tnum w-14 text-right text-emerald-700">Opp {r.opp}</span>
                            <span className="tnum w-12 text-right text-indigo-700">Win {r.winN}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="text-[10px] text-slate-400 mt-1.5">พนักงานจับคู่จากอีเมลเจ้าของ Lead ใน CRM · &quot;ไม่ระบุพนักงาน&quot; = ยังไม่มีเจ้าของ หรืออีเมลไม่อยู่ในรายชื่อพนักงาน</p>
                    </section>
                  )}
                </div>
              </div>
            )}
            {t.scope.kind === "stores" && (
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-4 lg:items-start">
                <StoreTable list={t.stores} title={`ร้านที่ดูแล · ${pLabel(period)}`} onPick={setPicked} sort={storeSort} onClearSort={() => setStoreSort("todo")} />
                <StatusBlock a={t.total} />
              </div>
            )}
            {t.scope.kind === "all" && (
              <>
                <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-3 lg:gap-4 lg:items-start">
                  <StatusBlock a={t.total} />
                  <Monthly m={t.monthly} year={year} current={period.length === 7 ? period : t.today.slice(0, 7)} />
                  <section className={cn(card, "p-4")}>
                    <h3 className="text-[13px] font-bold text-slate-900 mb-2">แยกตามภาค · {pLabel(period)}</h3>
                    <ul className="divide-y divide-slate-50 text-[12px]">
                      {t.regions.map((r) => (
                        <li key={r.region} className="py-1.5 flex items-center gap-2">
                          <span className="flex-1 truncate">{r.region}</span>
                          <span className="tnum text-slate-500">{r.total}</span>
                          <span className={cn("tnum w-12 text-right font-bold", r.by.New ? "text-red-600" : "text-slate-300")}>{r.by.New}</span>
                          <span className="tnum w-10 text-right text-emerald-700">{pct(r.contacted, r.total)}%</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[10px] text-slate-400 mt-1">คอลัมน์: Lead · ค้าง New · ติดต่อแล้ว</p>
                    {t.other && (
                      <p className="text-[11px] text-slate-600 mt-3 rounded-xl bg-slate-50 p-2.5">
                        ขายตรง / ทีมอื่น (ไม่ใช่ร้านตัวแทน): <b>{t.other.total}</b> Lead · ค้าง New <b className="text-red-600">{t.other.by.New}</b> · Win <b>{t.other.winN}</b>
                      </p>
                    )}
                  </section>
                </div>
                <StoreTable list={t.stores} title={`ทุกร้าน · ${pLabel(period)}`} onPick={setPicked} sort={storeSort} onClearSort={() => setStoreSort("todo")} />
              </>
            )}
            <p className="text-[10.5px] text-slate-400 text-center">
              ข้อมูลจาก CRM ถึง {dLabel(t.dataDate)} (อัปเดตวันละครั้งช่วงเช้า) · Lead ที่สร้างตั้งแต่ 1 ม.ค. 2568 ไม่รวม BU HomeSmile · SLA นับวันจาก Lead เข้า ถึงวันนี้ · อัปเดตใน CRM แล้วจะเห็นในแอปรอบถัดไป
            </p>
          </>
        )}
      </div>
      {open && <LeadSheet l={open} onClose={() => setOpen(null)} />}
      <BottomNav active={session.isArea ? "areaHome" : "home"} />
    </>
  );
}

/* ---------- ชิ้นส่วน ---------- */
/** ช่องตัวเลขบน Hero: กดแล้วกรองรายการ Lead (เฉพาะมุมมองร้านเดียว / พนักงาน ; หลายร้านแสดงอย่างเดียว) */
function Tile({ label, k, active, onPick, hint, children }: { label: string; k: Filter; active: Filter; onPick?: (f: Filter) => void; hint: string; children: React.ReactNode }) {
  const body = <><p className="text-indigo-200">{label}</p>{children}</>;
  if (!onPick) return <div className="rounded-xl bg-white/10 p-2.5">{body}</div>;
  const on = active === k;
  return (
    <button type="button" onClick={() => onPick(on ? "todo" : k)} className={cn("rounded-xl p-2.5 text-left transition", on ? "bg-white/25 ring-2 ring-white/70" : "bg-white/10 hover:bg-white/20")}>
      {body}
      <p className="mt-0.5 text-[9.5px] text-indigo-200/80">{on ? "เลือกอยู่ · แตะอีกครั้งเพื่อกลับ" : hint}</p>
    </button>
  );
}
function Hero({ a, title, sub, active = "todo", onPick, hint = "แตะเพื่อดูรายการ" }: { a: LeadAgg; title: string; sub: string; active?: Filter; onPick?: (f: Filter) => void; hint?: string }) {
  return (
    <section className="rounded-3xl bg-gradient-to-br from-indigo-800 to-indigo-950 text-white p-5 shadow-lg">
      <p className="text-[11.5px] text-indigo-200 truncate">{sub}</p>
      <div className="flex items-end justify-between gap-3">
        <p className="tnum text-[30px] font-bold leading-tight">
          {a.total.toLocaleString()} <span className="text-[15px] text-indigo-200">Lead · {title}</span>
        </p>
        <p className="text-right">
          <span className="tnum text-[24px] font-bold">{pct(a.contacted, a.total)}%</span>
          <span className="block text-[10.5px] text-indigo-200">ติดต่อ/อัปเดตแล้ว</span>
        </p>
      </div>
      <div className="mt-2 h-2.5 rounded-full bg-white/20 overflow-hidden flex">
        {LEAD_STATUS_ORDER.map((s) => <div key={s} className={LEAD_ST[s].bar} style={{ width: `${pct(a.by[s], a.total)}%` }} />)}
      </div>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        <Tile label="ค้าง New" k="New" active={active} onPick={onPick} hint={hint}><p className="tnum text-[18px] font-bold">{a.by.New}</p></Tile>
        <Tile label={`ติดตามแต่ไม่อัปเดต >${STALE_DAYS} วัน`} k="stale" active={active} onPick={onPick} hint={hint}><p className="tnum text-[18px] font-bold">{a.stale}</p></Tile>
        <Tile label="เปิด Opp" k="opp" active={active} onPick={onPick} hint={hint}><p className="tnum text-[18px] font-bold">{a.opp} <span className="text-[11px] font-normal">({pct(a.opp, a.total)}%)</span></p></Tile>
        <Tile label="Win Contract" k="win" active={active} onPick={onPick} hint={hint}><p className="tnum text-[18px] font-bold">{a.winN} <span className="text-[11px] font-normal">{baht(a.winAmt)}</span></p></Tile>
      </div>
      {a.by.New > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
          {(["g", "y", "r"] as const).map((k) => {
            if (!a.sla[k]) return null;
            const f = `sla_${k}` as Filter;
            const label = `${LEAD_SLA[k].label} ${a.sla[k]}`;
            return onPick ? (
              <button key={k} type="button" onClick={() => onPick(active === f ? "todo" : f)} className={cn("rounded-full px-2.5 py-1", LEAD_SLA[k].cls, active === f && "ring-2 ring-white")}>{label}</button>
            ) : (
              <span key={k} className={cn("rounded-full px-2.5 py-1", LEAD_SLA[k].cls)}>{label}</span>
            );
          })}
        </div>
      )}
    </section>
  );
}
function StatusBlock({ a }: { a: LeadAgg }) {
  return (
    <section className={cn(card, "p-4")}>
      <h3 className="text-[13px] font-bold text-slate-900 mb-2">สถานะ Lead</h3>
      <ul className="space-y-1.5">
        {LEAD_STATUS_ORDER.map((s) => (
          <li key={s}>
            <div className="flex justify-between text-[11.5px]"><span className="text-slate-700">{LEAD_ST[s].label}</span><span className="tnum text-slate-500"><b className="text-slate-900">{a.by[s]}</b> · {pct(a.by[s], a.total)}%</span></div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={cn("h-full rounded-full", LEAD_ST[s].bar)} style={{ width: `${Math.max(pct(a.by[s], a.total), a.by[s] ? 2 : 0)}%` }} /></div>
          </li>
        ))}
      </ul>
      {a.reasons.length > 0 && (
        <>
          <h4 className="text-[12px] font-bold text-slate-900 mt-4 mb-1.5">เหตุผลที่ Disqualified</h4>
          <ul className="space-y-1 text-[11.5px]">{a.reasons.map(([k, n]) => <li key={k} className="flex justify-between gap-2"><span className="text-slate-600 truncate">{k}</span><span className="tnum font-semibold text-slate-800">{n}</span></li>)}</ul>
        </>
      )}
    </section>
  );
}
function Monthly({ m, year, current }: { m: Record<string, number>; year: string; current: string }) {
  const ks = Object.keys(m).filter((k) => k.startsWith(year)).sort();
  const max = Math.max(1, ...ks.map((k) => m[k]));
  return (
    <section className={cn(card, "p-4")}>
      <h3 className="text-[13px] font-bold text-slate-900 mb-3">Lead เข้ารายเดือน · ปี {yLabel(year)}</h3>
      <div className="flex items-end gap-1.5 h-28">
        {ks.map((k) => (
          <div key={k} className="flex-1 flex flex-col items-center justify-end gap-1">
            <span className="tnum text-[9.5px] text-slate-500">{m[k]}</span>
            <div className={cn("w-full rounded-t-md", k === current ? "bg-indigo-600" : "bg-indigo-200")} style={{ height: `${(m[k] / max) * 80}px` }} />
            <span className="text-[9px] text-slate-400">{TH_M[Number(k.slice(5, 7)) - 1]}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
function LeadRow({ l, showOwner, onOpen }: { l: LeadItem; showOwner: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn(card, "w-full text-left p-3 hover:border-indigo-200 active:scale-[0.99] transition")}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-bold text-slate-900 truncate">{l.customer ?? "(ไม่มีชื่อลูกค้า)"}</p>
          <p className="text-[11px] text-slate-500 truncate">{l.topic ?? "-"} · {l.solution ?? l.category ?? "-"}</p>
          <p className="text-[10.5px] text-slate-400 truncate">
            {l.id} · เข้า {dLabel(l.created)}
            {showOwner ? (l.owner ? ` · ${l.owner}` : " · ยังไม่มีเจ้าของ") : ""}
          </p>
        </div>
        <div className="text-right shrink-0 space-y-1">
          <span className={cn("inline-block rounded-full px-2 py-0.5 text-[10px] font-bold", LEAD_ST[l.status]?.chip ?? "bg-slate-100 text-slate-700")}>{l.status}</span>
          {l.status === "New" && l.age != null && <span className={cn("block rounded-full px-2 py-0.5 text-[10px] font-bold", LEAD_SLA[slaOf(l.age)].cls)}>ค้าง {l.age} วัน</span>}
          {l.status === "Follow-up" && l.sinceUpdate != null && <span className={cn("block text-[10px]", l.sinceUpdate > STALE_DAYS ? "text-red-600 font-bold" : "text-slate-400")}>อัปเดต {l.sinceUpdate} วันก่อน</span>}
          {l.win > 0 && <span className="block text-[10px] font-bold text-indigo-700">Win {baht(l.win)}</span>}
        </div>
      </div>
    </button>
  );
}
function Row({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b border-slate-50 text-[12.5px]">
      <span className="text-slate-500 shrink-0">{k}</span>
      <span className="text-slate-900 text-right break-words min-w-0">{v || "-"}</span>
    </div>
  );
}
const tel = (p: string) => `tel:${p.replace(/[^0-9+]/g, "")}`;
function LeadSheet({ l, onClose }: { l: LeadItem; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="ปิด" onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500">{l.id}</p>
            <h3 className="text-[17px] font-bold text-slate-900 break-words">{l.customer ?? "(ไม่มีชื่อลูกค้า)"}</h3>
          </div>
          <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold shrink-0", LEAD_ST[l.status]?.chip ?? "bg-slate-100 text-slate-700")}>{l.status}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          {l.phone ? (
            <a href={tel(l.phone)} className="py-2.5 rounded-xl bg-emerald-600 text-white text-[13px] font-bold flex items-center justify-center gap-1.5">
              <Icon name="call" style={{ fontSize: 18 }} /> โทร {l.phone}
            </a>
          ) : (
            <span className="py-2.5 rounded-xl border border-slate-100 text-[12px] text-slate-400 flex items-center justify-center">ไม่มีเบอร์ใน CRM</span>
          )}
          <a href={crmLeadUrl(l.id)} target="_blank" rel="noopener noreferrer" className="py-2.5 rounded-xl bg-indigo-600 text-white text-[13px] font-bold flex items-center justify-center gap-1.5">
            <Icon name="open_in_new" style={{ fontSize: 18 }} /> อัปเดตใน CRM
          </a>
        </div>
        {l.phone2 && l.phone2 !== l.phone && (
          <a href={tel(l.phone2)} className="mt-2 py-2 rounded-xl border border-emerald-200 text-emerald-700 text-[12.5px] font-bold flex items-center justify-center gap-1.5">
            <Icon name="call" style={{ fontSize: 16 }} /> เบอร์สำรอง {l.phone2}
          </a>
        )}
        <div className="mt-3">
          {l.lineId && <Row k="Line ID" v={l.lineId} />}
          <Row k="พื้นที่" v={[l.district, l.province].filter(Boolean).join(" · ")} />
          <Row k="เรื่องที่สนใจ" v={l.topic} />
          <Row k="กลุ่มสินค้า/บริการ" v={l.category} />
          <Row k="Solution" v={l.solution} />
          <Row k="ช่องทาง" v={l.origin} />
          <Row k="ร้าน" v={l.dealerName} />
          <Row k="วันที่ Lead เข้า" v={dLabel(l.created)} />
          <Row k="อัปเดตล่าสุด" v={l.updated ? `${dLabel(l.updated)} (${l.sinceUpdate ?? 0} วันก่อน)` : "-"} />
          <Row k="เจ้าของ Lead" v={l.owner ?? "ยังไม่มี"} />
          {l.reason && <Row k="เหตุผล" v={l.reason} />}
          <Row k="Opportunity" v={l.oppId ? `${l.oppId} · ${l.oppStage ?? "-"}${l.oppCount > 1 ? ` (+${l.oppCount - 1} Opp)` : ""}` : "ยังไม่เปิด"} />
          {l.win > 0 && <Row k="Win Contract (รวม VAT)" v={`฿${l.win.toLocaleString("th-TH")}`} />}
        </div>
        <p className="text-[10.5px] text-slate-400 mt-3">ปุ่ม &quot;อัปเดตใน CRM&quot; เปิดหน้า Lead ใน CRM (ต้อง login CRM) · สถานะที่อัปเดตจะเห็นในแอปหลังข้อมูลรอบถัดไป</p>
        <button type="button" onClick={onClose} className="mt-3 w-full py-2.5 rounded-xl border border-slate-200 text-[13px] font-bold text-slate-700">ปิด</button>
      </div>
    </div>
  );
}
/** เรียงตารางร้านตามช่องที่กดบน Hero (มุมมองหลายร้าน) */
const STORE_SORT: Partial<Record<Filter, { label: string; col: "new" | "stale" | "opp" | "win"; v: (s: LeadStoreAgg) => number }>> = {
  New: { label: "ค้าง New มากสุด", col: "new", v: (s) => s.by.New },
  stale: { label: `ติดตามแต่ไม่อัปเดต >${STALE_DAYS} วัน มากสุด`, col: "stale", v: (s) => s.stale },
  opp: { label: "เปิด Opp มากสุด", col: "opp", v: (s) => s.opp },
  win: { label: "Win Contract มากสุด (ยอดเงิน)", col: "win", v: (s) => s.winAmt * 1e3 + s.winN },
  sla_g: { label: "Lead New ใน SLA 0-2 วัน มากสุด", col: "new", v: (s) => s.sla.g },
  sla_y: { label: "Lead New เกิน SLA 3-4 วัน มากสุด", col: "new", v: (s) => s.sla.y },
  sla_r: { label: "Lead New เกิน SLA > 4 วัน มากสุด", col: "new", v: (s) => s.sla.r },
};
function StoreTable({ list, title, onPick, sort = "todo", onClearSort }: { list: LeadStoreAgg[]; title: string; onPick: (code: string) => void; sort?: Filter; onClearSort?: () => void }) {
  const ss = STORE_SORT[sort];
  // ค่าเริ่มต้น = ลำดับจาก API (ค้าง New -> ไม่อัปเดต -> จำนวน Lead)
  const rows = ss ? [...list].sort((a, b) => ss.v(b) - ss.v(a) || b.total - a.total) : list;
  const th = (col: string, label: React.ReactNode) => <th className={cn("text-right font-semibold", ss?.col === col && "text-indigo-700")}>{label}{ss?.col === col ? " ▼" : ""}</th>;
  const td = (col: string) => (ss?.col === col ? "bg-indigo-50/60" : "");
  return (
    <section id="store-table" className={cn(card, "p-4 scroll-mt-20")}>
      <h3 className="text-[13px] font-bold text-slate-900 mb-1">{title}</h3>
      <p className="text-[10.5px] text-slate-400 mb-2 flex flex-wrap items-center gap-1.5">
        {ss ? (
          <>
            <span className="font-semibold text-indigo-700">เรียง: {ss.label}</span>
            {onClearSort && <button type="button" onClick={onClearSort} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700">ล้าง</button>}
          </>
        ) : (
          <span>เรียง: ค้าง New มากสุด → ติดตามแต่ไม่อัปเดต &gt;{STALE_DAYS} วัน · แตะช่องตัวเลขด้านบนเพื่อเรียงใหม่</span>
        )}
        <span>· แตะร้านเพื่อดูรายการ Lead</span>
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-[11.5px]">
          <thead>
            <tr className="text-slate-500 text-left">
              <th className="py-1.5 font-semibold">ร้าน</th>
              <th className="text-right font-semibold">Lead</th>
              <th className="text-right font-semibold">ติดต่อแล้ว</th>
              {th("new", "ค้าง New")}
              {th("stale", <>ไม่อัปเดต&gt;{STALE_DAYS}วัน</>)}
              {th("opp", "Opp")}
              {th("win", "Win")}
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.code} onClick={() => onPick(s.code)} className="border-t border-slate-50 cursor-pointer hover:bg-indigo-50/50">
                <td className="py-1.5 pr-2">
                  <p className="font-semibold text-indigo-800 truncate max-w-[220px]">{s.name}</p>
                  <p className="text-[10px] text-slate-400">{s.code} · {s.region ?? "-"}{s.coach ? ` · Coach ${s.coach}` : ""}</p>
                </td>
                <td className="text-right tnum">{s.total}</td>
                <td className="text-right tnum">{s.total ? `${pct(s.contacted, s.total)}%` : "-"}</td>
                <td className={cn("text-right", td("new"))}>
                  {s.by.New > 0 ? <span className={cn("rounded-full px-2 py-0.5 font-bold", s.sla.r ? LEAD_SLA.r.cls : s.sla.y ? LEAD_SLA.y.cls : LEAD_SLA.g.cls)}>{sort.startsWith("sla_") ? s.sla[sort.slice(4) as "g" | "y" | "r"] : s.by.New}</span> : <span className="text-slate-300">0</span>}
                </td>
                <td className={cn("text-right tnum", s.stale ? "text-red-600 font-bold" : "text-slate-300", td("stale"))}>{s.stale}</td>
                <td className={cn("text-right tnum", td("opp"))}>{s.opp}</td>
                <td className={cn("text-right tnum", td("win"))}>{s.winN}{sort === "win" && s.winAmt > 0 ? <span className="block text-[9.5px] text-indigo-700">{baht(s.winAmt)}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="text-center text-[12px] text-slate-400 py-4">ไม่มีร้าน</p>}
      </div>
    </section>
  );
}

/* ---------- การ์ดหน้าหลัก ---------- */
/** การ์ด "ติดตาม Lead Online" — ปีนี้ ; ซ่อนเมื่อไม่มีสิทธิ์/ไม่มีข้อมูล */
export function LeadHomeCard({ dealer = null }: { dealer?: string | null }) {
  const [state, setState] = useState<{ key: string; t: LeadTracking | null } | null>(null);
  const year = String(new Date().getFullYear());
  const key = `${year}|${dealer ?? ""}`;
  useEffect(() => {
    let cancelled = false;
    fetchLeadTracking({ period: year, dealerCode: dealer, card: true }).then((r) => {
      if (!cancelled) setState({ key, t: r.ok ? r : null });
    });
    return () => {
      cancelled = true;
    };
  }, [year, dealer, key]);
  const t = state?.key === key ? state.t : null;
  if (!t) return null;
  const a = t.total;
  const scope = t.scope.kind === "all" ? "ทุกร้าน" : t.scope.kind === "stores" ? `ร้านที่ดูแล ${t.scope.storeCount} ร้าน` : t.scope.kind === "rep" ? "Lead ของฉัน" : (t.scope.dealerName ?? "");
  return (
    <Link href={dealer ? `/app/leads?d=${dealer}` : "/app/leads"} className={cn(card, "block p-3.5 border-indigo-100 hover:border-indigo-300 hover:-translate-y-0.5 transition-all")}>
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
          <Icon name="contact_phone" className="text-2xl" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-bold text-slate-900">ติดตาม Lead Online</p>
          <p className="text-[11px] text-slate-500 truncate">{scope} · ปี {yLabel(year)} · ข้อมูลถึง {dLabel(t.dataDate)}</p>
        </div>
        <Icon name="chevron_right" className="text-slate-300 text-xl" />
      </div>
      <div className="grid grid-cols-4 gap-1.5 mt-2.5 text-center">
        <div className="rounded-xl bg-slate-50 py-1.5"><p className="tnum text-[15px] font-bold text-slate-900">{a.total}</p><p className="text-[9.5px] text-slate-500">Lead</p></div>
        <div className={cn("rounded-xl py-1.5", a.by.New ? "bg-red-50" : "bg-slate-50")}><p className={cn("tnum text-[15px] font-bold", a.by.New ? "text-red-700" : "text-slate-900")}>{a.by.New}</p><p className="text-[9.5px] text-slate-500">ค้าง New</p></div>
        <div className={cn("rounded-xl py-1.5", a.stale ? "bg-amber-50" : "bg-slate-50")}><p className={cn("tnum text-[15px] font-bold", a.stale ? "text-amber-800" : "text-slate-900")}>{a.stale}</p><p className="text-[9.5px] text-slate-500">ไม่อัปเดต&gt;{STALE_DAYS}วัน</p></div>
        <div className="rounded-xl bg-emerald-50 py-1.5"><p className="tnum text-[15px] font-bold text-emerald-700">{pct(a.contacted, a.total)}%</p><p className="text-[9.5px] text-slate-500">ติดต่อแล้ว</p></div>
      </div>
    </Link>
  );
}
