"use client";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import raw from "./data.json";
import { Bar, Big, Card, Row, TONE, baht, countTone, num, paceTone, type Tone } from "./worklist-ui";

/* ---------- ชนิดข้อมูลจาก scripts/mock-worklist.mjs ---------- */
export interface Target { kind: string; label: string; unit: string; target: number; actual: number; pct: number | null }
export interface Leads { open: number; new: number; follow: number; urgent: number; newLate: number; top: { id: string; name: string | null; store: string | null; status: string; days: number | null; solution: string | null }[] }
export interface Opps { open: number; stale: number; staleOver60: number }
export interface Sla { key: string; label: string; days: number; wd: boolean; owner: string; pending: boolean; n: number | null; top: { id: string; name: string | null; store: string | null; age: number }[] }
export interface Line { total: number; missing: number; month: number; monthMissing: number; top: { name: string | null; store: string | null; period: string; status: string }[] }
export interface Csat { reviews: number; negative: number; recent: number; top: { date: string; store: string | null; text: string | null; low: number }[] }
export interface Evals { total: number; done: number; missing: { code: string; name: string; streak: number | null; chronic: boolean; coach: string | null }[] }
export interface StoreRow { code: string; name: string; pct: number | null; target: number; actual: number; leads: number; opps: number; eval: string | null }
export interface AreaRow { rep: string; name: string; storeCount: number; pct: number | null; actual: number; target: number; behind: number; leads: number; sla: number; evalDone: number; evalTotal: number; lineMissing: number }
export interface Bundle { leads: Leads; opps: Opps; sla: Sla[]; line: Line }
export interface Data {
  today: string; period: string; dayOfMonth: number; daysInMonth: number;
  rules: { sla: { key: string; label: string; days: number; wd: boolean; owner: string; pending?: boolean }[]; oppStale: number; leadStale: number; quiet: number };
  dealer: Bundle & { code: string; name: string; seCount: number; targets: Target[]; csat: Csat; eval: Evals; team: { rep: string; name: string; level: string | null; leads: number; opps: number }[] };
  sales: Bundle & { rep: string; name: string; nickname: string | null; level: string | null; dealer: string; nSe: number; rows: Target[]; csat: Csat; intake: number };
  area: Bundle & { rep: string; name: string; nickname: string | null; storeCount: number; targets: Target[]; stores: StoreRow[]; eval: Evals };
  coach: Bundle & { rep: string; name: string; nickname: string | null; storeCount: number; eval: Evals; stores: StoreRow[] };
  admin: Bundle & { storeCount: number; targets: Target[]; stores: StoreRow[]; eval: Evals; csat: Csat };
  areaHead: Bundle & { storeCount: number; areaCount: number; targets: Target[]; stores: StoreRow[]; eval: Evals; csat: Csat; areas: AreaRow[] };
  salesTools?: { title: string; category: string; kind: string; hasUrl: boolean; desc: string | null }[];
}
export const D = raw as unknown as Data;
export const monthPct = Math.round((D.dayOfMonth / D.daysInMonth) * 100);
const fmtT = (t: Target, v: number) => (t.unit === "฿" ? baht(v) : `${num(v)} ${t.unit}`);
const STATUS_TH: Record<string, string> = { none: "ยังไม่มีกลุ่ม", not_register: "มีกลุ่ม ยังไม่ลงทะเบียน", no_bot: "ไม่มี bot ในกลุ่ม" };

/* ---------- การ์ด ---------- */
export function TargetCard({ rows, title = "ยอดขายเทียบเป้า เดือนนี้", note }: { rows: Target[]; title?: string; note?: string }) {
  const worst = rows.reduce<Tone>((w, r) => { const t = paceTone(r.pct, monthPct); return t === "red" || w === "red" ? "red" : t === "amber" || w === "amber" ? "amber" : w === "gray" ? t : w; }, "gray");
  return (
    <Card icon="flag" title={title} tone={worst} sub={`ผ่านไป ${D.dayOfMonth}/${D.daysInMonth} วัน (${monthPct}%) · เส้นเทา = ควรถึง`} action="ดูรายละเอียดเป้า">
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.kind}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="font-semibold text-slate-700">{r.label}</span>
              <span className={cn("font-bold", TONE[paceTone(r.pct, monthPct)].text)}>{r.pct === null ? "ไม่มีเป้า" : `${r.pct}%`}</span>
            </div>
            <Bar pct={r.pct} monthPct={monthPct} />
            <div className="mt-0.5 text-[11px] text-slate-400">{fmtT(r, r.actual)} / เป้า {fmtT(r, r.target)}</div>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-500">{note}</p>}
    </Card>
  );
}

