"use client";
/* Pop up ขอความเห็นจากผู้ใช้ (รอบสั้น ระบุชื่อ) — ถามคำถามเดียวกันทุก Role แล้วหน้าที่สองเป็นหัวข้อ + ข้อความ (ไม่บังคับ)
   ตัดสินใจฝั่ง server (/api/feedback/active): มีรอบเปิดอยู่ + ยังไม่ตอบ + ไม่ได้เลื่อน/ปิด + ไม่ใช่บัญชีทดสอบ/โหมดดูในฐานะผู้ใช้ */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { FEEDBACK_MAX_TEXT, FEEDBACK_QUESTION, FEEDBACK_RATE } from "@/lib/commission/feedback-shared";

interface Active { round: { id: number; title: string; endsOn: string }; topics: string[] }
const CHECK_KEY = "fbCheckedAt";
const CHECK_EVERY_MS = 15 * 60 * 1000;
const SHOW_DELAY_MS = 3500;
/** หน้าที่กำลังกรอกฟอร์ม / สอบ / เปลี่ยนรหัส -> ไม่รบกวน */
const BUSY = [/\/new(\/|$)/, /\/edit(\/|$)/, /^\/app\/exam\/(attempt|take)/, /^\/app\/change-password/, /^\/app\/store-audit\/[^/]+/];
const THAI_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thDate = (iso: string) => `${Number(iso.slice(8, 10))} ${THAI_M[Number(iso.slice(5, 7)) - 1]}`;

export function FeedbackPopup() {
  const path = usePathname();
  const [active, setActive] = useState<Active | null>(null);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [rate, setRate] = useState<number | null>(null);
  const [tp, setTp] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  // ตรวจกับ server ไม่เกินทุก 30 นาทีต่อแท็บ
  useEffect(() => {
    if (active || !path?.startsWith("/app")) return;
    try {
      const at = Number(sessionStorage.getItem(CHECK_KEY) ?? 0);
      if (at && Date.now() - at < CHECK_EVERY_MS) return;
    } catch { /* ไม่มี sessionStorage */ }
    let stop = false;
    fetch("/api/feedback/active", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        try { sessionStorage.setItem(CHECK_KEY, String(Date.now())); } catch { /* */ }
        if (!stop && j?.show) setActive({ round: j.round, topics: j.topics });
      })
      .catch(() => {});
    return () => { stop = true; };
  }, [path, active]);

  // แสดงหลังหน่วงเวลา และเฉพาะหน้าที่ไม่ได้กรอกฟอร์ม
  const quiet = !!path && !BUSY.some((re) => re.test(path));
  useEffect(() => {
    if (!active || open || !quiet) return;
    const t = setTimeout(() => setOpen(true), SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, [active, open, quiet]);

  const finish = useCallback(() => { setOpen(false); setActive(null); setStep(0); setRate(null); setTp([]); setText(""); setSent(false); }, []);

  const snooze = async (mode: "later" | "dismiss") => {
    if (!active) return;
    setOpen(false);
    try { await fetch("/api/feedback/snooze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roundId: active.round.id, mode }) }); } catch { /* */ }
    finish();
  };
  const submit = async (withText: boolean) => {
    if (!active || rate == null || busy) return;
    setBusy(true);
    try {
      await fetch("/api/feedback/respond", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId: active.round.id, rating: rate, topics: withText ? tp : [], message: withText ? text : "", trigger: "open" }),
      });
    } catch { /* ผู้ใช้ไม่ต้องรู้ว่าส่งไม่ได้ รอบหน้าถามใหม่ */ }
    setBusy(false);
    if (withText) setSent(true); else finish();
  };

  if (!open || !active || typeof document === "undefined") return null;
  const label = FEEDBACK_RATE.find((r) => r.v === rate);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 sm:items-center" role="dialog" aria-modal="true" aria-label="ขอความเห็นจากผู้ใช้">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        {sent ? (
          <div className="py-6 text-center">
            <div className="text-5xl">🙏</div>
            <div className="mt-3 text-base font-bold text-slate-900">ขอบคุณครับ</div>
            <div className="mt-1 text-sm text-slate-500">ถ้าข้อเสนอของคุณถูกนำไปทำ จะแจ้งที่กระดิ่งในแอป</div>
            <button onClick={finish} className="mt-5 rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-700">ปิด</button>
          </div>
        ) : step === 0 ? (
          <>
            <div className="mb-3 flex items-center justify-between">
              <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">ขอความเห็น · ถึง {thDate(active.round.endsOn)}</span>
              <button onClick={() => void snooze("later")} className="text-xs text-slate-400">ไว้ทีหลัง</button>
            </div>
            <div className="text-lg font-extrabold leading-snug text-slate-900">{FEEDBACK_QUESTION.main}</div>
            <div className="mt-1 text-xs text-slate-500">{FEEDBACK_QUESTION.sub}</div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {FEEDBACK_RATE.map((r) => (
                <button key={r.v} onClick={() => { setRate(r.v); setStep(1); }} className="rounded-2xl border border-slate-200 bg-slate-50 py-3 text-center active:scale-95">
                  <div className="text-2xl">{r.e}</div><div className="mt-1 text-[11px] text-slate-500">{r.t}</div>
                </button>
              ))}
            </div>
            <button onClick={() => void snooze("dismiss")} className="mt-4 w-full text-center text-xs text-slate-400">ไม่ต้องถามอีกในรอบนี้</button>
          </>
        ) : (
          <>
            <div className="text-base font-bold text-slate-900">{rate && rate >= 3 ? "ดีใจที่ช่วยได้ " : "ขอบคุณที่บอกตรง ๆ "}{label?.e}</div>
            <div className="mt-1 text-sm text-slate-500">อยากให้ปรับหรือเพิ่มอะไร (ไม่บังคับ)</div>
            <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, FEEDBACK_MAX_TEXT))} rows={3} placeholder="พิมพ์ไอเดียหรือสิ่งที่อยากให้ปรับ" className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-sm" />
            <div className="mt-3 text-xs text-slate-500">หรือเลือกหัวข้อที่เกี่ยวข้อง</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {active.topics.map((t) => (
                <button key={t} onClick={() => setTp((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}
                  className={`rounded-full border px-3 py-1.5 text-xs ${tp.includes(t) ? "border-red-600 bg-red-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{t}</button>
              ))}
            </div>
            <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">ผู้ดูแลระบบจะเห็นชื่อ บทบาท และร้านของคุณ เพื่อติดต่อถามรายละเอียดเพิ่มเติม</div>
            <button onClick={() => void submit(true)} disabled={busy} className="mt-3 w-full rounded-xl bg-red-600 py-3 text-sm font-bold text-white disabled:opacity-60">{busy ? "กำลังส่ง…" : text.trim() || tp.length ? "ส่งความเห็น" : "ส่งคะแนนเลย"}</button>
            <button onClick={() => void submit(false)} className="mt-2 w-full text-center text-xs text-slate-400">ข้าม (ส่งแค่คะแนน)</button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
