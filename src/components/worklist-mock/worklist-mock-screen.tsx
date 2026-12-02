"use client";
import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import {
  AreaCompareCard, CsatCard, D, EvalCard, FormsCard, HelpFirstCard, IntakeCard, LeadCard, LineCard, OppCard, SlaCard, StoreTargetCard, TargetCard, TeamCard,
  UrgentStrip, VisitPlanCard, monthPct, type Urgent,
} from "./worklist-cards";
import { SectionTitle, countTone, glass, num, paceTone } from "./worklist-ui";

type Role = "dealer" | "sales" | "area" | "coach" | "head" | "admin";
type Tab = "work" | "perf" | "health" | "tools" | "assistant" | "me";
const ROLES: { k: Role; label: string }[] = [
  { k: "dealer", label: "ร้านค้า" }, { k: "sales", label: "พนักงานขาย" }, { k: "area", label: "Area" }, { k: "coach", label: "Coach" }, { k: "head", label: "หัวหน้า Area" }, { k: "admin", label: "Admin" },
];
const TAB_META: Record<Tab, { label: string; icon: string }> = {
  work: { label: "ติดตามงาน", icon: "checklist" }, perf: { label: "ผลงาน", icon: "monitoring" }, health: { label: "สุขภาพร้าน", icon: "health_and_safety" },
  tools: { label: "เครื่องมือ", icon: "construction" }, assistant: { label: "เลขา", icon: "smart_toy" }, me: { label: "ฉัน", icon: "person" },
};
/** เมนูล่างตามบทบาท (ตัวแรก = หน้าที่เปิดแอปมาเจอ) */
const NAV: Record<Role, Tab[]> = {
  dealer: ["perf", "work", "tools", "assistant", "me"],
  sales: ["work", "perf", "tools", "assistant", "me"],
  area: ["work", "perf", "tools", "assistant", "me"],
  coach: ["work", "perf", "tools", "assistant", "me"],
  head: ["work", "perf", "tools", "assistant", "me"],
  admin: ["work", "perf", "tools", "assistant", "me"],
};
const PERF_LABEL: Partial<Record<Role, string>> = { dealer: "ผลงานของฉัน", sales: "ผลงานของฉัน" };

