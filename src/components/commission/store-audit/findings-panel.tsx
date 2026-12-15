"use client";
/* ข้อที่คนนอกพบว่าไม่ผ่าน: ร้านแก้ไข + ส่งรูปหลักฐาน -> Area/Admin อนุมัติ (คืนคะแนน) หรือตีกลับ */
import { useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { auditPhotoUrl, deleteAuditPhoto, findingAction, uploadFindingPhoto, type AuditData, type AuditFinding, type AuditPhotoRow } from "@/lib/commission/store-audit-client";
import { ITEM_BY_ID, todayTH } from "@/lib/commission/store-audit-items";
import { Banner, PhotoField } from "./ui";

const STATUS: Record<AuditFinding["status"], { t: string; cls: string }> = {
  open: { t: "รอร้านแก้ไข", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
  evidence: { t: "ส่งหลักฐานแล้ว · รออนุมัติ", cls: "bg-sky-50 text-sky-700 ring-sky-200" },
  approved: { t: "อนุมัติแล้ว · คืนคะแนน", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  rejected: { t: "ตีกลับ", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
  expired: { t: "เลยกำหนด · ไม่คืนคะแนน", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
};
const daysLeft = (due: string) => Math.round((new Date(`${due}T00:00:00+07:00`).getTime() - new Date(`${todayTH()}T00:00:00+07:00`).getTime()) / 864e5);
const rows = (ids: number[], item: string): AuditPhotoRow[] => ids.map((id) => ({ id, item_id: item, emp_rep: "" }));

function One({ f, side, onChanged }: { f: AuditFinding; side: AuditData["side"]; onChanged: () => void }) {
  const it = ITEM_BY_ID[f.item_id];
  const [ev, setEv] = useState<AuditPhotoRow[]>(rows(f.evidencePhotos, "evidence"));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const left = daysLeft(f.due_on);
  const canFix = (side === "dealer" || side === "admin") && f.status === "open";
  const canDecide = (side === "area" || side === "admin") && f.status === "evidence";
  async function act(a: "evidence" | "approve" | "reject") {
    setBusy(true); setErr(null);
    const r = await findingAction(f.id, a, note || undefined);
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? "ไม่สำเร็จ"); return; }
    onChanged();
  }
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-rose-100">
      <div className="flex items-start gap-2">
        <p className="flex-1 text-[13px] font-semibold leading-snug text-slate-800">{it?.text}</p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1", STATUS[f.status].cls)}>{STATUS[f.status].t}</span>
      </div>
      {f.status === "open" && <p className={cn("mt-1 text-[11.5px] font-semibold", left <= 3 ? "text-rose-600" : "text-slate-500")}>{left >= 0 ? `เหลือเวลา ${left} วัน (ถึง ${f.due_on.split("-").reverse().join("/")})` : "เลยกำหนดแล้ว"}</p>}
      <div className="mt-2">
        <p className="text-[11px] font-semibold text-slate-500">ที่ทีมส่วนกลางพบ</p>
        <div className="mt-1 flex flex-wrap gap-1.5">{f.foundPhotos.map((id) => <a key={id} href={auditPhotoUrl(id)} target="_blank" rel="noreferrer"><img src={auditPhotoUrl(id)} alt="" loading="lazy" className="h-14 w-14 rounded-lg object-cover ring-1 ring-rose-200" /></a>)}{f.foundPhotos.length === 0 && <span className="text-[11px] text-slate-400">ไม่มีรูป</span>}</div>
      </div>
      {canFix ? (
        <div className="mt-2">
          <PhotoField hint="รูปหลังแก้ไขแล้ว (ต้องแนบอย่างน้อย 1 รูป)" photos={ev}
            onUpload={async (file) => { const r = await uploadFindingPhoto(f.id, file); if (!r.ok || !r.id) return r.error ?? "อัปโหลดไม่สำเร็จ"; setEv((p) => [...p, { id: r.id as number, item_id: "evidence", emp_rep: "" }]); return null; }}
            onDelete={async (id) => { const r = await deleteAuditPhoto(id); if (r.ok) setEv((p) => p.filter((x) => x.id !== id)); }} />
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} placeholder="อธิบายสิ่งที่แก้ไข (ไม่บังคับ)" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-[12px]" />
          <button type="button" disabled={busy || ev.length === 0} onClick={() => act("evidence")} className={cn("mt-2 w-full rounded-xl py-2.5 text-[13px] font-bold text-white", ev.length && !busy ? "bg-[#d32029]" : "bg-slate-300")}>{busy ? "กำลังส่ง…" : "ส่งหลักฐานการแก้ไข"}</button>
        </div>
      ) : (f.status === "evidence" || f.status === "approved") && (
        <div className="mt-2">
          <p className="text-[11px] font-semibold text-slate-500">หลักฐานการแก้ไขจากร้าน</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{f.evidencePhotos.map((id) => <a key={id} href={auditPhotoUrl(id)} target="_blank" rel="noreferrer"><img src={auditPhotoUrl(id)} alt="" loading="lazy" className="h-14 w-14 rounded-lg object-cover ring-1 ring-sky-200" /></a>)}</div>
          {f.store_note && <p className="mt-1 text-[11.5px] text-slate-600">ร้าน: {f.store_note}</p>}
        </div>
      )}
      {f.decision_note && <p className="mt-1.5 text-[11.5px] text-slate-600">{f.decided_name ?? "ผู้ตรวจ"}: {f.decision_note}</p>}
      {canDecide && (
        <div className="mt-2">
          <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} placeholder="เหตุผล (บังคับเมื่อตีกลับ)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[12px]" />
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => act("approve")} className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-[13px] font-bold text-white">อนุมัติ (คืนคะแนน)</button>
            <button type="button" disabled={busy || !note.trim()} onClick={() => act("reject")} className={cn("flex-1 rounded-xl py-2.5 text-[13px] font-bold text-white", note.trim() ? "bg-rose-600" : "bg-slate-300")}>ตีกลับ</button>
          </div>
        </div>
      )}
      {err && <p className="mt-1.5 text-[11.5px] font-semibold text-rose-600">{err}</p>}
    </div>
  );
}

