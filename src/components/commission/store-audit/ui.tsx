"use client";
import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { auditPhotoUrl, type AuditPhotoRow } from "@/lib/commission/store-audit-client";
import type { Ans, Item } from "@/lib/commission/store-audit-items";

export function Banner({ tone, children }: { tone: "amber" | "sky" | "emerald" | "rose" | "violet"; children: ReactNode }) {
  const t = { amber: "bg-amber-50 text-amber-900 ring-amber-200", sky: "bg-sky-50 text-sky-900 ring-sky-200", emerald: "bg-emerald-50 text-emerald-900 ring-emerald-200", rose: "bg-rose-50 text-rose-900 ring-rose-200", violet: "bg-violet-50 text-violet-900 ring-violet-200" }[tone];
  return <div className={cn("rounded-xl px-3 py-2 text-[12px] leading-snug ring-1", t)}>{children}</div>;
}

export function PassFail({ v, onChange, size = "md", disabled }: { v: Ans; onChange: (a: Ans) => void; size?: "sm" | "md"; disabled?: boolean }) {
  const base = size === "sm" ? "h-8 w-8 text-[12px]" : "flex-1 py-2 text-[13px]";
  return (
    <div className={cn("flex gap-1.5", size === "sm" && "justify-center")}>
      <button type="button" disabled={disabled} onClick={() => onChange(v === "p" ? undefined : "p")} className={cn("rounded-xl font-bold transition active:scale-95", base, v === "p" ? "bg-emerald-500 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200")}>{size === "sm" ? "✓" : "ผ่าน"}</button>
      <button type="button" disabled={disabled} onClick={() => onChange(v === "f" ? undefined : "f")} className={cn("rounded-xl font-bold transition active:scale-95", base, v === "f" ? "bg-rose-500 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200")}>{size === "sm" ? "✕" : "ไม่ผ่าน"}</button>
    </div>
  );
}

export function GroupTabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string; done?: boolean }[]; value: K; onChange: (k: K) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dx: number) => ref.current?.scrollBy({ left: dx, behavior: "smooth" });
  return (
    <div className="sticky top-0 z-10 -mx-1 flex items-center gap-1 bg-[#f7f4f4]/95 px-1 py-2 backdrop-blur">
      <button type="button" aria-label="เลื่อนซ้าย" onClick={() => go(-200)} className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200 sm:flex"><Icon name="chevron_left" style={{ fontSize: 20 }} /></button>
      <div ref={ref} className="flex flex-1 gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: "thin" }}>
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => onChange(t.key)} className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1", value === t.key ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>
            {t.done && <Icon name="check_circle" style={{ fontSize: 14 }} fill />}{t.label}
          </button>
        ))}
      </div>
      <button type="button" aria-label="เลื่อนขวา" onClick={() => go(200)} className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200 sm:flex"><Icon name="chevron_right" style={{ fontSize: 20 }} /></button>
    </div>
  );
}

export function NextGroup({ label, onClick }: { label: string | null; onClick: () => void }) {
  if (!label) return null;
  return <button type="button" onClick={onClick} className="flex w-full items-center justify-center gap-1 rounded-2xl bg-white py-2.5 text-[13px] font-bold text-[#d32029] ring-1 ring-[#d32029]/30 active:scale-95">กลุ่มถัดไป: {label}<Icon name="arrow_forward" style={{ fontSize: 18 }} /></button>;
}

export function Criteria({ it }: { it: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1.5">
      <button type="button" onClick={() => setOpen(!open)} className="text-[11.5px] font-semibold text-sky-700">{open ? "ซ่อนเกณฑ์" : "ดูเกณฑ์ผ่าน/ไม่ผ่าน"}</button>
      {open && (
        <div className="mt-1.5 space-y-1 rounded-xl bg-slate-50 p-2.5 text-[12px] leading-snug">
          <p className="text-emerald-700"><b>ผ่าน:</b> {it.pass}</p>
          <p className="text-rose-700"><b>ไม่ผ่าน:</b> {it.fail}</p>
        </div>
      )}
    </div>
  );
}

