"use client";
/* Admin: สร้างบัญชีเข้าแอปให้พนักงานที่ยังไม่มีบัญชี (username = รหัสพนักงาน, รหัสชั่วคราวแสดงครั้งเดียว) */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { cn } from "@/lib/utils";

interface Pend { repCode: string; name: string; nickname: string | null; position: string | null; dealerCode: string; store: string; model: string | null; region: string | null; coach: string; area: string }
interface Made { repCode: string; name: string; nickname: string | null; store: string; dealerCode: string; username: string; password: string }
const POS: Record<string, string> = { se: "SE", sale_floor: "Sale floor", store_exec: "ผู้บริหารร้าน", store_mgr: "ผู้จัดการร้าน" };
const LOGIN_URL = "https://retail-comm.vercel.app/";

export function RepAccountsScreen() {
  const [data, setData] = useState<{ pending: Pend[]; total: number; withAccount: number } | null>(null);
  const [err, setErr] = useState("");
  const [reload, setReload] = useState(0);
  const [q, setQ] = useState("");
  const [seOnly, setSeOnly] = useState(true);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made[] | null>(null);
  const [failed, setFailed] = useState<{ repCode: string; error: string }[]>([]);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let stop = false;
    fetch("/api/admin/rep-accounts", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j.ok) { setData(j); setErr(""); } else setErr(j.error === "forbidden" || j.error === "unauthenticated" ? "ต้องเป็น Admin ที่ login ด้วยบัญชีจริง (โหมดเดโมใช้ไม่ได้)" : j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [reload]);

  const rows = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return (data?.pending ?? []).filter((r) => (!seOnly || r.position === "se") && (!kw || `${r.name} ${r.nickname ?? ""} ${r.repCode} ${r.store} ${r.dealerCode} ${r.coach}`.toLowerCase().includes(kw)));
  }, [data, q, seOnly]);
  const allOn = rows.length > 0 && rows.every((r) => sel.has(r.repCode));
  const toggle = (c: string) => setSel((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const toggleAll = () => setSel((s) => { const n = new Set(s); if (allOn) rows.forEach((r) => n.delete(r.repCode)); else rows.forEach((r) => n.add(r.repCode)); return n; });

  async function create() {
    const codes = [...sel].slice(0, 60);
    if (!codes.length || busy) return;
    if (!window.confirm(`สร้างบัญชีให้พนักงาน ${codes.length} คน?\nรหัสชั่วคราวจะแสดงครั้งเดียวในหน้านี้`)) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/admin/rep-accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repCodes: codes }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) setErr(j?.error ?? `HTTP ${r.status}`);
      else { setMade((m) => [...(m ?? []), ...(j.created as Made[])]); setFailed(j.failed ?? []); setSel(new Set()); setReload((n) => n + 1); }
    } catch { setErr("สร้างบัญชีไม่สำเร็จ"); }
    setBusy(false);
  }
  const copy = async (key: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 1500); } catch { /* ไม่รองรับ */ } };
  const msgOf = (m: Made) => `ชื่อผู้ใช้: ${m.username}\nรหัสผ่านชั่วคราว: ${m.password}\nเข้าใช้งาน: ${LOGIN_URL}\n(ระบบจะให้เปลี่ยนรหัสผ่านตอนเข้าครั้งแรก)`;
  function downloadCsv() {
    if (!made) return;
    const coachBy = new Map((data?.pending ?? []).map((p) => [p.repCode, p.coach]));
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const head = ["Coach", "รหัสร้าน", "ชื่อร้าน", "ชื่อ-นามสกุล", "ชื่อเล่น", "ชื่อผู้ใช้", "รหัสผ่านชั่วคราว"];
    const lines = [...made].sort((a, b) => (coachBy.get(a.repCode) ?? "").localeCompare(coachBy.get(b.repCode) ?? "") || a.dealerCode.localeCompare(b.dealerCode)).map((m) => [coachBy.get(m.repCode) ?? "", m.dealerCode, m.store, m.name, m.nickname ?? "", m.username, m.password].map((x) => esc(String(x))).join(","));
    const blob = new Blob(["\uFEFF" + [head.map(esc).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `บัญชีพนักงานใหม่_${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <SalesHeader title="สร้างบัญชีเข้าแอปให้พนักงาน" />
      {err && <p role="alert" className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}

      {made && made.length > 0 && (
        <section className="mb-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
          <p className="text-[13px] font-bold text-amber-900">สร้างบัญชีแล้ว {made.length} คน · รหัสชั่วคราวแสดงครั้งเดียว</p>
          <p className="text-[11.5px] text-amber-800">ปิดหรือรีเฟรชหน้านี้แล้วดูรหัสอีกไม่ได้ (ระบบไม่เก็บ) · ถ้าลืมให้ใช้ปุ่มรีเซ็ตรหัสที่หน้าบัญชีผู้ใช้ · พนักงานต้องเปลี่ยนรหัสตอนเข้าครั้งแรก</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={downloadCsv} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-bold text-white"><Icon name="download" style={{ fontSize: 16 }} />ดาวน์โหลด CSV แยกตาม Coach</button>
            <button onClick={() => copy("all", made.map((m) => `${m.nickname ?? m.name} (${m.store})\n${msgOf(m)}`).join("\n\n"))} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-slate-700 ring-1 ring-slate-300">{copied === "all" ? "คัดลอกแล้ว" : "คัดลอกทั้งหมด"}</button>
            <button onClick={() => { if (window.confirm("ปิดแล้วจะไม่เห็นรหัสอีก ดาวน์โหลด/คัดลอกครบแล้วใช่ไหม?")) { setMade(null); setFailed([]); } }} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-rose-700 ring-1 ring-rose-200">ปิดรายการนี้</button>
          </div>
          <ul className="mt-2 space-y-1">
            {made.map((m) => (
              <li key={m.repCode} className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[12px] ring-1 ring-amber-200">
                <span className="min-w-0 flex-1"><b>{m.nickname ?? m.name}</b> <span className="text-slate-400">· {m.store}</span></span>
                <code className="rounded bg-slate-100 px-1.5 py-0.5">{m.username}</code>
                <code className="rounded bg-slate-100 px-1.5 py-0.5">{m.password}</code>
                <button onClick={() => copy(m.repCode, msgOf(m))} className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">{copied === m.repCode ? "คัดลอกแล้ว" : "คัดลอกข้อความ"}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {failed.length > 0 && <p className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">สร้างไม่สำเร็จ: {failed.map((f) => `${f.repCode} (${f.error})`).join(" · ")}</p>}

      {!data && !err && <p className="py-8 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}
      {data && (
        <>
          <div className="mb-2 grid grid-cols-3 gap-2">
            {[{ l: "พนักงานที่ทำงานอยู่", n: data.total }, { l: "มีบัญชีแล้ว", n: data.withAccount }, { l: "ยังไม่มีบัญชี", n: data.pending.length }].map((k) => <div key={k.l} className={cn(glass, "p-3")}><p className="text-[11px] text-slate-500">{k.l}</p><p className="text-[22px] font-bold text-slate-800">{k.n}</p></div>)}
          </div>
          <SectionTitle icon="person_add" title="พนักงานที่ยังไม่มีบัญชี" note="ชื่อผู้ใช้ = รหัสพนักงาน (เช่น SR0067)" />
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"><Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / รหัส / ร้าน / Coach" className="w-full bg-transparent text-[13px] outline-none" /></label>
            <label className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600"><input type="checkbox" checked={seOnly} onChange={(e) => setSeOnly(e.target.checked)} className="h-4 w-4 accent-indigo-600" />เฉพาะ SE</label>
          </div>
          <div className="mb-2 flex items-center gap-2">
            <button onClick={toggleAll} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-slate-700 ring-1 ring-slate-200">{allOn ? "ยกเลิกเลือกทั้งหมด" : `เลือกทั้งหมด (${rows.length})`}</button>
            <button disabled={!sel.size || busy} onClick={create} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-[12.5px] font-bold text-white disabled:opacity-40">{busy ? "กำลังสร้าง…" : `สร้างบัญชี (${sel.size})`}</button>
            {sel.size > 60 && <span className="text-[11px] text-rose-600">ครั้งละไม่เกิน 60 คน (ระบบจะสร้าง 60 คนแรก)</span>}
          </div>
          <div className="space-y-1.5">
            {rows.map((r) => (
              <label key={r.repCode} className={cn(glass, "flex cursor-pointer items-center gap-3 p-2.5", sel.has(r.repCode) && "ring-2 ring-emerald-400")}>
                <input type="checkbox" checked={sel.has(r.repCode)} onChange={() => toggle(r.repCode)} className="h-4 w-4 accent-emerald-600" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-slate-900">{r.nickname ? `${r.name} (${r.nickname})` : r.name} <span className="text-[11px] font-normal text-slate-400">{r.repCode} · {POS[r.position ?? ""] ?? "พนักงาน"}</span></span>
                  <span className="block truncate text-[11.5px] text-slate-500">{r.store} ({r.dealerCode}){r.region ? ` · ภาค${r.region}` : ""}{r.coach ? ` · Coach ${r.coach}` : ""}</span>
                </span>
              </label>
            ))}
            {rows.length === 0 && <div className={cn(glass, "py-8 text-center text-[12.5px] text-slate-400")}>ไม่มีพนักงานที่ยังไม่มีบัญชีตามตัวกรองนี้</div>}
          </div>
        </>
      )}
      <div className="h-6" />
    </>
  );
}