export function LeadCard({ l, showStore }: { l: Leads; showStore?: boolean }) {
  return (
    <Card icon="person_search" title="Lead Online" tone={countTone(l.urgent, 1, 1)} sub={`ต้องตามด่วน = New หรือ Follow-up ไม่อัปเดต > ${D.rules.leadStale} วัน`} action="เปิดหน้า Lead">
      <div className="mb-2 grid grid-cols-3 gap-2">
        <Big n={num(l.urgent)} label="ต้องตามด่วน" tone={l.urgent ? "red" : "green"} />
        <Big n={num(l.new)} label="New" />
        <Big n={num(l.follow)} label="Follow-up" />
      </div>
      <ul>
        {l.top.map((x) => <Row key={x.id} left={x.name ?? x.id} sub={[showStore ? x.store : null, x.solution, x.status].filter(Boolean).join(" · ")} right={<span className="text-rose-600">{x.days} วัน</span>} />)}
      </ul>
    </Card>
  );
}

export function OppCard({ o }: { o: Opps }) {
  const mid = o.stale - o.staleOver60;
  return (
    <Card icon="update" title="อัปเดต Opp ใน CRM" tone={countTone(mid, 1, 1)} sub={`Opp ที่ยังเปิดอยู่ (ปีนี้) ไม่อัปเดตเกิน ${D.rules.oppStale} วัน`} action="ดูรายการ Opp">
      <div className="grid grid-cols-3 gap-2">
        <Big n={num(mid)} label={`${D.rules.oppStale + 1}-60 วัน`} tone={mid ? "red" : "green"} />
        <Big n={num(o.staleOver60)} label="เกิน 60 วัน" tone="amber" />
        <Big n={num(o.open)} label="Opp เปิดอยู่" />
      </div>
      <p className="mt-2 text-[11px] text-slate-400">เกิน 60 วันแยกไว้ (น่าจะหลุดแล้ว) ควรปิด Lost หรืออัปเดตใน CRM</p>
    </Card>
  );
}

