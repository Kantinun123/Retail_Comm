"use client";
/* สรุปความต้องการสินค้าจากใบเสนอราคา Speedy -> แจ้งทีมวางแผนผลิตทุกวันที่ 11 (/app/quote-plan)
   A = Win + มีวันส่งของ (NEO) · B = Win ยังไม่มีวันส่งของ (ทีมขายระบุเดือน) · C = ยังไม่ Win (เลือกใบหลักต่อ Opp + ส่วนงาน แล้วบอกผล)
   ข้อมูล: /api/quote-plan (qp_* ; sync โดย scripts/sync-quote-plan.mjs) ; บันทึกทุกการกดผ่าน POST /api/quote-plan
   Admin ยืนยันยอดสรุปรอบ -> ใบที่นับได้ถูกตัดยอด ไม่ถูกนับซ้ำรอบหน้า ; Excel 2 ชีต (ข้อมูลสรุป / รายละเอียด) */
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as XLSX from "xlsx";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import {
  addM, answered, counted as countedAt, currentRound, demandOf, effDep, gKey, needsAnswer, oppKey, partT, todoQuotes,
  type Ans, type Dep, type Kind, type Q, type QpData, type QpView, type Result, type Round,
} from "@/lib/commission/quote-plan";

const DEP_T: Record<string, string> = { win: "ผ่านขั้นมัดจำแล้ว (Win)", sys: "จ่ายแล้ว (ระบบ)", store: "จ่ายแล้ว (ร้านแจ้ง)", unpaid: "ยังไม่จ่าย / ไม่ทราบ" };
const depText = (d?: Dep) => (d?.paid ? DEP_T[d.src] : "");
/** ข้อมูลของหน้า (ตั้งค่าครั้งเดียวเมื่อโหลดจาก API ก่อน render) */
let D: QpData = { ok: true, today: "2000-01-01", syncedAt: null, me: { view: "se", rep: null, name: null }, quotes: [], answers: {}, deps: {}, reopened: {}, rounds: [], people: {}, prods: {} };
let STORE_NAME = new Map<string, string>();

const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thM = (k: string) => `${TH_M[+k.slice(5, 7) - 1]} ${String(+k.slice(0, 4) + 543).slice(2)}`;
const thD = (s: string) => `${+s.slice(8, 10)} ${TH_M[+s.slice(5, 7) - 1]} ${String(+s.slice(0, 4) + 543).slice(2)}`;
/** วันเวลาที่ยืนยัน "YYYY-MM-DDTHH:MM" -> "10 ธ.ค. 69 14:32 น." */
const thDT = (s: string) => (s.length > 10 ? `${thD(s)} ${s.slice(11, 16)} น.` : thD(s));
const n0 = (n: number) => Math.round(n).toLocaleString("th-TH");
const baht = (n: number | null | undefined) => (n == null ? "–" : n >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : `฿${Math.round(n / 1e3)}K`);
let CUR = "", MONTHS: string[] = [];
const person = (k: string | null) => (k ? D.people[k]?.n ?? k : "ไม่ระบุ");
const card = "rounded-2xl border border-slate-200/70 bg-white shadow-sm";
const LOSS = ["ลูกค้าเลือกยี่ห้ออื่น", "ราคาสูง", "เลื่อนโครงการ / ยังไม่มีแผน", "ลูกค้าเปรียบเทียบราคาเท่านั้น", "ซื้อที่ร้านอื่น", "อื่น ๆ"];
const ALL_LAYERS = new Set(["A", "B", "C"]);
/* รอบ: ชื่อรอบ = เดือนที่ส่ง ; ปิดรับวันที่ 10 ; ส่งทีมผลิตวันที่ 11 */
let SEND = "", CLOSE = "", RM = "", DAYS_LEFT = 0;
function initData(d: QpData) {
  D = d;
  CUR = d.today.slice(0, 7);
  MONTHS = [0, 1, 2, 3].map((i) => addM(CUR, i));
  RM = currentRound(d.rounds.map((r) => r.month));
  SEND = `${RM}-11`; CLOSE = `${RM}-10`;
  DAYS_LEFT = Math.round((Date.parse(CLOSE) - Date.parse(d.today)) / 864e5);
  STORE_NAME = new Map(d.quotes.filter((q) => q.code).map((q) => [q.code!, q.store ?? q.code!]));
}
type Role = QpView;
const ansBy = (a: Ans) => a.byName ?? person(a.by);
/** ใบนี้จะถูกนับ (และถูกตัดยอด) ในรอบนี้ไหม */
const counted = (q: Q, a?: Ans) => countedAt(q, a, CUR);

/* ---------- ตัวกรอง (เลือกได้หลายค่าทุกอัน ; ว่าง = ทั้งหมด) ---------- */
type FKey = "mod" | "cre" | "sol" | "pkg" | "model" | "prov" | "store" | "dep";
type F = Record<FKey, string[]>;
const F0: F = { mod: [], cre: [], sol: [], pkg: [], model: [], prov: [], store: [], dep: [] };
const matchM = (vals: string[], d: string | null) => !vals.length || (!!d && vals.some((v) => (v.startsWith("y") ? d.startsWith(v.slice(1)) : d.startsWith(v))));
const has = (vals: string[], v: string | null) => !vals.length || vals.includes(v ?? "");
const depKey = (q: Q, dep: Record<string, Dep>) => (dep[q.id]?.paid ? dep[q.id].src : "unpaid");
const applyF = (qs: Q[], f: F, dep: Record<string, Dep>) =>
  qs.filter((q) => matchM(f.mod, q.modified) && matchM(f.cre, q.created) && has(f.sol, q.sol) && has(f.pkg, q.pkg) && has(f.model, q.model) && has(f.prov, q.prov) && has(f.store, q.code) && has(f.dep, depKey(q, dep)));