export function FindingsPanel({ data, onChanged }: { data: AuditData; onChanged: () => void }) {
  if (data.findings.length === 0 && data.coachNotes.length === 0) return null;
  return (
    <section className="space-y-2">
      {data.findings.length > 0 && (
        <>
          <h2 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name="build" style={{ fontSize: 18 }} />ข้อที่ต้องแก้ไข (จากทีมส่วนกลาง)</h2>
          <Banner tone="rose">ข้อที่ทีมส่วนกลางตรวจพบว่าไม่ผ่านถือเป็น 0 คะแนนก่อน · แก้ไขและส่งรูปหลักฐานภายใน 14 วัน เมื่อ Area/Admin อนุมัติ คะแนนข้อนั้นกลับมาเต็ม</Banner>
          {data.findings.map((f) => <One key={`${f.id}-${f.status}`} f={f} side={data.side} onChanged={onChanged} />)}
        </>
      )}
      {data.coachNotes.length > 0 && (
        <Banner tone="violet">
          <b>คำแนะนำจากทีมส่วนกลาง (ข้อพฤติกรรม · ไม่หักคะแนนครั้งแรก)</b>
          <ul className="mt-1 list-disc pl-4">{data.coachNotes.map((n) => <li key={n.item}>{ITEM_BY_ID[n.item]?.text}{n.comment ? ` — ${n.comment}` : ""}</li>)}</ul>
          <p className="mt-1 text-[11px]">ให้ Area/Coach โค้ชพนักงานตอนเข้าร้านรอบถัดไป หากพบซ้ำใน 90 วันจะนับเป็นข้อที่ต้องแก้ไข</p>
        </Banner>
      )}
    </section>
  );
}