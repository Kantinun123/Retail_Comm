"use client";
/* ร้านค้า: อนุมัติ / ไม่อนุมัติ / ยกเลิก สิทธิ์ดูข้อมูลร้านของพนักงาน (Admin เป็นผู้เสนอ ; สิทธิ์เริ่มทำงานเมื่อร้านอนุมัติ)
   การอนุมัติต้องกรอกชื่อ + ตำแหน่งผู้อนุมัติ (ผู้จัดการร้าน / ผู้บริหารร้าน) เพราะบัญชีร้านค้าใช้ร่วมกันหลายคน */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { useSession } from "@/lib/commission/session";
import { useViewAs } from "@/lib/commission/view-as";
import { cn } from "@/lib/utils";

interface Who { repCode: string; name: string; nickname: string | null; position: string | null }
interface Pending extends Who { id: number; level: number; requestedAt: string; expiresAt: string; note: string | null }
interface Active extends Who { level: number }
interface Hist extends Who { id: number; level: number; status: string; at: string; approverName: string | null; approverPosition: string | null; note: string | null }
interface Data { pending: Pending[]; active: Active[]; history: Hist[] }
const LEVEL = ["", "ระดับร้าน (ดูในมุมร้านค้า)", "ร้าน + พนักงาน (ดูในฐานะพนักงานในร้านได้ด้วย)"];
const POS_TH: Record<string, string> = { store_mgr: "ผู้จัดการร้าน", store_exec: "ผู้บริหารร้าน", se: "SE", sale_floor: "พนักงานขาย" };
const ST_TH: Record<string, string> = { approved: "อนุมัติแล้ว", rejected: "ไม่อนุมัติ", expired: "หมดอายุ", cancelled: "ถูกยกเลิก", revoked: "ร้านยกเลิกสิทธิ์" };
const nm = (w: Who) => (w.nickname ? `${w.name} (${w.nickname})` : w.name);
const dt = (s: string) => new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

/** จำนวนคำขอที่รอร้านอนุมัติ (ใช้โชว์การ์ดแจ้งในหน้าติดตามงานของร้าน) */
export function useStoreAccessPending(enabled: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    fetch("/api/store-access", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!stop && j.ok) setN(j.pending.length); }).catch(() => {});
    return () => { stop = true; };
  }, [enabled]);
  return n;
}

export function StoreAccessPendingCard() {
  const { session } = useSession();
  const n = useStoreAccessPending(session?.role === "dealer");
  if (!n) return null;
  return (
    <Link href="/app/store-access" className={cn(glass, "mb-3 flex items-center gap-3 border-amber-300 bg-amber-50/80 p-3 transition hover:-translate-y-0.5")}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><Icon name="how_to_reg" /></span>
      <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">รออนุมัติสิทธิ์ดูข้อมูลร้าน {n} รายการ</p><p className="text-[11.5px] text-slate-600">แตะเพื่ออนุมัติหรือไม่อนุมัติ</p></div>
      <Icon name="chevron_right" className="text-slate-400" />
    </Link>
  );
}

