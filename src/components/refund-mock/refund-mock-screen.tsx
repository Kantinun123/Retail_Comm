"use client";
/* Mock: แบบฟอร์มแจ้งขอคืนเงิน (คืนภาษีหัก ณ ที่จ่าย / คืนเต็มจำนวน / คืนบางส่วน)
   ข้อมูลในหน่วยความจำเท่านั้น — รีเฟรชแล้วกลับค่าเริ่มต้น */
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import {
  ACCOUNTING, AREAS, BANKS, CARRIERS, CUST_TYPES, DOC_ADDRESS, DOC_META, FINANCE, JOB_GROUPS, MOCK_REQUESTERS, REFUND_TYPES, SLA, SMART_HEAD, METAL_AREA, FINANCE_CHECKS,
  STATUS_META, STEPS, baht, docHint, dateTh, groupLabel, maskAcc, requiredDocs, seedRefunds, stepIndex, timeTh, typeLabel,
  type CustType, type DocKey, type JobGroup, type Refund, type RefundType, type Status,
} from "./refund-mock-data";

type Role = "se" | "approver" | "finance" | "accounting";
type Screen = "list" | "form" | "detail" | "memo" | "flow";
const ROLES: { key: Role; label: string; who: string }[] = [
  { key: "se", label: "พนักงานขาย", who: MOCK_REQUESTERS.dealer.name },
  { key: "approver", label: "ผู้อนุมัติ", who: AREAS[0].name },
  { key: "finance", label: "Finance", who: FINANCE[0].name },
  { key: "accounting", label: "บัญชี", who: ACCOUNTING.name },
];
const card = "rounded-2xl bg-white border border-slate-200 shadow-sm";
const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] outline-none focus:border-[#d32029] focus:ring-2 focus:ring-red-100";
const labelCls = "block text-[11px] font-semibold text-slate-600 mb-1";
const btn = "rounded-xl px-4 py-2.5 text-[13px] font-bold active:scale-[0.99] transition disabled:opacity-40";
const nowIso = () => new Date().toISOString();
/** เลขผู้เสียภาษี / เลขบัตรประชาชน 13 หลัก ตามรูปแบบกรมสรรพากร X-XXXX-XXXXX-XX-X (เก็บเป็นตัวเลขล้วน) */
const fmtTaxId = (raw: string) => {
  const d = raw.replace(/\D/g, "").slice(0, 13);
  return [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12, 13)].filter(Boolean).join("-");
};
const num = (s: string) => { const n = parseFloat(String(s).replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
/** อัตราภาษีหัก ณ ที่จ่าย (คงที่ 3%) */
const WHT_RATE = 3;
const fmt2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** ช่องจำนวนเงิน: ใส่ตัวคั่นหลักพันระหว่างพิมพ์ ทศนิยมไม่เกิน 2 ตำแหน่ง ; ออกจากช่องแล้วจัดเป็น 0.00 */
function MoneyInput({ value, onChange, placeholder = "0.00" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const typing = (raw: string) => {
    const clean = raw.replace(/[^\d.]/g, "");
    const [int = "", ...rest] = clean.split(".");
    const dec = rest.join("").slice(0, 2);
    const intFmt = int.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    onChange(clean.includes(".") ? `${intFmt || "0"}.${dec}` : intFmt);
  };
  return (
    <input inputMode="decimal" value={value} placeholder={placeholder} className={cn(inputCls, "text-right tabular-nums")}
      onChange={(e) => typing(e.target.value)}
      onBlur={() => { if (value) onChange(fmt2(num(value))); }} />
  );
}

function Pill({ status }: { status: Status }) {
  const m = STATUS_META[status];
  return <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap", m.cls)}>{m.label}</span>;
}
function Chips<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T | ""; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)}
          className={cn("px-3 py-2 rounded-xl border text-[12px] font-medium transition", value === o.key ? "border-[#d32029] bg-red-50 text-[#b0141c]" : "border-slate-200 bg-white text-slate-600")}>
          {value === o.key && <Icon name="check" className="mr-1 align-[-3px]" style={{ fontSize: 15 }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
function Section({ no, title, sub, children }: { no: number; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className={cn(card, "p-4 space-y-3")}>
      <div className="flex items-start gap-2">
        <span className="w-6 h-6 shrink-0 rounded-full bg-[#d32029] text-white text-[11px] font-bold grid place-items-center">{no}</span>
        <div>
          <h2 className="text-[13.5px] font-bold text-slate-800">{title}</h2>
          {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
      <span className="text-[11.5px] text-slate-500 shrink-0">{label}</span>
      <span className="min-w-0 text-[12px] text-slate-800 font-medium text-right break-words [overflow-wrap:anywhere]">{value || "-"}</span>
    </div>
  );
}
function Stepper({ status }: { status: Status }) {
  const at = stepIndex(status);
  const bad = status === "rejected" || status === "cancelled";
  return (
    <div className="flex items-center">
      {STEPS.map((s, i) => (
        <div key={s} className="flex-1 flex flex-col items-center relative">
          {i > 0 && <span className={cn("absolute top-3 right-1/2 w-full h-0.5", i <= at && !bad ? "bg-[#d32029]" : "bg-slate-200")} />}
          <span className={cn("relative z-10 w-6 h-6 rounded-full grid place-items-center text-[10px] font-bold",
            bad && i === at ? "bg-red-600 text-white" : i < at ? "bg-[#d32029] text-white" : i === at ? "bg-white border-2 border-[#d32029] text-[#d32029]" : "bg-slate-200 text-slate-500")}>
            {i < at ? <Icon name="check" style={{ fontSize: 14 }} /> : i + 1}
          </span>
          <span className="text-[9.5px] text-slate-500 mt-1 text-center leading-tight">{s}</span>
        </div>
      ))}
    </div>
  );
}

export function RefundMockScreen() {
  const sp = useSearchParams();
  const [role, setRole] = useState<Role>((sp.get("role") as Role) ?? "se");
  const [screen, setScreen] = useState<Screen>((sp.get("s") as Screen) ?? "list");
  const [items, setItems] = useState<Refund[]>(() => seedRefunds());
  const [openId, setOpenId] = useState<string | null>(sp.get("id"));
  const current = items.find((x) => x.id === openId) ?? null;
  const update = (id: string, fn: (r: Refund) => Refund) => setItems((all) => all.map((r) => (r.id === id ? fn(r) : r)));
  const open = (id: string) => { setOpenId(id); setScreen("detail"); window.scrollTo(0, 0); };
  const me = ROLES.find((r) => r.key === role)!;

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] text-amber-800 text-center print:hidden">
        หน้าตัวอย่าง (mock) — ข้อมูลสมมติ ไม่บันทึกลงระบบจริง · รีเฟรชแล้วกลับค่าเริ่มต้น
      </div>
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 print:hidden">
        <div className="max-w-md mx-auto px-4 pt-3 pb-2">
          <div className="flex items-center gap-2">
            {screen !== "list" && (
              <button type="button" onClick={() => setScreen(screen === "memo" ? "detail" : "list")} className="w-8 h-8 -ml-1 grid place-items-center rounded-full hover:bg-slate-100" aria-label="กลับ">
                <Icon name="arrow_back" style={{ fontSize: 20 }} />
              </button>
            )}
            <div className="min-w-0">
              <p className="text-[10px] text-slate-500">แจ้งขอคืนเงินลูกค้า</p>
              <h1 className="text-[17px] font-bold text-slate-900 truncate">
                {screen === "form" ? "สร้างคำขอคืนเงิน" : screen === "flow" ? "Flow การทำงาน" : screen === "detail" || screen === "memo" ? current?.id : "คำขอคืนเงิน"}
              </h1>
            </div>
            {screen !== "flow" && (
              <button type="button" onClick={() => setScreen("flow")} className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-700">
                <Icon name="account_tree" style={{ fontSize: 16 }} />ดู Flow
              </button>
            )}
          </div>
          <div className="mt-2 flex rounded-full bg-slate-100 p-0.5 text-[11px] font-semibold">
            {ROLES.map((r) => (
              <button key={r.key} type="button" onClick={() => { setRole(r.key); if (screen === "form") setScreen("list"); }}
                className={cn("flex-1 px-2 py-1.5 rounded-full transition", role === r.key ? "bg-white shadow text-[#d32029]" : "text-slate-500")}>
                {r.label}
              </button>
            ))}
          </div>
          <p className="text-[10.5px] text-slate-500 mt-1">มุมมอง: {me.who}</p>
        </div>
      </header>
      <main className="max-w-md mx-auto px-4 pt-4 space-y-3">
        {screen === "flow" && <FlowView />}
        {screen === "list" && <ListView role={role} items={items} onOpen={open} onNew={() => setScreen("form")} />}
        {screen === "form" && (
          <FormView
            onCancel={() => setScreen("list")}
            onSubmit={(r) => { setItems((all) => [r, ...all]); open(r.id); }}
            nextNo={items.length + 1}
          />
        )}
        {screen === "detail" && current && <DetailView role={role} r={current} update={(fn) => update(current.id, fn)} onMemo={() => setScreen("memo")} />}
        {screen === "memo" && current && <MemoView r={current} />}
      </main>
    </div>
  );
}

/* ---------------- รายการ ---------------- */
function ListView({ role, items, onOpen, onNew }: { role: Role; items: Refund[]; onOpen: (id: string) => void; onNew: () => void }) {
  const [tab, setTab] = useState<"todo" | "all">("todo");
  const todo = (r: Refund) => {
    if (role === "se") return ["returned", "finance_returned", "transferred"].includes(r.status) || (!r.parcel && !["rejected", "cancelled", "closed"].includes(r.status));
    if (role === "approver") return r.status === "pending_approval";
    if (role === "finance") return r.status === "pending_finance" || (r.status === "finance_working" && r.financeBy === "f1");
    return (!!r.parcel && !r.docsReceivedAt && !["rejected", "cancelled"].includes(r.status)) || r.status === "pending_transfer";
  };
  const list = tab === "todo" ? items.filter(todo) : items;
  const hint: Record<Role, string> = {
    se: "ที่ต้องทำ: แก้คำขอที่ถูกตีกลับ, ใส่เลขพัสดุ, แจ้งวันโอนให้ลูกค้า",
    approver: "ที่ต้องทำ: คำขอที่รออนุมัติ (Roof = Area ของร้าน, Smart Solution = คุณภควันต์)",
    finance: "ที่ต้องทำ: งานที่อนุมัติแล้ว ยังไม่มีคนรับ + งานที่คุณรับไว้ (ตรวจเอกสาร แล้วกดผ่าน หรือแจ้งกลับให้แก้)",
    accounting: "ที่ต้องทำ: เอกสารตัวจริงที่กำลังส่งมา + งานที่ Finance ทำแล้ว รอโอนเงิน",
  };
  return (
    <>
      {role === "se" && (
        <button type="button" onClick={onNew} className={cn(card, "w-full p-4 flex items-center gap-3 text-left hover:-translate-y-0.5 transition-all border-[#d32029]/30")}>
          <span className="w-11 h-11 rounded-2xl bg-red-50 text-[#d32029] grid place-items-center"><Icon name="add_card" style={{ fontSize: 24 }} /></span>
          <span className="flex-1">
            <span className="block text-[14px] font-bold text-slate-800">แจ้งขอคืนเงินใหม่</span>
            <span className="block text-[11px] text-slate-500">คืนภาษีหัก ณ ที่จ่าย · คืนเต็มจำนวน · คืนบางส่วน</span>
          </span>
          <Icon name="chevron_right" className="text-slate-400" />
        </button>
      )}
      <p className="text-[11px] text-slate-500">{hint[role]}</p>
      <div className="flex gap-2">
        {(["todo", "all"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("px-3 py-1.5 rounded-full text-[12px] font-semibold", tab === t ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600")}>
            {t === "todo" ? `ที่ต้องทำ (${items.filter(todo).length})` : `ทั้งหมด (${items.length})`}
          </button>
        ))}
      </div>
      {list.map((r) => (
        <button key={r.id} type="button" onClick={() => onOpen(r.id)} className={cn(card, "w-full p-3.5 text-left hover:-translate-y-0.5 transition-all")}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500">{r.id}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{groupLabel(r.group)}</span>
            <span className="ml-auto"><Pill status={r.status} /></span>
          </div>
          <p className="text-[13.5px] font-bold text-slate-800 mt-1.5">{r.cust.name}</p>
          <p className="text-[11px] text-slate-500">{typeLabel(r.type)} · {r.soNo || r.projectNo}</p>
          <div className="flex items-end justify-between mt-2">
            <div className="flex gap-1.5 flex-wrap">
              <Badge ok={!!r.parcel} icon="local_shipping" text={r.parcel ? "ส่งเอกสารแล้ว" : "ยังไม่ส่งเอกสาร"} />
              <Badge ok={!!r.docsReceivedAt} icon="inventory" text={r.docsReceivedAt ? "บัญชีได้รับ" : "บัญชียังไม่ได้รับ"} />
            </div>
            <span className="text-[15px] font-bold text-[#d32029]">{baht(r.refundAmount)}</span>
          </div>
        </button>
      ))}
      {list.length === 0 && <p className="text-center text-[12px] text-slate-400 py-10">ไม่มีงานที่ต้องทำ</p>}
    </>
  );
}
function Badge({ ok, icon, text }: { ok: boolean; icon: string; text: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded", ok ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
      <Icon name={icon} style={{ fontSize: 13 }} />{text}
    </span>
  );
}

/* ---------------- ฟอร์ม ---------------- */
function FormView({ onCancel, onSubmit, nextNo }: { onCancel: () => void; onSubmit: (r: Refund) => void; nextNo: number }) {
  const [reqKind, setReqKind] = useState<"dealer" | "other">("dealer");
  const req = MOCK_REQUESTERS[reqKind];
  const [group, setGroup] = useState<JobGroup | "">("");
  const [type, setType] = useState<RefundType | "">("");
  const [custType, setCustType] = useState<CustType | "">("");
  const [f, setF] = useState({ projectNo: "", soNo: "", receiptNo: "", projectName: "", custName: "", taxId: "", branch: "สำนักงานใหญ่", custPhone: "", paid: "", whtBase: "", refund: "", cancelDetail: "", reason: "", bank: "", accNo: "", accName: "" });
  const set = (k: keyof typeof f, v: string) => setF((o) => ({ ...o, [k]: v }));
  const [docs, setDocs] = useState<Partial<Record<DocKey, string>>>({});
  const [direct, setDirect] = useState(false);
  const [approverId, setApproverId] = useState("");
  const [err, setErr] = useState("");
  const effCust: CustType | "" = type === "wht" ? "company" : custType;
  const needDocs = type && effCust ? requiredDocs(type, effCust) : [];
  const day = new Date().getDate();
  // ยอดขอคืน: WHT = ฐานก่อน VAT x อัตรา ; เต็ม = ยอดชำระ ; บางส่วน = พิมพ์เอง
  const whtBase = f.whtBase ? num(f.whtBase) : num(f.paid) / 1.07;
  const refund = type === "wht" ? Math.round(whtBase * WHT_RATE) / 100 : type === "full" ? num(f.paid) : num(f.refund);
  const approver = group === "smart" ? SMART_HEAD : group === "metal" ? METAL_AREA : reqKind === "dealer" ? AREAS.find((a) => a.id === req.areaId)! : AREAS.find((a) => a.id === approverId) ?? null;

  const submit = () => {
    const miss: string[] = [];
    if (!group) miss.push("กลุ่มงาน");
    if (!type) miss.push("ประเภทการคืนเงิน");
    if (!effCust) miss.push("ประเภทลูกค้า");
    if (!f.projectNo.trim()) miss.push("เลข Project");
    if (group === "roof" && !f.soNo.trim()) miss.push("เลข SO");
    if (!f.custName) miss.push("ชื่อลูกค้า");
    if (!/^\d{13}$/.test(f.taxId)) miss.push(effCust === "person" ? "เลขบัตรประชาชน 13 หลัก" : "เลขผู้เสียภาษี 13 หลัก");
    if (!(num(f.paid) > 0)) miss.push("ยอดที่ลูกค้าชำระ");
    if (!(refund > 0)) miss.push("ยอดขอคืน");
    if (refund > num(f.paid)) miss.push("ยอดขอคืนเกินยอดที่ชำระ");
    if (type !== "wht" && !f.reason) miss.push("สาเหตุการคืนเงิน");
    if (!f.bank || !f.accNo || !f.accName) miss.push("บัญชีรับเงินคืน");
    if (!approver) miss.push("ผู้อนุมัติ");
    const missDocs = needDocs.filter((k) => !docs[k]);
    if (missDocs.length) miss.push(`เอกสาร ${missDocs.length} รายการ`);
    if (miss.length) { setErr("กรุณากรอก: " + miss.join(", ")); window.scrollTo(0, document.body.scrollHeight); return; }
    const id = `RF-2611-${String(nextNo).padStart(4, "0")}`;
    onSubmit({
      id, createdAt: nowIso(), requester: { ...req, dealer: reqKind === "dealer" }, group: group as JobGroup, type: type as RefundType,
      projectNo: f.projectNo.trim(), soNo: group === "roof" ? f.soNo.trim() : "", receiptNo: f.receiptNo, projectName: f.projectName,
      cust: { type: effCust as CustType, name: f.custName, taxId: f.taxId, branch: effCust === "company" ? f.branch : "", phone: f.custPhone },
      paidAmount: num(f.paid), whtBase: type === "wht" ? whtBase : null, whtRate: type === "wht" ? WHT_RATE : null, refundAmount: refund,
      cancelDetail: f.cancelDetail, reason: f.reason || "ลูกค้าชำระเต็มจำนวน แล้วหักภาษี ณ ที่จ่ายภายหลัง",
      bank: { bank: f.bank, accountNo: f.accNo, accountName: f.accName },
      docs: needDocs.map((k) => ({ key: k, file: docs[k] ?? null })), customerSendsDirect: direct, parcel: null,
      approver: approver!, approvedAt: null, financeBy: null, financeDoneAt: null, financeRef: "", docsReceivedAt: null, transferDate: null, revisedReceipt: null, financeIssue: null, round: 1, customerInformedAt: null,
      status: "pending_approval",
      events: [{ at: nowIso(), by: req.name, text: `ส่งคำขอ${typeLabel(type as RefundType)} ${baht(refund)}` }],
    });
  };

  return (
    <>
      <Section no={1} title="ผู้ขอคืนเงิน" sub="ดึงจากบัญชีที่ login อัตโนมัติ">
        <div className="flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
          {(["dealer", "other"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setReqKind(k)} className={cn("flex-1 py-1.5 rounded-lg", reqKind === k ? "bg-white shadow text-slate-800" : "text-slate-500")}>
              {k === "dealer" ? "ตัวอย่าง: SE ร้านตัวแทน" : "ตัวอย่าง: พนักงานขายหน่วยงานอื่น"}
            </button>
          ))}
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <Row label="ชื่อ" value={req.name} />
          <Row label="อีเมล / โทร" value={`${req.email} · ${req.phone}`} />
          <Row label="สังกัด" value={req.unit} />
        </div>
      </Section>

      <Section no={2} title="ประเภทการคืนเงิน *">
        <div className="grid gap-2">
          {REFUND_TYPES.map((t) => (
            <button key={t.key} type="button" onClick={() => setType(t.key)}
              className={cn("flex items-center gap-3 rounded-xl border p-3 text-left transition", type === t.key ? "border-[#d32029] bg-red-50" : "border-slate-200 bg-white")}>
              <span className={cn("w-9 h-9 rounded-xl grid place-items-center", type === t.key ? "bg-[#d32029] text-white" : "bg-slate-100 text-slate-500")}><Icon name={t.icon} style={{ fontSize: 20 }} /></span>
              <span><span className="block text-[13px] font-bold text-slate-800">{t.label}</span><span className="block text-[11px] text-slate-500">{t.desc}</span></span>
            </button>
          ))}
        </div>
      </Section>

      <Section no={3} title="งานที่ขอคืนเงิน">
        <div>
          <label className={labelCls}>กลุ่มงาน *</label>
          <Chips options={JOB_GROUPS} value={group} onChange={setGroup} />
        </div>
        {group && (
          <div className={cn("grid gap-2", group === "roof" ? "grid-cols-2" : "grid-cols-1")}>
            <div><label className={labelCls}>เลข Project *</label><input value={f.projectNo} onChange={(e) => set("projectNo", e.target.value)} placeholder="RD2569… / BA…" className={inputCls} /></div>
            {group === "roof" && (
              <div><label className={labelCls}>เลข SO *</label><input value={f.soNo} onChange={(e) => set("soNo", e.target.value)} placeholder="RD2569…003" className={inputCls} /></div>
            )}
          </div>
        )}
        <div><label className={labelCls}>เลขใบเสร็จรับเงิน (CSD)</label><input value={f.receiptNo} onChange={(e) => set("receiptNo", e.target.value)} placeholder="CSD-LH-BPM-…" className={inputCls} /></div>
        <div><label className={labelCls}>ชื่อโครงการ / หน้างาน</label><input value={f.projectName} onChange={(e) => set("projectName", e.target.value)} className={inputCls} /></div>
      </Section>

      {type && (
        <Section no={4} title="ข้อมูลลูกค้า" sub={type === "wht" ? "คืนภาษีหัก ณ ที่จ่าย ใช้กับลูกค้านิติบุคคลเท่านั้น" : undefined}>
          {type !== "wht" && (
            <div><label className={labelCls}>ประเภทลูกค้า *</label><Chips options={CUST_TYPES} value={custType} onChange={setCustType} /></div>
          )}
          {effCust && (
            <>
              <div><label className={labelCls}>{effCust === "company" ? "ชื่อบริษัท / ห้างหุ้นส่วน *" : "ชื่อ-นามสกุล *"}</label><input value={f.custName} onChange={(e) => set("custName", e.target.value)} className={inputCls} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className={labelCls}>{effCust === "company" ? "เลขผู้เสียภาษี *" : "เลขบัตรประชาชน *"}</label><input inputMode="numeric" maxLength={17} value={fmtTaxId(f.taxId)} onChange={(e) => set("taxId", e.target.value.replace(/\D/g, "").slice(0, 13))} placeholder="X-XXXX-XXXXX-XX-X" className={cn(inputCls, "tabular-nums tracking-wide")} /></div>
                {effCust === "company"
                  ? <div><label className={labelCls}>สาขา</label><input value={f.branch} onChange={(e) => set("branch", e.target.value)} className={inputCls} /></div>
                  : <div><label className={labelCls}>เบอร์โทร</label><input value={f.custPhone} onChange={(e) => set("custPhone", e.target.value)} className={inputCls} /></div>}
              </div>
              {effCust === "company" && <div><label className={labelCls}>เบอร์โทร</label><input value={f.custPhone} onChange={(e) => set("custPhone", e.target.value)} className={inputCls} /></div>}
            </>
          )}
        </Section>
      )}

      {type && effCust && (
        <Section no={5} title="ยอดเงิน">
          <div><label className={labelCls}>ยอดที่ลูกค้าชำระ (รวม VAT) *</label><MoneyInput value={f.paid} onChange={(v) => set("paid", v)} /></div>
          {type === "wht" && (
            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <div>
                <label className={labelCls}>ยอดเงินที่ลูกค้าชำระเงินมาแล้ว (บาทก่อน VAT)</label>
                <MoneyInput value={f.whtBase} onChange={(v) => set("whtBase", v)} placeholder={f.paid ? fmt2(num(f.paid) / 1.07) : "คำนวณจากยอดชำระ ÷ 1.07"} />
              </div>
              <div>
                <label className={labelCls}>อัตราภาษี</label>
                <span className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-[13px] font-bold text-slate-700">{WHT_RATE}%</span>
              </div>
            </div>
          )}
          {type === "partial" && (
            <>
              <div><label className={labelCls}>รายการ / ส่วนที่ยกเลิก *</label><input value={f.cancelDetail} onChange={(e) => set("cancelDetail", e.target.value)} placeholder="เช่น ยกเลิก 1 จาก 4 จุด" className={inputCls} /></div>
              <div><label className={labelCls}>ยอดขอคืน *</label><MoneyInput value={f.refund} onChange={(v) => set("refund", v)} /></div>
            </>
          )}
          <div className="rounded-xl bg-red-50 border border-red-100 p-3 flex items-center justify-between">
            <span className="text-[12px] font-semibold text-slate-700">ยอดขอคืน{type === "wht" ? ` (${WHT_RATE}% ของยอดก่อน VAT)` : type === "full" ? " (เต็มจำนวน)" : ""}</span>
            <span className="text-[18px] font-bold text-[#d32029]">{baht(refund)}</span>
          </div>
          <div>
            <label className={labelCls}>สาเหตุการคืนเงิน {type !== "wht" && "*"}</label>
            <textarea rows={2} value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder={type === "wht" ? "ลูกค้าชำระเต็มจำนวน แล้วหักภาษี ณ ที่จ่ายภายหลัง" : "เช่น ลูกค้าเปลี่ยนแผน ยังไม่เริ่มงาน"} className={inputCls} />
          </div>
        </Section>
      )}

      {type && effCust && (
        <Section no={6} title="บัญชีรับเงินคืน" sub="ชื่อบัญชีต้องตรงกับชื่อลูกค้า / ชื่อในหนังสือรับรองหัก ณ ที่จ่าย">
          <div><label className={labelCls}>ธนาคาร *</label>
            <select value={f.bank} onChange={(e) => set("bank", e.target.value)} className={inputCls}><option value="">— เลือกธนาคาร —</option>{BANKS.map((b) => <option key={b}>{b}</option>)}</select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={labelCls}>เลขบัญชี *</label><input inputMode="numeric" value={f.accNo} onChange={(e) => set("accNo", e.target.value.replace(/\D/g, ""))} className={inputCls} /></div>
            <div><label className={labelCls}>ชื่อบัญชี *</label><input value={f.accName} onChange={(e) => set("accName", e.target.value)} className={inputCls} /></div>
          </div>
          {f.accName && f.custName && f.accName.replace(/\s/g, "") !== f.custName.replace(/\s/g, "") && (
            <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg p-2">⚠ ชื่อบัญชีไม่ตรงกับชื่อลูกค้า บัญชีอาจโอนคืนไม่ได้</p>
          )}
          <p className="text-[10.5px] text-slate-400"><Icon name="lock" className="align-[-3px]" style={{ fontSize: 13 }} /> เลขบัญชีเห็นเฉพาะผู้ขอ ผู้อนุมัติ Finance บัญชี และ Admin</p>
        </Section>
      )}

      {needDocs.length > 0 && (
        <Section no={7} title="เอกสารแนบ" sub={`${needDocs.filter((k) => docs[k]).length}/${needDocs.length} รายการ · ต้องส่งตัวจริงทางพัสดุทุกกรณี`}>
          {needDocs.map((k) => (
            <div key={k} className={cn("rounded-xl border p-3 flex items-center gap-3", docs[k] ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200")}>
              <Icon name={docs[k] ? "task" : "upload_file"} className={docs[k] ? "text-emerald-600" : "text-slate-400"} />
              <div className="flex-1 min-w-0">
                <p className="text-[12.5px] font-semibold text-slate-800">{DOC_META[k].label}</p>
                <p className="text-[10.5px] text-slate-500 truncate">{docs[k] ?? docHint(k, type)}</p>
              </div>
              <button type="button" onClick={() => setDocs((d) => ({ ...d, [k]: d[k] ? undefined : `${k}_scan.pdf` }))} className={cn(btn, "px-3 py-1.5 text-[11px]", docs[k] ? "bg-white border border-slate-200 text-slate-500" : "bg-slate-900 text-white")}>
                {docs[k] ? "ลบ" : "แนบ"}
              </button>
            </div>
          ))}
          <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
            <p className="font-semibold text-slate-700 mb-0.5">บันทึกขออนุมัติคืนเงิน</p>
            คำขอนี้ใช้แทนบันทึกขออนุมัติ (ระบุ Project, SO, ยอดคืน และสาเหตุ) — หลังอนุมัติพิมพ์ / บันทึก PDF แนบไปกับพัสดุได้
          </div>
          {type === "wht" && (
            <label className="flex items-start gap-2 text-[12px] text-slate-700">
              <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} className="mt-0.5 accent-[#d32029]" />
              ลูกค้าส่งเอกสารตัวจริงตรงให้บัญชีเอง (ใส่เลขพัสดุของลูกค้าในขั้นถัดไป)
            </label>
          )}
        </Section>
      )}

      {group && (
        <Section no={8} title="ผู้อนุมัติ">
          {group === "smart" ? (
            <ApproverCard a={SMART_HEAD} note="งาน Smart Solution อนุมัติโดย Head of Smart Solutions" />
          ) : group === "metal" ? (
            <ApproverCard a={METAL_AREA} note={`งาน Metal Roof อนุมัติโดยผู้อนุมัติคนนี้เสมอ · ${METAL_AREA.phone}`} />
          ) : reqKind === "dealer" ? (
            <ApproverCard a={approver!} note="Area ที่ดูแลร้านของคุณ (เลือกให้อัตโนมัติ)" />
          ) : (
            <div>
              <label className={labelCls}>เลือกผู้อนุมัติ *</label>
              <select value={approverId} onChange={(e) => setApproverId(e.target.value)} className={inputCls}>
                <option value="">— เลือก Area ผู้อนุมัติ —</option>
                {AREAS.map((a) => <option key={a.id} value={a.id}>{a.title} : {a.name}</option>)}
              </select>
              <p className="text-[10.5px] text-slate-400 mt-1">พนักงานขายที่ไม่อยู่ใต้ร้านตัวแทน เลือกผู้อนุมัติเอง</p>
            </div>
          )}
        </Section>
      )}

      {type && (
        <section className={cn(card, "p-4 space-y-2")}>
          <p className="text-[12.5px] font-bold text-slate-800"><Icon name="local_shipping" className="align-[-5px] text-[#d32029]" /> ที่อยู่ส่งเอกสารตัวจริง</p>
          {DOC_ADDRESS.map((l) => <p key={l} className="text-[11.5px] text-slate-600">{l}</p>)}
          <p className="text-[11px] text-slate-500">ใส่เลขพัสดุได้หลังส่งคำขอ (หน้ารายละเอียด)</p>
          {day > 25 && <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-2">⚠ วันนี้เลยวันที่ 25 แล้ว เอกสารที่ถึงบัญชีหลังวันที่ 25 อาจแก้ใบเสร็จในเดือนนี้ไม่ได้</p>}
          {day <= 25 && <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2">เอกสารควรถึงบัญชีก่อนวันที่ 25 ของเดือน หลังจากนั้นจะแก้ใบเสร็จในเดือนนั้นไม่ได้</p>}
        </section>
      )}

      {err && <p className="text-[12px] text-red-700 bg-red-50 rounded-xl p-3">{err}</p>}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onCancel} className={cn(btn, "bg-white border border-slate-200 text-slate-600")}>ยกเลิก</button>
        <button type="button" onClick={submit} className={cn(btn, "flex-1 bg-[#d32029] text-white")}>ส่งขออนุมัติ</button>
      </div>
    </>
  );
}
function ApproverCard({ a, note }: { a: { name: string; title: string }; note: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 flex items-center gap-3">
      <span className="w-9 h-9 rounded-full bg-white border border-slate-200 grid place-items-center text-slate-500"><Icon name="verified_user" /></span>
      <div><p className="text-[13px] font-bold text-slate-800">{a.name}</p><p className="text-[10.5px] text-slate-500">{a.title} · {note}</p></div>
    </div>
  );
}

/* ---------------- รายละเอียด + การทำงานตามบทบาท ---------------- */
function DetailView({ role, r, update, onMemo }: { role: Role; r: Refund; update: (fn: (r: Refund) => Refund) => void; onMemo: () => void }) {
  const me = ROLES.find((x) => x.key === role)!;
  const [text, setText] = useState("");
  const [carrier, setCarrier] = useState(CARRIERS[0]);
  const [tracking, setTracking] = useState("");
  const [finRef, setFinRef] = useState("");
  const [finMode, setFinMode] = useState<"" | "return">("");
  const [finItems, setFinItems] = useState<string[]>([]);
  const [tDate, setTDate] = useState("");
  const [revised, setRevised] = useState<string | null>(null);
  const [showAcc, setShowAcc] = useState(false);
  const log = (x: Refund, t: string, tone?: "ok" | "warn" | "bad"): Refund => ({ ...x, events: [...x.events, { at: nowIso(), by: me.who, text: t, tone }] });
  const fin = FINANCE.find((x) => x.id === r.financeBy);
  const closed = ["closed", "rejected", "cancelled"].includes(r.status);
  const canSeeAcc = true; // mock: ทุกบทบาทในหน้านี้เป็นผู้เกี่ยวข้อง

  const actions = useMemo(() => {
    const a: React.ReactNode[] = [];
    if (role === "approver" && r.status === "pending_approval") {
      a.push(
        <div key="ap" className="space-y-2">
          <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="หมายเหตุ (บังคับเมื่อตีกลับ / ไม่อนุมัติ)" className={inputCls} />
          <button type="button" className={cn(btn, "w-full bg-emerald-600 text-white")} onClick={() => update((x) => log({ ...x, status: x.financeBy ? "finance_working" : "pending_finance", approvedAt: nowIso() }, (x.round > 1 ? `อนุมัติใหม่ (รอบที่ ${x.round})` : "อนุมัติ") + (x.financeBy ? " · ส่งกลับให้ " + (FINANCE.find((f) => f.id === x.financeBy)?.name ?? "Finance") + " ตรวจต่อ" : "") + (text ? ` · ${text}` : ""), "ok"))}>{r.round > 1 ? "อนุมัติใหม่ (ส่งกลับให้ Finance ตรวจ)" : "อนุมัติ"}</button>
          <div className="flex gap-2">
            <button type="button" disabled={!text} className={cn(btn, "flex-1 bg-orange-50 text-orange-700 border border-orange-200")} onClick={() => update((x) => log({ ...x, status: "returned" }, `ตีกลับให้แก้: ${text}`, "warn"))}>ตีกลับให้แก้</button>
            <button type="button" disabled={!text} className={cn(btn, "flex-1 bg-red-50 text-red-700 border border-red-200")} onClick={() => update((x) => log({ ...x, status: "rejected" }, `ไม่อนุมัติ (ปิดคำขอ): ${text}`, "bad"))}>ไม่อนุมัติ</button>
          </div>
        </div>
      );
    }
    if (role === "approver" && r.status === "pending_approval" && r.round > 1 && r.financeIssue) {
      a.unshift(
        <div key="reap" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-[12px] text-rose-900 space-y-1">
          <p className="font-bold">รอบที่ {r.round}: ทีมขายแก้ตามที่ Finance แจ้งแล้ว — ตรวจแล้วอนุมัติใหม่</p>
          <p>Finance แจ้งว่า: {r.financeIssue.text}</p>
        </div>
      );
    }
    if (role === "se" && r.status === "finance_returned" && r.financeIssue) {
      a.push(
        <div key="fr" className="space-y-2 rounded-xl border-2 border-rose-300 bg-rose-50/60 p-3">
          <p className="text-[12.5px] font-bold text-rose-900">Finance แจ้งให้แก้ไข · {fin?.name}</p>
          <ul className="list-disc pl-5 text-[12px] text-rose-900">
            {r.financeIssue.items.map((k) => <li key={k}>{DOC_META[k as DocKey]?.label ?? FINANCE_CHECKS.find((c) => c.key === k)?.label ?? k}</li>)}
          </ul>
          {r.financeIssue.text && <p className="text-[12px] text-rose-900 bg-white rounded-lg p-2">“{r.financeIssue.text}”</p>}
          <p className="text-[11px] text-slate-600">แก้ข้อมูล / แนบเอกสารใหม่ แล้วกดส่ง — คำขอจะกลับไปให้ <b>{r.approver.name}</b> อนุมัติใหม่ ก่อนกลับไปที่ Finance คนเดิม</p>
          <div className="grid grid-cols-2 gap-2">
            <span className="rounded-xl border border-dashed border-slate-300 bg-white py-2 text-center text-[11.5px] text-slate-500">แก้ข้อมูลในฟอร์ม</span>
            <span className="rounded-xl border border-dashed border-slate-300 bg-white py-2 text-center text-[11.5px] text-slate-500">แนบเอกสารใหม่</span>
          </div>
          <button type="button" className={cn(btn, "w-full bg-[#d32029] text-white")} onClick={() => update((x) => log({ ...x, status: "pending_approval", round: x.round + 1, approvedAt: null }, `แก้ไขตามที่ Finance แจ้งแล้ว ส่งให้ผู้อนุมัติอีกครั้ง (รอบที่ ${x.round + 1})`))}>ส่งให้ผู้อนุมัติอีกครั้ง</button>
        </div>
      );
    }
    if (role === "se" && r.status === "returned") {
      a.push(<button key="re" type="button" className={cn(btn, "w-full bg-[#d32029] text-white")} onClick={() => update((x) => log({ ...x, status: "pending_approval" }, "แก้ไขแล้ว ส่งขออนุมัติอีกครั้ง"))}>แก้ไขคำขอ แล้วส่งอีกครั้ง</button>);
    }
    if (role === "se" && !r.parcel && !closed) {
      a.push(
        <div key="pc" className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-[12px] font-bold text-slate-800">ส่งเอกสารตัวจริงแล้ว ใส่เลขพัสดุ</p>
          <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className={inputCls}>{CARRIERS.map((c) => <option key={c}>{c}</option>)}</select>
          <input value={tracking} onChange={(e) => setTracking(e.target.value.toUpperCase())} placeholder="เลขพัสดุ" className={inputCls} />
          <button type="button" disabled={!tracking} className={cn(btn, "w-full bg-slate-900 text-white")}
            onClick={() => update((x) => log({ ...x, parcel: { carrier, tracking, sentAt: nowIso(), by: x.customerSendsDirect ? "customer" : "se" } }, `${x.customerSendsDirect ? "ลูกค้าส่งเอกสารตรงให้บัญชี" : "ส่งเอกสารตัวจริง"} ${carrier} ${tracking}`))}>
            บันทึกเลขพัสดุ (แจ้งบัญชี)
          </button>
        </div>
      );
    }
    if (role === "finance" && r.status === "pending_finance") {
      a.push(<button key="cl" type="button" className={cn(btn, "w-full bg-[#d32029] text-white")} onClick={() => update((x) => (x.financeBy ? x : log({ ...x, status: "finance_working", financeBy: "f1" }, "รับงาน")))}>รับงานนี้</button>);
    }
    if (role === "finance" && r.status === "finance_working") {
      if (r.financeBy !== "f1") a.push(<p key="ot" className="text-[12px] text-slate-500 bg-slate-50 rounded-xl p-3">งานนี้ {fin?.name} รับไว้แล้ว — ทำต่อได้เฉพาะผู้รับงาน</p>);
      else if (finMode === "return") a.push(
        <div key="fret" className="space-y-2 rounded-xl border-2 border-rose-300 p-3">
          <p className="text-[12.5px] font-bold text-rose-900">แจ้งกลับให้ทีมขายแก้ไข</p>
          <p className="text-[11px] text-slate-500">เลือกรายการที่ผิด / ขาด (เลือกได้หลายข้อ) — ทีมขายแก้แล้วต้องให้ผู้อนุมัติอนุมัติใหม่ แล้วงานจะกลับมาที่คุณ</p>
          <p className="text-[10.5px] font-semibold text-slate-500 pt-1">เอกสารแนบ</p>
          {r.docs.map((d) => <CheckRow key={d.key} on={finItems.includes(d.key)} label={DOC_META[d.key].label} onClick={() => setFinItems((a) => (a.includes(d.key) ? a.filter((x) => x !== d.key) : [...a, d.key]))} />)}
          <p className="text-[10.5px] font-semibold text-slate-500 pt-1">ข้อมูลในฟอร์ม</p>
          {FINANCE_CHECKS.map((c) => <CheckRow key={c.key} on={finItems.includes(c.key)} label={c.label} onClick={() => setFinItems((a) => (a.includes(c.key) ? a.filter((x) => x !== c.key) : [...a, c.key]))} />)}
          <textarea rows={2} value={finRef} onChange={(e) => setFinRef(e.target.value)} placeholder="อธิบายสิ่งที่ต้องแก้ (บังคับ) เช่น สำเนา Book bank ยังไม่ได้เซ็นรับรอง" className={inputCls} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setFinMode("")} className={cn(btn, "bg-white border border-slate-200 text-slate-600")}>กลับ</button>
            <button type="button" disabled={!finRef.trim()} className={cn(btn, "flex-1 bg-rose-600 text-white")}
              onClick={() => update((x) => log({ ...x, status: "finance_returned", financeIssue: { items: finItems, text: finRef.trim(), at: nowIso() } }, `แจ้งกลับให้แก้ไข: ${finRef.trim()}`, "warn"))}>ส่งกลับให้ทีมขายแก้</button>
          </div>
        </div>
      );
      else a.push(
        <div key="fd" className="space-y-2">
          {r.round > 1 && r.financeIssue && <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-[11.5px] text-emerald-900">รอบที่ {r.round}: ทีมขายแก้แล้ว และผู้อนุมัติอนุมัติใหม่แล้ว · ครั้งก่อนคุณแจ้งว่า “{r.financeIssue.text}”</p>}
          <p className="text-[11.5px] text-slate-600">ตรวจข้อมูลและเอกสารแนบ{r.docsReceivedAt ? " (บัญชีได้รับเอกสารตัวจริงแล้ว)" : ""}</p>
          <textarea rows={2} value={finRef} onChange={(e) => setFinRef(e.target.value)} placeholder="ความคิดเห็นถึงบัญชี (ไม่บังคับ)" className={inputCls} />
          <button type="button" className={cn(btn, "w-full bg-emerald-600 text-white")} onClick={() => update((x) => log({ ...x, status: "pending_transfer", financeDoneAt: nowIso(), financeRef: finRef.trim() }, `ตรวจแล้ว เอกสารครบ · ดำเนินการในระบบแล้ว${finRef.trim() ? ` · ${finRef.trim()}` : ""}`, "ok"))}>เอกสารครบ ผ่าน (ส่งต่อบัญชี)</button>
          <button type="button" className={cn(btn, "w-full bg-rose-50 border border-rose-200 text-rose-700")} onClick={() => { setFinMode("return"); setFinRef(""); setFinItems([]); }}>ข้อมูล / เอกสารไม่ครบ · แจ้งกลับให้แก้</button>
          <button type="button" className={cn(btn, "w-full bg-white border border-slate-200 text-slate-600")} onClick={() => update((x) => log({ ...x, status: "pending_finance", financeBy: null }, "คืนงาน (ให้คนอื่นรับ)"))}>คืนงาน</button>
        </div>
      );
    }
    if (role === "finance" && r.status === "finance_returned") {
      a.push(<p key="fw" className="text-[12px] text-rose-800 bg-rose-50 rounded-xl p-3">รอทีมขายแก้ไข แล้วผู้อนุมัติอนุมัติใหม่ — งานจะกลับมาที่ {fin?.name ?? "Finance"} อัตโนมัติ</p>);
    }
    if (role === "accounting" && r.parcel && !r.docsReceivedAt && !closed) {
      a.push(<button key="rc" type="button" className={cn(btn, "w-full bg-slate-900 text-white")} onClick={() => update((x) => log({ ...x, docsReceivedAt: nowIso() }, "ได้รับเอกสารตัวจริงแล้ว", "ok"))}>ได้รับเอกสารตัวจริงแล้ว</button>);
    }
    if (role === "accounting" && r.status === "pending_transfer") {
      const ready = !!r.docsReceivedAt;
      a.push(
        <div key="tf" className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-[12px] font-bold text-slate-800">โอนเงินคืนลูกค้า</p>
          {!ready && <p className="text-[11px] text-amber-700">ยังไม่ได้รับเอกสารตัวจริง — โอนได้หลังกด &ldquo;ได้รับเอกสารตัวจริงแล้ว&rdquo;</p>}
          <label className={labelCls}>วันที่โอนเงินคืน *</label>
          <input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} className={inputCls} />
          {r.type === "wht" && (
            <div className={cn("rounded-xl border p-3 flex items-center gap-3", revised ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200")}>
              <Icon name={revised ? "task" : "upload_file"} className={revised ? "text-emerald-600" : "text-slate-400"} />
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-slate-800">ใบเสร็จรับเงิน / ใบกำกับภาษีฉบับแก้ไข (ถ้ามี)</p>
                <p className="text-[10.5px] text-slate-500 truncate">{revised ?? "ไม่บังคับ · SE จะได้รับไฟล์เพื่อส่งให้ลูกค้า"}</p>
              </div>
              <button type="button" onClick={() => setRevised((v) => (v ? null : "revised_receipt.pdf"))} className={cn(btn, "px-3 py-1.5 text-[11px]", revised ? "bg-white border border-slate-200 text-slate-500" : "bg-slate-900 text-white")}>{revised ? "ลบ" : "แนบ"}</button>
            </div>
          )}
          <button type="button" disabled={!ready || !tDate} className={cn(btn, "w-full bg-emerald-600 text-white")} onClick={() => update((x) => log({ ...x, status: "transferred", transferDate: tDate, revisedReceipt: x.type === "wht" ? revised : null }, `โอนเงินคืนแล้ว วันที่ ${dateTh(tDate)}${revised && x.type === "wht" ? " · แนบใบเสร็จ/ใบกำกับภาษีฉบับแก้ไข" : ""}`, "ok"))}>บันทึกวันที่โอน (แจ้ง SE · ผู้อนุมัติ · Finance)</button>
        </div>
      );
    }
    if (role === "se" && r.status === "transferred") {
      a.push(<button key="ci" type="button" className={cn(btn, "w-full bg-[#d32029] text-white")} onClick={() => update((x) => log({ ...x, status: "closed", customerInformedAt: nowIso() }, "แจ้งลูกค้าแล้ว · ปิดงาน", "ok"))}>แจ้งวันโอนให้ลูกค้าแล้ว (ปิดงาน)</button>);
    }
    if (role === "se" && ["pending_approval", "returned"].includes(r.status)) {
      a.push(<button key="cx" type="button" className={cn(btn, "w-full bg-white border border-slate-200 text-slate-500")} onClick={() => update((x) => log({ ...x, status: "cancelled" }, "ยกเลิกคำขอ", "bad"))}>ยกเลิกคำขอ</button>);
    }
    return a;
  }, [role, r, text, carrier, tracking, finRef, finMode, finItems, tDate, revised, fin, closed]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <section className={cn(card, "p-4 space-y-3")}>
        <div className="flex items-center gap-2">
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{groupLabel(r.group)}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-[#b0141c] font-semibold">{typeLabel(r.type)}</span>
          <span className="ml-auto"><Pill status={r.status} /></span>
        </div>
        <div>
          <p className="text-[16px] font-bold text-slate-900">{r.cust.name}</p>
          <p className="text-[11px] text-slate-500">ส่งโดย {r.requester.name} · {timeTh(r.createdAt)}</p>
        </div>
        <div className="rounded-xl bg-red-50 p-3 flex items-center justify-between">
          <span className="text-[12px] text-slate-600">ยอดขอคืน</span>
          <span className="text-[20px] font-bold text-[#d32029]">{baht(r.refundAmount)}</span>
        </div>
        <Stepper status={r.status} />
        <div className="grid grid-cols-2 gap-2">
          <Badge ok={!!r.parcel} icon="local_shipping" text={r.parcel ? `${r.parcel.by === "customer" ? "ลูกค้าส่ง" : "SE ส่ง"} ${r.parcel.tracking}` : "ยังไม่ส่งเอกสารตัวจริง"} />
          <Badge ok={!!r.docsReceivedAt} icon="inventory" text={r.docsReceivedAt ? `บัญชีได้รับ ${dateTh(r.docsReceivedAt)}` : "บัญชียังไม่ได้รับ"} />
        </div>
      </section>

      {actions.length > 0 && (
        <section className={cn(card, "p-4 space-y-2 border-[#d32029]/30")}>
          <p className="text-[12px] font-bold text-slate-800">สิ่งที่ต้องทำ ({ROLES.find((x) => x.key === role)!.label})</p>
          {actions}
        </section>
      )}

      <section className={cn(card, "p-4")}>
        <p className="text-[12.5px] font-bold text-slate-800 mb-1">งาน</p>
        <Row label="เลข Project" value={r.projectNo} />
        {r.group === "roof" && <Row label="เลข SO" value={r.soNo} />}
        <Row label="ใบเสร็จ (CSD)" value={r.receiptNo} />
        <Row label="โครงการ / หน้างาน" value={r.projectName} />
      </section>
      <section className={cn(card, "p-4")}>
        <p className="text-[12.5px] font-bold text-slate-800 mb-1">ลูกค้าและยอดเงิน</p>
        <Row label="ประเภทลูกค้า" value={r.cust.type === "company" ? "นิติบุคคล" : "บุคคลธรรมดา"} />
        <Row label={r.cust.type === "company" ? "เลขผู้เสียภาษี" : "เลขบัตรประชาชน"} value={`${fmtTaxId(r.cust.taxId)}${r.cust.branch ? ` · ${r.cust.branch}` : ""}`} />
        <Row label="ยอดที่ลูกค้าชำระ" value={baht(r.paidAmount)} />
        {r.type === "wht" && <Row label="ยอดก่อน VAT × อัตราภาษี" value={`${baht(r.whtBase ?? 0)} × ${r.whtRate}%`} />}
        {r.type === "partial" && <Row label="ส่วนที่ยกเลิก" value={r.cancelDetail} />}
        <Row label="สาเหตุ" value={r.reason} />
        <Row label="บัญชีรับเงินคืน" value={
          <span>{r.bank.bank} {showAcc && canSeeAcc ? r.bank.accountNo : maskAcc(r.bank.accountNo)}<br />{r.bank.accountName}
            <button type="button" onClick={() => setShowAcc((v) => !v)} className="ml-1 text-[10px] text-[#d32029] underline">{showAcc ? "ซ่อน" : "แสดง"}</button></span>
        } />
      </section>
      <section className={cn(card, "p-4")}>
        <p className="text-[12.5px] font-bold text-slate-800 mb-1">ผู้รับผิดชอบ</p>
        <Row label="ผู้อนุมัติ" value={`${r.approver.name}${r.approvedAt ? ` · ${timeTh(r.approvedAt)}` : ""}`} />
        <Row label="Finance" value={fin ? `${fin.name}${r.financeDoneAt ? " · ดำเนินการแล้ว" : ""}` : "ยังไม่มีคนรับ"} />
        {r.financeRef && <Row label="ความคิดเห็น Finance" value={r.financeRef} />}
        <Row label="บัญชี" value={`${ACCOUNTING.name} (${ACCOUNTING.email})`} />
        <Row label="วันที่โอนคืน" value={r.transferDate ? dateTh(r.transferDate) : "-"} />
      </section>
      <section className={cn(card, "p-4 space-y-2")}>
        <div className="flex items-center justify-between">
          <p className="text-[12.5px] font-bold text-slate-800">เอกสารแนบ ({r.docs.length})</p>
          <button type="button" onClick={onMemo} className="text-[11.5px] font-bold text-[#d32029]"><Icon name="print" className="align-[-4px]" style={{ fontSize: 16 }} /> บันทึกขออนุมัติ</button>
        </div>
        {r.revisedReceipt && (
          <div className="flex items-center gap-2 text-[12px] rounded-lg bg-emerald-50 px-2 py-1.5">
            <Icon name="verified" className="text-emerald-600" style={{ fontSize: 18 }} />
            <span className="flex-1 text-slate-700">ใบเสร็จรับเงิน / ใบกำกับภาษีฉบับแก้ไข (จากบัญชี)</span>
            <span className="text-[10.5px] text-[#d32029] underline">เปิด</span>
          </div>
        )}
        {r.docs.map((d) => (
          <div key={d.key} className="flex items-center gap-2 text-[12px]">
            <Icon name="description" className="text-slate-400" style={{ fontSize: 18 }} />
            <span className="flex-1 text-slate-700">{DOC_META[d.key].label}</span>
            <span className="text-[10.5px] text-[#d32029] underline">เปิด</span>
          </div>
        ))}
      </section>
      <section className={cn(card, "p-4")}>
        <p className="text-[12.5px] font-bold text-slate-800 mb-2">ประวัติ</p>
        <ol className="space-y-2.5">
          {[...r.events].reverse().map((e, i) => (
            <li key={i} className="flex gap-2.5">
              <span className={cn("mt-1 w-2 h-2 rounded-full shrink-0", e.tone === "ok" ? "bg-emerald-500" : e.tone === "warn" ? "bg-orange-500" : e.tone === "bad" ? "bg-red-500" : "bg-slate-300")} />
              <div><p className="text-[12px] text-slate-800">{e.text}</p><p className="text-[10.5px] text-slate-400">{e.by} · {timeTh(e.at)}</p></div>
            </li>
          ))}
        </ol>
        <p className="text-[10.5px] text-slate-400 mt-3">SLA: อนุมัติ {SLA.approval} วัน · Finance {SLA.finance} วันทำการ · บัญชีโอน {SLA.accounting} วันทำการ — เกินแล้วแจ้งเตือนผู้รับผิดชอบ</p>
      </section>
    </>
  );
}

function CheckRow({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("w-full text-left px-3 py-2 rounded-xl border text-[12px] flex items-center gap-2", on ? "border-rose-400 bg-rose-50 text-rose-900 font-semibold" : "border-slate-200 bg-white text-slate-600")}>
      <Icon name={on ? "check_box" : "check_box_outline_blank"} style={{ fontSize: 17 }} />{label}
    </button>
  );
}

/* ---------------- Flow ---------------- */
function FlowView() {
  const steps: { who: string; icon: string; title: string; lines: string[]; sla?: string; tone: string }[] = [
    { who: "พนักงานขาย", icon: "edit_note", title: "กรอกคำขอ + แนบเอกสาร", lines: ["ส่งเอกสารตัวจริงทางพัสดุ แล้วใส่เลขพัสดุ (ทำคู่ขนานได้)"], tone: "bg-slate-900" },
    { who: "ผู้อนุมัติ", icon: "approval", title: "อนุมัติ / ตีกลับให้แก้ / ไม่อนุมัติ", lines: ["Roof Installation = Area ของร้าน", "Metal Roof = คุณนวพล · Smart Solution = คุณภควันต์"], sla: "0 วัน", tone: "bg-amber-500" },
    { who: "Finance", icon: "fact_check", title: "รับงาน (คนแรกที่กดได้งาน) → ตรวจข้อมูล + เอกสาร", lines: ["ครบ → กด ผ่าน ส่งต่อบัญชี", "ไม่ครบ → แจ้งกลับ: เลือกรายการที่ผิด + อธิบาย"], sla: "3 วันทำการ", tone: "bg-indigo-600" },
    { who: "บัญชี", icon: "account_balance", title: "รับเอกสารตัวจริง → โอนเงิน + ใส่วันที่โอน", lines: ["โอนได้เมื่อ Finance ผ่าน + ได้รับเอกสารตัวจริงแล้ว", "คืนภาษี: แนบใบเสร็จ / ใบกำกับภาษีฉบับแก้ไข (ถ้ามี)"], sla: "7 วันทำการ", tone: "bg-violet-600" },
    { who: "พนักงานขาย", icon: "campaign", title: "แจ้งวันโอนให้ลูกค้า → ปิดงาน", lines: [], tone: "bg-emerald-600" },
  ];
  return (
    <>
      <section className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold text-slate-800 mb-3">Flow แจ้งขอคืนเงินลูกค้า</p>
        <ol className="space-y-0">
          {steps.map((s, i) => (
            <li key={i} className="relative pl-12 pb-5 last:pb-0">
              {i < steps.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-0.5 bg-slate-200" />}
              <span className={cn("absolute left-0 top-0 w-9 h-9 rounded-full text-white grid place-items-center", s.tone)}><Icon name={s.icon} style={{ fontSize: 19 }} /></span>
              <p className="text-[10.5px] font-semibold text-slate-500">{i + 1}. {s.who}{s.sla && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">SLA {s.sla}</span>}</p>
              <p className="text-[13px] font-bold text-slate-800">{s.title}</p>
              {s.lines.map((l) => <p key={l} className="text-[11.5px] text-slate-600">• {l}</p>)}
              {i === 2 && (
                <div className="mt-2 rounded-xl border-2 border-dashed border-rose-300 bg-rose-50 p-3 text-[11.5px] text-rose-900 space-y-1">
                  <p className="font-bold flex items-center gap-1"><Icon name="replay" style={{ fontSize: 16 }} />กรณี Finance แจ้งกลับ (วนได้หลายรอบ)</p>
                  <p>① สถานะ “Finance แจ้งแก้ไข” → แจ้งเตือนพนักงานขาย พร้อมรายการที่ต้องแก้</p>
                  <p>② พนักงานขายแก้ข้อมูล / แนบเอกสารใหม่ → กดส่ง (รอบที่ 2, 3, …)</p>
                  <p>③ ผู้อนุมัติคนเดิม <b>อนุมัติใหม่</b> (เห็นสิ่งที่ Finance แจ้ง)</p>
                  <p>④ งานกลับไปที่ <b>Finance คนเดิม</b> ตรวจต่อทันที (ไม่ต้องรอรับงานใหม่)</p>
                  <p className="text-rose-700">ระหว่างรอทีมขายแก้ ไม่นับเวลา SLA ของ Finance</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      </section>
      <section className={cn(card, "p-4 text-[11.5px] text-slate-600 space-y-1")}>
        <p className="font-bold text-slate-800 text-[12.5px]">ลองกดตาม Flow</p>
        <p>• <b>RF-2611-0005</b> (Metal Roof) อยู่ในสถานะ “Finance แจ้งแก้ไข” → สลับเป็น <b>พนักงานขาย</b> กด “ส่งให้ผู้อนุมัติอีกครั้ง” → <b>ผู้อนุมัติ</b> กด “อนุมัติใหม่” → <b>Finance</b> ตรวจต่อ</p>
        <p>• <b>RF-2611-0003</b> อยู่ที่ Finance (แซม) → สลับเป็น <b>Finance</b> ลองกด “แจ้งกลับให้แก้” หรือ “เอกสารครบ ผ่าน”</p>
      </section>
    </>
  );
}

/* ---------------- บันทึกขออนุมัติ (พิมพ์ / PDF) ---------------- */
function MemoView({ r }: { r: Refund }) {
  return (
    <>
      <div className="bg-white border border-slate-300 rounded-lg p-6 text-[12.5px] text-slate-800 space-y-3 print:border-0 print:p-0">
        <div className="text-center">
          <p className="text-[15px] font-bold">บันทึกภายใน</p>
          <p className="font-semibold">ขออนุมัติคืนเงินลูกค้า — {typeLabel(r.type)}</p>
          <p className="text-[11px] text-slate-500">เลขที่ {r.id} · วันที่ {dateTh(r.createdAt)}</p>
        </div>
        <table className="w-full text-[12px]"><tbody>
          {[
            ["ผู้ขออนุมัติ", `${r.requester.name} (${r.requester.email})`], ["สังกัด", r.requester.unit], ["กลุ่มงาน", groupLabel(r.group)],
            [r.group === "roof" ? "Project / SO" : "Project", r.group === "roof" ? `${r.projectNo || "-"} / ${r.soNo || "-"}` : r.projectNo || "-"], ["ใบเสร็จ", r.receiptNo], ["ลูกค้า", `${r.cust.name} (${fmtTaxId(r.cust.taxId)})`],
            ["ยอดที่ลูกค้าชำระ", baht(r.paidAmount)], ["จำนวนเงินที่ขอคืน", baht(r.refundAmount)], ["สาเหตุการคืนเงิน", r.reason + (r.cancelDetail ? ` · ${r.cancelDetail}` : "")],
            ["โอนคืนเข้าบัญชี", `${r.bank.bank} ${maskAcc(r.bank.accountNo)} ${r.bank.accountName}`],
          ].map(([k, v]) => (
            <tr key={k} className="border-b border-slate-100"><td className="py-1.5 pr-3 text-slate-500 w-36 align-top">{k}</td><td className="py-1.5">{v}</td></tr>
          ))}
        </tbody></table>
        <div>
          <p className="font-semibold">เอกสารประกอบ</p>
          <ul className="list-disc pl-5">{r.docs.map((d) => <li key={d.key}>{DOC_META[d.key].label}</li>)}</ul>
        </div>
        <div className="grid grid-cols-2 gap-4 pt-4 text-center text-[11.5px]">
          <div><p className="text-slate-500">ผู้ขออนุมัติ</p><p className="font-semibold mt-1">{r.requester.name}</p><p className="text-slate-500">{dateTh(r.createdAt)}</p></div>
          <div><p className="text-slate-500">ผู้อนุมัติ</p>
            {r.approvedAt ? <><p className="font-semibold mt-1 text-emerald-700">✓ อนุมัติในระบบ</p><p className="font-semibold">{r.approver.name}</p><p className="text-slate-500">{timeTh(r.approvedAt)}</p></> : <p className="mt-1 text-amber-700">รออนุมัติ</p>}
          </div>
        </div>
      </div>
      <button type="button" onClick={() => window.print()} className={cn(btn, "w-full bg-slate-900 text-white print:hidden")}><Icon name="print" className="align-[-5px] mr-1" />พิมพ์ / บันทึก PDF</button>
    </>
  );
}
