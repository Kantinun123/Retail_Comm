"use client";
/* จับคู่ชื่อพนักงานขาย (/app/rep-matching) — ยอดขายสินค้า DI / Odoo บันทึกชื่อพนักงานตามระบบ POS ของร้าน
   ซึ่งไม่ตรงกับรายชื่อพนักงานในแอป -> ระบบเสนอคู่ คนยืนยัน (API /api/rep-matching) ; ?d=<รหัสร้าน> เปิดร้านนั้น */
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

type Level = "high" | "mid" | "low";
interface StoreSummary { code: string; name: string; model: string; region: string | null; unmatchedAmount: number; unmatchedNames: number; suggestions: number; people: number; peopleNoSales: number }
interface NameRow { source: string; salesperson: string; amount: number; months: number; last: string; suggestion: { rep: string; level: Level; why: string[] } | null; rejected: string[] }
interface RepRow { rep: string; name: string; nickname: string | null; position: string | null; active: boolean; amount: number; names: { source: string; salesperson: string; amount: number; aliasId: number | null }[] }
interface Decision { id: number; source: string; salesperson: string; rep: string | null; status: "confirmed" | "not_staff" | "rejected"; by: string | null; at: string }
interface Detail { ok: boolean; error?: string; store: { code: string; name: string; model: string; region: string | null }; since: string; reps: RepRow[]; unmatched: NameRow[]; decisions: Decision[] }

