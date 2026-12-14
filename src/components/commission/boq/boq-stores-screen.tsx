"use client";
/* Admin: ร้านที่ขอ BOQ DECAAR ได้ — เปิด/ปิดรายร้าน (เลือกหลายร้านพร้อมกันได้) + ระดับ Focus (L / M = ป้ายเท่านั้น ไม่มีผลกับสิทธิ์) */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import { BoqHeader, card } from "./boq-shared";

interface Store { code: string; name: string; model: string | null; region: string | null; enabled: boolean; focus: string | null; focusYear: string | null; at: string | null; by: string | null; se: number; requests: number }
interface LogRow { code: string; enabled: boolean; at: string; by: string | null }
interface Data { ok: boolean; error?: string; globalOn: boolean; stores: Store[]; log: LogRow[] }
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dt = (iso: string) => { const d = new Date(Date.parse(iso) + 7 * 3600e3); return `${d.getUTCDate()} ${TH_M[d.getUTCMonth()]} ${String(d.getUTCFullYear() + 543).slice(2)} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

export function BoqStoresScreen() {
  const { session, ready } = useSession();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [reload, setReload] = useState(0);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [fm, setFm] = useState(""), [fs, setFs] = useState<"" | "on" | "off">(""), [ff, setFf] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/boq/stores", { cache: "no-store" }).then((r) => r.json()).then((j: Data) => { if (cancelled) return; if (!j.ok) setErr(j.error === "forbidden" ? "หน้านี้สำหรับผู้ดูแลระบบ" : j.error ?? "โหลดไม่สำเร็จ"); else { setD(j); setErr(""); } }).catch((e) => !cancelled && setErr(String(e)));
    return () => { cancelled = true; };
  }, [reload]);
  const stores = useMemo(() => d?.stores ?? [], [d]);
  const models = useMemo(() => [...new Set(stores.map((s) => s.model).filter(Boolean) as string[])].sort(), [stores]);
  const list = useMemo(() => {
    const qn = q.trim().toLowerCase();
    return stores.filter((s) => (!fm || s.model === fm) && (!fs || (fs === "on") === s.enabled) && (!ff || (ff === "none" ? !s.focus : s.focus === ff)) && (!qn || `${s.code} ${s.name} ${s.region ?? ""}`.toLowerCase().includes(qn)))
      .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.code.localeCompare(b.code));
  }, [stores, q, fm, fs, ff]);
  const nOn = stores.filter((s) => s.enabled).length;
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const apply = async (codes: string[], enabled: boolean, focus?: string) => {
    if (!codes.length) return;
    if (codes.length > 1 && !window.confirm(`${enabled ? "เปิด" : "ปิด"}สิทธิ์ขอ BOQ DECAAR ให้ ${codes.length} ร้าน ?`)) return;
    setBusy(true);
    try {
      const r = await fetch("/api/boq/stores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes, enabled, ...(focus !== undefined ? { focus } : {}) }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      say(`${enabled ? "เปิด" : "ปิด"}สิทธิ์แล้ว ${j.updated} ร้าน`);
      setPick(new Set()); setReload((x) => x + 1);
    } catch (e) { say(`ไม่สำเร็จ: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const setFocus = (s: Store, focus: string) => apply([s.code], s.enabled, focus);
  if (ready && session && !session.isAdmin) return <p className="p-6 text-center text-[13px] text-slate-500">หน้านี้สำหรับผู้ดูแลระบบ</p>;
  const allShown = list.length > 0 && list.every((s) => pick.has(s.code));
  const sel = "rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold";
  const nm = new Map(stores.map((s) => [s.code, s.name]));
  return (
    <div className="w-full lg:max-w-5xl lg:mx-auto">
      <BoqHeader title="ร้านที่ขอ BOQ DECAAR ได้" back="/app/boq" />
      {err && <p className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{err}</p>}
      {!d && !err && <p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}
      {d && (
        <div className="space-y-3 pb-8">
          {!d.globalOn && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-800">สวิตช์รวมของระบบ BOQ ยังปิดอยู่ (BOQ_ENABLED) — ถึงเปิดรายร้านแล้ว พนักงานขายจริงก็ยังขอไม่ได้จนกว่าจะเปิดสวิตช์รวม</p>}
          <section className={cn(card, "flex flex-wrap items-center gap-3 p-3")}>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold text-slate-900">เปิดสิทธิ์แล้ว {nOn} จาก {stores.length} ร้าน</p>
              <p className="text-[11px] text-slate-500">ร้านที่ปิดอยู่ พนักงานขายไม่เห็นปุ่ม &quot;ขอ BOQ&quot; แต่คำขอที่ส่งไปแล้วยังดูและคุยกับห้องแบบได้ตามปกติ · บัญชีทดสอบใช้ได้เสมอ · ระดับ L / M เป็นป้ายจัดกลุ่ม ไม่มีผลกับสิทธิ์</p>
            </div>
          </section>
          <section className={cn(card, "flex flex-wrap items-center gap-2 p-2.5")}>
            <label className="flex min-w-[200px] flex-1 items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 ring-1 ring-slate-200">
              <Icon name="search" style={{ fontSize: 17 }} className="text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรหัสร้าน / ชื่อร้าน / ภาค" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
            </label>
            <select value={fm} onChange={(e) => setFm(e.target.value)} className={sel}><option value="">ทุกโมเดล</option>{models.map((m) => <option key={m}>{m}</option>)}</select>
            <select value={fs} onChange={(e) => setFs(e.target.value as "" | "on" | "off")} className={sel}><option value="">ทุกสถานะ</option><option value="on">เปิดอยู่</option><option value="off">ปิดอยู่</option></select>
            <select value={ff} onChange={(e) => setFf(e.target.value)} className={sel}><option value="">ทุกระดับ Focus</option><option value="L">Focus L</option><option value="M">Focus M</option><option value="none">ไม่ระบุระดับ</option></select>
          </section>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[12px] font-bold text-slate-600"><input type="checkbox" checked={allShown} onChange={() => setPick(allShown ? new Set() : new Set(list.map((s) => s.code)))} className="accent-indigo-600" />เลือกทั้งหมดที่แสดง ({list.length})</label>
            <span className="text-[12px] text-slate-500">เลือกแล้ว {pick.size} ร้าน</span>
            <button disabled={!pick.size || busy} onClick={() => apply([...pick], true)} className="ml-auto rounded-xl bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">เปิดสิทธิ์ที่เลือก</button>
            <button disabled={!pick.size || busy} onClick={() => apply([...pick], false)} className="rounded-xl bg-white px-3 py-1.5 text-[12px] font-bold text-rose-600 ring-1 ring-rose-200 disabled:opacity-40">ปิดสิทธิ์ที่เลือก</button>
          </div>
          <div className={cn(card, "overflow-x-auto")}>
            <table className="w-full min-w-[720px] text-[12px]">
              <thead className="bg-slate-50 text-[11px] text-slate-500"><tr><th className="w-8 px-3 py-2" /><th className="px-2 text-left">ร้าน</th><th className="px-2 text-left">โมเดล</th><th className="px-2 text-left">Focus</th><th className="px-2 text-right">พนักงานขาย</th><th className="px-2 text-right">คำขอ BOQ</th><th className="px-2 text-left">เปลี่ยนล่าสุด</th><th className="px-3 text-right">สิทธิ์</th></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.code} className={cn("border-t border-slate-100", s.enabled && "bg-emerald-50/30")}>
                    <td className="px-3 py-1.5"><input type="checkbox" checked={pick.has(s.code)} onChange={() => setPick((p) => { const n = new Set(p); if (n.has(s.code)) n.delete(s.code); else n.add(s.code); return n; })} className="accent-indigo-600" /></td>
                    <td className="max-w-[260px] px-2"><p className="truncate font-semibold text-slate-800">{s.name}</p><p className="text-[10.5px] text-slate-400">{s.code}{s.region ? ` · ${s.region}` : ""}</p></td>
                    <td className="whitespace-nowrap px-2 text-slate-600">{s.model ?? "–"}</td>
                    <td className="px-2"><select value={s.focus ?? ""} onChange={(e) => setFocus(s, e.target.value)} disabled={busy} className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11.5px]"><option value="">–</option><option value="L">L</option><option value="M">M</option></select>{s.focusYear && <span className="ml-1 text-[10px] text-slate-400">{s.focusYear}</span>}</td>
                    <td className="px-2 text-right">{s.se}</td>
                    <td className="px-2 text-right">{s.requests || "–"}</td>
                    <td className="whitespace-nowrap px-2 text-[11px] text-slate-500">{s.at ? `${dt(s.at)}${s.by ? ` · ${s.by}` : ""}` : "–"}</td>
                    <td className="px-3 text-right">
                      <button disabled={busy} onClick={() => apply([s.code], !s.enabled)} role="switch" aria-checked={s.enabled} title={s.enabled ? "ปิดสิทธิ์" : "เปิดสิทธิ์"} className={cn("relative h-6 w-11 rounded-full transition", s.enabled ? "bg-emerald-500" : "bg-slate-300")}>
                        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", s.enabled ? "left-[22px]" : "left-0.5")} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={8} className="p-4 text-center text-slate-400">ไม่พบร้าน</td></tr>}
              </tbody>
            </table>
          </div>
          {d.log.length > 0 && (
            <section className={cn(card, "p-3")}>
              <p className="mb-1.5 text-[12.5px] font-bold text-slate-800">ประวัติการเปลี่ยนล่าสุด</p>
              <ul className="space-y-1 text-[11.5px] text-slate-600">{d.log.map((l, i) => <li key={i}>{dt(l.at)} · <b className={l.enabled ? "text-emerald-700" : "text-rose-600"}>{l.enabled ? "เปิด" : "ปิด"}</b> {nm.get(l.code) ?? l.code} <span className="text-slate-400">โดย {l.by ?? "-"}</span></li>)}</ul>
            </section>
          )}
        </div>
      )}
      {toast && <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-2.5 text-[12.5px] font-semibold text-white shadow-xl">{toast}</div>}
    </div>
  );
}