interface Opt { v: string; t: string; n: number; head?: boolean }
function countOpts(pool: Q[], get: (q: Q) => string | null, label: (v: string) => string = (v) => v): Opt[] {
  const m = new Map<string, number>(); pool.forEach((q) => { const v = get(q); if (v) m.set(v, (m.get(v) ?? 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([v, n]) => ({ v, t: label(v), n }));
}
function monthOpts(pool: Q[], get: (q: Q) => string | null, word: string): Opt[] {
  const ym = new Map<string, number>(), mm = new Map<string, number>();
  pool.forEach((q) => { const d = get(q); if (!d) return; ym.set(d.slice(0, 4), (ym.get(d.slice(0, 4)) ?? 0) + 1); mm.set(d.slice(0, 7), (mm.get(d.slice(0, 7)) ?? 0) + 1); });
  return [...[...ym.entries()].sort().reverse().map(([y, n]) => ({ v: `y${y}`, t: `${word} ทั้งปี ${+y + 543}`, n, head: true })), ...[...mm.entries()].sort().reverse().map(([m, n]) => ({ v: m, t: thM(m), n }))];
}
const FLABEL: Record<FKey, string> = { mod: "Modified", cre: "Created", sol: "Solution", pkg: "Package", model: "โมเดลร้าน", prov: "จังหวัด", store: "ร้าน", dep: "ค่ามัดจำ/ค่าเตรียมการ" };
function optsFor(k: FKey, pool: Q[], dep: Record<string, Dep>): Opt[] {
  if (k === "mod") return monthOpts(pool, (q) => q.modified, "Modified");
  if (k === "cre") return monthOpts(pool, (q) => q.created, "Created");
  if (k === "store") return countOpts(pool, (q) => q.code, (v) => STORE_NAME.get(v) ?? v);
  if (k === "dep") return countOpts(pool, (q) => depKey(q, dep), (v) => DEP_T[v] ?? v);
  return countOpts(pool, (q) => (k === "sol" ? q.sol : k === "pkg" ? q.pkg : k === "model" ? q.model : q.prov));
}

function Multi({ label, opts, value, onChange }: { label: string; opts: Opt[]; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const txt = !value.length ? `${label}: ทั้งหมด` : value.length === 1 ? `${label}: ${opts.find((o) => o.v === value[0])?.t ?? value[0]}` : `${label}: ${value.length} ค่า`;
  const qn = q.trim().toLowerCase();
  const list = opts.filter((o) => !qn || o.t.toLowerCase().includes(qn));
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className={cn("inline-flex max-w-[230px] items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-bold", value.length ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-700")}>
        <span className="truncate">{txt}</span><Icon name="expand_more" style={{ fontSize: 16 }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-40 mt-1 w-[260px] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
            {opts.length > 8 && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ค้น${label}`} className="mb-1.5 w-full rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] outline-none ring-1 ring-slate-200" />}
            <div className="mb-1 flex gap-2 px-1 text-[11px] font-bold"><button onClick={() => onChange(list.filter((o) => !o.head).map((o) => o.v))} className="text-indigo-600">เลือกทั้งหมด</button><button onClick={() => onChange([])} className="text-slate-500">ล้าง</button></div>
            <div className="max-h-64 overflow-y-auto">
              {list.map((o) => (
                <label key={o.v} className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[12px] hover:bg-slate-50", o.head && "font-bold")}>
                  <input type="checkbox" checked={value.includes(o.v)} onChange={() => toggle(o.v)} className="accent-indigo-600" />
                  <span className="min-w-0 flex-1 truncate">{o.t}</span><span className="text-[10.5px] text-slate-400">{n0(o.n)}</span>
                </label>
              ))}
              {!list.length && <p className="p-2 text-center text-[11.5px] text-slate-400">ไม่พบ</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
function FilterBar({ pool, f, setF, dep, keys, children }: { pool: Q[]; f: F; setF: (f: F) => void; dep: Record<string, Dep>; keys: FKey[]; children?: ReactNode }) {
  const any = keys.some((k) => f[k].length);
  return (
    <section className={cn(card, "mb-3 flex flex-wrap items-center gap-2 p-2.5")}>
      {children}
      {keys.map((k) => <Multi key={k} label={FLABEL[k]} opts={optsFor(k, pool, dep)} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}
      {any && <button onClick={() => setF({ ...f, ...Object.fromEntries(keys.map((k) => [k, []])) })} className="text-[11.5px] font-bold text-rose-600">ล้างตัวกรอง</button>}
    </section>
  );
}

async function api(body: Record<string, unknown>) {
  const r = await fetch("/api/quote-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!r.ok || !j.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}
export function QuotePlanScreen() {
  const [data, setData] = useState<QpData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    fetch("/api/quote-plan").then((r) => r.json()).then((j) => { if (!j.ok) setErr(j.error === "forbidden" ? "หน้านี้สำหรับพนักงานขาย / Coach / Area / Admin" : j.error ?? "โหลดไม่สำเร็จ"); else { initData(j as QpData); setData(j as QpData); } }).catch((e) => setErr(String(e)));
  }, [reload]);
  if (err) return <div className="mx-auto max-w-xl p-6 text-center text-[13px] text-rose-600">{err}</div>;
  if (!data) return <div className="mx-auto max-w-xl p-10 text-center text-[13px] text-slate-400">กำลังโหลดใบเสนอราคา…</div>;
  return <QuotePlanInner key={reload} data={data} onReload={() => { setData(null); setReload((x) => x + 1); }} />;
}
function QuotePlanInner({ data, onReload }: { data: QpData; onReload: () => void }) {
  const role: Role = data.me.view;
  const me = data.me.rep;
  const [ans, setAns] = useState<Record<string, Ans>>(data.answers);
  const [dep, setDepS] = useState<Record<string, Dep>>(data.deps);
  const [rounds, setRounds] = useState<Round[]>(data.rounds);
  const [f, setF] = useState<F>(F0);
  const [toast, setToast] = useState<string | null>(null);
  // reopened: ใบที่เคยแจ้งผลิตแล้ว แต่ทีมขายขออัปเดตใหม่ (กลับมาเป็นกำลังแจ้งผลิต) -> id: เดือนรอบเดิม
  const [reopened, setReopened] = useState<Record<string, string>>(data.reopened);
  const stamp = useMemo(() => { const m = new Map(rounds.flatMap((r) => r.ids.map((id) => [id, r.month] as const))); for (const [id, mo] of Object.entries(reopened)) if (m.get(id) === mo) m.delete(id); return m; }, [rounds, reopened]);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const fail = (e: unknown) => { say(`บันทึกไม่สำเร็จ: ${(e as Error).message} · โหลดข้อมูลใหม่`); setTimeout(onReload, 1500); };
  // บันทึกคำตอบ (ใบหลัก + ใบทางเลือกของกลุ่มเดียวกันส่งพร้อมกัน)
  const saveMany = (list: { id: string; a: Partial<Ans> }[]) => {
    setAns((s) => { const n = { ...s }; for (const { id, a } of list) n[id] = { ...a, at: D.today, by: me, byName: data.me.name, stale: false }; return n; });
    api({ action: "answer", items: list.map(({ id, a }) => ({ id, month: a.month ?? null, result: a.result ?? null, reason: a.reason ?? null })) }).catch(fail);
  };
  const setDep = (id: string, paid: boolean) => {
    setDepS((s) => ({ ...s, [id]: { paid, at: D.today, by: data.me.name, src: "store" } }));
    api({ action: "deposit", id, paid }).catch(fail);
  };
  const confirmed = rounds.find((r) => r.month === RM) ?? null;
  // เปิดใบที่เคยแจ้งผลิตให้อัปเดตใหม่: คำตอบเดิมถือว่าต้องยืนยันใหม่ (ไม่ถูกนับซ้ำอัตโนมัติ จนกว่าทีมขายตอบใหม่)
  const reopen = (id: string, from: string) => { setReopened((s) => ({ ...s, [id]: from })); setAns((s) => (s[id] ? { ...s, [id]: { ...s[id], stale: true } } : s)); api({ action: "reopen", id }).catch(fail); };
  const nudge = (reps: string[]) => { api({ action: "nudge", reps }).then((j) => say(`ส่งแจ้งเตือนแล้ว ${j.people} คน${j.noAccount ? ` · ยังไม่มีบัญชี ${j.noAccount} คน` : ""}`)).catch((e) => say(`ส่งไม่สำเร็จ: ${(e as Error).message}`)); };
  // ค่าที่ใช้ทั้งหน้าจอ = effDep (Win ประทับอัตโนมัติ) ; state dep เก็บเฉพาะไฟล์มัดจำ + ที่ร้านติ๊ก
  const depE = useMemo(() => { const m: Record<string, Dep> = {}; for (const q of D.quotes) { const d = effDep(q, dep[q.id]); if (d) m[q.id] = d; } return m; }, [dep]);
  const ctx: Ctx = { ans, dep: depE, stamp, rounds, f, setF, say, reopened, reopen, nudge };
  const keyRole = role === "se" || role === "coach";
  const pendingAll = D.quotes.filter((q) => !stamp.has(q.id));

  const doConfirm = () => {
    const ids = pendingAll.filter((q) => counted(q, ans[q.id])).map((q) => q.id);
    if (!window.confirm(`ยืนยันยอดสรุปรอบ ${thM(RM)} · ตัดยอด ${n0(ids.length)} ใบ ?\nใบที่ยืนยันแล้วจะไม่ถูกนับซ้ำรอบหน้า`)) return;
    api({ action: "confirm", month: RM }).then((j) => {
      const t = new Date(j.at), at = `${D.today}T${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
      const reo = Object.fromEntries(Object.entries(reopened).filter(([id]) => ids.includes(id)));
      setRounds((r) => [...r, { month: RM, at, by: data.me.name ?? "Admin", ids, snap: Object.fromEntries(ids.filter((id) => ans[id]).map((id) => [id, ans[id]])), reo }]);
      setReopened((s) => Object.fromEntries(Object.entries(s).filter(([id]) => !ids.includes(id))));
      say(`ยืนยันยอดสรุปรอบ ${thM(RM)} · ตัดยอด ${n0(j.count)} ใบ · ที่เหลือคงค้างไปรอบหน้า`);
    }).catch(fail);
  };
  const undo = () => { if (window.confirm(`ยกเลิกการสรุปรอบ ${thM(RM)} ? ใบจะกลับไปเป็นกำลังแจ้งผลิต`)) api({ action: "undo", month: RM }).then(() => { say("ยกเลิกการสรุปรอบแล้ว"); onReload(); }).catch(fail); };

  return (
    <div className="min-h-screen bg-[#f6f5f8] pb-16">
      <div className="mx-auto max-w-6xl px-3 pt-4 md:px-5">
        <div className="mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[20px] font-bold text-slate-900">ใบเสนอราคาแจ้งแผนผลิต</h1>
            <Link href="/app/quote-plan/search" className="ml-auto inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[12.5px] font-bold text-indigo-700 ring-1 ring-indigo-200 hover:ring-indigo-400"><Icon name="manage_search" style={{ fontSize: 17 }} />ค้นหาตามสินค้า (กลุ่ม / รุ่น / สี)</Link>
          </div>
          <p className="text-[12px] text-slate-500">ใบเสนอราคา Speedy (งานหลังคา) · ส่งทีมวางแผนผลิตทุกวันที่ 11 · ใบที่แจ้งผลิตแล้วจะถูกตัดออก เหลือเฉพาะใบคงค้างให้รอบถัดไป{D.syncedAt ? ` · ข้อมูลใบเสนอราคา ณ ${thDT(new Date(Date.parse(D.syncedAt) + 7 * 3600e3).toISOString().slice(0, 16))}` : ""}</p>
        </div>
        <CycleBanner confirmed={confirmed} pending={pendingAll} ans={ans} />
        {keyRole && <KeyIn role={role as "se" | "coach"} ctx={ctx} me={me} saveMany={saveMany} setDep={setDep} />}
        {(role === "area" || role === "head") && <Track role={role} ctx={ctx} />}
        {role === "admin" && <Admin ctx={{ ...ctx, confirm: doConfirm }} confirmed={confirmed} onUndo={undo} />}
      </div>
      {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-xl">{toast}</div>}
    </div>
  );
}
interface Ctx { ans: Record<string, Ans>; dep: Record<string, Dep>; stamp: Map<string, string>; rounds: Round[]; f: F; setF: (f: F) => void; say: (t: string) => void; confirm?: () => void; reopened: Record<string, string>; reopen: (id: string, from: string) => void; nudge: (reps: string[]) => void }

function CycleBanner({ confirmed, pending, ans }: { confirmed: Round | null; pending: Q[]; ans: Record<string, Ans> }) {
  const need = pending.filter(needsAnswer), done = need.length - todoQuotes(pending, ans, () => false).length, pct = need.length ? Math.round((done / need.length) * 100) : 100;
  const steps = [{ t: "ทุกจันทร์ 08:30", s: "แจ้งเตือนทีมขาย + Coach" }, { t: "Area / Admin ติดตาม", s: "ใครยังค้าง กดแจ้งเตือนรายคน" }, { t: `ปิดรับ ${thD(CLOSE)}`, s: "Admin ยืนยันยอดสรุป (บันทึกวัน-เวลา) = ตัดยอด" }, { t: `ส่ง ${thD(SEND)}`, s: "Excel ให้ทีมวางแผนผลิต" }];
  return (
    <section className="mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-4 text-white">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div><p className="text-[12px] text-white/80">รอบแจ้งผลิต {thM(RM)}</p><p className="text-[22px] font-bold leading-tight">ส่ง {thD(SEND)} {confirmed ? `· สรุปแล้ว ${n0(confirmed.ids.length)} ใบ` : DAYS_LEFT >= 0 ? `· ปิดรับอีก ${DAYS_LEFT} วัน` : "· เปิดรับจนกว่า Admin ยืนยันยอด"}</p></div>
        <div className="min-w-[220px] flex-1">
          <div className="flex justify-between text-[12px] text-white/85"><span>ใบคงค้างที่ทีมขายอัปเดตแล้ว {n0(done)} / {n0(need.length)} ใบ</span><b>{pct}%</b></div>
          <div className="mt-1 h-2 rounded-full bg-white/25"><div className="h-2 rounded-full bg-white" style={{ width: `${pct}%` }} /></div>
        </div>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-4">
        {steps.map((s, i) => <li key={s.t} className="rounded-xl bg-white/12 px-3 py-2 ring-1 ring-white/20"><p className="text-[11px] text-white/70">ขั้น {i + 1}</p><p className="text-[12.5px] font-bold">{s.t}</p><p className="text-[11px] text-white/80">{s.s}</p></li>)}
      </ol>
    </section>
  );
}

/* ---------- ชิ้นส่วนแสดงใบ ---------- */
function mainTile(q: Q) {
  const t = q.items.filter(([m]) => D.prods[m]?.cat === "tile").sort((a, b) => b[1] - a[1])[0];
  return t ? `${D.prods[t[0]].n}` : "–";
}
function MonthChips({ value, onPick }: { value?: string; onPick: (m: string) => void }) {
  return <div className="flex flex-wrap gap-1">{MONTHS.map((m) => <button key={m} onClick={() => onPick(m)} className={cn("rounded-lg px-2.5 py-1 text-[11.5px] font-bold ring-1", value === m ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200 hover:ring-indigo-300")}>{thM(m)}</button>)}</div>;
}
/** ค่าเตรียมการ: ระบบ (win_contract_deposit) = อ่านอย่างเดียว ; ร้าน HE = ทีมขาย/Coach ติ๊กเอง */
function DepTag({ q, d, onToggle }: { q: Q; d?: Dep; onToggle?: (paid: boolean) => void }) {
  const lock = (t: string, tip: string) => <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700" title={tip}><Icon name="lock" style={{ fontSize: 11 }} />{t}{d?.at ? ` ${thD(d.at)}` : ""}{d?.amount ? ` · ${baht(d.amount)}` : ""}</span>;
  if (d?.paid && d.src === "win") return lock("ผ่านขั้นมัดจำ/ค่าเตรียมการแล้ว (Win)", d.at ? "Win แล้ว · มีรายการในไฟล์มัดจำ" : "Win แล้ว = ผ่านขั้นมัดจำแล้ว (ประทับอัตโนมัติ แก้ไม่ได้)");
  if (d?.paid && d.src === "sys") return lock("จ่ายค่ามัดจำ/ค่าเตรียมการแล้ว (ระบบ)", "จาก win_contract_deposit · แก้ไม่ได้");
  if (onToggle)
    return <button onClick={() => onToggle(!d?.paid)} className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 text-[10px] font-bold ring-1", d?.paid ? "bg-emerald-500 text-white ring-emerald-500" : "bg-white text-slate-500 ring-slate-300 hover:ring-emerald-400")}><Icon name={d?.paid ? "check_box" : "check_box_outline_blank"} style={{ fontSize: 13 }} />{d?.paid ? `จ่ายค่ามัดจำ/ค่าเตรียมการแล้ว (ร้านแจ้ง ${d.at ? thD(d.at) : ""})` : "ลูกค้าจ่ายค่ามัดจำ/ค่าเตรียมการแล้ว?"}</button>;
  if (d?.paid) return <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700">จ่ายค่ามัดจำ/ค่าเตรียมการแล้ว (ร้านแจ้ง)</span>;
  return null;
}
function QuoteHead({ q, a, d, sent, reo, onDep }: { q: Q; a?: Ans; d?: Dep; sent?: string; reo?: string; onDep?: (paid: boolean) => void }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="text-[13px] text-slate-900">{q.cust}</b>
        {q.part && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-600">{partT(q.part)}</span>}
        {q.kind === "A" && <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700">Win · ส่งของ {q.need ? thD(q.need) : ""} (NEO)</span>}
        {sent && <span className="rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">แจ้งผลิตแล้ว รอบ {thM(sent)}</span>}
        {reo && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">แจ้งซ้ำ · เคยส่งรอบ {thM(reo)} · จะเข้ารอบถัดไปตามคำตอบใหม่</span>}
        {a?.stale && !sent && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">ใบถูกแก้หลังคุณตอบ · ยืนยันใหม่</span>}
        {q.tiles >= 3000 && <span className="rounded-full bg-rose-50 px-1.5 text-[10px] font-bold text-rose-700">งานใหญ่ {n0(q.tiles)} แผ่น</span>}
        <DepTag q={q} d={d} onToggle={onDep} />
      </div>
      <p className="truncate text-[11px] text-slate-500">{q.id}{q.rd ? ` · ${q.rd}` : ""} · {q.store ?? "ไม่ระบุร้าน"} · Created {q.created ? thD(q.created) : "–"} · Modify {thD(q.modified)} · {baht(q.amount)}</p>
      <p className="truncate text-[11px] text-slate-400">{[q.pkg, q.prov && `${q.dist ?? ""} ${q.prov}`.trim()].filter(Boolean).join(" · ")}{q.pkg || q.prov ? " · " : ""}{mainTile(q)}{q.tiles ? ` · ${n0(q.tiles)} แผ่น` : ""} · {q.items.length} รายการ</p>
    </div>
  );
}
interface Draft { main?: string; result?: Result; month?: string; reason?: string }
/** แถบยืนยัน: ร่างยังไม่บันทึก -> ปุ่มยืนยัน / ยกเลิก ; บันทึกแล้ว -> วันที่ + ผู้ตอบ */
function SaveBar({ dirty, ok, saved, hint, onSave, onCancel }: { dirty: boolean; ok: boolean; saved?: Ans; hint: string; onSave: () => void; onCancel: () => void }) {
  if (dirty) return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button disabled={!ok} onClick={onSave} className={cn("inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11.5px] font-bold", ok ? "bg-indigo-600 text-white" : "cursor-not-allowed bg-slate-200 text-slate-400")}><Icon name="check" style={{ fontSize: 14 }} />ยืนยัน</button>
      <button onClick={onCancel} className="rounded-lg px-2 py-1 text-[11.5px] font-bold text-slate-500 ring-1 ring-slate-200">ยกเลิก</button>
      <span className="text-[10.5px] font-semibold text-amber-600">{ok ? "ยังไม่บันทึก" : hint}</span>
    </div>
  );
  if (saved) return <span className="inline-flex items-center gap-1 text-[10.5px] text-emerald-700"><Icon name="check_circle" style={{ fontSize: 13 }} />บันทึกแล้ว {thD(saved.at)} โดย {ansBy(saved)} · เปลี่ยนได้ แล้วกดยืนยันใหม่</span>;
  return <span className="text-[10.5px] text-slate-400">{hint}</span>;
}
const ReopenBtn = ({ onClick }: { onClick: () => void }) => <button onClick={onClick} className="inline-flex items-center gap-0.5 rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-300 hover:bg-amber-50"><Icon name="edit" style={{ fontSize: 13 }} />อัปเดตใบนี้ใหม่</button>;
const SubTabs = <T extends string>({ value, set, opts }: { value: T; set: (v: T) => void; opts: [T, string][] }) => (
  <div className="mb-3 flex rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200 sm:w-fit">
    {opts.map(([k, t]) => <button key={k} onClick={() => set(k)} className={cn("flex-1 rounded-lg px-4 py-2 text-[12.5px] font-bold sm:flex-none", value === k ? "bg-slate-900 text-white" : "text-slate-600")}>{t}</button>)}
  </div>
);

/* ---------- พนักงานขาย / Coach ---------- */
type Tab = "todo" | "done" | "sent" | "all";
const KEY_F: FKey[] = ["mod", "cre", "sol", "pkg", "dep"];
function KeyIn({ role, ctx, me, saveMany, setDep }: { role: "se" | "coach"; ctx: Ctx; me: string | null; saveMany: (list: { id: string; a: Partial<Ans> }[]) => void; setDep: (id: string, paid: boolean) => void }) {
  const { ans, dep, stamp, f, setF, say, rounds, reopened, reopen } = ctx;
  const [ask, setAsk] = useState<Q | null>(null);
  const [view, setView] = useState<"key" | "sum">("key");
  const [tab, setTab] = useState<Tab>("todo");
  const [sec, setSec] = useState<Kind | null>(null);
  const [q, setQ] = useState("");
  const allMine = D.quotes;
  const myStores = new Set(allMine.map((x) => x.code).filter(Boolean));
  const qn = q.trim().toLowerCase();
  // ค้นหาด้วย Quotation No. / Rudy ID / Customer Name = ค้นทุกช่วงวันที่ ไม่สนตัวกรอง
  const base = qn ? allMine.filter((x) => `${x.id} ${x.base} ${x.rd ?? ""} ${x.cust}`.toLowerCase().includes(qn)) : applyF(allMine, role === "coach" ? f : { ...f, model: [], store: [] }, dep);
  const sentOf = (x: Q) => stamp.get(x.id);
  // ยังไม่ Win: ตัดสินทั้งกลุ่ม (Opp + ส่วนงาน) = ตอบแล้วเมื่อมีใบหลักที่ยืนยันผลแล้ว ; ไม่มีใบหลักตั้งต้น ทีมขายเลือกเอง
  const byG = new Map<string, Q[]>(); base.filter((x) => x.kind === "C" && !sentOf(x)).forEach((x) => byG.set(gKey(x), [...(byG.get(gKey(x)) ?? []), x]));
  const savedMain = (k: string) => (byG.get(k) ?? []).find((x) => { const a = ans[x.id]; return !!a && !a.stale && !!a.result && a.result !== "alt"; }) ?? null;
  const gDone = (k: string) => { const m = savedMain(k); return !!m && answered(m, ans[m.id]); };
  const isTodo = (x: Q) => !sentOf(x) && needsAnswer(x) && (x.kind === "C" ? !gDone(gKey(x)) : !answered(x, ans[x.id]));
  const isDone = (x: Q) => !sentOf(x) && (x.kind === "A" || (x.kind === "C" ? gDone(gKey(x)) : answered(x, ans[x.id])));
  // ร่างคำตอบ (ยังไม่บันทึก) ต่อกลุ่ม C / ต่อใบ B ; keep = ที่เพิ่งยืนยัน ให้ค้างในหน้าจนกว่าจะเปลี่ยนแท็บ
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const setDraft = (k: string, d: Partial<Draft>) => setDrafts((s) => ({ ...s, [k]: { ...(s[k] ?? {}), ...d } }));
  const dropDraft = (k: string) => setDrafts((s) => { const n = { ...s }; delete n[k]; return n; });
  const cnt = { todo: base.filter(isTodo).length, done: base.filter(isDone).length, sent: base.filter((x) => !!sentOf(x)).length, all: base.length };
  const pickT = (t: Tab) => (x: Q) => (t === "all" ? true : t === "todo" ? isTodo(x) : t === "sent" ? !!sentOf(x) : isDone(x));
  const pick = pickT(tab);
  const brk = (t: Tab) => { const l = base.filter(pickT(t)); const c = l.filter((x) => x.kind === "C"); return { A: l.filter((x) => x.kind === "A").length, B: l.filter((x) => x.kind === "B").length, C: c.length, Cg: new Set(c.map(oppKey)).size }; };
  const go = (t: Tab, s: Kind | null) => { setTab(t); setSec(s); setKeep(new Set()); };
  const mine = base.filter((x) => pick(x) || keep.has(x.kind === "C" ? gKey(x) : x.id));
  const A = mine.filter((x) => x.kind === "A"), B = mine.filter((x) => x.kind === "B");
  const gm = new Map<string, Q[]>();
  mine.filter((x) => x.kind === "C").forEach((x) => { const k = gKey(x); gm.set(k, [...(gm.get(k) ?? []), x]); });
  // เรียง: Opp เดียวกันอยู่ติดกัน (รอบบน > รอบล่าง > Truss > ไม่ระบุ)
  const PO: Record<string, number> = { upper: 0, lower: 1, truss: 2, roof: 3 };
  const oppSize = new Map<string, number>(); mine.filter((x) => x.kind === "C").forEach((x) => oppSize.set(oppKey(x), (oppSize.get(oppKey(x)) ?? 0) + 1));
  const groups = [...gm.entries()].sort((a, b) => (oppSize.get(oppKey(b[1][0]))! - oppSize.get(oppKey(a[1][0]))!) || oppKey(a[1][0]).localeCompare(oppKey(b[1][0])) || (PO[a[1][0].part ?? "roof"] ?? 9) - (PO[b[1][0].part ?? "roof"] ?? 9));
  const partsOf = new Map<string, Set<string>>(); base.filter((x) => x.kind === "C").forEach((x) => { const k = oppKey(x); partsOf.set(k, new Set([...(partsOf.get(k) ?? []), x.part ?? "roof"])); });
  const stale = base.filter((x) => ans[x.id]?.stale && !sentOf(x)).length;
  const sel = "rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold";
  const onDep = (x: Q) => (paid: boolean) => { setDep(x.id, paid); say(paid ? `บันทึก ${x.cust} · จ่ายค่ามัดจำ/ค่าเตรียมการแล้ว` : `ยกเลิกสถานะค่ามัดจำ/ค่าเตรียมการ ${x.cust}`); };
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {stale > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-bold text-amber-800">ใบถูกแก้หลังตอบ {stale}</span>}
      </div>
      <SubTabs value={view} set={setView} opts={[["key", "อัปเดตใบเสนอราคา"], ["sum", "สรุปที่แจ้งผลิต (ร้านของฉัน)"]]} />
      {view === "sum" ? <RoundSummary quotes={D.quotes.filter((x) => x.code && myStores.has(x.code))} ctx={ctx} mode="store" filterKeys={["mod", "cre", "sol", "pkg", "dep", ...(myStores.size > 1 ? (["store"] as FKey[]) : [])]} cols={role === "coach" ? "area" : "se"} /> : (
        <>
          <FilterBar pool={allMine} f={f} setF={setF} dep={dep} keys={role === "coach" ? ["model", "store", ...KEY_F] : KEY_F}>
            <label className="flex min-w-[240px] flex-1 items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 ring-1 ring-slate-200">
              <Icon name="search" style={{ fontSize: 18 }} className="text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา Quotation No. / Rudy ID / ชื่อลูกค้า" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
              {q && <button onClick={() => setQ("")} className="text-slate-400"><Icon name="close" style={{ fontSize: 16 }} /></button>}
            </label>
          </FilterBar>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {qn && <span className="text-[11.5px] text-slate-500">ผลค้นหา &quot;{q}&quot; · ค้นทุกช่วงวันที่ (ไม่ใช้ตัวกรอง)</span>}
            <span className="ml-auto text-[11px] text-slate-400">ใบที่แจ้งผลิตแล้วแก้คำตอบไม่ได้ (กันนับซ้ำ) · ใบอื่นแก้ได้ทุกเมื่อ</span>
          </div>
          <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {([["todo", "ต้องอัปเดต", "rose"], ["done", "ตอบแล้ว", "emerald"], ["sent", "แจ้งผลิตแล้ว", "indigo"], ["all", "ทั้งหมด", "slate"]] as const).map(([k, t, tone]) => {
              const b = brk(k), on = tab === k;
              const subs: [Kind, string, string][] = [["A", "Win แล้ว มีวันส่งของ", `${b.A} ใบ`], ["B", "Win แล้ว ยังไม่มีวันส่งของ", `${b.B} ใบ`], ["C", "ยังไม่ Win", `${b.Cg} งาน (${b.C} ใบ)`]];
              const ring = { rose: "ring-rose-400 bg-rose-50/60", emerald: "ring-emerald-400 bg-emerald-50/60", indigo: "ring-indigo-400 bg-indigo-50/60", slate: "ring-slate-400 bg-slate-50" }[tone];
              const num = { rose: "text-rose-600", emerald: "text-emerald-600", indigo: "text-indigo-600", slate: "text-slate-800" }[tone];
              return (
                <div key={k} className={cn(card, "overflow-hidden p-0 transition", on && "ring-2", on && ring)}>
                  <button onClick={() => go(k, null)} className="flex w-full items-baseline gap-2 px-3 pb-1 pt-2.5 text-left hover:bg-white/60">
                    <span className="text-[12.5px] font-bold text-slate-700">{t}</span><b className={cn("ml-auto text-[22px] leading-none", num)}>{n0(cnt[k])}</b><span className="text-[11px] text-slate-400">ใบ</span>
                  </button>
                  <div className="px-1.5 pb-1.5">
                    {subs.filter(([s]) => !(k === "todo" && s === "A")).map(([s, st, v]) => (
                      <button key={s} onClick={() => go(k, s)} disabled={v.startsWith("0 ")} className={cn("flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11.5px]", on && sec === s ? "bg-white font-bold text-slate-900 shadow-sm" : "text-slate-600 hover:bg-white/70", v.startsWith("0 ") && "opacity-40")}>
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", s === "A" ? "bg-emerald-500" : s === "B" ? "bg-sky-500" : "bg-violet-500")} /><span className="min-w-0 flex-1 truncate">{st}</span><span className="whitespace-nowrap font-semibold">{v}</span><Icon name="chevron_right" style={{ fontSize: 14 }} className="text-slate-300" />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {sec && <div className="mb-3 flex items-center gap-2 text-[12px]"><span className="rounded-full bg-slate-900 px-2.5 py-1 font-bold text-white">กำลังดู: {sec === "A" ? "Win แล้ว มีวันส่งของ" : sec === "B" ? "Win แล้ว ยังไม่มีวันส่งของ" : "ยังไม่ Win"}</span><button onClick={() => setSec(null)} className="font-bold text-indigo-600">ดูทุกกลุ่มในการ์ดนี้</button></div>}
          {role === "coach" && <p className="mb-3 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/60 px-3 py-2 text-[12px] text-indigo-800">Coach เห็นใบของทุกคนในร้านที่ดูแล ตอบแทนพนักงานได้ (ระบบใช้คำตอบล่าสุด + เก็บประวัติว่าใครตอบ)</p>}

          {A.length > 0 && (!sec || sec === "A") && (
            <>
              <Sec icon="verified" t={`Win แล้ว มีวันส่งของ · ${A.length} ใบ`} note="วันที่มาจาก NEO · ไม่ต้องตอบ" />
              <div className={cn(card, "mb-5 divide-y divide-slate-100")}>
                {A.slice(0, 30).map((x) => <div key={x.id} className="flex flex-wrap items-center gap-3 p-3"><QuoteHead q={x} d={dep[x.id]} sent={sentOf(x)} onDep={onDep(x)} /></div>)}
                {A.length > 30 && <p className="p-3 text-center text-[11.5px] text-slate-400">อีก {A.length - 30} ใบ · ค้นหาด้วยเลขใบเสนอราคา / Rudy ID</p>}
              </div>
            </>
          )}
          {(!sec || sec === "B") && (B.length > 0 || tab === "todo") && <>
            <Sec icon="local_shipping" t={`Win แล้ว แต่ยังไม่มีวันส่งของ · ${B.length} ใบ`} note="เลือกเดือนที่หน้างานต้องการของ" />
            <div className={cn(card, "mb-5 divide-y divide-slate-100")}>
              {B.map((x) => (
                <div key={x.id} className="flex flex-wrap items-center gap-3 p-3">
                  <QuoteHead q={x} a={ans[x.id]} d={dep[x.id]} sent={sentOf(x)} reo={reopened[x.id]} onDep={onDep(x)} />
                  {sentOf(x) ? <div className="flex flex-col items-end gap-1"><span className="text-[11.5px] font-bold text-indigo-700">ส่งของ {ans[x.id]?.month ? thM(ans[x.id].month!) : ""}</span><ReopenBtn onClick={() => setAsk(x)} /></div> : (() => {
                    const sv = ans[x.id] && !ans[x.id].stale ? ans[x.id] : undefined, dr = drafts[x.id], month = dr ? dr.month : sv?.month;
                    const dirty = !!dr && dr.month !== sv?.month;
                    return (
                      <div className="flex flex-col items-start gap-1.5">
                        <MonthChips value={month} onPick={(m) => setDraft(x.id, { month: m })} />
                        <SaveBar dirty={dirty} ok={!!month} saved={sv} hint="เลือกเดือนแล้วกดยืนยัน" onSave={() => { saveMany([{ id: x.id, a: { month } }]); dropDraft(x.id); setKeep((s) => new Set(s).add(x.id)); say(`ยืนยัน ${x.cust} · ส่งของ ${thM(month!)}`); }} onCancel={() => dropDraft(x.id)} />
                      </div>
                    );
                  })()}
                </div>
              ))}
              {!B.length && <p className="p-4 text-center text-[12px] text-slate-400">ไม่มีใบที่ต้องตอบ</p>}
            </div>
          </>}

          {(!sec || sec === "C") && <>
          <Sec icon="request_quote" t={`ยังไม่ Win · ${oppSize.size} งาน (${mine.filter((x) => x.kind === "C").length} ใบ)`} note="1 งานมีหลายใบได้ · เลือกใบหลักส่วนงานละ 1 ใบ (รอบบน / รอบล่าง / Truss นับทุกส่วน) แล้วบอกผล" />
          <div className="space-y-3">
            {groups.slice(0, 40).map(([k, qs]) => {
              const open = qs.filter((x) => !sentOf(x)), svMain = savedMain(k), dr = drafts[k];
              const mainId = dr?.main ?? svMain?.id ?? (open.length === 1 ? open[0].id : null);
              const sameAsSaved = !!svMain && mainId === svMain.id;
              const sv = sameAsSaved ? ans[svMain!.id] : undefined;
              const val = { result: dr && "result" in dr ? dr.result : sv?.result, month: dr && "month" in dr ? dr.month : sv?.month, reason: dr && "reason" in dr ? dr.reason : sv?.reason };
              const ok = !!mainId && !!val.result && (val.result !== "win" || !!val.month);
              const dirty = !!dr && (!sameAsSaved || val.result !== sv?.result || val.month !== sv?.month || val.reason !== sv?.reason);
              const confirm = () => {
                saveMany([...open.filter((o) => o.id !== mainId).map((o) => ({ id: o.id, a: { result: "alt" as Result } })), { id: mainId!, a: { result: val.result, month: val.result === "win" ? val.month : undefined, reason: val.result === "loss" ? val.reason : undefined } }]);
                dropDraft(k); setKeep((s) => new Set(s).add(k));
                say(`ยืนยัน ${qs[0].cust} (${partT(qs[0].part)}) · ${val.result === "win" ? `คาดว่า Win ใช้ของ ${thM(val.month!)}` : val.result === "loss" ? "Loss" : "ยังไม่แน่ใจ"}`);
              };
              return (
                <div key={k} className={cn(card, "overflow-hidden")}>
                  <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                    <Icon name="folder_open" style={{ fontSize: 16 }} /><b className="text-slate-800">{qs[0].opp ? `Opp ${qs[0].opp}` : qs[0].rd ? `Rudy ${qs[0].rd}` : qs[0].base}</b><span className={cn("rounded-full px-2 text-[10.5px] font-bold", qs[0].part && qs[0].part !== "roof" ? "bg-indigo-100 text-indigo-700" : "bg-slate-200 text-slate-600")}>{partT(qs[0].part)}</span><span>· {qs[0].cust} · {qs.length} ใบ</span>{(partsOf.get(oppKey(qs[0]))?.size ?? 0) > 1 && <span className="text-[10.5px] text-indigo-600">งานคู่ · Opp นี้มี {[...partsOf.get(oppKey(qs[0]))!].map(partT).join(" + ")} นับทุกส่วน</span>}
                    {open.length > 1 && <span className={cn("ml-auto", mainId ? "text-slate-400" : "font-bold text-rose-600")}>{mainId ? "ใบอื่นที่ไม่ใช่ใบหลัก = ใบทางเลือก ไม่นับ" : `ขั้น 1: เลือกใบหลัก 1 ใบจาก ${open.length} ใบ`}</span>}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {qs.map((x) => {
                      const a = ans[x.id], isMain = x.id === mainId, sent = sentOf(x);
                      return (
                        <div key={x.id} className={cn("flex flex-wrap items-start gap-3 p-3", mainId && !isMain && open.length > 1 && "bg-slate-50/50", isMain && open.length > 1 && "bg-indigo-50/40")}>
                          {open.length > 1 && !sent && <button onClick={() => setDrafts((s) => ({ ...s, [k]: x.id === svMain?.id ? { main: x.id } : { main: x.id, result: undefined, month: undefined, reason: undefined } }))} title="เลือกเป็นใบหลัก" data-main="1" className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ring-2", isMain ? "bg-indigo-600 ring-indigo-600 text-white" : "bg-white ring-slate-300 hover:ring-indigo-400")}>{isMain && <Icon name="check" style={{ fontSize: 13 }} />}</button>}
                          <QuoteHead q={x} a={a} d={dep[x.id]} sent={sent} reo={reopened[x.id]} onDep={onDep(x)} />
                          {sent ? <div className="flex flex-col items-end gap-1"><span className="text-[11.5px] font-bold text-indigo-700">คาดว่า Win · ใช้ของ {a?.month ? thM(a.month) : ""}</span><ReopenBtn onClick={() => setAsk(x)} /></div> : !mainId ? <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-400 ring-1 ring-slate-200">กดวงกลมเพื่อเลือกเป็นใบหลัก</span> : !isMain ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">ใบทางเลือก · ไม่นับ</span> : (
                            <div className="flex flex-col items-start gap-1.5">
                              {open.length > 1 && <span className="text-[10.5px] font-bold text-indigo-700">ใบหลัก · ขั้น 2: เลือกผล แล้วกดยืนยัน</span>}
                              <div className="flex rounded-xl bg-slate-100 p-0.5">
                                {([["win", "คาดว่า Win"], ["unsure", "ยังไม่แน่ใจ"], ["loss", "Loss"]] as const).map(([r, t]) => (
                                  <button key={r} onClick={() => setDraft(k, { main: mainId, result: r })} className={cn("rounded-lg px-2.5 py-1 text-[11.5px] font-bold", val.result === r ? (r === "win" ? "bg-emerald-500 text-white" : r === "loss" ? "bg-rose-500 text-white" : "bg-amber-400 text-white") : "text-slate-600")}>{t}</button>
                                ))}
                              </div>
                              {val.result === "win" && <div className="flex items-center gap-1.5"><span className="text-[11px] text-slate-500">ใช้ของเดือน</span><MonthChips value={val.month} onPick={(m) => setDraft(k, { main: mainId, month: m })} /></div>}
                              {val.result === "loss" && <select value={val.reason ?? ""} onChange={(e) => setDraft(k, { main: mainId, reason: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11.5px]"><option value="">เหตุผล…</option>{LOSS.map((y) => <option key={y}>{y}</option>)}</select>}
                              <SaveBar dirty={dirty} ok={ok} saved={sv && !sv.stale ? sv : undefined} hint={val.result === "win" && !val.month ? "เลือกเดือนที่ใช้ของ" : "เลือกผลแล้วกดยืนยัน"} onSave={confirm} onCancel={() => dropDraft(k)} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!groups.length && <p className={cn(card, "p-4 text-center text-[12px] text-slate-400")}>ไม่มีใบในแท็บนี้</p>}
          </div>
          </>}
        </>
      )}
      {ask && (() => { const from = stamp.get(ask.id)!, r = rounds.find((x) => x.month === from); return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm" onClick={() => setAsk(null)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 text-amber-600"><Icon name="warning" style={{ fontSize: 26 }} /><p className="text-[16px] font-bold text-slate-900">ใบนี้แจ้งผลิตไปแล้ว</p></div>
            <p className="mt-2 text-[13px] text-slate-700"><b>{ask.cust}</b> · {ask.id}<br />ได้ส่งสรุปแจ้งผลิตไปในรอบ <b>{thM(from)}</b>{r ? ` (ยืนยันยอด ${thDT(r.at)})` : ""} แล้ว</p>
            <ul className="mt-3 list-disc space-y-1 rounded-2xl bg-amber-50 py-3 pl-8 pr-3 text-[12.5px] text-amber-900">
              <li>ถ้าแจ้งซ้ำ ยอดของใบนี้อาจถูกนับซ้ำ ทำให้สั่งผลิตเกิน และสต็อกเหลือมาก</li>
              <li>อัปเดตเฉพาะกรณีที่ข้อมูลเปลี่ยนจริง เช่น เลื่อนเดือนส่งของ ลูกค้ายกเลิก หรือเปลี่ยนสินค้า</li>
              <li>ใบนี้จะกลับมาอยู่ในแท็บ &quot;ต้องอัปเดต&quot; ต้องตอบใหม่อีกครั้ง และ Admin จะเห็นป้าย &quot;แจ้งซ้ำ&quot; ก่อนยืนยันยอดรอบถัดไป</li>
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setAsk(null)} className="rounded-xl bg-white px-4 py-2 text-[12.5px] font-bold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
              <button onClick={() => { reopen(ask.id, from); setTab("todo"); setSec(null); say(`${ask.cust} กลับมาอยู่ในแท็บต้องอัปเดตแล้ว · ตอบใหม่เพื่อแจ้งในรอบถัดไป`); setAsk(null); }} className="rounded-xl bg-amber-500 px-4 py-2 text-[12.5px] font-bold text-white">เข้าใจแล้ว อัปเดตใบนี้</button>
            </div>
          </div>
        </div>
      ); })()}
    </>
  );
}

/* ---------- Area / หัวหน้า Area ---------- */
const MGR_F: FKey[] = ["mod", "cre", "sol", "pkg", "model", "prov", "store", "dep"];
function Track({ role, ctx }: { role: "area" | "head"; ctx: Ctx }) {
  const { ans, dep, stamp, f, setF, nudge } = ctx;
  const [view, setView] = useState<"track" | "sum">("track");
  const pool = D.quotes;
  const fp = applyF(pool, f, dep);
  // ค้าง = ใบที่ทีมขายยังต้องตอบ (ยังไม่ Win ตัดสินทั้งกลุ่ม Opp + ส่วนงาน) ; ใบทางเลือกในกลุ่มที่ตอบแล้ว = ไม่ค้าง
  const left = new Set(todoQuotes(fp, ans, (id) => stamp.has(id)).map((q) => q.id));
  const mine = fp.filter((q) => needsAnswer(q) && !stamp.has(q.id));
  const done = mine.filter((q) => !left.has(q.id)).length;
  return (
    <>
      <SubTabs value={view} set={setView} opts={[["track", "ติดตามการอัปเดต"], ["sum", role === "head" ? "สรุปที่แจ้งผลิต (ทุก Area)" : "สรุปที่แจ้งผลิต (ร้านที่ดูแล)"]]} />
      {view === "sum" ? <RoundSummary quotes={pool} ctx={ctx} mode="store" filterKeys={MGR_F} cols={role} /> : (
        <>
          <FilterBar pool={pool} f={f} setF={setF} dep={dep} keys={MGR_F} />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[12px] font-bold text-indigo-700">ใบคงค้าง อัปเดตแล้ว {n0(done)}/{n0(mine.length)} ใบ · ค้าง {n0(mine.length - done)} ใบ</span>
            <button onClick={() => nudge([...new Set(mine.filter((q) => left.has(q.id) && q.owner).map((q) => q.owner!))])} className="ml-auto inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-[12px] font-bold text-white"><Icon name="campaign" style={{ fontSize: 17 }} />แจ้งเตือนทุกคนที่ยังค้าง</button>
          </div>
          <TrackTree role={role} qs={mine} left={left} nudge={nudge} />
          <p className="mt-2 text-[11px] text-slate-400">นับเฉพาะใบคงค้าง (ยังไม่แจ้งผลิต) · ค้าง = ทุกใบที่ทีมขายยังไม่ตอบ ไม่จำกัดขนาดงาน · ใบที่ไม่รู้คนสร้างส่งให้ Coach ของร้าน</p>
        </>
      )}
    </>
  );
}
interface TNode { key: string; label: string; lv: "area" | "store" | "rep"; who: string | null; need: number; done: number; reps: string[]; kids: TNode[] }
const LV_GET: Record<TNode["lv"], (q: Q) => [string, string, string | null]> = {
  area: (q) => [q.area ?? "-", q.area ? person(q.area) : "ไม่ระบุ Area", q.area],
  store: (q) => [q.code ?? "-", q.store ?? "ไม่ระบุร้าน", null],
  rep: (q) => [q.owner ?? "-", q.owner ? person(q.owner) : "ไม่มีผู้รับผิดชอบ", q.owner],
};
function groupTree(qs: Q[], left: Set<string>, lvs: TNode["lv"][], prefix = ""): TNode[] {
  if (!lvs.length) return [];
  const [lv, ...rest] = lvs;
  const m = new Map<string, Q[]>();
  qs.forEach((q) => { const k = LV_GET[lv](q)[0]; m.set(k, [...(m.get(k) ?? []), q]); });
  return [...m.entries()].map(([k, g]) => {
    const [, label, who] = LV_GET[lv](g[0]);
    const done = g.filter((q) => !left.has(q.id)).length;
    const reps = [...new Set(g.filter((q) => left.has(q.id) && q.owner).map((q) => q.owner!))];
    return { key: `${prefix}/${k}`, label, lv, who, need: g.length, done, reps, kids: groupTree(g, left, rest, `${prefix}/${k}`) };
  }).sort((a, b) => (b.need - b.done) - (a.need - a.done) || a.done / a.need - b.done / b.need);
}
/** ตารางเดียว: Area -> ร้าน -> พนักงาน (หัวหน้า Area) / ร้าน -> พนักงาน (Area) ; กดแถวเพื่อเปิดระดับถัดไป */
function TrackTree({ role, qs, left: leftSet, nudge }: { role: "area" | "head"; qs: Q[]; left: Set<string>; nudge: (reps: string[]) => void }) {
  const tree = groupTree(qs, leftSet, role === "head" ? ["area", "store", "rep"] : ["store", "rep"]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allKeys = (ns: TNode[]): string[] => ns.flatMap((n) => (n.kids.length ? [n.key, ...allKeys(n.kids)] : []));
  const LVT = { area: "Area", store: "ร้าน", rep: "พนักงานขาย" };
  const rows = (ns: TNode[], depth: number): ReactNode[] => ns.flatMap((n) => {
    const p = Math.round((n.done / n.need) * 100), left = n.need - n.done, isOpen = open.has(n.key), can = n.kids.length > 0;
    const tr = (
      <tr key={n.key} onClick={() => can && toggle(n.key)} className={cn("border-t border-slate-100", can && "cursor-pointer hover:bg-slate-50", depth === 0 && "bg-white", depth === 1 && "bg-slate-50/50", depth === 2 && "bg-slate-50")}>
        <td className="py-1.5 pr-2" style={{ paddingLeft: 12 + depth * 22 }}>
          <div className="flex min-w-0 items-center gap-1.5">
            {can ? <Icon name={isOpen ? "expand_more" : "chevron_right"} style={{ fontSize: 17 }} className="shrink-0 text-slate-400" /> : <span className="w-[17px] shrink-0" />}
            <span className={cn("truncate", depth === 0 ? "font-bold text-slate-900" : "font-semibold text-slate-700")}>{n.label}</span>
            <span className="shrink-0 rounded bg-slate-100 px-1 text-[9.5px] font-bold text-slate-500">{LVT[n.lv]}</span>
          </div>
        </td>
        <td className="whitespace-nowrap px-2 text-right">{n0(n.done)}/{n0(n.need)}</td>
        <td className="w-[130px] px-2"><div className="h-1.5 rounded-full bg-slate-100"><div className={cn("h-1.5 rounded-full", p >= 80 ? "bg-emerald-500" : p >= 40 ? "bg-amber-400" : "bg-rose-500")} style={{ width: `${p}%` }} /></div></td>
        <td className="w-[44px] px-1 text-right text-[11px] text-slate-500">{p}%</td>
        <td className={cn("px-2 text-right", left ? "font-bold text-rose-600" : "text-slate-300")}>{left ? n0(left) : "–"}</td>
        <td className="px-2 text-right">{left > 0 && n.reps.length > 0 && <button onClick={(e) => { e.stopPropagation(); nudge(n.reps); }} className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">แจ้งเตือน</button>}</td>
      </tr>
    );
    return [tr, ...(isOpen ? rows(n.kids, depth + 1) : [])];
  });
  return (
    <section className={cn(card, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        <p className="text-[13px] font-bold text-slate-800">{role === "head" ? "Area → ร้าน → พนักงานขาย" : "ร้าน → พนักงานขาย"}</p>
        <span className="text-[11px] text-slate-400">กดแถวเพื่อเปิดดูระดับถัดไป</span>
        <button onClick={() => setOpen(new Set(allKeys(tree)))} className="ml-auto text-[11.5px] font-bold text-indigo-600">ขยายทั้งหมด</button>
        <button onClick={() => setOpen(new Set())} className="text-[11.5px] font-bold text-slate-500">ย่อทั้งหมด</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[12px]">
          <thead className="bg-slate-50 text-[11px] text-slate-500"><tr><th className="px-3 py-1.5 text-left">{role === "head" ? "Area / ร้าน / พนักงานขาย" : "ร้าน / พนักงานขาย"}</th><th className="px-2 text-right">อัปเดตแล้ว</th><th /><th /><th className="px-2 text-right">ค้าง (ใบ)</th><th /></tr></thead>
          <tbody>
            {rows(tree, 0)}
            {!tree.length && <tr><td colSpan={6} className="p-4 text-center text-slate-400">ไม่มีใบคงค้าง</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------- สรุปสั่งผลิต ---------- */
interface Row { key: string; mat: string; n: string; u: string; mto: boolean; cat: string; prov: string; dist: string; m: Record<string, number>; later: number; pending: number; A: number; B: number; C: number }
function buildSummary(scope: Q[], ans: Record<string, Ans>, layers: Set<string>, split = false) {
  const rows = new Map<string, Row>();
  for (const q of scope) {
    const d = demandOf(q, ans[q.id]);
    if (d.layer === "out") continue;
    const ok = d.layer !== "pending" && layers.has(d.layer) && !!d.month && d.month >= CUR;
    const prov = q.prov ?? "ไม่ระบุ", dist = q.dist ?? "ไม่ระบุ";
    for (const [mat, qty] of q.items) {
      const p = D.prods[mat]; if (!p) continue;
      const key = split ? `${mat}|${prov}|${dist}` : mat;
      const r = rows.get(key) ?? { key, mat, n: p.n, u: p.u, mto: p.mto, cat: p.cat, prov: split ? prov : "", dist: split ? dist : "", m: {}, later: 0, pending: 0, A: 0, B: 0, C: 0 };
      if (d.layer === "pending") r.pending += qty;
      else if (ok) { if (MONTHS.includes(d.month!)) r.m[d.month!] = (r.m[d.month!] ?? 0) + qty; else r.later += qty; r[d.layer as "A" | "B" | "C"] += qty; }
      rows.set(key, r);
    }
  }
  return [...rows.values()].filter((r) => sumRow(r) > 0 || r.pending > 0).sort((a, b) => sumRow(b) - sumRow(a) || b.pending - a.pending);
}
const sumRow = (r: Row) => MONTHS.reduce((s, m) => s + (r.m[m] ?? 0), 0) + r.later;

interface XOpt { round?: Round; split: boolean; hideCust: boolean; reo: Record<string, string>; dep: Record<string, Dep> }
/** Excel 2 ชีต: "ข้อมูลสรุป" (= ตาราง mat_code) + "รายละเอียด" (= รายละเอียดแยกรายร้าน, 1 แถว/สินค้า/ใบ)
    ร่าง (ยังไม่ยืนยัน) = ตามตัวกรอง/ชั้นบนหน้าจอ ; ยืนยันแล้ว = ทุกใบของรอบ ; ทุกแถวมีคอลัมน์ "สถานะข้อมูล" */
function exportExcel(scope: Q[], ans: Record<string, Ans>, layers: Set<string>, o: XOpt) {
  const t = new Date(), now = `${t.getDate()} ${TH_M[t.getMonth()]} ${String(t.getFullYear() + 543).slice(2)} ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")} น.`;
  const status = o.round ? `ยืนยันสรุปแล้ว รอบ ${thM(o.round.month)} · ${thDT(o.round.at)} โดย ${o.round.by}` : `ร่าง · ยังไม่ยืนยันสรุป (ดาวน์โหลด ${now}) · ห้ามใช้สั่งผลิต`;
  const wb = XLSX.utils.book_new();
  const sum = buildSummary(scope, ans, layers, o.split).filter((r) => sumRow(r) > 0 || r.pending > 0);
  if (o.split) sum.sort((a, b) => a.prov.localeCompare(b.prov, "th") || a.dist.localeCompare(b.dist, "th") || sumRow(b) - sumRow(a));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sum.map((r) => ({ "สถานะข้อมูล": status, mat_code: r.mat, "ชื่อสินค้า": r.n, "หน่วย": r.u, "สั่งผลิต (MTO)": r.mto ? "ใช่" : "", ...(o.split ? { "จังหวัด": r.prov, "อำเภอ": r.dist } : {}), ...Object.fromEntries(MONTHS.map((m) => [thM(m), Math.round(r.m[m] ?? 0)])), "หลังจากนั้น": Math.round(r.later), "รวม": Math.round(sumRow(r)), "ยังไม่ยืนยัน (ไม่รวม)": Math.round(r.pending) }))), "ข้อมูลสรุป");
  const th = (s: string | null) => s ?? "\uffff";
  const list = (o.round ? scope : scope.filter((q) => counted(q, ans[q.id]))).filter((q) => { const d = demandOf(q, ans[q.id]); return d.layer === "A" || d.layer === "B" || d.layer === "C" ? layers.has(d.layer) : true; })
    .sort((x, y) => th(x.area && person(x.area)).localeCompare(th(y.area && person(y.area)), "th") || th(x.store).localeCompare(th(y.store), "th") || th(x.owner && person(x.owner)).localeCompare(th(y.owner && person(y.owner)), "th") || x.id.localeCompare(y.id));
  const rows = list.flatMap((q) => { const d = demandOf(q, ans[q.id]); return [...q.items].sort((a, b) => b[1] - a[1]).map(([mat, qty]) => ({
    "สถานะข้อมูล": status, Area: q.area ? person(q.area) : "ไม่ระบุ", "ร้าน": q.store ?? "ไม่ระบุร้าน", "พนักงานขาย": q.owner ? person(q.owner) : "ไม่มีผู้รับผิดชอบ", "ใบเสนอราคา": q.id,
    ...(o.hideCust ? {} : { "ลูกค้า": q.cust }), "จังหวัดหน้างาน": q.prov ?? "", "อำเภอหน้างาน": q.dist ?? "", "ส่วนงาน": partT(q.part), "สถานะ": d.layer === "A" ? "Win + วันส่ง" : d.layer === "B" ? "Win · ระบุเดือน" : d.layer === "C" ? "คาดว่า Win" : "", "เดือนส่งของ": d.month ? thM(d.month) : "",
    "ค่ามัดจำ/ค่าเตรียมการ": depText(o.dep[q.id]), "แก้ไขจากรอบ": o.reo[q.id] ? `แจ้งซ้ำ แก้จากรอบ ${thM(o.reo[q.id])}` : "", mat_code: mat, "ชื่อสินค้า": D.prods[mat]?.n ?? "", "หน่วย": D.prods[mat]?.u ?? "", "จำนวน": qty,
  })); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "รายละเอียด");
  const stampT = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}_${String(t.getHours()).padStart(2, "0")}${String(t.getMinutes()).padStart(2, "0")}`;
  XLSX.writeFile(wb, o.round ? `สรุปสั่งผลิต_รอบ_${o.round.month}_ยืนยัน_${o.round.at.replace(/[-:T]/g, "")}.xlsx` : `ร่าง_ยังไม่ยืนยัน_สรุปสั่งผลิต_${stampT}.xlsx`);
}

function SummaryTable({ scope, ans, layers, compact, split, setSplit }: { scope: Q[]; ans: Record<string, Ans>; layers: Set<string>; compact?: boolean; split: boolean; setSplit: (v: boolean) => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"all" | "tile" | "other">("all");
  const rows = useMemo(() => buildSummary(scope, ans, layers, split), [scope, ans, layers, split]);
  const qn = q.trim().toLowerCase();
  const list = rows.filter((r) => (cat === "all" || (cat === "tile" ? r.cat === "tile" : r.cat !== "tile")) && (!qn || `${r.mat} ${r.n} ${r.prov} ${r.dist}`.toLowerCase().includes(qn)));
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-white p-0.5 ring-1 ring-slate-200">{([["all", "ทั้งหมด"], ["tile", "กระเบื้อง"], ["other", "อุปกรณ์ / อื่น ๆ"]] as const).map(([k, t]) => <button key={k} onClick={() => setCat(k)} className={cn("rounded-lg px-3 py-1 text-[11.5px] font-bold", cat === k ? "bg-slate-900 text-white" : "text-slate-600")}>{t}</button>)}</div>
        <div className="flex rounded-xl bg-white p-0.5 ring-1 ring-slate-200">{([[true, "แยกจังหวัด / อำเภอ"], [false, "รวมทุกพื้นที่"]] as const).map(([k, t]) => <button key={t} onClick={() => setSplit(k)} className={cn("rounded-lg px-3 py-1 text-[11.5px] font-bold", split === k ? "bg-indigo-600 text-white" : "text-slate-600")}>{t}</button>)}</div>
        <label className="flex min-w-[200px] flex-1 items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 ring-1 ring-slate-200"><Icon name="search" style={{ fontSize: 17 }} className="text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้น mat_code / ชื่อสินค้า / อำเภอ" className="min-w-0 flex-1 bg-transparent text-[12px] outline-none" /></label>
        <span className="text-[11.5px] text-slate-500">{n0(list.length)} แถว</span>
      </div>
      <div className={cn(card, "overflow-x-auto")}>
        <table className={cn("w-full text-[12px]", split ? "min-w-[1080px]" : "min-w-[860px]")}>
          <thead className="bg-slate-50 text-[11px] text-slate-500">
            <tr><th className="px-3 py-2 text-left">mat_code</th><th className="px-2 text-left">ชื่อสินค้า</th><th className="px-2 text-left">หน่วย</th>{split && <><th className="px-2 text-left">จังหวัด</th><th className="px-2 text-left">อำเภอ</th></>}{MONTHS.map((m) => <th key={m} className="px-2 text-right">{thM(m)}</th>)}<th className="px-2 text-right">หลังจากนั้น</th><th className="px-2 text-right">รวม</th><th className="px-3 text-right text-amber-600">ยังไม่ยืนยัน</th></tr>
          </thead>
          <tbody>
            {list.slice(0, compact ? 12 : 200).map((r) => (
              <tr key={r.key} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] text-slate-600">{r.mat}</td>
                <td className="max-w-[300px] truncate px-2 font-semibold text-slate-800" title={r.n}>{r.n}{r.mto && <span className="ml-1 rounded bg-rose-50 px-1 text-[9.5px] font-bold text-rose-700">สั่งผลิต</span>}</td>
                <td className="px-2 text-slate-500">{r.u}</td>
                {split && <><td className="whitespace-nowrap px-2 text-slate-700">{r.prov}</td><td className="whitespace-nowrap px-2 text-slate-500">{r.dist}</td></>}
                {MONTHS.map((m) => <td key={m} className={cn("px-2 text-right", r.m[m] ? "text-slate-900" : "text-slate-300")}>{r.m[m] ? n0(r.m[m]) : "–"}</td>)}
                <td className={cn("px-2 text-right", r.later ? "text-slate-700" : "text-slate-300")}>{r.later ? n0(r.later) : "–"}</td>
                <td className="px-2 text-right font-bold text-slate-900">{n0(sumRow(r))}</td>
                <td className="px-3 text-right text-amber-600">{r.pending ? n0(r.pending) : "–"}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={12} className="p-4 text-center text-slate-400">ไม่มีรายการ</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] text-slate-400">ตัวเลขในเดือน = จำนวนที่ควรสั่ง (เฉพาะชั้นที่เลือก) · ยังไม่ยืนยัน = ทีมขายยังไม่ตอบ / ไม่แน่ใจ ไม่รวมในยอดสั่ง · ใบทางเลือก + Loss ไม่นับ</p>
    </>
  );
}

function Layers({ layers, setLayers, rows }: { layers: Set<string>; setLayers: (s: Set<string>) => void; rows: Row[] }) {
  const L = [{ k: "A", t: "Win + มีวันส่งของ", s: "ส่งแน่นอน (NEO)", c: "bg-emerald-500" }, { k: "B", t: "Win · ทีมขายระบุเดือน", s: "ยังไม่มีในระบบส่งของ", c: "bg-sky-500" }, { k: "C", t: "คาดว่าจะ Win", s: "ทีมขายยืนยัน + เดือนใช้ของ", c: "bg-violet-500" }] as const;
  return (
    <div className="mb-3 grid gap-2 sm:grid-cols-3">
      {L.map((x) => { const on = layers.has(x.k); return (
        <button key={x.k} onClick={() => { const s = new Set(layers); if (on) s.delete(x.k); else s.add(x.k); setLayers(s); }} className={cn(card, "flex items-center gap-2.5 p-3 text-left transition", !on && "opacity-50")}>
          <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md text-white", on ? x.c : "bg-slate-300")}>{on && <Icon name="check" style={{ fontSize: 14 }} />}</span>
          <div className="min-w-0 flex-1"><p className="text-[12.5px] font-bold text-slate-800">{x.t}</p><p className="text-[11px] text-slate-500">{x.s}</p></div>
          <span className="text-right text-[11px] text-slate-500">กระเบื้อง<b className="block text-[13px] text-slate-900">{n0(rows.filter((r) => r.cat === "tile").reduce((s, r) => s + r[x.k], 0))}</b></span>
        </button>
      ); })}
    </div>
  );
}

/** สรุปตามรอบ: "คงค้าง" = ใบที่ยังไม่แจ้งผลิต (คำตอบปัจจุบัน) ; รอบ X = ใบที่ถูกตัดยอดในรอบนั้น (คำตอบตอนสรุป) */
function RoundSummary({ quotes, ctx, mode, filterKeys, defaultSel = "pending", cols = "store", hideCust = false }: { quotes: Q[]; ctx: Ctx; mode: "full" | "store"; filterKeys: FKey[]; defaultSel?: string; cols?: ListCols; hideCust?: boolean }) {
  const { ans, dep, stamp, rounds, f, setF, say } = ctx;
  const [selRaw, setSel] = useState(defaultSel);
  const [layers, setLayers] = useState(ALL_LAYERS);
  const fq = applyF(quotes, f, dep);
  const rs = [...rounds].sort((a, b) => b.month.localeCompare(a.month)).map((r) => { const s = new Set(r.ids); return { r, n: fq.filter((q) => s.has(q.id)).length }; });
  const sel = selRaw === "pending" || rounds.some((r) => r.month === selRaw) ? selRaw : "pending";
  const round = rounds.find((r) => r.month === sel) ?? null;
  const rIds = new Set(round?.ids ?? []);
  const scope = round ? fq.filter((q) => rIds.has(q.id)) : fq.filter((q) => !stamp.has(q.id));
  const [showDetail, setShowDetail] = useState(false);
  const [split, setSplit] = useState(mode === "full");
  const nReo = scope.filter((q) => ctx.reopened[q.id]).length;
  const a = round ? round.snap : ans;
  const rows = buildSummary(scope, a, layers);
  const list = round ? scope : scope.filter((q) => counted(q, a[q.id]));
  // ไฟล์ส่งทีมผลิต = เฉพาะรอบที่ยืนยันยอดแล้ว (ทุกใบของรอบ ไม่สนตัวกรอง/ชั้นบนหน้าจอ)
  const curR = rounds.find((r) => r.month === RM) ?? null;
  const offR = round ?? (sel === "pending" ? curR : null);
  const download = (r: Round) => { const ids = new Set(r.ids); exportExcel(D.quotes.filter((q) => ids.has(q.id)), r.snap, ALL_LAYERS, { round: r, split, hideCust, reo: r.reo ?? {}, dep }); say(`ดาวน์โหลด Excel รอบ ${thM(r.month)} (ยืนยันสรุปแล้ว ${thDT(r.at)}) · 2 ชีต: ข้อมูลสรุป / รายละเอียด`); };
  const downloadDraft = () => { exportExcel(scope, a, layers, { split, hideCust, reo: ctx.reopened, dep }); say("ดาวน์โหลด Excel (ร่าง · ยังไม่ยืนยันสรุป) ตามตัวกรองบนหน้าจอ"); };
  return (
    <>
      <FilterBar pool={quotes} f={f} setF={setF} dep={dep} keys={filterKeys} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-bold text-slate-600">ดู:</span>
        <button onClick={() => setSel("pending")} className={cn("rounded-xl px-3 py-1.5 text-[12px] font-bold ring-1", sel === "pending" ? "bg-amber-500 text-white ring-amber-500" : "bg-white text-slate-600 ring-slate-200")}>กำลังแจ้งผลิต {n0(fq.filter((q) => !stamp.has(q.id)).length)}</button>
        {rs.map(({ r, n }) => <button key={r.month} onClick={() => setSel(r.month)} className={cn("rounded-xl px-3 py-1.5 text-[12px] font-bold ring-1", sel === r.month ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200")}>แจ้งผลิตแล้ว รอบ {thM(r.month)} · {n0(n)} ใบ</button>)}
        {mode === "full" && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {offR && <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-[12px] font-bold text-emerald-700 ring-1 ring-emerald-200"><Icon name="verified" style={{ fontSize: 16 }} />ยืนยันยอดแล้ว {thDT(offR.at)} · {offR.by}</span>}
            {!offR && ctx.confirm && <button onClick={downloadDraft} className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-[12px] font-bold text-slate-600 ring-1 ring-slate-300"><Icon name="download" style={{ fontSize: 17 }} />Excel (ร่าง)</button>}
            {!offR && ctx.confirm && <button onClick={() => { ctx.confirm!(); setSel(RM); }} className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white"><Icon name="task_alt" style={{ fontSize: 17 }} />ยืนยันยอดสรุปรอบ {thM(RM)}</button>}
            <button disabled={!offR} onClick={() => offR && download(offR)} title={offR ? "" : "ดาวน์โหลดได้หลังยืนยันยอด"} className={cn("inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-bold ring-1", offR ? "bg-white text-indigo-700 ring-indigo-200" : "cursor-not-allowed bg-slate-100 text-slate-400 ring-slate-200")}><Icon name={offR ? "download" : "lock"} style={{ fontSize: 17 }} />Excel{offR ? ` รอบ ${thM(offR.month)}` : ""}</button>
            {!offR && <span className="w-full text-right text-[10.5px] text-slate-400">{ctx.confirm ? "Excel (ร่าง) = ตัวเลขยังเปลี่ยนได้ ห้ามใช้สั่งผลิต · ไฟล์ส่งทีมผลิตดาวน์โหลดได้หลังยืนยันยอด" : `รอ Admin ยืนยันยอดรอบ ${thM(RM)} ก่อนดาวน์โหลด`}</span>}
          </div>
        )}
      </div>
      <p className="mb-2 text-[11.5px] text-slate-500">{round ? `ใบที่ถูกตัดยอดในรอบ ${thM(round.month)} (ยืนยันยอด ${thDT(round.at)} โดย ${round.by}) · ตัวเลขเป็นคำตอบ ณ ตอนสรุป · ใบเหล่านี้ไม่ถูกนับซ้ำในรอบถัดไป` : `ใบที่ยังไม่แจ้งผลิต · ถ้า Admin สรุปตอนนี้ ใบที่นับได้ ${n0(list.length)} ใบจะเข้ารอบ ${thM(RM)} ที่เหลือคงค้างต่อ`}</p>
      {!round && nReo > 0 && <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800 ring-1 ring-amber-200">มีใบที่ทีมขายขอแจ้งซ้ำ {n0(nReo)} ใบ (เคยส่งรอบก่อนแล้ว) · ตรวจในรายละเอียดแยกรายร้านก่อนยืนยันยอด เพื่อไม่ให้ยอดผลิตซ้ำ</p>}
      {mode === "full" && <Layers layers={layers} setLayers={setLayers} rows={rows} />}
      {mode === "store" && <StoreQuoteList list={list} ans={a} dep={dep} sent={!!round} cols={cols} reo={round ? round.reo ?? {} : ctx.reopened} />}
      <SummaryTable scope={scope} ans={a} layers={layers} compact={mode === "full"} split={split} setSplit={setSplit} />
      {mode === "full" && (
        <section className="mt-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name="storefront" style={{ fontSize: 18 }} />รายละเอียดแยกรายร้าน</h2>
            <span className="text-[11px] text-slate-400">ไว้ดูประกอบว่ายอดมาจากร้าน / ใบไหน · ยอดสั่งผลิตใช้ตาราง mat_code ด้านบน</span>
            <button onClick={() => setShowDetail(!showDetail)} className={cn("ml-auto inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-bold ring-1", showDetail ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200")}><Icon name={showDetail ? "visibility_off" : "visibility"} style={{ fontSize: 16 }} />{showDetail ? "ซ่อนรายละเอียด" : `แสดงรายละเอียด (${n0(list.length)} ใบ)`}</button>
          </div>
          {showDetail && <StoreQuoteList title={round ? `ใบที่แจ้งผลิตแล้ว รอบ ${thM(round.month)}` : "ใบที่จะเข้ารอบนี้"} list={list.filter((q) => { const d = demandOf(q, a[q.id]); return d.layer === "A" || d.layer === "B" || d.layer === "C" ? layers.has(d.layer) : true; })} ans={a} dep={dep} sent={!!round} cols={cols} hideCust={hideCust} reo={round ? round.reo ?? {} : ctx.reopened} />}
        </section>
      )}
    </>
  );
}
/** ลำดับคอลัมน์: se = ร้าน -> ใบ ; area (Area / Coach) = ร้าน -> พนักงานขาย -> ใบ ; head = Area -> ร้าน -> พนักงานขาย -> ใบ */
type ListCols = "store" | "se" | "area" | "head";
function StoreQuoteList({ list, ans, dep, sent, cols = "store", hideCust = false, reo = {}, title }: { list: Q[]; ans: Record<string, Ans>; dep: Record<string, Dep>; sent: boolean; cols?: ListCols; hideCust?: boolean; reo?: Record<string, string>; title?: string }) {
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const lead = cols !== "store", showRep = cols === "area" || cols === "head";
  const th = (s: string | null) => s ?? "\uffff";
  const sorted = !lead ? list : [...list].sort((x, y) => (cols === "head" ? th(x.area && person(x.area)).localeCompare(th(y.area && person(y.area)), "th") : 0) || th(x.store).localeCompare(th(y.store), "th") || th(x.owner && person(x.owner)).localeCompare(th(y.owner && person(y.owner)), "th") || x.id.localeCompare(y.id));
  const show = more ? sorted : sorted.slice(0, 12);
  const tiles = list.reduce((s, q) => s + q.tiles, 0);
  const nCol = 9 + (cols === "head" ? 1 : 0) + (showRep ? 1 : 0) + (hideCust ? -1 : 0);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = show.length > 0 && show.every((q) => open.has(q.id));
  return (
    <section className={cn(card, "mb-3 overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        <p className="text-[13px] font-bold text-slate-800">{title ?? (sent ? "ใบที่แจ้งผลิตแล้ว" : "ใบที่จะเข้ารอบนี้")} · {n0(list.length)} ใบ · {n0(new Set(list.map((q) => q.code ?? "-")).size)} ร้าน · กระเบื้อง {n0(tiles)} แผ่น</p>
        <button onClick={() => setOpen(allOpen ? new Set() : new Set(show.map((q) => q.id)))} className="ml-auto text-[11.5px] font-bold text-indigo-600">{allOpen ? "ซ่อนรายการสินค้าทุกใบ" : "แสดงรายการสินค้าทุกใบ"}</button>
      </div>
      <div className="overflow-x-auto">
        <table className={cn("w-full text-[12px]", cols === "head" ? "min-w-[1180px]" : "min-w-[1000px]")}>
          <thead className="bg-slate-50 text-[11px] text-slate-500"><tr><th className="w-7" />{cols === "head" && <th className="px-2 py-1.5 text-left">Area</th>}{lead && <><th className="px-2 py-1.5 text-left">ร้าน</th>{showRep && <th className="px-2 text-left">พนักงานขาย</th>}</>}<th className="px-2 py-1.5 text-left">ใบเสนอราคา</th>{!hideCust && <th className="px-2 text-left">ลูกค้า</th>}<th className="px-2 text-left">จังหวัดหน้างาน</th>{!lead && <th className="px-2 text-left">ร้าน</th>}<th className="px-2 text-left">สถานะ</th><th className="px-2 text-left">เดือนส่งของ</th><th className="px-2 text-left">ค่ามัดจำ/ค่าเตรียมการ</th><th className="px-3 text-right">แผ่น</th></tr></thead>
          <tbody>
            {show.flatMap((q) => {
              const d = demandOf(q, ans[q.id]), isOpen = open.has(q.id);
              const row = (
                <tr key={q.id} onClick={() => toggle(q.id)} className={cn("cursor-pointer border-t border-slate-100 hover:bg-slate-50", isOpen && "bg-indigo-50/40")}>
                  <td className="pl-2 text-slate-400"><Icon name={isOpen ? "expand_more" : "chevron_right"} style={{ fontSize: 17 }} /></td>
                  {cols === "head" && <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-slate-800">{q.area ? person(q.area) : "ไม่ระบุ"}</td>}
                  {lead && <><td className={cn("max-w-[220px] truncate px-2 py-1.5 text-slate-800", cols !== "head" && "font-semibold")}>{q.store ?? "ไม่ระบุร้าน"}</td>{showRep && <td className="whitespace-nowrap px-2 text-slate-700">{q.owner ? person(q.owner) : "ไม่มีผู้รับผิดชอบ"}</td>}</>}
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[11px] text-slate-600">{q.id}{reo[q.id] && <span className="ml-1 rounded bg-amber-100 px-1 font-sans text-[9.5px] font-bold text-amber-800">แจ้งซ้ำ · เคยส่งรอบ {thM(reo[q.id])}</span>}</td>
                  {!hideCust && <td className="min-w-[170px] px-2 font-semibold text-slate-800">{q.cust}</td>}
                  <td className="whitespace-nowrap px-2 text-slate-700">{q.prov ? <>{q.prov}{q.dist && <span className="block text-[10.5px] text-slate-400">{q.dist}</span>}</> : "–"}</td>
                  {!lead && <td className="max-w-[200px] truncate px-2 text-slate-600">{q.store ?? "–"}</td>}
                  <td className="whitespace-nowrap px-2">{d.layer === "A" ? "Win + วันส่ง" : d.layer === "B" ? "Win · ระบุเดือน" : d.layer === "C" ? "คาดว่า Win" : "–"}</td>
                  <td className="whitespace-nowrap px-2">{d.month ? thM(d.month) : "–"}</td>
                  <td className="whitespace-nowrap px-2 text-emerald-700">{depText(dep[q.id]) || "–"}</td>
                  <td className="px-3 text-right">{q.tiles ? n0(q.tiles) : "–"}</td>
                </tr>
              );
              if (!isOpen) return [row];
              return [row, (
                <tr key={q.id + "-items"} className="bg-indigo-50/30">
                  <td colSpan={nCol} className="px-3 pb-3 pt-1">
                    <div className="ml-6 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
                      <table className="w-full text-[11.5px]">
                        <thead className="bg-slate-50 text-[10.5px] text-slate-500"><tr><th className="px-3 py-1 text-left">mat_code</th><th className="px-2 text-left">ชื่อสินค้า</th><th className="px-2 text-left">หน่วย</th><th className="px-3 text-right">จำนวน</th></tr></thead>
                        <tbody>
                          {[...q.items].sort((x, y) => y[1] - x[1]).map(([m, n]) => (
                            <tr key={m} className="border-t border-slate-100"><td className="whitespace-nowrap px-3 py-1 font-mono text-[10.5px] text-slate-600">{m}</td><td className="px-2 text-slate-800">{D.prods[m]?.n ?? m}{D.prods[m]?.mto && <span className="ml-1 rounded bg-rose-50 px-1 text-[9px] font-bold text-rose-700">สั่งผลิต</span>}</td><td className="px-2 text-slate-500">{D.prods[m]?.u ?? ""}</td><td className="px-3 text-right font-semibold">{n0(n)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="border-t border-slate-100 px-3 py-1 text-[10.5px] text-slate-400">{q.items.length} รายการ · {[q.pkg, q.prov && `${q.dist ?? ""} ${q.prov}`.trim()].filter(Boolean).join(" · ")} · Created {q.created ? thD(q.created) : "–"} · Modify {thD(q.modified)}</p>
                    </div>
                  </td>
                </tr>
              )];
            })}
            {!list.length && <tr><td colSpan={nCol} className="p-4 text-center text-slate-400">ไม่มีใบ</td></tr>}
          </tbody>
        </table>
      </div>
      {list.length > 12 && <button onClick={() => setMore(!more)} className="w-full border-t border-slate-100 py-2 text-[12px] font-bold text-indigo-600">{more ? "ย่อ" : `ดูทั้งหมด ${n0(list.length)} ใบ`}</button>}
    </section>
  );
}

function Admin({ ctx, confirmed, onUndo }: { ctx: Ctx; confirmed: Round | null; onUndo: () => void }) {
  const { ans, dep, stamp, rounds, say } = ctx;
  const pending = D.quotes.filter((q) => !stamp.has(q.id));
  const need = pending.filter(needsAnswer), done = need.filter((q) => answered(q, ans[q.id])).length;
  const willCut = pending.filter((q) => counted(q, ans[q.id])).length;
  const noOwner = pending.filter((q) => needsAnswer(q) && !q.owner).length;
  const depN = (s: Dep["src"]) => D.quotes.filter((q) => dep[q.id]?.paid && dep[q.id].src === s).length;
  const depWin = depN("win"), depSys = depN("sys"), depStore = depN("store");
  return (
    <>
      <div className="mb-4 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={cn(card, "p-4")}>
          <p className="text-[14px] font-bold text-slate-900">รอบ {thM(RM)} · ส่งทีมผลิต {thD(SEND)}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Stat n={`${Math.round((done / Math.max(1, need.length)) * 100)}%`} t={`ใบคงค้างอัปเดตแล้ว ${done}/${need.length}`} />
            <Stat n={confirmed ? n0(confirmed.ids.length) : n0(willCut)} t={confirmed ? "ตัดยอดแล้วในรอบนี้" : "จะถูกตัดยอดถ้าสรุปตอนนี้"} />
            <Stat n={n0(noOwner)} t="ไม่มีผู้รับผิดชอบ" warn={noOwner > 0} />
            <Stat n={n0(depSys + depStore)} t={`ยังไม่ Win แต่จ่ายมัดจำแล้ว (ระบบ ${depSys} · ร้านแจ้ง ${depStore}) · Win ${n0(depWin)}`} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {!confirmed
              ? <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] font-bold text-amber-800"><Icon name="pending" style={{ fontSize: 17 }} />ยังไม่ยืนยันยอด · ตรวจตารางด้านล่าง แล้วกด &quot;ยืนยันยอดสรุป&quot; ข้างปุ่ม Excel</span>
              : <><span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] font-bold text-emerald-700"><Icon name="verified" style={{ fontSize: 17 }} />ยืนยันยอดแล้ว {thDT(confirmed.at)} โดย {confirmed.by} · ตัดยอด {n0(confirmed.ids.length)} ใบ</span><button onClick={onUndo} className="rounded-xl bg-white px-3 py-2 text-[12px] font-bold text-slate-600 ring-1 ring-slate-200">ยกเลิกการสรุปรอบนี้</button></>}
            <button onClick={() => ctx.nudge([])} className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-2 text-[12.5px] font-bold text-slate-600 ring-1 ring-slate-200"><Icon name="campaign" style={{ fontSize: 17 }} />แจ้งเตือนคนที่ค้าง</button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">ยืนยันยอดสรุป = บันทึกวัน-เวลาที่กด + ใบที่นับได้ (Win + วันส่ง / Win ระบุเดือน / คาดว่า Win + เดือน) ถูกบันทึกว่า &quot;แจ้งผลิตแล้ว รอบ {thM(RM)}&quot; แล้วตัดออกจากรายการคงค้าง · ใบที่ยังไม่ตอบ / ไม่แน่ใจ คงค้างไปรอบหน้า · นับทุกใบไม่สนตัวกรองบนหน้าจอ · ดาวน์โหลด Excel ส่งทีมผลิตได้หลังยืนยันแล้วเท่านั้น</p>
        </section>
        <section className={cn(card, "p-4")}>
          <p className="mb-2 text-[13px] font-bold text-slate-800">รอบที่แจ้งผลิตแล้ว</p>
          <ul className="space-y-2 text-[12px]">
            {[...rounds].sort((a, b) => b.month.localeCompare(a.month)).map((r) => <li key={r.month} className="flex items-center gap-2"><Icon name="description" className="text-slate-400" style={{ fontSize: 17 }} /><span className="flex-1">รอบ {thM(r.month)} · ยืนยัน {thDT(r.at)} · {n0(r.ids.length)} ใบ</span><button onClick={() => exportExcel(D.quotes.filter((q) => r.ids.includes(q.id)), r.snap, ALL_LAYERS, { round: r, split: true, hideCust: false, reo: r.reo ?? {}, dep })} className="font-bold text-indigo-600">Excel</button></li>)}
            {!rounds.length && <li className="text-slate-400">ยังไม่มี</li>}
          </ul>
        </section>
      </div>
      <RoundSummary quotes={D.quotes} ctx={ctx} mode="full" filterKeys={MGR_F} cols="head" />
    </>
  );
}
const Stat = ({ n, t, warn }: { n: string; t: string; warn?: boolean }) => <div className="rounded-xl bg-slate-50 px-2 py-2"><b className={cn("block text-[20px] leading-tight", warn ? "text-rose-600" : "text-slate-900")}>{n}</b><span className="text-[11px] text-slate-500">{t}</span></div>;

const Sec = ({ icon, t, note }: { icon: string; t: string; note?: ReactNode }) => (
  <div className="mb-2 flex flex-wrap items-baseline gap-x-2"><h2 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name={icon} style={{ fontSize: 18 }} />{t}</h2>{note && <span className="text-[11px] text-slate-400">{note}</span>}</div>
);