const money = (n: number) => (Math.abs(n) >= 1e6 ? `฿${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e3 ? `฿${(n / 1e3).toFixed(0)}K` : `฿${Math.round(n).toLocaleString("th-TH")}`);
const SRC: Record<string, string> = { di: "DI", odoo: "Odoo" };
const LEVEL: Record<Level, { t: string; c: string }> = {
  high: { t: "น่าจะใช่มาก", c: "bg-emerald-50 text-emerald-700" },
  mid: { t: "น่าจะใช่", c: "bg-amber-50 text-amber-700" },
  low: { t: "ไม่แน่ใจ", c: "bg-slate-100 text-slate-600" },
};
const card = "rounded-2xl border border-slate-100 bg-white shadow-sm";
const errText = (e?: string) => (e === "forbidden" ? "หน้านี้สำหรับ Admin / หัวหน้า Area / Area / Coach" : e === "unauthenticated" ? "กรุณาเข้าสู่ระบบ" : e ?? "โหลดไม่สำเร็จ");
const thMonth = (p: string) => (p ? `${["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][+p.slice(5, 7) - 1]} ${(+p.slice(0, 4) + 543) % 100}` : "");

export function RepMatchingScreen() {
  const sp = useSearchParams();
  const d = sp.get("d");
  return d ? <StoreView key={d} code={d} /> : <StoreList />;
}

/* ---------- รายการร้าน ---------- */
function StoreList() {
  const router = useRouter();
  const [data, setData] = useState<{ ok: boolean; error?: string; stores: StoreSummary[] } | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let stop = false;
    fetch("/api/rep-matching").then((r) => r.json()).catch(() => ({ ok: false })).then((x) => { if (!stop) setData(x); });
    return () => { stop = true; };
  }, []);
  // มีร้านเดียวในขอบเขต = เปิดร้านนั้นเลย
  useEffect(() => { if (data?.ok && data.stores.length === 1) router.replace(`/app/rep-matching?d=${data.stores[0].code}`); }, [data, router]);
  if (!data) return <p className="py-16 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>;
  if (!data.ok) return <p className="py-16 text-center text-[12.5px] text-rose-600">{errText(data.error)}</p>;
  const qn = q.trim().toLowerCase();
  const list = data.stores.filter((s) => !qn || `${s.name} ${s.code}`.toLowerCase().includes(qn));
  const tot = data.stores.reduce((a, s) => ({ sug: a.sug + s.suggestions, amt: a.amt + s.unmatchedAmount, no: a.no + s.peopleNoSales }), { sug: 0, amt: 0, no: 0 });
  return (
    <div className="mx-auto w-full max-w-[1100px] px-3 pb-16 pt-3 md:px-5">
      <Header />
      <div className="mb-3 grid grid-cols-3 gap-2">
        <Stat n={tot.sug.toLocaleString("th-TH")} t="คู่ที่ระบบเสนอ รอยืนยัน" tone={tot.sug ? "text-amber-600" : "text-slate-900"} />
        <Stat n={money(tot.amt)} t="ยอดใต้ชื่อที่ยังไม่ผูก (12 เดือน)" />
        <Stat n={tot.no.toLocaleString("th-TH")} t="พนักงานที่ยังไม่มียอดผูกชื่อ" />
      </div>
      <label className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อร้าน หรือรหัสร้าน" className="w-full bg-transparent text-[13px] outline-none" />
      </label>
      <div className="grid gap-2 md:grid-cols-2">
        {list.map((s) => (
          <button key={s.code} onClick={() => router.push(`/app/rep-matching?d=${s.code}`)} className={cn(card, "flex items-center gap-3 p-3 text-left transition hover:-translate-y-0.5")}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-slate-800">{s.name}</p>
              <p className="text-[11px] text-slate-400">{s.code} · {s.model}{s.region ? ` · ${s.region}` : ""}</p>
              <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                {s.suggestions > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">เสนอ {s.suggestions} คู่</span>}
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">ยังไม่ผูก {s.unmatchedNames} ชื่อ · {money(s.unmatchedAmount)}</span>
                <span className={cn("rounded-full px-2 py-0.5", s.peopleNoSales ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{s.peopleNoSales ? `ไม่มียอด ${s.peopleNoSales}/${s.people} คน` : `มียอดครบ ${s.people} คน`}</span>
              </div>
            </div>
            <Icon name="chevron_right" className="text-slate-300" />
          </button>
        ))}
        {!list.length && <p className="text-[12px] text-slate-400">ไม่พบร้าน</p>}
      </div>
    </div>
  );
}

function Header({ back }: { back?: boolean }) {
  const router = useRouter();
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2">
        {back && <button onClick={() => router.push("/app/rep-matching")} className="grid h-8 w-8 place-items-center rounded-full bg-white ring-1 ring-slate-200" aria-label="กลับ"><Icon name="arrow_back" style={{ fontSize: 18 }} /></button>}
        <h1 className="text-[18px] font-bold text-slate-900">จับคู่ชื่อพนักงานขาย</h1>
      </div>
      <p className="mt-0.5 text-[11.5px] text-slate-500">ยอดขายสินค้า (DI / Odoo) บันทึกชื่อตามระบบ POS ของร้าน ซึ่งเขียนไม่ตรงกับรายชื่อพนักงาน · ผูกแล้วพนักงานจะเห็นยอดของตัวเอง (ยอดรวมของร้านไม่เปลี่ยน)</p>
    </div>
  );
}
const Stat = ({ n, t, tone = "text-slate-900" }: { n: string; t: string; tone?: string }) => (
  <div className={cn(card, "px-3 py-2.5")}><b className={cn("block text-[20px] leading-tight", tone)}>{n}</b><span className="text-[11px] text-slate-500">{t}</span></div>
);

/* ---------- ร้านเดียว ---------- */
function StoreView({ code }: { code: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    let stop = false;
    fetch(`/api/rep-matching?dealer=${code}`).then((r) => r.json()).catch(() => ({ ok: false })).then((x) => { if (!stop) setD(x); });
    return () => { stop = true; };
  }, [code, reload]);
  const repName = useMemo(() => new Map((d?.reps ?? []).map((r) => [r.rep, r.nickname ? `${r.name} (${r.nickname})` : r.name])), [d]);
  if (!d) return <p className="py-16 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>;
  if (!d.ok) return <p className="py-16 text-center text-[12.5px] text-rose-600">{errText(d.error)}</p>;

  const send = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key); setMsg(null);
    try {
      const r = await fetch("/api/rep-matching", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealer: code, ...body }) });
      const j = await r.json();
      setMsg(j.ok ? { ok: true, t: `${done}${j.updated ? ` · อัปเดตยอด ${j.updated} แถว` : ""}` } : { ok: false, t: j.error === "view_as_readonly" ? "โหมดดูในฐานะผู้ใช้ แก้ไขไม่ได้" : j.error ?? "บันทึกไม่สำเร็จ" });
      if (j.ok) setReload((n) => n + 1);
    } catch { setMsg({ ok: false, t: "บันทึกไม่สำเร็จ" }); }
    setBusy(null);
  };
  const active = d.reps.filter((r) => r.active);
  const opts = [...active, ...d.reps.filter((r) => !r.active)];
  const sug = d.unmatched.filter((u) => u.suggestion);
  const qn = q.trim().toLowerCase();
  const rest = d.unmatched.filter((u) => !u.suggestion && (!qn || u.salesperson.toLowerCase().includes(qn)));
  const SMALL = 1000;
  const restShown = showAll || qn ? rest : rest.filter((u) => Math.abs(u.amount) >= SMALL).slice(0, 30);
  const k = (u: { source: string; salesperson: string }) => `${u.source}|${u.salesperson}`;
  const decided = d.decisions.filter((x) => x.status !== "confirmed");
  const NameCell = ({ u }: { u: NameRow }) => (
    <div className="min-w-0 flex-1">
      <p className="truncate text-[13px] font-bold text-slate-800">{u.salesperson}</p>
      <p className="text-[11px] text-slate-400">{SRC[u.source] ?? u.source} · {money(u.amount)} · {u.months} เดือน · ล่าสุด {thMonth(u.last)}</p>
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-[1100px] px-3 pb-16 pt-3 md:px-5">
      <Header back />
      <section className={cn(card, "mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 p-3")}>
        <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-bold text-slate-900">{d.store.name}</p><p className="text-[11px] text-slate-400">{d.store.code} · {d.store.model} · ยอดตั้งแต่ {thMonth(d.since)}</p></div>
        <span className="text-[11.5px] text-slate-500">พนักงาน {active.length} คน · ยังไม่ผูก {d.unmatched.length} ชื่อ</span>
      </section>
      {msg && <p className={cn("mb-3 rounded-xl px-3 py-2 text-[12px] font-semibold", msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{msg.t}</p>}

      {/* 1. คู่ที่ระบบเสนอ */}
      <Title icon="auto_awesome" t={`ระบบเสนอ ${sug.length} คู่`} note="ตรวจว่าเป็นคนเดียวกันแล้วกดยืนยัน" />
      <div className={cn(card, "mb-4 divide-y divide-slate-100")}>
        {sug.map((u) => (
          <div key={k(u)} className="flex flex-wrap items-center gap-3 p-3">
            <NameCell u={u} />
            <Icon name="arrow_forward" className="hidden text-slate-300 sm:block" style={{ fontSize: 18 }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-slate-800">{repName.get(u.suggestion!.rep) ?? u.suggestion!.rep}</p>
              <p className="text-[11px]"><span className={cn("mr-1 rounded-full px-1.5 py-0.5 font-bold", LEVEL[u.suggestion!.level].c)}>{LEVEL[u.suggestion!.level].t}</span><span className="text-slate-400">{u.suggestion!.why.join(" · ")}</span></p>
            </div>
            <div className="flex w-full justify-end gap-1.5 sm:w-auto">
              <button disabled={!!busy} onClick={() => send(k(u), { action: "confirm", source: u.source, salesperson: u.salesperson, repCode: u.suggestion!.rep }, `ผูก "${u.salesperson}" กับ ${repName.get(u.suggestion!.rep)} แล้ว`)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">ยืนยัน</button>
              <button disabled={!!busy} onClick={() => send(k(u), { action: "reject", source: u.source, salesperson: u.salesperson, repCode: u.suggestion!.rep }, "บันทึกว่าไม่ใช่คนนี้แล้ว")} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-slate-600 ring-1 ring-slate-200 disabled:opacity-50">ไม่ใช่คนนี้</button>
            </div>
          </div>
        ))}
        {!sug.length && <p className="p-4 text-center text-[12px] text-slate-400">ไม่มีคู่ที่ระบบเสนอ</p>}
      </div>

      {/* 2. ชื่อที่ยังไม่ผูก */}
      <Title icon="person_search" t={`ชื่อที่ยังไม่ผูก ${rest.length} ชื่อ`} note="เลือกพนักงานเอง หรือบอกว่าไม่ใช่พนักงานในรายชื่อ" />
      <label className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อในไฟล์" className="w-full bg-transparent text-[13px] outline-none" />
      </label>
      <div className={cn(card, "mb-1 divide-y divide-slate-100")}>
        {restShown.map((u) => (
          <div key={k(u)} className="flex flex-wrap items-center gap-2 p-3">
            <NameCell u={u} />
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <select value={pick[k(u)] ?? ""} onChange={(e) => setPick({ ...pick, [k(u)]: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] sm:w-52 sm:flex-none">
                <option value="">เลือกพนักงาน…</option>
                {opts.filter((r) => !u.rejected.includes(r.rep)).map((r) => <option key={r.rep} value={r.rep}>{repName.get(r.rep)}{r.active ? "" : " (พักงาน)"}</option>)}
              </select>
              <button disabled={!!busy || !pick[k(u)]} onClick={() => send(k(u), { action: "confirm", source: u.source, salesperson: u.salesperson, repCode: pick[k(u)] }, `ผูก "${u.salesperson}" กับ ${repName.get(pick[k(u)])} แล้ว`)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">ผูก</button>
              <button disabled={!!busy} title="ไม่ใช่พนักงานในรายชื่อ (เช่น แคชเชียร์ / บัญชีกลาง) — ไม่ต้องเสนออีก" onClick={() => send(k(u), { action: "not_staff", source: u.source, salesperson: u.salesperson }, `บันทึกว่า "${u.salesperson}" ไม่ใช่พนักงานในรายชื่อ`)} className="whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 text-[12px] font-bold text-slate-500 ring-1 ring-slate-200 disabled:opacity-50">ไม่ใช่พนักงาน</button>
            </div>
          </div>
        ))}
        {!restShown.length && <p className="p-4 text-center text-[12px] text-slate-400">ไม่มีชื่อที่ยังไม่ผูก</p>}
      </div>
      {!qn && rest.length > restShown.length && <button onClick={() => setShowAll(true)} className="mb-4 text-[12px] font-bold text-indigo-700">แสดงทั้งหมด {rest.length} ชื่อ (รวมยอดต่ำกว่า ฿1,000)</button>}
      <div className="mb-4" />

      {/* 3. พนักงานในร้าน */}
      <Title icon="groups" t="พนักงานในร้าน และชื่อที่ผูกแล้ว" note="ผูกผิดคน: กด 'ไม่ใช่คนนี้' เพื่อเอาออก" />
      <div className="mb-4 grid gap-2 md:grid-cols-2">
        {d.reps.map((r) => (
          <div key={r.rep} className={cn(card, "p-3", !r.active && "opacity-60")}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate text-[13px] font-bold text-slate-800">{repName.get(r.rep)}{!r.active && <span className="ml-1 text-[11px] font-semibold text-slate-400">(พักงาน)</span>}</p>
              <b className={cn("shrink-0 text-[13px]", r.amount ? "text-slate-900" : "text-rose-600")}>{r.amount ? money(r.amount) : "ยังไม่มียอด"}</b>
            </div>
            <ul className="mt-1.5 space-y-1">
              {r.names.map((n) => (
                <li key={k(n)} className="flex items-center gap-2 text-[11.5px]">
                  <span className="min-w-0 flex-1 truncate text-slate-600">{n.salesperson} <span className="text-slate-400">· {SRC[n.source]} · {money(n.amount)}</span></span>
                  {n.aliasId
                    ? <><span className="rounded-full bg-indigo-50 px-1.5 text-[10px] font-bold text-indigo-700">ยืนยันแล้ว</span><button disabled={!!busy} onClick={() => send(`u${n.aliasId}`, { action: "undo", id: n.aliasId }, "ยกเลิกการผูกแล้ว")} className="text-[11px] font-bold text-slate-500 underline disabled:opacity-50">ยกเลิก</button></>
                    : <><span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">ระบบผูกให้</span><button disabled={!!busy} onClick={() => send(k(n), { action: "reject", source: n.source, salesperson: n.salesperson, repCode: r.rep }, `เอา "${n.salesperson}" ออกจาก ${repName.get(r.rep)} แล้ว`)} className="text-[11px] font-bold text-rose-600 underline disabled:opacity-50">ไม่ใช่คนนี้</button></>}
                </li>
              ))}
              {!r.names.length && <li className="text-[11.5px] text-slate-400">ยังไม่มีชื่อในไฟล์ที่ผูกกับคนนี้</li>}
            </ul>
          </div>
        ))}
      </div>

      {/* 4. คำตัดสินอื่น ๆ (ไม่ใช่พนักงาน / ไม่ใช่คนนี้) */}
      {decided.length > 0 && (
        <>
          <Title icon="history" t="บันทึกอื่น ๆ" note="กดยกเลิกเพื่อให้ระบบเสนอใหม่" />
          <div className={cn(card, "divide-y divide-slate-100")}>
            {decided.map((x) => (
              <div key={x.id} className="flex items-center gap-2 px-3 py-2 text-[12px]">
                <span className="min-w-0 flex-1 truncate text-slate-700">{x.salesperson} <span className="text-slate-400">· {SRC[x.source]}</span></span>
                <span className="shrink-0 text-slate-500">{x.status === "not_staff" ? "ไม่ใช่พนักงานในรายชื่อ" : `ไม่ใช่ ${repName.get(x.rep ?? "") ?? x.rep}`}</span>
                <button disabled={!!busy} onClick={() => send(`u${x.id}`, { action: "undo", id: x.id }, "ยกเลิกแล้ว")} className="shrink-0 text-[11px] font-bold text-slate-500 underline disabled:opacity-50">ยกเลิก</button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
const Title = ({ icon, t, note }: { icon: string; t: string; note?: string }) => (
  <div className="mb-2 flex flex-wrap items-baseline gap-x-2"><h2 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name={icon} style={{ fontSize: 18 }} />{t}</h2>{note && <span className="text-[11px] text-slate-400">{note}</span>}</div>
);