export function CommentField({ value, onChange, placeholder, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open && !value) return <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-semibold text-slate-500"><Icon name="chat_bubble" style={{ fontSize: 15 }} />เพิ่มความคิดเห็น (ไม่บังคับ)</button>;
  return (
    <div className="mt-2">
      <textarea value={value} disabled={disabled} onChange={(e) => onChange(e.target.value.slice(0, 300))} rows={2} placeholder={placeholder ?? "เช่น แก้ไขแล้ววันนี้ / รออะไหล่ / ข้อสังเกตเพิ่มเติม"} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] focus:border-[#d32029] focus:outline-none" />
      <p className="text-right text-[10px] text-slate-400">{value.length}/300</p>
    </div>
  );
}

/** แนบรูปหลักฐาน: ถ่าย/เลือกรูป -> ย่อ -> อัปโหลดทันที (1-3 รูป) */
export function PhotoField({ hint, photos, onUpload, onDelete, compact, disabled, srcOf, noDelete }: { hint: string; photos: AuditPhotoRow[]; onUpload: (f: File) => Promise<string | null>; onDelete: (id: number) => void; compact?: boolean; disabled?: boolean; srcOf?: (p: AuditPhotoRow) => string; noDelete?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = photos.length;
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true); setErr(null);
    setErr(await onUpload(f));
    setBusy(false);
  }
  const thumbs = photos.map((p) => (
    <span key={p.id} className="relative inline-block">
      <a href={(srcOf ?? ((x) => auditPhotoUrl(x.id)))(p)} target="_blank" rel="noreferrer"><img src={(srcOf ?? ((x) => auditPhotoUrl(x.id)))(p)} alt="รูปหลักฐาน" loading="lazy" className={cn("rounded-lg object-cover ring-1 ring-slate-300", compact ? "h-9 w-9" : "h-12 w-12")} /></a>
      {!disabled && !noDelete && <button type="button" onClick={() => onDelete(p.id)} aria-label="ลบรูป" className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] leading-none text-white">×</button>}
    </span>
  ));
  const btn = !disabled && n < 3 && (
    <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={cn("inline-flex items-center gap-1 rounded-lg bg-white font-semibold text-slate-600 ring-1 ring-slate-300 disabled:opacity-60", compact ? "h-9 px-2.5 text-[11px]" : "h-12 px-3 text-[11.5px]")}>
      <Icon name={busy ? "progress_activity" : "add_a_photo"} className={busy ? "animate-spin" : ""} style={{ fontSize: compact ? 15 : 17 }} />{busy ? "กำลังอัปโหลด…" : n === 0 ? (compact ? "ถ่ายรูปคนนี้" : "ถ่ายรูป") : "เพิ่มรูป"} ({n}/3)
    </button>
  );
  const input = <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />;
  if (compact) {
    return (
      <div className={cn("mt-1 flex flex-wrap items-center gap-1.5 rounded-lg p-1.5 ring-1", n > 0 ? "bg-sky-50 ring-sky-200" : "bg-amber-50 ring-amber-300")}>
        {thumbs}{btn}{input}
        {n === 0 && <span className="text-[10px] text-amber-800">ต้องแนบ</span>}
        {err && <span className="w-full text-[10.5px] text-rose-600">{err}</span>}
      </div>
    );
  }
  return (
    <div className={cn("mt-2 rounded-xl p-2.5 ring-1", n > 0 ? "bg-sky-50 ring-sky-200" : "bg-amber-50 ring-amber-300")}>
      <p className="text-[11.5px] font-semibold text-slate-700"><Icon name="photo_camera" style={{ fontSize: 15 }} /> {n > 0 ? "แนบรูปหลักฐานแล้ว" : "ต้องแนบรูปหลักฐาน"} · {hint}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{thumbs}{btn}{input}</div>
      {err && <p className="mt-1 text-[11px] text-rose-600">{err}</p>}
    </div>
  );
}