export function SlaCard({ s, showStore, keys }: { s: Sla[]; showStore?: boolean; keys?: string[] }) {
  const rows = keys ? s.filter((x) => keys.includes(x.key)) : s;
  const total = rows.reduce((n, x) => n + (x.n ?? 0), 0);
  return (
    <Card icon="timer" title="งานลูกค้าไม่ตรง SLA" tone={countTone(total, 1, 1)} sub="จาก Timeline ลูกค้า · ไม่นับงานเงียบเกิน 60 วัน" action="เปิด Timeline ลูกค้า">
      <ul>
        {rows.map((x) => (
          <li key={x.key} className="border-t border-slate-100 py-1.5 first:border-t-0">
            <div className="flex items-center gap-2">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", x.pending ? TONE.gray.dot : TONE[countTone(x.n, 1, 1)].dot)} />
              <div className="min-w-0 flex-1 text-[12.5px] text-slate-700">
                {x.label}
                <span className="ml-1 text-[11px] text-slate-400">{x.pending ? "" : `> ${x.days} ${x.wd ? "วันทำการ" : "วัน"} · ${x.owner}`}</span>
              </div>
              <span className={cn("text-[13px] font-bold", x.pending ? "text-slate-400" : x.n ? "text-rose-600" : "text-emerald-600")}>{x.pending ? "รอข้อมูล" : num(x.n)}</span>
            </div>
            {x.top.length > 0 && (
              <div className="ml-4 mt-0.5 truncate text-[11px] text-slate-400">
                {x.top.map((j) => `${j.name ?? j.id}${showStore && j.store ? ` (${j.store.replace(/^บ\.|จก\.$/g, "").trim()})` : ""} ${j.age} วัน`).join(" · ")}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function LineCard({ l, showStore }: { l: Line; showStore?: boolean }) {
  return (
    <Card icon="forum" title="เปิดกลุ่ม Line ลูกค้า" tone={countTone(l.monthMissing, 1, 1)} sub="ลูกค้าที่ Win แล้ว ควรมีกลุ่ม Line ที่ลงทะเบียน bot" action="เปิดหน้ากลุ่ม Line">
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Big n={`${num(l.monthMissing)} / ${num(l.month)}`} label="เดือนนี้ ยังไม่มีกลุ่ม" tone={l.monthMissing ? "red" : "green"} />
        <Big n={`${num(l.missing)} / ${num(l.total)}`} label="ทั้งปี ยังไม่มีกลุ่ม" />
      </div>
      <ul>{l.top.map((c, i) => <Row key={i} left={c.name ?? "-"} sub={[showStore ? c.store : null, STATUS_TH[c.status] ?? c.status].filter(Boolean).join(" · ")} right={<span className="text-slate-400">{c.period}</span>} />)}</ul>
    </Card>
  );
}

export function CsatCard({ c, storeLevel }: { c: Csat; storeLevel?: boolean }) {
  return (
    <Card icon="sentiment_dissatisfied" title="ความพึงพอใจเชิงลบ" tone={countTone(c.recent, 1, 1)} sub={`รีวิวที่มีหัวข้อใดได้ต่ำกว่า 7${storeLevel ? " · ระดับร้าน (ยังแยกรายคนไม่ได้)" : ""}`} action="อ่านรีวิว">
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Big n={num(c.recent)} label="30 วันล่าสุด" tone={c.recent ? "red" : "green"} />
        <Big n={`${num(c.negative)} / ${num(c.reviews)}`} label="ทั้งปี (เชิงลบ / ทั้งหมด)" />
      </div>
      <ul>{c.top.map((x, i) => <Row key={i} left={x.text ?? "(ไม่มีความเห็น)"} sub={`${x.date?.slice(0, 10)} · คะแนนต่ำสุด ${x.low}`} />)}</ul>
    </Card>
  );
}

export function EvalCard({ e, title = "ตรวจประเมินร้าน เดือนนี้", showCoach }: { e: Evals; title?: string; showCoach?: boolean }) {
  const left = D.daysInMonth - D.dayOfMonth;
  const tone: Tone = e.missing.length === 0 ? "green" : left <= 7 ? "red" : "amber";
  return (
    <Card icon="fact_check" title={title} tone={tone} sub={`ตรวจแล้ว ${e.done}/${e.total} ร้าน · เหลือ ${left} วันในเดือน`} action="เปิดหน้าติดตามการตรวจ">
      <div className="mb-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full", TONE[tone].bar)} style={{ width: `${e.total ? (e.done / e.total) * 100 : 0}%` }} /></div>
      <ul>
        {e.missing.slice(0, 5).map((s) => (
          <Row key={s.code} left={s.name} sub={showCoach && s.coach ? `Coach ${s.coach}` : undefined}
            right={s.chronic ? <span className="text-rose-600">ขาด {s.streak ?? "–"} เดือน</span> : <span className="text-amber-600">ยังไม่ตรวจ</span>} />
        ))}
        {e.missing.length > 5 && <li className="pt-1 text-[11px] text-slate-400">และอีก {e.missing.length - 5} ร้าน</li>}
      </ul>
    </Card>
  );
}

export function StoreTargetCard({ stores, title = "ยอดขายเทียบเป้า รายร้าน" }: { stores: StoreRow[]; title?: string }) {
  const behind = stores.filter((s) => paceTone(s.pct, monthPct) === "red").length;
  return (
    <Card icon="storefront" title={title} tone={countTone(behind, 1, 1)} sub={`สินค้า + งานบริการ · ต่ำกว่าเป้าที่ควรถึง ${behind}/${stores.length} ร้าน`} action="ดูทุกร้าน">
      <ul>
        {stores.slice(0, 6).map((s) => (
          <li key={s.code} className="border-t border-slate-100 py-1.5 first:border-t-0">
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
              <span className="truncate text-slate-700">{s.name}</span>
              <span className={cn("shrink-0 font-bold", TONE[paceTone(s.pct, monthPct)].text)}>{s.pct === null ? "ไม่มีเป้า" : `${s.pct}%`}</span>
            </div>
            <Bar pct={s.pct} monthPct={monthPct} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** ร้านที่ต้องช่วยก่อน (คะแนนรวม: ห่างเป้า + Lead ค้าง + Opp ไม่อัปเดต + ยังไม่ตรวจ) */
export function HelpFirstCard({ stores }: { stores: StoreRow[] }) {
  const score = (s: StoreRow) => Math.max(0, monthPct - (s.pct ?? monthPct)) + s.leads * 3 + Math.min(30, s.opps / 5) + (s.eval === "missing" ? 10 : 0);
  const top = [...stores].sort((a, b) => score(b) - score(a)).slice(0, 4);
  return (
    <Card icon="support" title="ร้านที่ต้องช่วยก่อน" tone="red" tag="ใหม่" sub="จัดอันดับจาก ห่างเป้า + Lead ค้าง + Opp ไม่อัปเดต + ยังไม่ตรวจ" action="ดูเหตุผลรายร้าน">
      <ol className="space-y-1.5">
        {top.map((s, i) => (
          <li key={s.code} className="flex items-start gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-500 text-[11px] font-bold text-white">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-semibold text-slate-800">{s.name}</div>
              <div className="flex flex-wrap gap-x-2 text-[11px] text-slate-500">
                <span>เป้า {s.pct ?? "–"}%</span><span>Lead ค้าง {s.leads}</span><span>Opp ไม่อัปเดต {s.opps}</span>{s.eval === "missing" && <span className="text-amber-600">ยังไม่ตรวจ</span>}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** แผนเข้าร้านสัปดาห์นี้ (Coach): ร้านที่ยังไม่ตรวจ เรียงขาดนานก่อน + ร้านที่ Lead ค้าง */
export function VisitPlanCard({ e, stores }: { e: Evals; stores: StoreRow[] }) {
  const miss = [...e.missing].sort((a, b) => (b.streak ?? 99) - (a.streak ?? 99));
  const days = ["จ.", "อ.", "พ.", "พฤ.", "ศ."];
  return (
    <Card icon="event_available" title="แผนเข้าร้านสัปดาห์นี้" tone={miss.length ? "amber" : "green"} tag="ใหม่" sub="ระบบเสนอจากร้านที่ยังไม่ตรวจ + Lead ค้าง · Coach ลากเปลี่ยนวันได้" action="แก้แผน">
      <ul className="space-y-1">
        {days.map((d, i) => {
          const s = miss[i];
          const st = s ? stores.find((x) => x.code === s.code) : null;
          return (
            <li key={d} className="flex items-center gap-2 rounded-lg px-1 py-1 text-[12.5px]">
              <span className="w-8 shrink-0 font-bold text-slate-500">{d}</span>
              {s ? (
                <span className="min-w-0 flex-1 truncate text-slate-700">{s.name}<span className="ml-1 text-[11px] text-slate-400">ตรวจประเมิน{st && st.leads ? ` · Lead ค้าง ${st.leads}` : ""}</span></span>
              ) : <span className="text-slate-300">ว่าง</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function TeamCard({ team }: { team: Data["dealer"]["team"] }) {
  return (
    <Card icon="groups" title="ทีมงานของร้าน" tone={countTone(team.filter((t) => t.leads > 0).length, 1, 1)} tag="ใหม่" sub="ใครมีงานค้าง (Lead ต้องตามด่วน / Opp ไม่อัปเดต)" action="ดูทีมงาน">
      <ul>
        {[...team].sort((a, b) => b.leads + b.opps / 10 - (a.leads + a.opps / 10)).slice(0, 6).map((t) => (
          <Row key={t.rep} left={<>{t.name} {t.level && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">{t.level}</span>}</>} right={<span className="text-slate-500">Lead {t.leads} · Opp {t.opps}</span>} />
        ))}
      </ul>
    </Card>
  );
}

export function IntakeCard({ n, target }: { n: number; target: Target | undefined }) {
  const pct = target && target.target > 0 ? Math.round((n / target.target) * 100) : null;
  return (
    <Card icon="architecture" title="แบบรับเข้า เดือนนี้" tone={paceTone(pct, monthPct)} sub="แบบที่เปิดใน CRM ด้วยชื่อของคุณ" action="ดูแบบรับเข้า">
      <div className="grid grid-cols-2 gap-2">
        <Big n={num(n)} label="แบบ" tone={paceTone(pct, monthPct)} />
        <Big n={target ? num(target.target) : "–"} label="เป้าเฉลี่ยต่อคน" />
      </div>
    </Card>
  );
}

export function FormsCard({ role }: { role: "sales" | "area" | "admin" | "dealer" }) {
  const items = role === "sales"
    ? [{ i: "design_services", t: "ขอ BOQ DECAAR", s: "ไม่มีงานรอคุณ" }, { i: "currency_exchange", t: "ขอคืนเงินลูกค้า", s: "ไม่มีคำขอที่ต้องแก้ / แจ้งลูกค้า" }]
    : role === "dealer" ? [{ i: "design_services", t: "BOQ DECAAR ของร้าน", s: "งานที่พนักงานในร้านขอ (ดูอย่างเดียว) · ย้ายจากหน้าแรกเดิม" }]
    : role === "area" ? [{ i: "approval", t: "คำขอคืนเงิน รออนุมัติ", s: "0 คำขอ" }, { i: "design_services", t: "BOQ DECAAR ร้านที่ดูแล", s: "ดู funnel" }]
    : [{ i: "approval", t: "คำขอคืนเงิน", s: "ภาพรวมทุกสถานะ" }, { i: "design_services", t: "BOQ DECAAR", s: "ภาพรวม" }];
  return (
    <Card icon="assignment" title="แบบฟอร์ม / คำขอ" tone="green" sub="งานจากแบบฟอร์มในแอป">
      <ul className="space-y-1.5">
        {items.map((x) => (
          <li key={x.t} className="flex items-center gap-2 rounded-xl border border-slate-100 px-2.5 py-2">
            <Icon name={x.i} className="text-indigo-600" style={{ fontSize: 19 }} />
            <div className="min-w-0 flex-1"><div className="text-[12.5px] font-semibold text-slate-800">{x.t}</div><div className="text-[11px] text-slate-400">{x.s}</div></div>
            <Icon name="chevron_right" className="text-slate-300" />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** สรุปงานเร่งด่วน = ทุกเรื่องที่เป็นสีแดง เรียงตามจำนวน */
export interface Urgent { icon: string; text: string; n: number | string; tone: Tone }
export function UrgentStrip({ items }: { items: Urgent[] }) {
  const shown = items.filter((x) => x.tone === "red" || x.tone === "amber");
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {shown.map((x) => (
        <button key={x.text} className={cn("flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition hover:-translate-y-0.5", TONE[x.tone].chip)}>
          <Icon name={x.icon} style={{ fontSize: 22 }} />
          <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug">{x.text}</span>
          <span className="text-[18px] font-bold">{x.n}</span>
        </button>
      ))}
      {shown.length === 0 && <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-3 py-3 text-[13px] text-emerald-700">ไม่มีเรื่องเร่งด่วนวันนี้</p>}
    </div>
  );
}

/** หัวหน้า Area: เทียบ Area ต่อ Area (เรียงจาก % ถึงเป้าต่ำสุด) */
export function AreaCompareCard({ areas, wide }: { areas: AreaRow[]; wide?: boolean }) {
  const behind = areas.filter((a) => paceTone(a.pct, monthPct) === "red").length;
  return (
    <Card icon="leaderboard" title="เทียบ Area ต่อ Area" tone={countTone(behind, 1, 1)} tag="ใหม่" sub={`ยอดสินค้า + งานบริการเทียบเป้า · ต่ำกว่าที่ควรถึง ${behind}/${areas.length} Area`} action="เปิดรายงานสำหรับประชุม">
      <div className={cn("overflow-x-auto", wide ? "" : "-mx-1")}>
        <table className="w-full min-w-[520px] text-[12px]">
          <thead>
            <tr className="text-left text-[10.5px] font-semibold text-slate-400">
              <th className="py-1 pr-2">Area</th><th className="px-1">ร้าน</th><th className="px-1">% เป้า</th><th className="px-1">ร้านต่ำกว่าเป้า</th><th className="px-1">Lead ด่วน</th><th className="px-1">SLA</th><th className="px-1">ตรวจแล้ว</th><th className="px-1">ไม่มีกลุ่ม Line</th>
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <tr key={a.rep} className="border-t border-slate-100">
                <td className="py-1.5 pr-2 font-semibold text-slate-800">{a.name}</td>
                <td className="px-1 text-slate-500">{a.storeCount}</td>
                <td className="px-1">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("w-9 font-bold", TONE[paceTone(a.pct, monthPct)].text)}>{a.pct === null ? "–" : `${a.pct}%`}</span>
                    <div className="hidden w-16 sm:block"><Bar pct={a.pct} monthPct={monthPct} /></div>
                  </div>
                </td>
                <td className={cn("px-1", a.behind ? "text-rose-600" : "text-slate-400")}>{a.behind}/{a.storeCount}</td>
                <td className={cn("px-1", a.leads ? "text-rose-600" : "text-slate-400")}>{num(a.leads)}</td>
                <td className={cn("px-1", a.sla ? "text-rose-600" : "text-slate-400")}>{num(a.sla)}</td>
                <td className={cn("px-1", a.evalDone < a.evalTotal ? "text-amber-600" : "text-emerald-600")}>{a.evalDone}/{a.evalTotal}</td>
                <td className={cn("px-1", a.lineMissing ? "text-rose-600" : "text-slate-400")}>{num(a.lineMissing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}