export function StoreAccessScreen() {
  const { session } = useSession();
  const viewAs = useViewAs();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [pos, setPos] = useState("");
  const [note, setNote] = useState("");
  const ok = session?.role === "dealer";

  useEffect(() => {
    if (!ok) return;
    let stop = false;
    fetch("/api/store-access", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j.ok) setD(j); else setErr(j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [ok, reload]);

  const post = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/store-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) setErr(j?.error ?? `HTTP ${r.status}`); else { setOpen(null); setNote(""); setReload((n) => n + 1); }
    } catch { setErr("บันทึกไม่สำเร็จ"); }
    setBusy(false);
  }, []);

  if (!session) return null;
  if (!ok) {
    return (<><SalesHeader title="สิทธิ์ดูข้อมูลร้าน" /><p className={cn(glass, "p-4 text-[13px] text-slate-600")}>หน้านี้สำหรับบัญชีร้านค้าเท่านั้น</p><BottomNav active="tools" /></>);
  }
  const readOnly = !!viewAs; // Area / Admin ดูในมุมร้านค้า = อ่านอย่างเดียว
  return (
    <>
      <SalesHeader title="สิทธิ์ดูข้อมูลร้าน" />
      <p className="mb-2 text-[12px] text-slate-500">ผู้ดูแลระบบขอเปิดสิทธิ์ให้พนักงานในร้านดูข้อมูลของร้าน (อ่านอย่างเดียว) สิทธิ์จะเริ่มทำงานเมื่อร้านกดอนุมัติ และร้านยกเลิกได้ทุกเมื่อ</p>
      {err && <p role="alert" className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}
      {!d && !err && <p className="py-8 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}
      {d && (
        <>
          <SectionTitle icon="how_to_reg" title="รออนุมัติ" note={`${d.pending.length} รายการ`} />
          {!d.pending.length && <p className={cn(glass, "p-4 text-center text-[12.5px] text-slate-400")}>ไม่มีรายการที่รออนุมัติ</p>}
          <div className="space-y-2.5">
            {d.pending.map((q) => (
              <section key={q.id} className={cn(glass, "p-3")}>
                <p className="text-[14px] font-bold text-slate-900">{nm(q)} <span className="text-[11.5px] font-normal text-slate-500">· {POS_TH[q.position ?? ""] ?? "พนักงาน"} · {q.repCode}</span></p>
                <p className="mt-0.5 text-[12.5px] text-slate-700">ขอสิทธิ์: <b>{LEVEL[q.level]}</b></p>
                {q.note && <p className="mt-0.5 text-[11.5px] text-slate-500">เหตุผล: {q.note}</p>}
                <p className="mt-0.5 text-[11px] text-slate-400">ขอเมื่อ {dt(q.requestedAt)} · หมดอายุ {dt(q.expiresAt)}</p>
                {!readOnly && (open === q.id ? (
                  <div className="mt-2.5 space-y-2 rounded-xl bg-slate-50 p-2.5">
                    <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="ชื่อ-นามสกุลผู้อนุมัติ *" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]" />
                    <div className="flex gap-2" role="radiogroup" aria-label="ตำแหน่งผู้อนุมัติ">
                      {(["store_mgr", "store_exec"] as const).map((p) => (
                        <button key={p} type="button" role="radio" aria-checked={pos === p} onClick={() => setPos(p)} className={cn("flex-1 rounded-lg border px-2 py-1.5 text-[12.5px] font-bold", pos === p ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600")}>{POS_TH[p]}</button>
                      ))}
                    </div>
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="ความเห็นเพิ่มเติม (ไม่บังคับ)" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12.5px]" />
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || name.trim().length < 2 || !pos} onClick={() => post({ action: "approve", id: q.id, approverName: name, approverPosition: pos, note })} className="flex-1 rounded-lg bg-emerald-600 py-2 text-[13px] font-bold text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : "ยืนยันอนุมัติ"}</button>
                      <button type="button" disabled={busy} onClick={() => setOpen(null)} className="rounded-lg bg-white px-3 py-2 text-[12.5px] font-bold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2.5 flex gap-2">
                    <button type="button" disabled={busy} onClick={() => { setOpen(q.id); setErr(""); }} className="flex-1 rounded-lg bg-emerald-600 py-2 text-[13px] font-bold text-white">อนุมัติ</button>
                    <button type="button" disabled={busy} onClick={() => { if (window.confirm(`ไม่อนุมัติสิทธิ์ของ ${nm(q)}?`)) post({ action: "reject", id: q.id }); }} className="flex-1 rounded-lg bg-white py-2 text-[13px] font-bold text-rose-600 ring-1 ring-rose-200">ไม่อนุมัติ</button>
                  </div>
                ))}
              </section>
            ))}
          </div>

          <SectionTitle icon="verified_user" title="สิทธิ์ที่เปิดอยู่" note={`${d.active.length} คน`} />
          {!d.active.length && <p className={cn(glass, "p-4 text-center text-[12.5px] text-slate-400")}>ยังไม่มีพนักงานที่ได้สิทธิ์ดูข้อมูลร้าน</p>}
          <ul className={cn(glass, "divide-y divide-slate-100", !d.active.length && "hidden")}>
            {d.active.map((a) => (
              <li key={a.repCode} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-slate-800">{nm(a)}</p><p className="text-[11px] text-slate-400">{POS_TH[a.position ?? ""] ?? "พนักงาน"} · {LEVEL[a.level]}</p></div>
                {!readOnly && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`ยกเลิกสิทธิ์ของ ${nm(a)}?`)) post({ action: "revoke", repCode: a.repCode }); }} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-rose-600 ring-1 ring-rose-200">ยกเลิกสิทธิ์</button>}
              </li>
            ))}
          </ul>

          {d.history.length > 0 && (
            <>
              <SectionTitle icon="history" title="ประวัติ" />
              <ul className="space-y-1 text-[11.5px] text-slate-500">
                {d.history.map((h) => (
                  <li key={h.id}>{dt(h.at)} · {nm(h)} · {LEVEL[h.level].split(" (")[0]} · <b className="text-slate-700">{ST_TH[h.status] ?? h.status}</b>{h.approverName ? ` · โดย ${h.approverName} (${POS_TH[h.approverPosition ?? ""] ?? ""})` : ""}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <div className="h-4" />
      <BottomNav active="tools" />
    </>
  );
}
