"use client";
/* คิวของผู้ดูแลแอป: ทีมโย / Admin = เปิด User ; ทีม SSS = กดรับงานจากกองกลางแบบ BOQ (รับทีเดียว 2 แอป Q-Chang) + ตรวจข้อมูลรับค่า Incentive
   Admin เห็นทุกทีม + ภาพรวมพนักงานทุกคน */
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { AccountsViewSwitch } from "@/components/commission/accounts/accounts-view-switch";
import { BaManuals } from "@/components/commission/accounts/ba-manuals";
import { cn } from "@/lib/utils";

type TeamKey = "admin" | "yo" | "sss";
interface App { id: number; key: string; name: string; status: string; username: string | null; days: number; claimedBy: string | null; claimedNick: string | null }
interface Emp { repCode: string; name: string; nickname: string | null; position: string | null; store: string | null; region: string | null; active: boolean; apps: App[]; days: number; claimedNick?: string | null; reg?: { round: number; items: Record<string, { done: boolean; verdict?: string; comment?: string }>; idCopy: boolean; passbook: boolean } }
interface Q { ok: boolean; error?: string; owner: { teams: TeamKey[]; nick: string | null; isAdmin: boolean }; me: string; teams: { admin?: { open: Emp[]; close: Emp[] }; yo?: { open: Emp[]; close: Emp[] }; sss?: { pool: Emp[]; mine: Emp[]; others: Emp[]; review: Emp[]; close: Emp[] } }; people: { userId: string; nick: string }[] }
interface Ov { ok: boolean; apps: { k: string; t: string }[]; employees: { repCode: string; name: string; nickname: string | null; position: string | null; store: string | null; region: string | null; apps: Record<string, { status: string; days: number }>; reg: string | null }[] }
const TEAM_TH: Record<TeamKey, string> = { admin: "Admin", yo: "ทีมโย", sss: "ทีม SSS" };
const TEAM_SUB: Record<TeamKey, string> = { admin: "Retail Comm · App Script", yo: "CRM · Rudy · Speedy · Roof Smart Design", sss: "Q-Chang จองสำรวจ · เช็คสถานะงาน" };
const REG: { k: string; t: string }[] = [{ k: "sign", t: "ลายเซ็น" }, { k: "bank", t: "ข้อมูลบัญชีธนาคาร" }, { k: "idaddr", t: "ที่อยู่ตามบัตรประชาชน" }, { k: "taxaddr", t: "ที่อยู่ที่รับเอกสารหัก ณ ที่จ่าย" }];
const STAGE_TH: Record<string, string> = { todo: "ต้องลงทะเบียน", review: "รอ SSS ตรวจ", fix: "ส่งกลับแก้", approved: "อนุมัติแล้ว" };
const nm = (e: { name: string; nickname: string | null }) => (e.nickname ? `${e.name} (${e.nickname})` : e.name);

function Head({ e, right }: { e: Emp; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold text-slate-900">{nm(e)} <span className="text-[11px] font-normal text-slate-400">{e.repCode}</span></p>
        <p className="text-[11.5px] text-slate-500">{e.store ?? "—"}{e.region ? ` · ภาค${e.region}` : ""}{e.claimedNick ? ` · ผู้รับงาน ${e.claimedNick}` : ""}</p>
      </div>
      {right}
      <Link href={`/app/accounts?rep=${e.repCode}`} className="rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-slate-600 ring-1 ring-slate-200">เช็คลิสต์</Link>
    </div>
  );
}
function Empty({ t }: { t: string }) { return <div className={cn(glass, "py-8 text-center text-[12.5px] text-slate-400")}>{t}</div>; }

