"use client";
/* แบบประเมินความพึงพอใจบริการ — หน้าสาธารณะที่ลูกค้าสแกน QR / กดลิงก์ (ไม่ต้อง login)
   คำถามคงตามฟอร์ม Google เดิม ; ส่งผ่าน /api/public/survey */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  CONSENT_TEXT, ESTIMATE_Q, OVERALL_Q, PRODUCTS, PURPOSES, RATING_QS, REFER_Q, SURVEY_TITLE, type RatingKey,
} from "@/lib/commission/survey-shared";

interface StoreInfo { name: string; model: string | null; logos: { src: string; alt: string }[] }
interface FormState { purposes: string[]; products: string[]; r: Partial<Record<RatingKey, number>>; usedEstimate: boolean | null; est: number; overall: number; refer: number; impress: string; improve: string; contactOk: boolean | null; name: string; phone: string; consent: boolean }
const EMPTY: FormState = { purposes: [], products: [], r: {}, usedEstimate: null, est: 0, overall: 0, refer: 0, impress: "", improve: "", contactOk: null, name: "", phone: "", consent: false };
const faces = ["😞", "🙁", "😐", "🙂", "😍"];
const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] outline-none focus:border-[#d32029] focus:ring-2 focus:ring-red-100";
const STEP_NAMES = ["ใช้บริการเรื่องอะไร", "ให้คะแนน", "ภาพรวมและข้อเสนอแนะ"];

function Scale5({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="mt-2">
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} คะแนน`} className={cn("flex-1 rounded-xl border py-2 text-center transition active:scale-95", value === n ? "border-[#d32029] bg-red-50 ring-2 ring-red-100" : "border-slate-200 bg-white")}>
            <span className="block text-[20px]">{faces[n - 1]}</span><span className="block text-[11px] font-bold text-slate-600">{n}</span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>ไม่พึงพอใจอย่างยิ่ง</span><span>พอใจอย่างยิ่ง</span></div>
    </div>
  );
}
function Chips({ items, value, onChange }: { items: readonly string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {items.map((x) => {
        const on = value.includes(x);
        return <button key={x} type="button" onClick={() => onChange(on ? value.filter((y) => y !== x) : [...value, x])} className={cn("rounded-full border px-3 py-2 text-[13px] font-semibold", on ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{on ? "✓ " : ""}{x}</button>;
      })}
    </div>
  );
}
function YesNo({ value, onChange, yes, no }: { value: boolean | null; onChange: (v: boolean) => void; yes: string; no: string }) {
  return (
    <div className="mt-2 flex gap-2">
      {[true, false].map((v) => <button key={String(v)} type="button" onClick={() => onChange(v)} className={cn("flex-1 rounded-xl border py-2.5 text-[13px] font-bold", value === v ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{v ? yes : no}</button>)}
    </div>
  );
}

export function SurveyForm({ token }: { token: string }) {
  const sp = useSearchParams();
  const src = sp.get("s") ?? "other", job = sp.get("j") ?? "";
  const [store, setStore] = useState<StoreInfo | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [f, setF] = useState<FormState>(EMPTY);
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState<{ low: boolean; contactOk: boolean } | null>(null);
  const startRef = useRef(0);
  const set = (p: Partial<FormState>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    startRef.current = Date.now();
    let stop = false;
    fetch(`/api/public/survey?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((j) => { if (stop) return; if (j.ok) setStore(j.store); else setErr(j.error ?? "ลิงก์นี้ใช้งานไม่ได้"); })
      .catch(() => !stop && setErr("เปิดหน้าไม่สำเร็จ กรุณาลองใหม่"))
      .finally(() => !stop && setLoading(false));
    return () => { stop = true; };
  }, [token]);

  const ok0 = f.purposes.length > 0 && f.products.length > 0;
  const ok1 = RATING_QS.every((q) => f.r[q.key]) && f.usedEstimate !== null && (!f.usedEstimate || f.est > 0);
  const ok2 = f.overall > 0 && f.refer > 0 && f.contactOk !== null && (f.contactOk ? f.name.trim().length >= 2 && f.phone.replace(/\D/g, "").length >= 9 && f.consent : true);
  const canNext = step === 0 ? ok0 : step === 1 ? ok1 : ok2;

  async function submit() {
    setBusy(true); setMsg("");
    try {
      const res = await fetch("/api/public/survey", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, src, job, hp, t: Date.now() - startRef.current, ...f }),
      });
      const j = await res.json().catch(() => ({}));
      if (j.ok) { setDone({ low: !!j.low, contactOk: !!j.contactOk }); window.scrollTo({ top: 0 }); }
      else setMsg(j.error ?? "ส่งไม่สำเร็จ กรุณาลองใหม่");
    } catch { setMsg("ส่งไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่"); }
    setBusy(false);
  }

  if (loading) return <div className="grid min-h-screen place-items-center bg-slate-50 text-[13px] text-slate-400">กำลังโหลด…</div>;
  if (err || !store) return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center">
      <div><p className="text-[40px]">🙏</p><p className="mt-2 text-[16px] font-bold text-slate-800">{SURVEY_TITLE}</p><p className="mt-2 text-[13px] text-slate-500">{err || "ลิงก์นี้ใช้งานไม่ได้"}</p></div>
    </div>
  );
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <div className="mx-auto max-w-md">
        <header className="bg-gradient-to-br from-[#8f1114] to-[#d32029] px-5 pb-5 pt-6 text-white">
          <div className="flex items-center gap-2">
            {store.logos.map((l) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={l.src} src={l.src} alt={l.alt} className="h-12 w-12 rounded-xl bg-white object-contain p-0.5" />
            ))}
          </div>
          <p className="mt-3 text-[12px] text-red-100">{SURVEY_TITLE}</p>
          <h1 className="text-[19px] font-extrabold leading-tight">{store.name}</h1>
          {!done && <><div className="mt-3 flex gap-1">{[0, 1, 2].map((i) => <div key={i} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-white" : "bg-white/30")} />)}</div><p className="mt-1 text-[11px] text-red-100">ขั้นที่ {step + 1}/3 · {STEP_NAMES[step]}</p></>}
        </header>
        <main className="space-y-5 px-5 pt-5">
          {done ? (
            <div className="space-y-3 py-6 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-[34px]">✓</div>
              <p className="text-[18px] font-extrabold text-slate-900">ขอบคุณสำหรับความคิดเห็น</p>
              <p className="text-[13px] text-slate-500">ร้านจะนำข้อเสนอแนะของท่านไปพัฒนาการให้บริการให้ดียิ่งขึ้น</p>
              {done.low && <div className="rounded-xl bg-rose-50 p-3 text-[13px] text-rose-800">ขออภัยที่ประสบการณ์ไม่เป็นไปตามที่คาดหวัง {done.contactOk ? "ทีมงานจะติดต่อกลับโดยเร็ว" : "ท่านแจ้งเพิ่มเติมกับร้านได้ทุกเมื่อ"}</div>}
            </div>
          ) : (<>
            {step === 0 && (<>
              <div><p className="text-[14px] font-bold text-slate-900">วัตถุประสงค์ในการเข้ามาใช้บริการ <span className="text-red-600">*</span></p><p className="text-[11px] text-slate-400">เลือกได้มากกว่า 1 คำตอบ</p><Chips items={PURPOSES} value={f.purposes} onChange={(v) => set({ purposes: v })} /></div>
              <div><p className="text-[14px] font-bold text-slate-900">สินค้าหรือบริการที่ท่านสนใจ <span className="text-red-600">*</span></p><p className="text-[11px] text-slate-400">เลือกได้มากกว่า 1 คำตอบ</p><Chips items={PRODUCTS} value={f.products} onChange={(v) => set({ products: v })} /></div>
            </>)}
            {step === 1 && (<>
              <p className="rounded-xl bg-white p-3 text-[12px] text-slate-500 ring-1 ring-slate-200">คะแนน 5 = พอใจอย่างยิ่ง · คะแนน 1 = ไม่พึงพอใจอย่างยิ่ง</p>
              {RATING_QS.map((q) => (<div key={q.key}><p className="text-[13.5px] font-bold leading-snug text-slate-900">{q.text} <span className="text-red-600">*</span></p><Scale5 value={f.r[q.key] ?? 0} onChange={(n) => set({ r: { ...f.r, [q.key]: n } })} /></div>))}
              <div><p className="text-[13.5px] font-bold text-slate-900">ท่านใช้บริการถอดแบบประมาณการหรือไม่ <span className="text-red-600">*</span></p><YesNo value={f.usedEstimate} onChange={(v) => set({ usedEstimate: v, est: v ? f.est : 0 })} yes="ใช้บริการ" no="ไม่ได้ใช้บริการ" /></div>
              {f.usedEstimate && <div><p className="text-[13.5px] font-bold leading-snug text-slate-900">{ESTIMATE_Q} <span className="text-red-600">*</span></p><Scale5 value={f.est} onChange={(n) => set({ est: n })} /></div>}
            </>)}
            {step === 2 && (<>
              <div><p className="text-[13.5px] font-bold text-slate-900">{OVERALL_Q} <span className="text-red-600">*</span></p><Scale5 value={f.overall} onChange={(n) => set({ overall: n })} /></div>
              <div>
                <p className="text-[13.5px] font-bold text-slate-900">{REFER_Q} <span className="text-red-600">*</span></p>
                <div className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => set({ refer: n })} className={cn("rounded-lg border py-2.5 text-[13px] font-bold", f.refer === n ? "border-[#d32029] bg-[#d32029] text-white" : "border-slate-200 bg-white text-slate-600")}>{n}</button>)}</div>
                <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>ไม่แนะนำเลย</span><span>แนะนำอย่างยิ่ง</span></div>
              </div>
              <div><p className="text-[13.5px] font-bold text-slate-900">สิ่งที่ท่านประทับใจ <span className="font-normal text-slate-400">(ไม่บังคับ)</span></p><textarea value={f.impress} onChange={(e) => set({ impress: e.target.value })} maxLength={1500} rows={3} className={cn(inputCls, "mt-1")} /></div>
              <div><p className="text-[13.5px] font-bold text-slate-900">สิ่งที่อยากให้แก้ไขปรับปรุง <span className="font-normal text-slate-400">(ไม่บังคับ)</span></p><textarea value={f.improve} onChange={(e) => set({ improve: e.target.value })} maxLength={1500} rows={3} className={cn(inputCls, "mt-1")} /></div>
              <div>
                <p className="text-[13.5px] font-bold leading-snug text-slate-900">บริษัทฯ ขออนุญาตติดต่อกลับ เพื่อสอบถามข้อมูลเพิ่มเติม ในการนำไปปรับปรุงบริการให้ดียิ่งขึ้น ท่านสะดวกหรือไม่ <span className="text-red-600">*</span></p>
                <YesNo value={f.contactOk} onChange={(v) => set({ contactOk: v })} yes="สะดวก" no="ไม่สะดวก" />
              </div>
              {f.contactOk && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <p className="text-[11.5px] font-semibold text-emerald-800">ข้อมูลเพื่อติดต่อกลับ</p>
                  <input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} autoComplete="name" placeholder="ชื่อ-นามสกุล *" className={inputCls} />
                  <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="numeric" maxLength={15} autoComplete="tel" placeholder="เบอร์ติดต่อ (ตัวเลขเท่านั้น เช่น 0891234567) *" className={inputCls} />
                  <label className="flex items-start gap-2 text-[12px] leading-snug text-slate-600"><input type="checkbox" checked={f.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-0.5 h-4 w-4" />{CONSENT_TEXT}</label>
                </div>
              )}
              {/* ช่องหลอกบอท: คนมองไม่เห็น */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>เว็บไซต์<input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} /></label></div>
            </>)}
            {msg && <p className="rounded-xl bg-rose-50 p-3 text-[13px] font-semibold text-rose-700">{msg}</p>}
            <div className="flex gap-2 pt-1">
              {step > 0 && <button type="button" onClick={() => { setStep(step - 1); window.scrollTo({ top: 0 }); }} className="rounded-xl bg-white px-4 py-3 text-[14px] font-bold text-slate-600 ring-1 ring-slate-200">ย้อนกลับ</button>}
              <button type="button" disabled={!canNext || busy} onClick={() => { if (step < 2) { setStep(step + 1); window.scrollTo({ top: 0 }); } else void submit(); }} className="flex-1 rounded-xl bg-[#d32029] px-4 py-3 text-[14px] font-bold text-white disabled:opacity-40">{step === 2 ? (busy ? "กำลังส่ง…" : "ส่งแบบประเมิน") : "ถัดไป"}</button>
            </div>
          </>)}
        </main>
      </div>
    </div>
  );
}