export function WorklistMockScreen() {
  const sp = useSearchParams();
  const router = useRouter();
  const role = (ROLES.some((r) => r.k === sp.get("r")) ? sp.get("r") : "area") as Role;
  const tab = (NAV[role].includes(sp.get("t") as Tab) ? sp.get("t") : NAV[role][0]) as Tab;
  const [rules, setRules] = useState(false);
  /** v=mobile: แสดงในกรอบโทรศัพท์ (iframe กว้าง 390px ให้ได้ layout มือถือจริง) ; embed=1 = หน้าข้างใน iframe (ซ่อนแถบ Mock) */
  const view = sp.get("v") === "mobile" ? "mobile" : "web";
  const embed = sp.get("embed") === "1";
  const qs = (r: Role, t?: Tab, v = view, e = embed) => `/mock/worklist?r=${r}${t ? `&t=${t}` : ""}${v === "mobile" ? "&v=mobile" : ""}${e ? "&embed=1" : ""}`;
  const go = (r: Role, t?: Tab) => router.replace(qs(r, t), { scroll: false });
  const setView = (v: "web" | "mobile") => router.replace(qs(role, tab, v, false), { scroll: false });

  const mockBar = (
    <div className="sticky top-0 z-30 border-b border-amber-200 bg-amber-50/95 px-3 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 text-[12px]">
        <span className="font-bold text-amber-800">MOCK · ดูในบทบาท</span>
        {ROLES.map((r) => (
          <button key={r.k} onClick={() => go(r.k)} className={cn("rounded-full px-3 py-1 font-semibold", role === r.k ? "bg-amber-500 text-white" : "bg-white text-amber-800 ring-1 ring-amber-200")}>{r.label}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-amber-200" />
        <div className="flex rounded-full bg-white p-0.5 ring-1 ring-amber-200">
          {([["web", "computer", "เว็บไซต์"], ["mobile", "smartphone", "มือถือ"]] as const).map(([v, icon, label]) => (
            <button key={v} onClick={() => setView(v)} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold", view === v ? "bg-indigo-600 text-white" : "text-slate-600")}>
              <Icon name={icon} style={{ fontSize: 15 }} />{label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-amber-700">ข้อมูลจริง ณ {D.today} · ชื่อคนเป็นตัวอย่าง</span>
      </div>
    </div>
  );

  if (view === "mobile" && !embed) {
    return (
      <div className="min-h-dvh bg-gradient-to-b from-slate-200 to-indigo-100/60">
        {mockBar}
        <div className="flex justify-center px-3 py-6">
          <div className="rounded-[46px] bg-slate-900 p-3 shadow-2xl ring-1 ring-black/20">
            <div className="relative overflow-hidden rounded-[36px] bg-white" style={{ width: 390, height: "min(844px, calc(100dvh - 140px))" }}>
              <div className="pointer-events-none absolute left-1/2 top-2 z-10 h-6 w-28 -translate-x-1/2 rounded-full bg-slate-900" />
              <iframe key={`${role}-${tab}`} src={qs(role, tab, "mobile", true)} title="มือถือ" className="h-full w-full border-0" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  const who = role === "dealer" ? D.dealer.name : role === "sales" ? `${D.sales.name} (${D.sales.nickname ?? ""}) · ${D.sales.dealer}` : role === "area" ? `${D.area.name} (${D.area.nickname}) · ${D.area.storeCount} ร้าน` : role === "coach" ? `${D.coach.name} (${D.coach.nickname}) · ${D.coach.storeCount} ร้าน` : role === "head" ? `หัวหน้า Area · ${D.areaHead.areaCount} Area · ${D.areaHead.storeCount} ร้าน` : `ผู้ดูแลระบบ · ${D.admin.storeCount} ร้าน`;
  const tabLabel = (t: Tab) => (t === "perf" ? PERF_LABEL[role] ?? TAB_META.perf.label : TAB_META[t].label);

  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-100 to-indigo-50/40 pb-24 md:pb-8">
      {/* แถบเลือกบทบาท (เฉพาะ Mock) ; ใน iframe มือถือไม่แสดง */}
      {!embed && mockBar}

      <div className={cn("mx-auto flex max-w-6xl gap-5 px-3 md:px-5", embed ? "pt-9" : "pt-3")}>
        {/* เมนูข้าง (จอใหญ่) */}
        <aside className="sticky top-14 hidden h-fit w-52 shrink-0 md:block">
          <nav className={cn(glass, "p-2")}>
            {NAV[role].map((t) => (
              <button key={t} onClick={() => go(role, t)} className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold", tab === t ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <Icon name={TAB_META[t].icon} style={{ fontSize: 19 }} fill={tab === t} />{tabLabel(t)}
              </button>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          {/* หัว: ชื่อ + กระดิ่ง (ย้ายแจ้งเตือนจากเมนูล่างมาไว้ที่นี่) */}
          <header className="mb-3 flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-[19px] font-bold text-slate-900">{tabLabel(tab)}</h1>
              <p className="truncate text-[12px] text-slate-500">{who}</p>
            </div>
            {tab === "work" && (
              <button onClick={() => setRules(true)} className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 sm:inline-flex">
                <Icon name="tune" style={{ fontSize: 16 }} />เกณฑ์วัน
              </button>
            )}
            <button className="relative grid h-10 w-10 place-items-center rounded-full bg-white text-slate-600 shadow-sm ring-1 ring-slate-200" title="แจ้งเตือน">
              <Icon name="notifications" />
              <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
            </button>
          </header>

          {tab === "work" && <WorkTab role={role} />}
          {tab === "perf" && <PerfTab role={role} />}
          {tab === "assistant" && <AssistantTab role={role} />}
          {tab === "me" && <MeTab role={role} />}
          {tab === "tools" && <ToolsTab role={role} onRules={() => setRules(true)} />}
        </main>
      </div>

      {/* เมนูล่าง (มือถือ) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md">
          {NAV[role].map((t) => (
            <button key={t} onClick={() => go(role, t)} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold", tab === t ? "text-indigo-600" : "text-slate-400")}>
              <Icon name={TAB_META[t].icon} fill={tab === t} style={{ fontSize: 23 }} />{tabLabel(t)}
            </button>
          ))}
        </div>
      </nav>

      {rules && <RulesModal onClose={() => setRules(false)} />}
    </div>
  );
}

/* ---------- ติดตามงาน ---------- */
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}
function Hero({ items, greet }: { items: Urgent[]; greet: string }) {
  const red = items.filter((x) => x.tone === "red").length;
  return (
    <section className="relative mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-5 text-white">
      <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
      <div className="relative">
        <div className="text-[12px] text-white/80">{new Date(D.today).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        <h2 className="mt-1 text-[20px] font-bold leading-snug">{greet} วันนี้มี {red} เรื่องเร่งด่วน</h2>
        <p className="mt-1 text-[12.5px] text-white/85">เรียงจาก ด่วนวันนี้ → งานรายวัน → ความคืบหน้าเดือนนี้ · จุดสีบนการ์ด: แดง = ต้องทำ, เหลือง = เริ่มช้า, เขียว = ปกติ</p>
      </div>
    </section>
  );
}
const slaSum = (s: { n: number | null }[]) => s.reduce((n, x) => n + (x.n ?? 0), 0);
const SE_SLA = ["ase_back", "report", "win"];

function WorkTab({ role }: { role: Role }) {
  if (role === "dealer") {
    const d = D.dealer;
    const items: Urgent[] = [
      { icon: "person_search", text: "Lead Online ต้องตามด่วน", n: d.leads.urgent, tone: countTone(d.leads.urgent) },
      { icon: "sentiment_dissatisfied", text: "รีวิวเชิงลบ 30 วันล่าสุด", n: d.csat.recent, tone: countTone(d.csat.recent) },
      ...d.targets.map((t) => ({ icon: "flag", text: `${t.label} ถึงเป้า ${t.pct ?? "–"}% (ควรถึง ${monthPct}%)`, n: `${t.pct ?? "–"}%`, tone: paceTone(t.pct, monthPct) })),
    ];
    return (
      <>
        <Hero items={items} greet="สวัสดีค่ะ" />
        <SectionTitle icon="bolt" title="ด่วนวันนี้" /><UrgentStrip items={items} />
        <SectionTitle icon="today" title="งานรายวัน" />
        <Grid><LeadCard l={d.leads} /><SlaCard s={d.sla} keys={SE_SLA} /><FormsCard role="dealer" /><CsatCard c={d.csat} /><TeamCard team={d.team} /></Grid>
        <SectionTitle icon="calendar_month" title="ความคืบหน้าเดือนนี้" />
        <Grid><TargetCard rows={d.targets} /></Grid>
      </>
    );
  }
  if (role === "sales") {
    const s = D.sales;
    const sla = slaSum(s.sla.filter((x) => SE_SLA.includes(x.key)));
    const items: Urgent[] = [
      { icon: "person_search", text: "Lead Online ต้องตามด่วน", n: s.leads.urgent, tone: countTone(s.leads.urgent) },
      { icon: "timer", text: "งานลูกค้าไม่ตรง SLA", n: sla, tone: countTone(sla) },
      { icon: "update", text: `Opp ไม่อัปเดต ${D.rules.oppStale + 1}-60 วัน`, n: s.opps.stale - s.opps.staleOver60, tone: countTone(s.opps.stale - s.opps.staleOver60) },
      { icon: "forum", text: "ลูกค้าเดือนนี้ยังไม่มีกลุ่ม Line", n: s.line.monthMissing, tone: countTone(s.line.monthMissing) },
      { icon: "sentiment_dissatisfied", text: "รีวิวเชิงลบของร้าน 30 วัน", n: s.csat.recent, tone: countTone(s.csat.recent) },
    ];
    return (
      <>
        <Hero items={items} greet={`สวัสดีค่ะ คุณ${s.nickname ?? s.name}`} />
        <SectionTitle icon="bolt" title="ด่วนวันนี้" /><UrgentStrip items={items} />
        <SectionTitle icon="today" title="งานรายวัน" />
        <Grid>
          <LeadCard l={s.leads} /><SlaCard s={s.sla} keys={SE_SLA} /><OppCard o={s.opps} /><LineCard l={s.line} />
          <CsatCard c={s.csat} storeLevel /><FormsCard role="sales" />
        </Grid>
        <SectionTitle icon="calendar_month" title="ความคืบหน้าเดือนนี้" />
        <Grid>
          <TargetCard rows={s.rows} title="เป้าขายของฉัน" note={`เป้าของฉัน = เป้าร้าน ÷ พนักงานขาย ${s.nSe} คน (เฉลี่ยรายเดือน) · ยอดสินค้านับทุกช่องทางที่ผูกชื่อคุณ`} />
          <IntakeCard n={s.intake} target={s.rows.find((r) => r.kind === "design_intake")} />
        </Grid>
      </>
    );
  }
  if (role === "head") {
    const h = D.areaHead;
    const sla = slaSum(h.sla);
    const areasBehind = h.areas.filter((x) => paceTone(x.pct, monthPct) === "red").length;
    const behind = h.stores.filter((s) => paceTone(s.pct, monthPct) === "red").length;
    const items: Urgent[] = [
      { icon: "leaderboard", text: "Area ต่ำกว่าเป้าที่ควรถึง", n: `${areasBehind}/${h.areas.length}`, tone: countTone(areasBehind) },
      { icon: "storefront", text: "ร้านต่ำกว่าเป้าที่ควรถึง", n: `${behind}/${h.stores.length}`, tone: countTone(behind) },
      { icon: "timer", text: "งานลูกค้าไม่ตรง SLA", n: sla, tone: countTone(sla) },
      { icon: "person_search", text: "Lead Online ต้องตามด่วน", n: h.leads.urgent, tone: countTone(h.leads.urgent) },
      { icon: "fact_check", text: "ร้านที่ยังไม่ถูกตรวจเดือนนี้", n: h.eval.missing.length, tone: countTone(h.eval.missing.length) },
      { icon: "forum", text: "ลูกค้าเดือนนี้ยังไม่มีกลุ่ม Line", n: h.line.monthMissing, tone: countTone(h.line.monthMissing) },
    ];
    return (
      <>
        <Hero items={items} greet="สวัสดีค่ะ หัวหน้า Area" />
        <SectionTitle icon="bolt" title="ด่วนวันนี้" /><UrgentStrip items={items} />
        <SectionTitle icon="groups_3" title="ทีม Area" note={`${h.areaCount} Area · ${h.storeCount} ร้าน`} />
        <AreaCompareCard areas={h.areas} wide />
        <SectionTitle icon="today" title="งานรายวัน (ทุกร้าน)" />
        <Grid>
          <HelpFirstCard stores={h.stores} /><SlaCard s={h.sla} showStore /><LeadCard l={h.leads} showStore />
          <OppCard o={h.opps} /><LineCard l={h.line} showStore /><CsatCard c={h.csat} />
        </Grid>
        <SectionTitle icon="calendar_month" title="ความคืบหน้าเดือนนี้" />
        <Grid>
          <StoreTargetCard stores={h.stores} /><TargetCard rows={h.targets} title="ยอดรวมทุก Area เทียบเป้า" />
          <EvalCard e={h.eval} title="การตรวจประเมินร้านของ Coach" showCoach />
        </Grid>
      </>
    );
  }
  if (role === "area" || role === "admin") {
    const a = role === "area" ? D.area : D.admin;
    const sla = slaSum(a.sla);
    const behind = a.stores.filter((s) => paceTone(s.pct, monthPct) === "red").length;
    const items: Urgent[] = [
      { icon: "storefront", text: "ร้านต่ำกว่าเป้าที่ควรถึง", n: `${behind}/${a.stores.length}`, tone: countTone(behind) },
      { icon: "timer", text: "งานลูกค้าไม่ตรง SLA", n: sla, tone: countTone(sla) },
      { icon: "person_search", text: "Lead Online ต้องตามด่วน", n: a.leads.urgent, tone: countTone(a.leads.urgent) },
      { icon: "fact_check", text: "ร้านที่ Coach ยังไม่ตรวจเดือนนี้", n: a.eval.missing.length, tone: countTone(a.eval.missing.length) },
      { icon: "forum", text: "ลูกค้าเดือนนี้ยังไม่มีกลุ่ม Line", n: a.line.monthMissing, tone: countTone(a.line.monthMissing) },
    ];
    return (
      <>
        <Hero items={items} greet={role === "area" ? `สวัสดีค่ะ คุณ${D.area.nickname ?? ""}` : "สวัสดีค่ะ Admin"} />
        <SectionTitle icon="bolt" title="ด่วนวันนี้" /><UrgentStrip items={items} />
        <SectionTitle icon="today" title="งานรายวัน" />
        <Grid>
          <HelpFirstCard stores={a.stores} /><SlaCard s={a.sla} showStore /><LeadCard l={a.leads} showStore />
          <OppCard o={a.opps} /><LineCard l={a.line} showStore />{role === "area" ? <FormsCard role="area" /> : <CsatCard c={D.admin.csat} />}
        </Grid>
        <SectionTitle icon="calendar_month" title="ความคืบหน้าเดือนนี้" />
        <Grid>
          <StoreTargetCard stores={a.stores} /><TargetCard rows={a.targets} title={role === "area" ? "ยอดรวมร้านที่ดูแล เทียบเป้า" : "ยอดรวมทุกร้าน เทียบเป้า"} />
          <EvalCard e={a.eval} title="การตรวจประเมินร้านของ Coach" showCoach />
        </Grid>
      </>
    );
  }
  const c = D.coach;
  const items: Urgent[] = [
    { icon: "fact_check", text: "ร้านที่ยังไม่ตรวจเดือนนี้", n: c.eval.missing.length, tone: c.eval.missing.length ? "red" : "green" },
    { icon: "person_search", text: "Lead Online ต้องตามด่วน", n: c.leads.urgent, tone: countTone(c.leads.urgent) },
    { icon: "forum", text: "ลูกค้าเดือนนี้ยังไม่มีกลุ่ม Line", n: c.line.monthMissing, tone: countTone(c.line.monthMissing) },
    { icon: "update", text: `Opp ไม่อัปเดต ${D.rules.oppStale + 1}-60 วัน`, n: c.opps.stale - c.opps.staleOver60, tone: countTone(c.opps.stale - c.opps.staleOver60) },
  ];
  return (
    <>
      <Hero items={items} greet={`สวัสดีค่ะ คุณ${c.nickname ?? ""}`} />
      <SectionTitle icon="bolt" title="ด่วนวันนี้" /><UrgentStrip items={items} />
      <SectionTitle icon="today" title="งานรายวัน" />
      <Grid><VisitPlanCard e={c.eval} stores={c.stores} /><EvalCard e={c.eval} /><LeadCard l={c.leads} showStore /><LineCard l={c.line} showStore /><OppCard o={c.opps} /></Grid>
    </>
  );
}

/* ---------- แท็บอื่น (โครงหน้า: ย้ายของเดิมมาจัดกลุ่ม) ---------- */
function Group({ title, icon, items }: { title: string; icon: string; items: { t: string; s: string; i: string; tag?: string }[] }) {
  return (
    <>
      <SectionTitle icon={icon} title={title} />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((x) => (
          <div key={x.t} className={cn(glass, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5")}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon name={x.i} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13px] font-bold text-slate-800">{x.t}{x.tag && <span className="rounded-full bg-violet-50 px-1.5 text-[10px] text-violet-700">{x.tag}</span>}</div>
              <div className="truncate text-[11.5px] text-slate-500">{x.s}</div>
            </div>
            <Icon name="chevron_right" className="text-slate-300" />
          </div>
        ))}
      </div>
    </>
  );
}
const Note = ({ children }: { children: ReactNode }) => <p className="mb-3 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/60 px-3 py-2 text-[12px] text-indigo-800">{children}</p>;

function PerfTab({ role }: { role: Role }) {
  if (role === "dealer") return (
    <>
      <Note>ใช้หน้าแรกเดิมของร้านทั้งหมด (ไม่ปรับของเดิม) + ต่อท้ายด้วยส่วน &quot;สุขภาพร้าน&quot; · ยังเป็นหน้าแรกที่เปิดแอปมาเจอ · ย้ายการ์ดท้ายหน้าเดิมออก: Lead Online / Timeline ลูกค้า / BOQ DECAAR → ติดตามงาน ; ข้อสอบ Competency → เครื่องมือ (พัฒนาตัวเอง)</Note>
      <Group icon="dashboard" title="ส่วนที่คงไว้ (เรียงตามหน้าเดิม)" items={[
        { t: "1. ภาพสรุป + เลือกช่วงเวลา", s: "เดือน / สะสมปี · ใช้กับทุกส่วนด้านล่าง", i: "insights" },
        { t: "2. ผลประโยชน์ร้านค้า", s: "Back Margin · LHS Discount · Commission · BA Profit Share", i: "savings" },
        { t: "3. ผลประโยชน์พนักงานของร้าน", s: "BA Incentive · LHS Commission รายคน", i: "groups" },
        { t: "4. ยอดขายสินค้า + เป้า", s: "DI / Odoo · 6 กลุ่ม", i: "inventory_2" },
        { t: "5. ยอดขายงานบริการ + เป้า", s: "LHS + BA · 3 กลุ่ม", i: "home_repair_service" },
      ]} />
      <Group icon="health_and_safety" title="6. สุขภาพร้าน (ย้ายมาจากเมนูสุขภาพร้าน)" items={HEALTH_ITEMS} />
      <Group icon="move_item" title="ย้ายออก" items={[
        { t: "Lead Online", s: "→ ติดตามงาน", i: "person_search" }, { t: "Timeline ลูกค้า", s: "→ ติดตามงาน (งานไม่ตรง SLA)", i: "timeline" },
        { t: "BOQ DECAAR ของร้าน", s: "→ ติดตามงาน (แบบฟอร์ม / คำขอ)", i: "design_services" }, { t: "ข้อสอบ Competency", s: "→ เครื่องมือ (พัฒนาตัวเอง)", i: "quiz" },
      ]} />
    </>
  );
  if (role === "sales") return (
    <>
      <Note>ย้ายจาก /app/home-staff: ยอดขาย ผลตอบแทนจูงใจ และ level ของคุณ</Note>
      <Group icon="bar_chart" title="ยอดขายของฉัน" items={[{ t: "ยอดขายสินค้า", s: "ที่ผูกชื่อคุณ", i: "inventory_2" }, { t: "ยอดขายงานบริการ", s: "LHS + BA", i: "home_repair_service" }, { t: "แบบรับเข้า", s: `เดือนนี้ ${D.sales.intake} แบบ`, i: "architecture" }]} />
      <Group icon="redeem" title="ผลตอบแทน" items={[{ t: "BA Incentive", s: "รายเดือน", i: "payments" }, { t: "LHS Commission รายคน", s: "รายเดือน", i: "sell" }, { t: "แต้ม / แลกของรางวัล", s: "", i: "loyalty" }]} />
    </>
  );
  const scope = role === "admin" || role === "head" ? "ทุกร้าน" : "ร้านที่ดูแล";
  return (
    <>
      <Note>{role === "coach" ? "แท็บใหม่ที่เสนอสำหรับ Coach: ผลการตรวจและยอดของร้านที่ดูแล" : role === "head" ? "สำหรับนำเสนอ / ประชุมทีม Area: เทียบ Area ต่อ Area + ยอดรายร้าน" : `ยอดขายแต่ละร้านเทียบเป้า (${scope})`}</Note>
      {role === "head" && <div className="mb-3"><AreaCompareCard areas={D.areaHead.areas} wide /></div>}
      <Grid><StoreTargetCard stores={role === "coach" ? D.coach.stores : role === "area" ? D.area.stores : role === "head" ? D.areaHead.stores : D.admin.stores} title={`ยอดขายเทียบเป้า ${scope}`} /></Grid>
      <Group icon="bar_chart" title="รายงาน" items={[{ t: "ยอดขายสินค้า", s: scope, i: "inventory_2" }, { t: "ยอดขายงานบริการ", s: scope, i: "home_repair_service" }, { t: "แบบรับเข้า", s: scope, i: "architecture" }, { t: "สุขภาพร้าน", s: "คะแนน 5 มิติ", i: "health_and_safety", tag: "ใหม่" }, { t: "Timeline ลูกค้า", s: "ทุกงาน", i: "timeline" }, { t: "ร้านค้าและทีมงาน", s: scope, i: "groups" }]} />
    </>
  );
}
/** สุขภาพร้าน (ร้านค้า): ต่อท้ายหน้าผลงานของฉัน ; ใช้เฉพาะมิติที่มีข้อมูล มิติที่ไม่มีถ่วงน้ำหนักใหม่ ไม่หักคะแนน (ตัวอย่างเต็ม /mock/health) */
const HEALTH_ITEMS = [
  { t: "คะแนนสุขภาพร้าน", s: "5 มิติ + เกรด · มิติที่ยังไม่มีข้อมูลไม่หักคะแนน", i: "monitor_heart", tag: "ใหม่" },
  { t: "ผลตรวจประเมินร้าน", s: `เดือนนี้ ${D.dealer.eval.done ? "ตรวจแล้ว" : "ยังไม่ตรวจ"}`, i: "fact_check" },
  { t: "ความพึงพอใจลูกค้า", s: `รีวิวปีนี้ ${num(D.dealer.csat.reviews)}`, i: "sentiment_satisfied" },
  { t: "ทีมขาย", s: `มิติคะแนน: SE ${D.dealer.seCount} คน + Level B/S/A · รายชื่ออยู่ที่หน้า ฉัน`, i: "military_tech" },
];
function AssistantTab({ role }: { role: Role }) {
  return (
    <>
      <Note>= หน้าน้องเลขาเดิม (สรุปงานเช้านี้ + FAQ + ส่งคำถาม){role !== "dealer" ? " · เครื่องมือช่วยขายย้ายไปหน้าเครื่องมือ" : ""}</Note>
      <Group icon="smart_toy" title="น้องเลขา" items={[{ t: "สรุปงานเช้านี้", s: "ตามบทบาท", i: "wb_sunny" }, { t: "คำถามที่พบบ่อย", s: "FAQ", i: "help" }, { t: "ถามผู้ดูแล", s: "ส่งคำถามที่ตอบไม่ได้", i: "contact_support" }]} />
    </>
  );
}
function MeTab({ role }: { role: Role }) {
  return (
    <>
      <Note>= หน้า &quot;ฉัน&quot; เดิม (/app/member) ไม่ปรับของเดิม · ผังทีมของฉันเป็นที่เดียวที่แสดงรายชื่อทีมงาน</Note>
      <Group icon="person" title="ข้อมูลของฉัน" items={[
        { t: "โปรไฟล์", s: role === "dealer" ? "ข้อมูลร้าน / ผู้ติดต่อ" : "ชื่อ / เบอร์ / อีเมล / Line · แก้ไขได้", i: "badge" },
        { t: "บัญชีของฉัน", s: "เปลี่ยนรหัสผ่าน / ออกจากระบบ", i: "lock" },
        { t: "การแจ้งเตือน", s: "ตั้งค่า push", i: "notifications" },
      ]} />
      <Group icon="account_tree" title="ผังทีมของฉัน" items={
        role === "dealer" ? [
          { t: "Area / Coach ที่ดูแลร้าน", s: "ชื่อ + ปุ่มติดต่อ", i: "supervisor_account" },
          { t: `พนักงานขายของร้าน (${D.dealer.seCount} คน)`, s: "รูป / ชื่อเล่น / Level / ติดต่อ", i: "groups" },
          { t: "ขอเพิ่มพนักงาน", s: "ส่งคำขอให้ Admin", i: "person_add" },
        ] : role === "sales" ? [
          { t: "Area / Coach ของร้าน", s: "ชื่อ + ปุ่มติดต่อ", i: "supervisor_account" },
          { t: "เพื่อนร่วมทีมในร้าน", s: "รูป / ชื่อเล่น / ติดต่อ", i: "groups" },
        ] : role === "admin" ? [
          { t: "ทีมผู้ดูแลระบบ", s: "รายชื่อ Admin", i: "admin_panel_settings" },
        ] : [
          { t: role === "head" ? `ทีม Area (${D.areaHead.areaCount} Area)` : `ร้านที่ดูแล (${role === "area" ? D.area.storeCount : D.coach.storeCount} ร้าน)`, s: "ร้าน + พนักงานในร้าน · ค้นหาได้", i: "storefront" },
          { t: "ขอเพิ่มพนักงาน", s: "ส่งคำขอให้ Admin", i: "person_add" },
        ]} />
      <Group icon="support_agent" title="ช่วยเหลือ" items={[{ t: "ทีมผู้ดูแลระบบ", s: "ติดต่อ Admin", i: "contact_support" }]} />
    </>
  );
}
/** ระบบที่ใช้ร่วม (ทางเข้าแต่ละแอป) — ระบบจริงย้ายไปเก็บใน Google Sheet ให้ทีมแก้เองได้ */
const APPS: { t: string; s: string; i: string; url: string | null }[] = [
  { t: "SCG LHS CRM", s: "Lead / Opportunity", i: "contacts", url: "https://scglhs.outsystemsenterprise.com/SCGLHSCRM/" },
  { t: "Rudy", s: "โครงการหลังคา / ใบเสนอราคา", i: "roofing", url: "https://roof.merudy.com/" },
  { t: "Q-Chang จองสำรวจ", s: "business.q-chang.com", i: "event_available", url: "https://business.q-chang.com/login" },
  { t: "Q-Chang เช็คสถานะงาน", s: "partner-portal.q-chang.com", i: "home_repair_service", url: "https://partner-portal.q-chang.com/login" },
  { t: "Speedy", s: "ใบเสนอราคา Speedy", i: "request_quote", url: "https://speedyquotation.scg.com/v3/login" },
  { t: "Roof Estimate", s: "smartdesign-reg.com", i: "architecture", url: "https://smartdesign-reg.com/account/login" },
  { t: "App Script", s: "แจ้งขีดแนวอะเส / สำรวจ / ไฟล์งาน", i: "description", url: "https://script.google.com/a/macros/q-chang.com/s/AKfycbwfaBfAEQEKJ3U-ngeXcLwLcLgj90OoVBvJ92P5e-WFTCiB8CR3PJycRWSSOEjVgShf/exec" },
];
const TOOL_KIND: Record<string, { i: string; s: string }> = {
  web: { i: "language", s: "เว็บ" }, sheet: { i: "table_chart", s: "Google Sheet" }, file: { i: "description", s: "ไฟล์" }, video: { i: "smart_display", s: "วิดีโอ" }, none: { i: "link_off", s: "ยังไม่มีลิงก์" },
};
/** หน้าเครื่องมือ: เริ่มคำขอใหม่ / คู่มือช่วยขาย / ค้นหา / ระบบที่ใช้ร่วม / พัฒนาตัวเอง (+ จัดการระบบของ Admin) ; ของที่ค้างอยู่แสดงในติดตามงาน */
function ToolsTab({ role, onRules }: { role: Role; onRules: () => void }) {
  const [q, setQ] = useState("");
  const tools = (D.salesTools ?? []).filter((t) => !q || `${t.title} ${t.category}`.toLowerCase().includes(q.toLowerCase()));
  const forms = role === "sales"
    ? [{ t: "ขอ BOQ DECAAR", s: "ส่งงานให้ห้องแบบทำ BOQ / 3D", i: "design_services" }, { t: "ขอคืนเงินลูกค้า", s: "WHT / คืนเต็มจำนวน / คืนบางส่วน", i: "currency_exchange" }, { t: "คำขอของฉัน", s: "ประวัติ + สถานะทุกคำขอ", i: "history" }]
    : role === "area" ? [{ t: "คำขอคืนเงิน", s: "อนุมัติ + ประวัติร้านที่ดูแล", i: "approval" }, { t: "BOQ DECAAR ร้านที่ดูแล", s: "ดูอย่างเดียว", i: "design_services" }]
    : role === "coach" ? [{ t: "BOQ DECAAR ร้านที่ดูแล", s: "ดูอย่างเดียว", i: "design_services" }]
    : role === "dealer" ? [{ t: "BOQ DECAAR ของร้าน", s: "งานที่พนักงานในร้านขอ (ดูอย่างเดียว)", i: "design_services" }]
    : role === "head" ? [{ t: "คำขอคืนเงิน", s: "ดูอย่างเดียว · ทุก Area", i: "approval" }, { t: "BOQ DECAAR", s: "ภาพรวมทุก Area", i: "design_services" }]
    : [{ t: "คำขอคืนเงิน", s: "ทุกสถานะ", i: "approval" }, { t: "BOQ DECAAR", s: "ภาพรวม", i: "design_services" }];
  return (
    <>
      <Note>จุดรวมเครื่องมือทั้งหมด: กด &quot;เริ่ม&quot; ที่นี่ ส่วนงานที่ค้างอยู่ไปแสดงที่ติดตามงาน</Note>
      <Group icon="assignment" title="แบบฟอร์ม / คำขอ" items={forms} />
      <SectionTitle icon="menu_book" title="คู่มือช่วยขาย" note={`${D.salesTools?.length ?? 0} รายการ · ทีมแก้ใน Google Sheet ได้เลย`} />
      <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เช่น Truss, Re-Roof, Decaar" className="w-full bg-transparent text-[13px] outline-none" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {tools.map((t) => (
          <div key={t.title} className={cn(glass, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5", !t.hasUrl && "opacity-60")}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Icon name={TOOL_KIND[t.kind]?.i ?? "link"} /></span>
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 text-[12.5px] font-bold leading-snug text-slate-800">{t.title}</div>
              <div className="truncate text-[11px] text-slate-500">{t.category} · {TOOL_KIND[t.kind]?.s ?? t.kind}</div>
            </div>
          </div>
        ))}
        {tools.length === 0 && <p className="text-[12px] text-slate-400">ไม่พบเครื่องมือ</p>}
      </div>
      <Group icon="search" title="ค้นหา" items={[{ t: "Timeline ลูกค้า", s: "ค้นชื่อลูกค้า / เลข Rudy / Opp", i: "timeline" }, ...(role !== "sales" && role !== "dealer" ? [{ t: "ร้านค้าและทีมงาน", s: role === "admin" || role === "head" ? "ทุกร้าน" : "ร้านที่ดูแล", i: "groups" }] : [])]} />
      <SectionTitle icon="open_in_new" title="ระบบที่ใช้ร่วม" note="เปิดแท็บใหม่ · login ด้วยบัญชีของแต่ละระบบ" />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {APPS.map((a) => {
          const body = (
            <>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><Icon name={a.i} /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-bold text-slate-800">{a.t}</div>
                <div className="truncate text-[11.5px] text-slate-500">{a.url ? a.s : "ยังไม่มีลิงก์ (รอแจ้ง)"}</div>
              </div>
              <Icon name={a.url ? "open_in_new" : "link_off"} className="text-slate-300" style={{ fontSize: 18 }} />
            </>
          );
          return a.url
            ? <a key={a.t} href={a.url} target="_blank" rel="noopener noreferrer" className={cn(glass, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5")}>{body}</a>
            : <div key={a.t} className={cn(glass, "flex items-center gap-3 p-3 opacity-60")}>{body}</div>;
        })}
      </div>
      <Group icon="school" title="พัฒนาตัวเอง" items={[role === "sales" ? { t: "ข้อสอบ Competency", s: "เมื่อเปิดรอบ", i: "quiz" } : { t: "ความคืบหน้าข้อสอบ SE", s: role === "head" ? "ทุก Area" : role === "admin" ? "ทุกร้าน · เปิด / ปิดรอบ" : role === "dealer" ? "พนักงานขายของร้าน · ย้ายจากหน้าแรกเดิม" : "ร้านที่ดูแล", i: "quiz" }]} />
      {role === "admin" && (
        <>
          <Group icon="settings" title="จัดการระบบ" items={[{ t: "ศูนย์ข้อมูล", s: "อัปโหลด / sync", i: "database" }, { t: "บัญชีผู้ใช้", s: "อนุมัติ / รีเซ็ตรหัส", i: "manage_accounts" }, { t: "อนุมัติแลกของรางวัล", s: "", i: "redeem" }, { t: "คำถามจากน้องเลขา", s: "", i: "forum" }]} />
          <button onClick={onRules} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-[13px] font-bold text-white"><Icon name="tune" />ตั้งเกณฑ์วันของงานติดตาม</button>
        </>
      )}
    </>
  );
}

function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between"><h3 className="text-[16px] font-bold">เกณฑ์วันของงานติดตาม</h3><button onClick={onClose}><Icon name="close" /></button></div>
        <p className="mb-3 text-[12px] text-slate-500">Admin แก้ได้ที่เดียว ทุกการ์ดและแจ้งเตือนใช้ค่าชุดนี้ (ตัวอย่าง ยังบันทึกไม่ได้)</p>
        <ul className="space-y-2">
          {[...D.rules.sla.map((s) => ({ k: s.key, t: s.label, d: s.days, u: s.wd ? "วันทำการ" : "วัน", pending: s.pending })), { k: "opp", t: "Opp ไม่อัปเดต", d: D.rules.oppStale, u: "วัน", pending: false }, { k: "lead", t: "Lead ต้องตามด่วน (ไม่อัปเดต)", d: D.rules.leadStale, u: "วัน", pending: false }, { k: "quiet", t: "งานเงียบ (ไม่นับเป็นงานค้าง)", d: D.rules.quiet, u: "วัน", pending: false }].map((r) => (
            <li key={r.k} className="flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2">
              <span className="min-w-0 flex-1 text-[12.5px] text-slate-700">{r.t}{r.pending && <span className="ml-1 text-[11px] text-slate-400">(รอข้อมูล SCM)</span>}</span>
              <input defaultValue={r.d} className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-right text-[13px]" />
              <span className="w-16 text-[11.5px] text-slate-500">{r.u}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