/** คู่มือสุ่มเช็ค: ข้อย่อยที่ต้องดู (ติ๊กได้) + สุ่มจุดตรวจ + สุ่มคำถามข้อทักษะ */
export function ItemGuide({ it }: { it: Item }) {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [qi, setQi] = useState<number | null>(null);
  if (!it.guide && !it.spot && !it.quiz) return null;
  const all = (it.guide ?? []).flatMap((g) => g.points.map((p) => `${g.title}|${p}`));
  const done = all.filter((k) => tick[k]).length;
  const draw = () => setPicked([...(it.spot?.pool ?? [])].sort(() => Math.random() - 0.5).slice(0, it.spot?.pick ?? 3));
  const ask = () => { const n = it.quiz?.length ?? 0; if (n) setQi((cur) => { let r = Math.floor(Math.random() * n); if (n > 1 && r === cur) r = (r + 1) % n; return r; }); };
  const quiz = qi !== null ? it.quiz?.[qi] : undefined;
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-violet-700">
        <Icon name="checklist" style={{ fontSize: 15 }} />คู่มือสุ่มเช็ค{all.length > 0 && ` (${done}/${all.length})`}{it.spot && " · มีสุ่มจุด"}{it.quiz && " · มีสุ่มคำถาม"}
        <Icon name={open ? "expand_less" : "expand_more"} style={{ fontSize: 16 }} />
      </button>
      {open && (
        <div className="mt-1.5 space-y-2.5 rounded-xl bg-violet-50/70 p-2.5 ring-1 ring-violet-200">
          {it.spot && (
            <div>
              <button type="button" onClick={draw} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-violet-700 ring-1 ring-violet-300"><Icon name="casino" style={{ fontSize: 16 }} />{it.spot.title}</button>
              {picked.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{picked.map((p) => <span key={p} className="rounded-full bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white">{p}</span>)}</div>}
            </div>
          )}
          {(it.guide ?? []).map((g) => (
            <div key={g.title}>
              <p className="text-[11px] font-bold text-violet-900">{g.title}</p>
              <ul className="mt-1 space-y-1">
                {g.points.map((p) => {
                  const k = `${g.title}|${p}`;
                  return (
                    <li key={k}>
                      <label className="flex cursor-pointer items-start gap-2 text-[12px] leading-snug text-slate-700">
                        <input type="checkbox" checked={!!tick[k]} onChange={() => setTick({ ...tick, [k]: !tick[k] })} className="mt-0.5 h-4 w-4 accent-violet-600" />
                        <span className={cn(tick[k] && "text-slate-400 line-through")}>{p}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {all.length > 0 && <p className={cn("text-[11px] font-semibold", done === all.length ? "text-emerald-700" : "text-slate-500")}>{done === all.length ? "ติ๊กครบทุกข้อ → แนะนำให้เลือก \"ผ่าน\"" : `ยังไม่ติ๊ก ${all.length - done} ข้อ → ถ้าข้อใดไม่ตรง ให้เลือก "ไม่ผ่าน" และบันทึกในความคิดเห็น`}</p>}
          {it.quiz && (
            <div>
              <button type="button" onClick={ask} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-violet-700 ring-1 ring-violet-300"><Icon name="quiz" style={{ fontSize: 16 }} />สุ่มคำถาม ({it.quiz.length} ข้อในคลัง)</button>
              {quiz && (
                <div className="mt-1.5 rounded-lg bg-white p-2.5 ring-1 ring-violet-200">
                  <p className="text-[12px] font-semibold text-slate-800">ถาม: {quiz.q}</p>
                  <p className="mt-1.5 text-[10.5px] font-semibold text-slate-500">ประเด็นที่ต้องตอบได้ (ผ่านเมื่อครบทุกประเด็น)</p>
                  <ul className="mt-1 space-y-1">{quiz.keys.map((k) => <li key={k}><label className="flex items-start gap-2 text-[12px] text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-violet-600" />{k}</label></li>)}</ul>
                </div>
              )}
              <p className="mt-1 text-[10px] text-slate-400">คำถามเป็นร่างจากคู่มือ ทีมเจ้าของเกณฑ์ปรับแก้ได้ · ระบบสุ่มไม่ให้พนักงานเตรียมคำตอบล่วงหน้า</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}