"use client";
/* ฟอร์ม "ขอแก้ไขข้อมูลพนักงาน" (Area / Coach / หัวหน้า Area / บัญชีร้าน) -> Admin อนุมัติก่อนมีผล
   โหลดค่าปัจจุบันจากเซิร์ฟเวอร์ (ไม่พึ่งข้อมูลการ์ด) ; ส่งเฉพาะช่องที่เปลี่ยน + เหตุผล (บังคับ) */
import { useEffect, useState } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";
import { EDIT_LABEL, EDIT_POSITIONS, editWarnings, sameValue, showEditValue, type EditField, type EditValues } from "@/lib/commission/employee-edit-shared";
import { createEditRequest, fetchEditTarget, type EditTarget } from "@/lib/commission/employee-edit-store";
import { uploadRequestPhoto } from "@/lib/commission/employee-request-store";

export function EmployeeEditRequestSheet({ repCode, name, onClose, onSent }: { repCode: string; name: string; onClose: () => void; onSent?: () => void }) {
  const [t, setT] = useState<EditTarget | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState<EditValues>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let stop = false;
    fetchEditTarget(repCode).then((r) => {
      if (stop) return;
      if (r.ok) { setT(r); setF({ ...r.current }); } else setErr(r.error);
    });
    return () => { stop = true; };
  }, [repCode]);

  const cur = t?.current ?? {};
  const changed = (Object.keys(f) as EditField[]).filter((k) => !sameValue(f[k], cur[k]));
  const changes = Object.fromEntries(changed.map((k) => [k, f[k] ?? null])) as EditValues;
  const warns = editWarnings(changes);
  const storeName = (c: string) => t?.stores.find((s) => s.code === c)?.name ?? null;
  const set = (k: EditField, v: string | boolean | null) => setF((x) => ({ ...x, [k]: v }));

  const send = async () => {
    setBusy(true); setErr(null);
    const r = await createEditRequest(repCode, changes, reason.trim());
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    setDone(true); onSent?.();
  };
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(null);
    const up = await uploadRequestPhoto(file); // ย่อรูปที่เบราว์เซอร์ก่อนอัปโหลด
    if (up.ok) set("photoUrl", up.url); else setErr(up.error);
    setBusy(false);
  };

  const label = (k: EditField) => (
    <span className="mb-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">{EDIT_LABEL[k]}{changed.includes(k) && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">แก้ไข</span>}</span>
  );
  const was = (k: EditField) => changed.includes(k) && <span className="text-[10.5px] text-slate-400">เดิม: {showEditValue(k, cur[k], storeName)}</span>;
  const box = (k: EditField) => cn("w-full rounded-xl border px-3 py-2 text-[13px] outline-none focus:border-[#d32029]", changed.includes(k) ? "border-amber-300 bg-amber-50/50" : "border-slate-200 bg-white");
  const inp = (k: EditField, type = "text") => (
    <label className="block min-w-0">{label(k)}<input type={type} value={String(f[k] ?? "")} onChange={(e) => set(k, e.target.value || null)} className={box(k)} />{was(k)}</label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-slate-900">ขอแก้ไขข้อมูลพนักงาน</h3>
            <p className="truncate text-[11px] text-slate-500">{name} · {repCode} · ส่งให้ Admin อนุมัติก่อนมีผล</p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
        </div>
        {done ? (
          <div className="space-y-3 p-6 text-center">
            <Icon name="task_alt" className="text-emerald-500" style={{ fontSize: 44 }} />
            <p className="text-[14px] font-bold text-slate-900">ส่งคำขอแล้ว · รอ Admin อนุมัติ</p>
            <p className="text-[12px] text-slate-500">จะได้รับแจ้งเตือนเมื่อ Admin ตรวจแล้ว · ดูสถานะได้ที่หน้า &quot;คำขอพนักงาน&quot;</p>
            <button type="button" onClick={onClose} className="w-full rounded-xl bg-slate-900 py-2.5 text-[13px] font-bold text-white">ปิด</button>
          </div>
        ) : !t ? (
          <p className="px-4 py-10 text-center text-[13px] text-slate-400">{err ?? "กำลังโหลด…"}</p>
        ) : t.pending ? (
          <div className="p-5 text-center text-[13px] text-slate-600">
            <p className="font-bold text-amber-800">มีคำขอแก้ไขรออนุมัติอยู่แล้ว</p>
            <p className="mt-1 text-[12px]">ส่งโดย {t.pending.by ?? "–"} · รอ Admin ตรวจก่อน แล้วจึงขอใหม่ได้</p>
            <button type="button" onClick={onClose} className="mt-4 w-full rounded-xl border border-slate-200 py-2.5 text-[13px] font-semibold">ปิด</button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.photoUrl ? <img src={String(f.photoUrl)} alt="" className="h-14 w-14 rounded-full object-cover" /> : <div className="grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-slate-400"><Icon name="person" /></div>}
                <label className={cn("cursor-pointer rounded-xl border px-3 py-1.5 text-[12px] font-semibold", changed.includes("photoUrl") ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600")}>
                  {changed.includes("photoUrl") ? "เปลี่ยนรูปแล้ว" : "เปลี่ยนรูป"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void onPhoto(e.target.files?.[0])} />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2.5">{inp("name")}{inp("nickname")}</div>
              <label className="block">{label("position")}
                <select value={String(f.position ?? "")} onChange={(e) => set("position", e.target.value)} className={box("position")}>
                  {!EDIT_POSITIONS.some((p) => p.key === cur.position) && <option value={String(cur.position ?? "")}>{showEditValue("position", cur.position)}</option>}
                  {EDIT_POSITIONS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>{was("position")}
              </label>
              <div className="grid grid-cols-2 gap-2.5">{inp("phone", "tel")}{inp("phone2", "tel")}</div>
              <div className="grid grid-cols-2 gap-2.5">{inp("lineId")}{inp("email", "email")}</div>
              <div className="grid grid-cols-2 gap-2.5">{inp("birthDate", "date")}{inp("startDate", "date")}</div>
              {t.canMove && t.stores.length > 1 && (
                <label className="block">{label("dealerCode")}
                  <select value={String(f.dealerCode ?? "")} onChange={(e) => set("dealerCode", e.target.value)} className={box("dealerCode")}>
                    {t.stores.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
                  </select>{was("dealerCode")}
                </label>
              )}
              <label className="block">{label("isActive")}
                <select value={f.isActive === false ? "0" : "1"} onChange={(e) => set("isActive", e.target.value === "1")} className={box("isActive")}>
                  <option value="1">ทำงาน</option><option value="0">พักงาน / ลาออก</option>
                </select>{was("isActive")}
              </label>
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">ช่องที่ขอแก้ไม่ได้: Level B/S/A · รหัสระบบ (NetSuite / BA) · การผูก Area/Coach · สิทธิ์ต่าง ๆ — แจ้ง Admin โดยตรง</p>
              <label className="block">
                <span className="mb-0.5 block text-[11px] font-bold text-slate-700">เหตุผล (บังคับ)</span>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="เช่น เป็นผู้บริหารของร้าน ไม่ใช่ SE" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] outline-none focus:border-[#d32029]" />
              </label>
              {warns.map((w) => <p key={w} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">⚠ {w}</p>)}
              {err && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</p>}
            </div>
            <div className="flex gap-2 border-t border-slate-100 px-4 py-3">
              <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-[13px] font-semibold">ยกเลิก</button>
              <button type="button" disabled={!changed.length || !reason.trim() || busy} onClick={send} className="flex-[2] rounded-xl bg-[#d32029] py-2.5 text-[13px] font-bold text-white disabled:opacity-40">{busy ? "กำลังส่ง…" : `ส่งคำขอ (${changed.length} ช่อง)`}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
