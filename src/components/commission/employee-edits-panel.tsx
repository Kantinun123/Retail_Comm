"use client";
/* รายการ "คำขอแก้ไขข้อมูลพนักงาน" ในหน้าคำขอพนักงาน
   - Admin: ค่าเดิม -> ค่าใหม่ + ติ๊กอนุมัติรายช่อง / ไม่อนุมัติพร้อมเหตุผล ; เตือนเมื่อข้อมูลเปลี่ยนหลังส่งคำขอ
   - ผู้ขอ (Area / Coach / ร้านค้า): สถานะคำขอในขอบเขต + ยกเลิกคำขอของตัวเองที่ยังรอ */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";
import { EDIT_LABEL, editWarnings, sameValue, showEditValue, type EditField } from "@/lib/commission/employee-edit-shared";
import { approveEditRequest, cancelEditRequest, fetchEditRequests, rejectEditRequest, type EditRequest } from "@/lib/commission/employee-edit-store";
import { thaiDateTime } from "@/lib/commission/employee-request-store";

type Tab = "pending" | "done";
const STATUS: Record<EditRequest["status"], { t: string; cls: string }> = {
  pending: { t: "รออนุมัติ", cls: "bg-amber-100 text-amber-800" },
  approved: { t: "อนุมัติแล้ว", cls: "bg-emerald-100 text-emerald-700" },
  rejected: { t: "ไม่อนุมัติ", cls: "bg-rose-100 text-rose-700" },
  cancelled: { t: "ยกเลิก", cls: "bg-slate-100 text-slate-500" },
};