export function QueueScreen() {
  const [q, setQ] = useState<Q | null>(null);
  const [ov, setOv] = useState<Ov | null>(null);
  const [err, setErr] = useState("");
  const [flash, setFlash] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [team, setTeam] = useState<TeamKey | "overview" | null>(null);
  const [tab, setTab] = useState("pool");
  const [draft, setDraft] = useState<Record<string, { user: string; secret: string; comment: string }>>({});
  const [dec, setDec] = useState<Record<string, Record<string, { v?: "ok" | "bad"; c: string }>>>({});

  useEffect(() => {
    let stop = false;
    fetch("/api/app-accounts/queue", { cache: "no-store" }).then((r) => r.json()).then((j: Q) => { if (stop) return; if (j.ok) { setQ(j); setErr(""); setTeam((t) => t ?? j.owner.teams.find((x) => x === "sss") ?? j.owner.teams[0]); } else setErr(j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [reload]);
  useEffect(() => {
    if (team !== "overview" || ov) return;
    fetch("/api/app-accounts/overview", { cache: "no-store" }).then((r) => r.json()).then((j: Ov) => j.ok && setOv(j)).catch(() => {});
  }, [team, ov]);
  useEffect(() => { const id = setInterval(() => setReload((n) => n + 1), 20000); return () => clearInterval(id); }, []);

  const act = useCallback(async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/app-accounts/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) setErr(j?.error ?? `HTTP ${r.status}`); else { setFlash(ok); setOv(null); }
    } catch { setErr("บันทึกไม่สำเร็จ"); }
    setBusy(false); setReload((n) => n + 1);
  }, []);

  const teams = q?.owner.teams ?? [];
  const sss = q?.teams.sss;
  const counts = useMemo(() => ({ pool: sss?.pool.length ?? 0, mine: sss?.mine.length ?? 0, review: sss?.review.length ?? 0, others: sss?.others.length ?? 0, close: sss?.close.length ?? 0 }), [sss]);
  if (err && !q) return (<><SalesHeader title="คิวบัญชีแอป" /><p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{err === "forbidden" ? "ไม่มีสิทธิ์ดูหน้านี้ (ต้องเป็นผู้ดูแลแอป)" : err}</p></>);
  if (!q) return (<><SalesHeader title="คิวบัญชีแอป" /><p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p></>);

  const tabBtn = (v: string, label: string, n: number, tone: string) => (
    <button key={v} onClick={() => setTab(v)} className={cn("rounded-full px-3 py-1 text-[12px] font-bold ring-1", tab === v ? `${tone} text-white` : "bg-white text-slate-600 ring-slate-200")}>{label} ({n})</button>
  );

  /* ฟอร์มเปิด User ต่อแอป */
  const appForm = (e: Emp, a: App, closing?: boolean) => {
    const dk = `${e.repCode}-${a.key}`, d = draft[dk] ?? { user: "", secret: "", comment: "" };
    const set = (p: Partial<typeof d>) => setDraft((s) => ({ ...s, [dk]: { ...d, ...p } }));
    if (closing) return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[12px] text-slate-600">{a.name} · User: <b className="font-mono">{a.username}</b> · พนักงานพักงาน ให้ปิด/ถอนสิทธิ์</p>
        <button disabled={busy} onClick={() => act({ action: "close_done", repCode: e.repCode, key: a.key }, `บันทึกว่าปิด User ${a.name} ของ ${e.nickname ?? e.name} แล้ว`)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-[12px] font-bold text-white">ปิด User แล้ว</button>
      </div>
    );
    return (
      <div className="mt-2.5 rounded-xl bg-slate-50 p-2.5">
        <p className="mb-1.5 text-[12.5px] font-bold text-slate-800">{a.name}{a.days >= 3 && <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">ค้าง {a.days} วัน</span>}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={d.user} onChange={(ev) => set({ user: ev.target.value })} placeholder="User ที่เปิดให้ * (เก็บถาวร)" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]" />
          <input value={d.secret} onChange={(ev) => set({ secret: ev.target.value })} placeholder="รหัสชั่วคราว / วิธี login (ถ้ามี) · ส่งเป็นกล่องข้อความ" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]" />
          <label className="sm:col-span-2">
            <span className="mb-1 flex items-center gap-1 text-[11.5px] font-bold text-slate-700"><Icon name="chat" style={{ fontSize: 15 }} />Comment ถึงพนักงาน <span className="font-normal text-slate-400">(ไม่บังคับ · พนักงานเห็นในการ์ดของแอปนี้ตลอด)</span></span>
            <textarea value={d.comment} onChange={(ev) => set({ comment: ev.target.value })} rows={2} placeholder={`ขั้นตอน/ข้อควรระวังในการใช้ ${a.name} · ติดต่อใครถ้า login ไม่ได้`} className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]" />
          </label>
        </div>
        <p className="mt-1 text-[10.5px] text-slate-400">ระบบเก็บเฉพาะ User ถาวร · ช่องรหัสชั่วคราวเข้ารหัส พนักงานเปิดดูได้ครั้งเดียวและหายใน 48 ชั่วโมง · Comment ไม่ใช่ความลับ ห้ามใส่รหัสผ่าน</p>
        <div className="mt-2 flex gap-2">
          <button disabled={busy || !d.user.trim()} onClick={() => act({ action: "done", repCode: e.repCode, key: a.key, username: d.user, secret: d.secret, comment: d.comment }, `ส่ง User ของ ${a.name} ให้ ${e.nickname ?? e.name} แล้ว`)} className="flex-1 rounded-lg bg-emerald-600 py-2 text-[13px] font-bold text-white disabled:opacity-40">เปิด User แล้ว · ส่งให้พนักงาน</button>
          <button disabled={busy} onClick={() => { if (window.confirm(`ทำเครื่องหมาย “ไม่ต้องใช้” ${a.name} ของ ${e.nickname ?? e.name}?`)) act({ action: "na", repCode: e.repCode, key: a.key }, `ทำเครื่องหมายไม่ต้องใช้ ${a.name}`); }} className="rounded-lg bg-white px-3 py-2 text-[12px] font-bold text-slate-600 ring-1 ring-slate-200">ไม่ต้องใช้</button>
        </div>
      </div>
    );
  };
  const reviewBox = (e: Emp) => {
    const reg = e.reg!;
    const d = dec[e.repCode] ?? {};
    const pend = REG.filter((i) => reg.items[i.k]?.verdict !== "ok");
    const set = (k: string, p: Partial<{ v: "ok" | "bad"; c: string }>) => setDec((s) => ({ ...s, [e.repCode]: { ...(s[e.repCode] ?? {}), [k]: { ...(s[e.repCode]?.[k] ?? { c: "" }), ...p } } }));
    const complete = pend.every((i) => d[i.k]?.v === "ok" || (d[i.k]?.v === "bad" && (d[i.k]?.c ?? "").trim()));
    const badN = pend.filter((i) => d[i.k]?.v === "bad").length;
    return (
      <div className={cn(glass, "p-3.5")}>
        <Head e={e} right={<a href="https://partner-portal.q-chang.com/login" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11.5px] font-bold text-white"><Icon name="open_in_new" style={{ fontSize: 14 }} />เปิด BA Portal เทียบข้อมูล</a>} />
        <p className="mt-2 text-[11.5px] text-slate-600">ส่งตรวจรอบที่ {reg.round} · SE ยืนยันแนบสำเนาบัตรประชาชนและสำเนาสมุดบัญชีในพอร์ทัลแล้ว · ให้ตรวจข้อมูลจริงในพอร์ทัล</p>
        <ul className="mt-2 space-y-2">
          {REG.map((i) => {
            const locked = reg.items[i.k]?.verdict === "ok", x = d[i.k];
            return (
              <li key={i.k} className={cn("rounded-xl p-2.5 ring-1", locked ? "bg-emerald-50/50 ring-emerald-100" : x?.v === "bad" ? "bg-rose-50/50 ring-rose-200" : x?.v === "ok" ? "bg-emerald-50/50 ring-emerald-200" : "bg-white ring-slate-100")}>
                <div className="flex items-center gap-3">
                  <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md", locked ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400")}><Icon name="check" style={{ fontSize: 16 }} /></span>
                  <div className="min-w-0 flex-1"><p className="text-[12.5px] font-bold text-slate-900">{i.t}</p>{locked && <p className="text-[11px] font-semibold text-emerald-700">ผ่านแล้วในรอบก่อน (ล็อก)</p>}</div>
                  {!locked && (
                    <div className="inline-flex shrink-0 rounded-full bg-slate-100 p-0.5 text-[11.5px] font-bold">
                      <button onClick={() => set(i.k, { v: "ok" })} className={cn("rounded-full px-3 py-1", x?.v === "ok" ? "bg-emerald-600 text-white" : "text-slate-500")}>ผ่าน</button>
                      <button onClick={() => set(i.k, { v: "bad" })} className={cn("rounded-full px-3 py-1", x?.v === "bad" ? "bg-rose-600 text-white" : "text-slate-500")}>ไม่ผ่าน</button>
                    </div>
                  )}
                </div>
                {!locked && x?.v === "bad" && <textarea value={x.c} onChange={(ev) => set(i.k, { c: ev.target.value })} rows={2} placeholder={`Comment ถึง SE: ${i.t} ผิดตรงไหน ต้องแก้อย่างไร (บังคับ)`} className="mt-2 w-full resize-none rounded-lg border border-rose-200 bg-white px-3 py-2 text-[12.5px]" />}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => setDec((s) => ({ ...s, [e.repCode]: Object.fromEntries(pend.map((i) => [i.k, { v: "ok" as const, c: "" }])) }))} className="mt-2.5 w-full rounded-lg bg-white py-2 text-[12.5px] font-bold text-emerald-700 ring-1 ring-emerald-300">ผ่านทั้ง {pend.length} ข้อ (ข้อมูลถูกต้องทั้งหมด)</button>
        <button disabled={!complete || busy} onClick={() => act({ action: "review", repCode: e.repCode, decisions: d }, badN ? `ส่งกลับให้ ${e.nickname ?? e.name} แก้ไข ${badN} ข้อ` : `อนุมัติข้อมูลรับค่า Incentive ของ ${e.nickname ?? e.name}`)} className={cn("mt-1.5 w-full rounded-lg py-2.5 text-[13px] font-bold text-white disabled:opacity-40", badN ? "bg-rose-600" : "bg-emerald-600")}>{badN ? `ส่งกลับให้ SE แก้ (${badN} ข้อ)` : "อนุมัติ · ข้อมูลครบและถูกต้อง"}</button>
        {!complete && <p className="mt-1 text-center text-[11px] text-slate-400">เลือกผ่าน/ไม่ผ่านให้ครบ และใส่ Comment ทุกข้อที่ไม่ผ่าน</p>}
      </div>
    );
  };

  /* ภาพรวม (Admin) */
  const overview = () => {
    if (!ov) return <p className="py-8 text-center text-[12.5px] text-slate-400">กำลังโหลดภาพรวม…</p>;
    const none = ov.employees.filter((e) => Object.values(e.apps).some((a) => a.status === "none")).length;
    const late = ov.employees.filter((e) => Object.values(e.apps).some((a) => a.status === "req" && a.days >= 3)).length;
    return (
      <>
        <div className="mb-2 grid grid-cols-3 gap-2">
          {[{ l: "พนักงานทั้งหมด", n: ov.employees.length }, { l: "มีแอปที่ยังไม่ได้ขอ", n: none }, { l: "ค้างเกิน 3 วัน", n: late }].map((k) => <div key={k.l} className={cn(glass, "p-3")}><p className="text-[11px] text-slate-500">{k.l}</p><p className="text-[22px] font-bold text-slate-800">{k.n}</p></div>)}
        </div>
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-100">
          <table className="w-full min-w-[860px] text-[11.5px]">
            <thead><tr className="border-b border-slate-100 text-left text-[10.5px] text-slate-500"><th className="px-3 py-2">พนักงาน</th>{ov.apps.map((a) => <th key={a.k} className="px-1.5 py-2 text-center">{a.t.replace("Roof Smart Design", "RSD").replace("Q-Chang จองสำรวจ", "QC จอง").replace("Q-Chang เช็คสถานะงาน", "QC สถานะ")}</th>)}<th className="px-2 py-2 text-center">Incentive</th></tr></thead>
            <tbody>
              {ov.employees.map((e) => (
                <tr key={e.repCode} className="border-b border-slate-50">
                  <td className="px-3 py-1.5"><Link href={`/app/accounts?rep=${e.repCode}`} className="font-bold text-slate-900 hover:text-indigo-600">{e.nickname ?? e.name}</Link> <span className="text-slate-400">· {e.position === "se" ? "SE" : e.position === "coach" ? "Coach" : "Area"}</span><p className="text-[10px] text-slate-400">{e.store}</p></td>
                  {ov.apps.map((a) => {
                    const x = e.apps[a.k];
                    return <td key={a.k} className="px-1.5 py-1.5 text-center">{x.status === "done" ? <Icon name="check_circle" className="text-emerald-500" style={{ fontSize: 17 }} /> : x.status === "req" ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-bold", x.days >= 3 ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700")}>{x.days ? `${x.days} ว.` : "รอ"}</span> : x.status === "none" ? <span className="rounded-full border border-dashed border-slate-300 px-1.5 text-[10px] text-slate-400">ยังไม่ขอ</span> : x.status === "close" ? <Icon name="person_off" className="text-rose-500" style={{ fontSize: 17 }} /> : <span className="text-slate-300">–</span>}</td>;
                  })}
                  <td className="px-2 py-1.5 text-center">{e.reg ? <span className="text-[10.5px] font-bold text-slate-600">{STAGE_TH[e.reg]}</span> : <span className="text-slate-300">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  return (
    <>
      <SalesHeader title="คิวบัญชีแอป" right={<AccountsViewSwitch current="queue" />} />
      {err && <p role="alert" className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}
      {flash && <p className="mb-2 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-800">{flash}</p>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {teams.map((t) => (
          <button key={t} onClick={() => { setTeam(t); setTab(t === "sss" ? "pool" : "open"); setFlash(""); }} className={cn("rounded-xl px-3 py-1.5 text-left ring-1", team === t ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200")}>
            <span className="block text-[12.5px] font-bold">{TEAM_TH[t]}</span><span className={cn("block text-[10.5px]", team === t ? "text-white/70" : "text-slate-400")}>{TEAM_SUB[t]}</span>
          </button>
        ))}
        {q.owner.isAdmin && <button onClick={() => { setTeam("overview"); setFlash(""); }} className={cn("rounded-xl px-3 py-1.5 text-left ring-1", team === "overview" ? "bg-violet-600 text-white ring-violet-600" : "bg-white text-slate-700 ring-slate-200")}><span className="block text-[12.5px] font-bold">ภาพรวม</span><span className={cn("block text-[10.5px]", team === "overview" ? "text-white/70" : "text-slate-400")}>พนักงานทุกคน × แอป</span></button>}
      </div>

      {team === "overview" && overview()}
      {team === "overview" && (<><SectionTitle icon="menu_book" title="คู่มือ BA Portal" note="SE เปิดจากขั้นลงทะเบียน Incentive" /><BaManuals admin /></>)}

      {team === "sss" && sss && (
        <>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {tabBtn("pool", "งานใหม่ รอรับ", counts.pool, "bg-amber-600 ring-amber-600")}
            {tabBtn("mine", q.owner.isAdmin ? "งานที่รับแล้ว" : "งานของฉัน", counts.mine, "bg-indigo-600 ring-indigo-600")}
            {tabBtn("review", "ตรวจข้อมูลรับค่า Incentive", counts.review, "bg-sky-600 ring-sky-600")}
            {tabBtn("close", "ขอปิด User", counts.close, "bg-rose-600 ring-rose-600")}
            {!q.owner.isAdmin && tabBtn("others", "คนอื่นรับแล้ว", counts.others, "bg-slate-600 ring-slate-600")}
          </div>
          <div className="space-y-2">
            {tab === "pool" && (<>
              {sss.pool.map((e) => (
                <section key={e.repCode} className={cn(glass, "p-3.5", e.days >= 1 && "ring-1 ring-rose-200")}>
                  <Head e={e} right={e.days >= 1 ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">{e.days >= 3 ? `ค้าง ${e.days} วัน · ` : ""}ไม่มีคนรับ</span> : undefined} />
                  <p className="mt-1.5 text-[12px] text-slate-600">ต้องเปิด User: {e.apps.map((a) => a.name).join(" · ")}</p>
                  {q.owner.isAdmin ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5"><span className="text-[11.5px] font-semibold text-slate-600">มอบหมายให้</span>
                      {q.people.map((p) => <button key={p.userId} disabled={busy} onClick={() => act({ action: "assign", repCode: e.repCode, userId: p.userId }, `มอบหมายงานของ ${e.nickname ?? e.name} ให้ ${p.nick} แล้ว`)} className="rounded-lg bg-violet-600 px-3 py-1.5 text-[12px] font-bold text-white">{p.nick}</button>)}
                      {q.people.length === 0 && <span className="text-[11px] text-slate-400">ยังไม่มีบัญชีผู้ดูแล SSS</span>}
                    </div>
                  ) : (
                    <button disabled={busy} onClick={() => act({ action: "claim", repCode: e.repCode }, `รับงานของ ${e.nickname ?? e.name} แล้ว · ไปที่แท็บ “งานของฉัน”`)} className="mt-2 w-full rounded-lg bg-amber-600 py-2 text-[13px] font-bold text-white disabled:opacity-60">รับงานนี้ (ทั้ง 2 แอป)</button>
                  )}
                </section>
              ))}
              {sss.pool.length === 0 && <Empty t="ไม่มีงานรอรับ 🎉 · ทุกงานมีคนรับแล้ว" />}
            </>)}
            {tab === "mine" && (<>
              {sss.mine.map((e) => (
                <section key={e.repCode} className={cn(glass, "p-3.5")}>
                  <Head e={e} right={<button disabled={busy} onClick={() => act({ action: "release", repCode: e.repCode }, `ปล่อยงานของ ${e.nickname ?? e.name} กลับกองกลางแล้ว`)} className="rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-slate-600 ring-1 ring-slate-200">ปล่อยงาน</button>} />
                  {q.owner.isAdmin && q.people.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><span className="text-[11px] text-slate-500">โอนให้</span>{q.people.map((p) => <button key={p.userId} disabled={busy} onClick={() => act({ action: "assign", repCode: e.repCode, userId: p.userId }, `โอนงานให้ ${p.nick} แล้ว`)} className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200">{p.nick}</button>)}</div>}
                  {e.apps.filter((a) => a.status === "req").map((a) => <Fragment key={a.key}>{appForm(e, a)}</Fragment>)}
                </section>
              ))}
              {sss.mine.length === 0 && <Empty t="ยังไม่มีงานที่คุณรับ · ไปที่แท็บ “งานใหม่ รอรับ” แล้วกดรับงาน" />}
            </>)}
            {tab === "review" && (<>{sss.review.map((e) => <Fragment key={`${e.repCode}-${e.reg?.round}`}>{reviewBox(e)}</Fragment>)}{sss.review.length === 0 && <Empty t="ไม่มีเอกสารรอตรวจ 🎉" />}</>)}
            {tab === "close" && (<>{sss.close.map((e) => <section key={e.repCode} className={cn(glass, "p-3.5")}><Head e={e} />{e.apps.map((a) => <Fragment key={a.key}>{appForm(e, a, true)}</Fragment>)}</section>)}{sss.close.length === 0 && <Empty t="ไม่มีงานปิด User" />}</>)}
            {tab === "others" && (<>{sss.others.map((e) => <section key={e.repCode} className={cn(glass, "p-3")}><p className="text-[12.5px] text-slate-700"><b>{nm(e)}</b> · {e.store} · รับแล้วโดย <b className="text-indigo-700">{e.apps[0]?.claimedNick ?? "—"}</b></p></section>)}{sss.others.length === 0 && <Empty t="ยังไม่มีงานที่คนอื่นรับอยู่" />}</>)}
          </div>
        </>
      )}

      {(team === "admin" || team === "yo") && q.teams[team] && (
        <>
          <div className="mb-2 flex gap-1.5">{tabBtn("open", "ขอเปิด User", q.teams[team]!.open.length, "bg-indigo-600 ring-indigo-600")}{tabBtn("close", "ขอปิด User", q.teams[team]!.close.length, "bg-rose-600 ring-rose-600")}</div>
          <div className="space-y-2">
            {(tab === "close" ? q.teams[team]!.close : q.teams[team]!.open).map((e) => (
              <section key={e.repCode} className={cn(glass, "p-3.5")}><Head e={e} />{e.apps.map((a) => <Fragment key={a.key}>{appForm(e, a, tab === "close")}</Fragment>)}</section>
            ))}
            {(tab === "close" ? q.teams[team]!.close : q.teams[team]!.open).length === 0 && <Empty t="ไม่มีงานค้าง 🎉" />}
          </div>
        </>
      )}
      <SectionTitle icon="info" title="หมายเหตุ" />
      <p className="text-[11.5px] text-slate-500">หน้านี้อัปเดตเองทุก 20 วินาที · งานของทีม SSS ใครกดรับก่อนได้งาน (รับทีเดียวทั้ง 2 แอป) · ผู้รับงานเป็นคนตรวจข้อมูลรับค่า Incentive ต่อ</p>
      <div className="h-6" />
    </>
  );
}