export function EmployeeEditsPanel({ isAdmin }: { isAdmin: boolean }) {
  const [list, setList] = useState<EditRequest[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pending");
  const [reload, setReload] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetchEditRequests().then((r) => { if (stop) return; if (r.ok) { setList(r.requests); setNames(r.dealerNames); setErr(null); } else setErr(r.error); });
    return () => { stop = true; };
  }, [reload]);
  const pending = useMemo(() => (list ?? []).filter((r) => r.status === "pending"), [list]);
  const done = useMemo(() => (list ?? []).filter((r) => r.status !== "pending"), [list]);
  const shown = tab === "pending" ? pending : done;
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 3000); setReload((n) => n + 1); };
  if (err) return <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</p>;
  if (!list) return <p className="py-6 text-center text-[12px] text-slate-400">กำลังโหลดคำขอแก้ไข…</p>;
  return (
    <div className="space-y-3">
      <div className="flex gap-1.5">
        {([["pending", `รออนุมัติ ${pending.length}`], ["done", `ดำเนินการแล้ว ${done.length}`]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn("rounded-full border px-3 py-1 text-[12px] font-semibold", tab === k ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600")}>{l}</button>
        ))}
      </div>
      {shown.length === 0 && <p className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-[12.5px] text-slate-400">{tab === "pending" ? "ไม่มีคำขอแก้ไขที่รออนุมัติ" : "ยังไม่มีคำขอที่ดำเนินการแล้ว"}</p>}
      {shown.map((r) => <EditCard key={r.id} r={r} isAdmin={isAdmin} storeName={(c) => names[c] ?? null} onDone={say} />)}
      {toast && <div className="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[12.5px] text-white shadow-lg lg:bottom-6">{toast}</div>}
    </div>
  );
}

function EditCard({ r, isAdmin, storeName, onDone }: { r: EditRequest; isAdmin: boolean; storeName: (c: string) => string | null; onDone: (t: string) => void }) {
  const fields = Object.keys(r.changes) as EditField[];
  const [pick, setPick] = useState<Set<EditField>>(() => new Set(fields));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canReview = isAdmin && r.status === "pending";
  // ข้อมูลพนักงานเปลี่ยนไปแล้วหลังส่งคำขอ (มีคนแก้ระหว่างรอ)
  const stale = r.status === "pending" ? fields.filter((k) => !sameValue(r.current[k], r.base[k])) : [];
  const warns = editWarnings(Object.fromEntries([...pick].map((k) => [k, r.changes[k]])));
  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) => {
    setBusy(true); setErr(null);
    const x = await fn();
    setBusy(false);
    if (!x.ok) setErr((x as { error?: string }).error ?? "ไม่สำเร็จ"); else onDone(msg);
  };
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {r.repPhoto ? <img src={r.repPhoto} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" /> : <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-400"><Icon name="person" /></div>}
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-bold text-slate-900">ขอแก้ไข · {r.repName ?? r.repCode}{r.repNickname ? ` (${r.repNickname})` : ""} <span className="font-normal text-slate-400">· {r.repCode}</span></p>
          <p className="text-[11.5px] text-slate-500">{r.dealerName ?? r.dealerCode} · ขอโดย {r.requesterName ?? "–"}{r.requesterRole ? ` (${r.requesterRole})` : ""} · {thaiDateTime(r.createdAt)}</p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold", STATUS[r.status].cls)}>{r.status === "approved" && r.approvedFields && r.approvedFields.length < fields.length ? "อนุมัติบางส่วน" : STATUS[r.status].t}</span>
      </div>
      <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-700"><b>เหตุผล:</b> {r.reason || "–"}</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead><tr className="text-left text-[10.5px] text-slate-400">{canReview && <th className="w-8 py-1">ใช้</th>}<th>ช่อง</th><th>ค่าเดิม</th><th className="w-5" /><th>ค่าใหม่</th></tr></thead>
          <tbody>
            {fields.map((k) => {
              const skipped = r.status === "approved" && r.approvedFields && !r.approvedFields.includes(k);
              return (
                <tr key={k} className="border-t border-slate-100">
                  {canReview && <td className="py-2"><input type="checkbox" aria-label={`อนุมัติ ${EDIT_LABEL[k]}`} checked={pick.has(k)} onChange={() => setPick((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} className="h-4 w-4 accent-[#d32029]" /></td>}
                  <td className="py-2 pr-2 font-semibold text-slate-700">{EDIT_LABEL[k]}</td>
                  <td className="pr-2 text-slate-400">{k === "photoUrl" ? <Photo url={r.base[k]} /> : <span className="line-through">{showEditValue(k, r.base[k], storeName)}</span>}</td>
                  <td className="text-slate-300">→</td>
                  <td className={cn("font-bold", skipped ? "text-slate-400 line-through" : "text-emerald-700")}>{k === "photoUrl" ? <Photo url={r.changes[k]} /> : showEditValue(k, r.changes[k], storeName)}{skipped && <span className="ml-1 text-[10.5px] font-normal no-underline">(ไม่อนุมัติ)</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {stale.length > 0 && <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">ข้อมูลเปลี่ยนไปแล้วหลังส่งคำขอ: {stale.map((k) => `${EDIT_LABEL[k]} (ตอนนี้ ${showEditValue(k, r.current[k], storeName)})`).join(", ")} — ตรวจก่อนอนุมัติ</p>}
      {canReview && warns.map((w) => <p key={w} className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">⚠ {w}</p>)}
      {r.rejectReason && <p className="mt-2 text-[12px] text-rose-600">เหตุผลที่ไม่อนุมัติ: {r.rejectReason}</p>}
      {err && <p role="alert" className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</p>}
      {canReview && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={!pick.size || busy} onClick={() => void run(() => approveEditRequest(r.id, [...pick]), pick.size === fields.length ? "อนุมัติแล้ว · แจ้งผู้ขอแล้ว" : "อนุมัติบางส่วนแล้ว · แจ้งผู้ขอแล้ว")} className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-bold text-white disabled:opacity-40">
            {pick.size === fields.length ? "อนุมัติทั้งหมด" : `อนุมัติ ${pick.size} จาก ${fields.length} ช่อง`}
          </button>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เหตุผลที่ไม่อนุมัติ" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-[12.5px]" />
          <button type="button" disabled={!reason.trim() || busy} onClick={() => void run(() => rejectEditRequest(r.id, reason.trim()), "ไม่อนุมัติ · แจ้งผู้ขอแล้ว")} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-[12.5px] font-bold text-rose-700 disabled:opacity-40">ไม่อนุมัติ</button>
        </div>
      )}
      {!isAdmin && r.mine && r.status === "pending" && (
        <button type="button" disabled={busy} onClick={() => { if (window.confirm("ยกเลิกคำขอนี้?")) void run(() => cancelEditRequest(r.id), "ยกเลิกคำขอแล้ว"); }} className="mt-2 text-[11.5px] font-semibold text-slate-500 underline">ยกเลิกคำขอ</button>
      )}
    </section>
  );
}

function Photo({ url }: { url: unknown }) {
  // eslint-disable-next-line @next/next/no-img-element
  return typeof url === "string" && url ? <img src={url} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span>–</span>;
}
