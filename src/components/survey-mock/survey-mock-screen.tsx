"use client";
/* Mock: แบบประเมินความพึงพอใจลูกค้า สร้างในแอป (ลิงก์ / QR ต่อร้าน) + ผูกกับงานที่ลูกค้าเคยซื้อ
   ข้อมูลในหน่วยความจำเท่านั้น — รีเฟรชแล้วกลับค่าเริ่มต้น ; ไม่ส่งข้อมูลไปที่ไหน */
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import {
  BASE_URL, ESTIMATE_Q, JOBS_FOR_LINK, OVERALL_Q, PRODUCTS, PURCHASES, PURPOSES, RATING_QS, REFER_Q, RESPONSES, STAFF, STORES,
  baht, surveyUrl, type MockResponse, type MockStore,
} from "./survey-mock-data";

type Tab = "store" | "customer" | "coach" | "jobs" | "flow";
const TABS: { key: Tab; label: string; who: string }[] = [
  { key: "store", label: "ร้าน / พนักงาน", who: "หน้า เครื่องมือ ของร้านและพนักงาน" },
  { key: "customer", label: "ลูกค้า", who: "ลูกค้าสแกน QR แล้วเห็นหน้านี้" },
  { key: "coach", label: "Coach / Area", who: "ผลประเมินของร้านที่ดูแล" },
  { key: "jobs", label: "ลิงก์ตามงาน", who: "ปุ่มในหน้า Timeline / BOQ / ลิงก์ชำระเงิน" },
];
const card = "rounded-2xl bg-white border border-slate-200 shadow-sm";
const btn = "rounded-xl px-4 py-2.5 text-[13px] font-bold active:scale-[0.99] transition disabled:opacity-40";
const inputCls = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] outline-none focus:border-[#d32029] focus:ring-2 focus:ring-red-100";

/** สร้าง QR เป็น data URL (ฝั่งเบราว์เซอร์) */
function useQr(text: string) {
  const [res, setRes] = useState<{ t: string; d: string } | null>(null);
  useEffect(() => {
    let on = true;
    QRCode.toDataURL(text, { margin: 1, width: 720, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } })
      .then((d) => { if (on) setRes({ t: text, d }); })
      .catch(() => {});
    return () => { on = false; };
  }, [text]);
  return res && res.t === text ? res.d : null;
}
function QrImg({ src, size }: { src: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR แบบประเมิน" style={{ width: size, height: size }} />;
}
function useCopy() {
  const [done, setDone] = useState<string | null>(null);
  return { done, copy: (text: string, key: string) => { navigator.clipboard?.writeText(text).catch(() => {}); setDone(key); setTimeout(() => setDone(null), 1500); } };
}
const lineShare = (store: MockStore, url: string) =>
  `https://line.me/R/share?text=${encodeURIComponent(`ขอบคุณที่ใช้บริการ ${store.name}\nรบกวนประเมินความพึงพอใจ ใช้เวลาไม่ถึง 1 นาที\n${url}`)}`;

/* ---------- ป้ายตั้งโต๊ะ (พิมพ์ / บันทึก PDF) ---------- */
function DeskSign({ store, qr }: { store: MockStore; qr: string | null }) {
  return (
    <div id="desk-sign" className="mx-auto w-[300px] rounded-3xl border-4 border-[#d32029] bg-white p-5 text-center shadow-lg">
      <p className="text-[11px] font-bold tracking-wide text-[#d32029]">SCG · {store.model}</p>
      <p className="mt-1 text-[17px] font-extrabold leading-tight text-slate-900">{store.name}</p>
      <p className="mt-3 text-[20px] font-extrabold text-slate-900">บอกเราหน่อย<br />คุณพอใจแค่ไหน?</p>
      <div className="mx-auto mt-3 grid h-[200px] w-[200px] place-items-center rounded-2xl bg-white ring-1 ring-slate-200">
        {qr ? <QrImg src={qr} size={190} /> : <span className="text-[11px] text-slate-400">กำลังสร้าง QR…</span>}
      </div>
      <p className="mt-3 text-[13px] font-bold text-slate-800">สแกนด้วยกล้องมือถือ · ใช้เวลาไม่ถึง 1 นาที</p>
      <p className="mt-1 text-[10px] text-slate-400">{BASE_URL}{store.token}</p>
    </div>
  );
}

/* ---------- ร้าน / พนักงาน ---------- */
function StoreView() {
  const [who, setWho] = useState<"shop" | "me">("shop");
  const [storeCode, setStoreCode] = useState(STORES[0].code);
  const store = STORES.find((s) => s.code === storeCode)!;
  const me = STAFF.find((s) => s.storeCode === store.code) ?? null;
  const mine = who === "me" && me;
  const url = surveyUrl(store.token, mine ? { rep: me!.rep, src: "qr" } : { src: "qr" });
  const lineUrl = surveyUrl(store.token, mine ? { rep: me!.rep, src: "line" } : { src: "line" });
  const qr = useQr(url);
  const { done, copy } = useCopy();
  return (
    <div className="space-y-3">
      <div className={cn(card, "p-3")}>
        <p className="text-[11px] font-semibold text-slate-500">ทดลองสลับร้าน (ร้านจริงจะเห็นเฉพาะร้านตัวเอง)</p>
        <select value={storeCode} onChange={(e) => { setStoreCode(e.target.value); setWho("shop"); }} className={cn(inputCls, "mt-1")}>
          {STORES.map((s) => <option key={s.code} value={s.code}>{s.name} · {s.model}</option>)}
        </select>
      </div>
      <div className={cn(card, "p-4")}>
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-50 text-[#d32029]"><Icon name="qr_code_2" style={{ fontSize: 24 }} /></div>
          <div>
            <p className="text-[14px] font-bold text-slate-900">แบบประเมินความพึงพอใจลูกค้า</p>
            <p className="text-[11.5px] text-slate-500">{store.name} · ผลประเมินเข้าหน้า ความพึงพอใจของลูกค้า อัตโนมัติ</p>
          </div>
        </div>
        {me && (
          <div className="mt-3 flex rounded-full bg-slate-100 p-0.5 text-[11.5px] font-semibold">
            <button type="button" onClick={() => setWho("shop")} className={cn("flex-1 rounded-full px-2 py-1.5", who === "shop" ? "bg-white text-[#d32029] shadow" : "text-slate-500")}>ลิงก์ของร้าน</button>
            <button type="button" onClick={() => setWho("me")} className={cn("flex-1 rounded-full px-2 py-1.5", who === "me" ? "bg-white text-[#d32029] shadow" : "text-slate-500")}>ลิงก์ของฉัน ({me.name.split(" ")[0]})</button>
          </div>
        )}
        <div className="mt-3 grid place-items-center rounded-2xl bg-slate-50 p-3">
          <div className="grid h-[210px] w-[210px] place-items-center rounded-xl bg-white ring-1 ring-slate-200">
            {qr ? <QrImg src={qr} size={200} /> : <span className="text-[11px] text-slate-400">กำลังสร้าง QR…</span>}
          </div>
          <p className="mt-2 break-all text-center font-mono text-[11px] text-indigo-700">{url}</p>
          {mine && <p className="mt-1 text-[11px] font-semibold text-emerald-700">ลิงก์นี้ผูกกับ {me!.name} · คำชมจะขึ้นชื่อพนักงาน</p>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => copy(url, "url")} className={cn(btn, "inline-flex items-center gap-1.5 bg-slate-900 text-white")}><Icon name="content_copy" style={{ fontSize: 16 }} />{done === "url" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
          <a href={lineShare(store, lineUrl)} target="_blank" rel="noopener noreferrer" className={cn(btn, "bg-[#06c755] text-white")}>ส่งเข้า LINE</a>
          {qr && <a href={qr} download={`QR-${store.code}.png`} className={cn(btn, "inline-flex items-center gap-1.5 bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="download" style={{ fontSize: 16 }} />ดาวน์โหลด QR (PNG)</a>}
        </div>
        <p className="mt-2 text-[10.5px] text-slate-400">ลิงก์ที่ส่งทาง LINE แยกแหล่งที่มา (QR / LINE) เพื่อดูว่าช่องทางไหนได้คำตอบมากกว่า</p>
      </div>
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold text-slate-900">ป้ายตั้งโต๊ะหน้าร้าน</p>
        <p className="mb-3 text-[11.5px] text-slate-500">กด พิมพ์ / บันทึก PDF แล้วเลือก ขนาด A5 หรือ A6 พิมพ์ติดโต๊ะรับลูกค้าได้เลย</p>
        <DeskSign store={store} qr={qr} />
        <button type="button" onClick={() => window.print()} className={cn(btn, "mt-3 flex w-full items-center justify-center gap-1.5 bg-[#d32029] text-white")}><Icon name="print" style={{ fontSize: 17 }} />พิมพ์ / บันทึกเป็น PDF</button>
      </div>
      <p className="px-1 text-[10.5px] text-slate-400">Admin หมุนโค้ดลิงก์ใหม่ได้ (ป้ายเก่าใช้ไม่ได้) เมื่อโค้ดหลุดหรือถูกสแปม · ร้านที่ปิดตัวแทนแล้ว ลิงก์จะปิดเอง</p>
    </div>
  );
}

/* ---------- ลูกค้า (ฟอร์ม) ---------- */
const emoji = ["😞", "🙁", "😐", "🙂", "😍"];
function Scale5({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="mt-2">
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => onChange(n)} className={cn("flex-1 rounded-xl border py-2 text-center transition", value === n ? "border-[#d32029] bg-red-50 ring-2 ring-red-100" : "border-slate-200 bg-white")}>
            <span className="block text-[18px]">{emoji[n - 1]}</span><span className="block text-[11px] font-bold text-slate-600">{n}</span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[9.5px] text-slate-400"><span>ไม่พึงพอใจอย่างยิ่ง</span><span>พอใจอย่างยิ่ง</span></div>
    </div>
  );
}
function Chips({ items, value, onChange }: { items: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {items.map((x) => {
        const on = value.includes(x);
        return <button key={x} type="button" onClick={() => onChange(on ? value.filter((y) => y !== x) : [...value, x])} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", on ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{on ? "✓ " : ""}{x}</button>;
      })}
    </div>
  );
}
interface FormState { purposes: string[]; products: string[]; r: Record<string, number>; usedEstimate: boolean | null; est: number; overall: number; refer: number; impress: string; improve: string; contactOk: boolean | null; name: string; phone: string; consent: boolean }
const EMPTY: FormState = { purposes: [], products: [], r: {}, usedEstimate: null, est: 0, overall: 0, refer: 0, impress: "", improve: "", contactOk: null, name: "", phone: "", consent: false };

function CustomerView({ jobRef }: { jobRef: string | null }) {
  const [storeCode, setStoreCode] = useState(STORES[0].code);
  const store = STORES.find((s) => s.code === storeCode)!;
  const [step, setStep] = useState(0);
  const [f, setF] = useState<FormState>(EMPTY);
  const set = (p: Partial<FormState>) => setF((x) => ({ ...x, ...p }));
  const ok0 = f.purposes.length > 0 && f.products.length > 0;
  const ok1 = RATING_QS.every((q) => f.r[q.key]) && f.usedEstimate !== null && (!f.usedEstimate || f.est > 0);
  const ok2 = f.overall > 0 && f.refer > 0 && f.contactOk !== null && (f.contactOk ? !!f.name.trim() && f.phone.replace(/\D/g, "").length >= 9 && f.consent : true);
  const low = f.overall > 0 && (f.overall <= 2 || Object.values(f.r).some((v) => v <= 2));
  const steps = ["ใช้บริการเรื่องอะไร", "ให้คะแนน", "ภาพรวม", ""];
  return (
    <div className="space-y-3">
      <div className={cn(card, "flex items-center gap-2 p-3")}>
        <p className="text-[11px] font-semibold text-slate-500">ลูกค้าสแกน QR ของร้าน</p>
        <select value={storeCode} onChange={(e) => { setStoreCode(e.target.value); setStep(0); setF(EMPTY); }} className={cn(inputCls, "!py-1.5")}>
          {STORES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
        </select>
      </div>
      <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-[28px] border-[6px] border-slate-900 bg-slate-50 shadow-lg">
        <div className="bg-gradient-to-br from-[#8f1114] to-[#d32029] px-4 pb-4 pt-5 text-white">
          <p className="text-[10.5px] text-red-100">แบบประเมินความพึงพอใจ</p>
          <p className="text-[17px] font-extrabold leading-tight">{store.name}</p>
          {jobRef && <p className="mt-1 inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10.5px]">ประเมินงาน {jobRef}</p>}
          {step < 3 && <div className="mt-3 flex gap-1">{[0, 1, 2].map((i) => <div key={i} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-white" : "bg-white/30")} />)}</div>}
          {step < 3 && <p className="mt-1 text-[10.5px] text-red-100">ขั้นที่ {step + 1}/3 · {steps[step]}</p>}
        </div>
        <div className="space-y-4 p-4">
          {step === 0 && (<>
            <div><p className="text-[13px] font-bold text-slate-900">วัตถุประสงค์ในการเข้ามาใช้บริการ <span className="text-red-600">*</span></p><p className="text-[10.5px] text-slate-400">เลือกได้มากกว่า 1 คำตอบ</p><Chips items={PURPOSES} value={f.purposes} onChange={(v) => set({ purposes: v })} /></div>
            <div><p className="text-[13px] font-bold text-slate-900">สินค้าหรือบริการที่ท่านสนใจ <span className="text-red-600">*</span></p><Chips items={PRODUCTS} value={f.products} onChange={(v) => set({ products: v })} /></div>
          </>)}
          {step === 1 && (<>
            {RATING_QS.map((q) => (<div key={q.key}><p className="text-[12.5px] font-bold leading-snug text-slate-900">{q.text}</p><Scale5 value={f.r[q.key] ?? 0} onChange={(n) => set({ r: { ...f.r, [q.key]: n } })} /></div>))}
            <div>
              <p className="text-[12.5px] font-bold text-slate-900">ท่านใช้บริการถอดแบบประมาณการหรือไม่ <span className="text-red-600">*</span></p>
              <div className="mt-2 flex gap-2">{[true, false].map((v) => <button key={String(v)} type="button" onClick={() => set({ usedEstimate: v, est: v ? f.est : 0 })} className={cn("flex-1 rounded-xl border py-2 text-[12.5px] font-bold", f.usedEstimate === v ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{v ? "ใช้บริการ" : "ไม่ได้ใช้บริการ"}</button>)}</div>
            </div>
            {f.usedEstimate && <div><p className="text-[12.5px] font-bold leading-snug text-slate-900">{ESTIMATE_Q}</p><Scale5 value={f.est} onChange={(n) => set({ est: n })} /></div>}
          </>)}
          {step === 2 && (<>
            <div><p className="text-[12.5px] font-bold text-slate-900">{OVERALL_Q} <span className="text-red-600">*</span></p><Scale5 value={f.overall} onChange={(n) => set({ overall: n })} /></div>
            <div>
              <p className="text-[12.5px] font-bold text-slate-900">{REFER_Q} <span className="text-red-600">*</span></p>
              <div className="mt-2 grid grid-cols-10 gap-1">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => set({ refer: n })} className={cn("rounded-lg border py-2 text-[12px] font-bold", f.refer === n ? "border-[#d32029] bg-[#d32029] text-white" : "border-slate-200 bg-white text-slate-600")}>{n}</button>)}</div>
              <div className="mt-1 flex justify-between text-[9.5px] text-slate-400"><span>ไม่พึงพอใจอย่างยิ่ง</span><span>พอใจอย่างยิ่ง</span></div>
            </div>
            <div><p className="text-[12.5px] font-bold text-slate-900">สิ่งที่ท่านประทับใจ <span className="font-normal text-slate-400">(ไม่บังคับ)</span></p><textarea value={f.impress} onChange={(e) => set({ impress: e.target.value })} rows={2} className={cn(inputCls, "mt-1")} /></div>
            <div><p className="text-[12.5px] font-bold text-slate-900">สิ่งที่อยากให้แก้ไขปรับปรุง <span className="font-normal text-slate-400">(ไม่บังคับ)</span></p><textarea value={f.improve} onChange={(e) => set({ improve: e.target.value })} rows={2} className={cn(inputCls, "mt-1")} /></div>
            <div>
              <p className="text-[12.5px] font-bold leading-snug text-slate-900">บริษัทฯ ขออนุญาตติดต่อกลับ เพื่อสอบถามข้อมูลเพิ่มเติม ท่านสะดวกหรือไม่ <span className="text-red-600">*</span></p>
              <div className="mt-2 flex gap-2">{[true, false].map((v) => <button key={String(v)} type="button" onClick={() => set({ contactOk: v })} className={cn("flex-1 rounded-xl border py-2 text-[12.5px] font-bold", f.contactOk === v ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>{v ? "สะดวก" : "ไม่สะดวก"}</button>)}</div>
            </div>
            {f.contactOk && (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <p className="text-[11px] font-semibold text-emerald-800">ขึ้นเฉพาะเมื่อท่านสะดวกให้ติดต่อกลับ</p>
                <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="ชื่อ-นามสกุล *" className={inputCls} />
                <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="numeric" placeholder="เบอร์ติดต่อ (ตัวเลขเท่านั้น) *" className={inputCls} />
                <label className="flex items-start gap-2 text-[11px] leading-snug text-slate-600"><input type="checkbox" checked={f.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-0.5" />ข้าพเจ้ายินยอมให้ร้านและ SCG ใช้ชื่อและเบอร์โทรเพื่อติดต่อกลับเรื่องการให้บริการนี้เท่านั้น</label>
              </div>
            )}
          </>)}
          {step === 3 && (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600"><Icon name="check_circle" style={{ fontSize: 34 }} /></div>
              <p className="text-[16px] font-extrabold text-slate-900">ขอบคุณสำหรับความคิดเห็น</p>
              <p className="text-[12px] text-slate-500">ระบบส่งคำตอบถึงร้านและทีมดูแลแล้ว (Mock — ไม่ได้บันทึกจริง)</p>
              {f.overall >= 4 && f.refer >= 9 && (
                <div className="rounded-xl bg-amber-50 p-3 text-[12px] text-amber-900"><p className="font-bold">พอใจมาก? ช่วยรีวิวร้านบน Google Maps ได้ไหม</p><span className="mt-2 inline-block rounded-full bg-amber-500 px-4 py-1.5 text-[12px] font-bold text-white">⭐ เขียนรีวิวบน Google</span></div>
              )}
              {low && <div className="rounded-xl bg-rose-50 p-3 text-[12px] text-rose-800">ขออภัยที่ประสบการณ์ไม่เป็นไปตามที่คาด {f.contactOk ? "ทีมงานจะติดต่อกลับโดยเร็ว" : "ท่านแจ้งเพิ่มเติมกับร้านได้ทุกเมื่อ"}<br /><span className="text-[10.5px] opacity-80">(ระบบเปิดเคสให้ Coach ติดตามทันที)</span></div>}
              <button type="button" onClick={() => { setStep(0); setF(EMPTY); }} className="text-[12px] font-bold text-slate-400 underline">เริ่มทดลองใหม่</button>
            </div>
          )}
        </div>
        {step < 3 && (
          <div className="flex gap-2 border-t border-slate-200 bg-white p-3">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className={cn(btn, "bg-white text-slate-600 ring-1 ring-slate-200")}>ย้อนกลับ</button>}
            <button type="button" disabled={step === 0 ? !ok0 : step === 1 ? !ok1 : !ok2} onClick={() => setStep(step + 1)} className={cn(btn, "flex-1 bg-[#d32029] text-white")}>{step === 2 ? "ส่งแบบประเมิน" : "ถัดไป"}</button>
          </div>
        )}
      </div>
      <p className="px-1 text-center text-[10.5px] text-slate-400">คำถามคงตามฟอร์ม Google เดิม · ช่องความเห็นแยกเป็น 2 ช่อง ไม่บังคับ · ชื่อ-เบอร์ขึ้นเฉพาะเมื่อลูกค้าสะดวกให้ติดต่อกลับ</p>
    </div>
  );
}

/* ---------- Coach / Area ---------- */
const scoreOf = (r: MockResponse) => Math.round(((r.overall / 5) * 100));
function ScorePill({ r }: { r: MockResponse }) {
  const v = scoreOf(r);
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", v >= 80 ? "bg-emerald-100 text-emerald-700" : v >= 60 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700")}>{v}%</span>;
}
function CoachView() {
  const [list, setList] = useState(RESPONSES);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  const cur = list.find((x) => x.id === openId) ?? null;
  const store = (code: string) => STORES.find((s) => s.code === code)!;
  const staff = (rep?: string) => STAFF.find((s) => s.rep === rep)?.name ?? null;
  const openCases = list.filter((x) => x.vocCase && x.vocCase.status !== "closed").length;
  const avg = useMemo(() => Math.round(list.reduce((a, x) => a + scoreOf(x), 0) / list.length), [list]);
  const setCase = (id: string, status: "open" | "called" | "closed", n: string) => setList((l) => l.map((x) => (x.id === id ? { ...x, vocCase: { status, note: n || x.vocCase?.note || "" } } : x)));
  if (cur) {
    const stores = store(cur.storeCode);
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setOpenId(null)} className="inline-flex items-center gap-1 text-[12px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 16 }} />กลับรายการ</button>
        <div className={cn(card, "p-4")}>
          <div className="flex items-start justify-between gap-2"><div><p className="text-[11px] text-slate-500">{cur.id} · {cur.at} · {cur.source}</p><p className="text-[14px] font-bold text-slate-900">{stores.name}</p>{staff(cur.rep) && <p className="text-[11.5px] text-emerald-700">ผูกกับพนักงาน {staff(cur.rep)}</p>}</div><ScorePill r={cur} /></div>
          <div className="mt-3 space-y-1.5">
            {RATING_QS.map((q) => <div key={q.key} className="flex items-center gap-2 text-[11px]"><span className="w-[58%] shrink-0 truncate text-slate-600">{q.text}</span><div className="h-2 flex-1 rounded-full bg-slate-100"><div className={cn("h-2 rounded-full", cur.ratings[q.key] <= 2 ? "bg-rose-500" : "bg-emerald-500")} style={{ width: `${cur.ratings[q.key] * 20}%` }} /></div><b className="w-4 text-right">{cur.ratings[q.key]}</b></div>)}
            <div className="flex justify-between border-t border-slate-100 pt-1.5 text-[11.5px]"><span>โดยรวม <b>{cur.overall}/5</b></span><span>แนะนำต่อ <b>{cur.refer}/10</b></span></div>
          </div>
          {(cur.impress || cur.improve) && <div className="mt-2 space-y-1 rounded-xl bg-slate-50 p-2.5 text-[12px]">{cur.impress && <p><b className="text-emerald-700">ประทับใจ:</b> {cur.impress}</p>}{cur.improve && <p><b className="text-rose-700">ปรับปรุง:</b> {cur.improve}</p>}</div>}
          <p className="mt-2 text-[11.5px] text-slate-500">{cur.contactOk ? <>ติดต่อกลับได้: <b className="text-slate-800">{cur.name}</b> · {cur.phone}</> : "ลูกค้าไม่สะดวกให้ติดต่อกลับ (ไม่มีชื่อ-เบอร์)"}</p>
        </div>
        {cur.vocCase && (
          <div className={cn(card, "border-rose-200 bg-rose-50/60 p-4")}>
            <p className="text-[13px] font-bold text-rose-800">เคสติดตามคะแนนต่ำ · {cur.vocCase.status === "open" ? "รอติดตาม" : cur.vocCase.status === "called" ? "โทรกลับแล้ว" : "ปิดเคสแล้ว"}</p>
            <p className="text-[11px] text-rose-700">ระบบแจ้งเตือน Coach ภายในไม่กี่นาทีหลังลูกค้าส่งแบบประเมิน</p>
            {cur.vocCase.note && <p className="mt-1 rounded-lg bg-white p-2 text-[12px] text-slate-700">บันทึก: {cur.vocCase.note}</p>}
            {cur.vocCase.status !== "closed" && (<>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="บันทึกสิ่งที่ทำ (เช่น โทรแล้ว นัดส่งของพรุ่งนี้)" className={cn(inputCls, "mt-2")} />
              <div className="mt-2 flex gap-2">
                {cur.vocCase.status === "open" && <button type="button" onClick={() => { setCase(cur.id, "called", note); setNote(""); }} className={cn(btn, "bg-amber-500 text-white")}>โทรกลับแล้ว</button>}
                <button type="button" disabled={!note.trim() && !cur.vocCase.note} onClick={() => { setCase(cur.id, "closed", note); setNote(""); }} className={cn(btn, "bg-emerald-600 text-white")}>ปิดเคส</button>
              </div>
            </>)}
          </div>
        )}
        <div className={cn(card, "p-4")}>
          <p className="text-[13px] font-bold text-slate-900">งานที่เชื่อมโยง <span className="text-[11px] font-normal text-slate-400">· ลูกค้าคนนี้เคยซื้ออะไร</span></p>
          {cur.matches.length === 0 && <p className="mt-2 text-[12px] text-slate-400">ยังไม่พบงานที่ตรงกัน (ลูกค้าไม่ได้กรอกเบอร์ หรือยังไม่มีงานในช่วง 90 วัน) — เลือกงานเองได้จากรายการของร้าน</p>}
          <div className="mt-2 space-y-2">
            {cur.matches.map((m) => {
              const key = `${cur.id}:${m.id}`;
              const done = confirmed[key] || m.conf === "สูง" && m.basis.startsWith("ผูกจาก");
              return (
                <div key={key} className="rounded-xl border border-slate-200 p-2.5">
                  <div className="flex items-center justify-between gap-2"><p className="text-[12px] font-bold text-slate-800"><span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] text-slate-600">{m.type}</span>{m.id}</p><span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", m.conf === "สูง" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800")}>ความมั่นใจ {m.conf}</span></div>
                  <p className="text-[11.5px] text-slate-600">{m.label}{m.amount ? ` · ${baht(m.amount)}` : ""}</p>
                  <p className="text-[10.5px] text-slate-400">เหตุผลที่จับคู่: {m.basis}</p>
                  {done ? <p className="mt-1 text-[11px] font-bold text-emerald-700">✓ ผูกกับงานนี้แล้ว</p> : <button type="button" onClick={() => setConfirmed({ ...confirmed, [key]: true })} className="mt-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-[11.5px] font-bold text-white">ใช่ ผูกกับงานนี้</button>}
                </div>
              );
            })}
          </div>
        </div>
        {cur.matches.length > 0 && (
          <div className={cn(card, "p-4")}>
            <p className="text-[13px] font-bold text-slate-900">ประวัติการซื้อของลูกค้า <span className="text-[11px] font-normal text-slate-400">(ตัวอย่าง)</span></p>
            <table className="mt-2 w-full text-[11.5px]"><tbody>{PURCHASES.map((p) => <tr key={p.item} className="border-t border-slate-100"><td className="py-1.5 pr-2 text-slate-400">{p.date}</td><td className="py-1.5 pr-2 text-slate-700">{p.item}</td><td className="py-1.5 pr-2 text-slate-400">{p.src}</td><td className="py-1.5 text-right font-bold">{baht(p.amount)}</td></tr>)}</tbody></table>
            <p className="mt-1 text-[10.5px] text-slate-400">ชื่อ-เบอร์ลูกค้าเห็นเฉพาะ Coach / Area / Admin และร้านเจ้าของ</p>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <div className={cn(card, "p-3 text-center")}><p className="text-[10.5px] text-slate-500">คะแนนเฉลี่ย</p><p className="text-[20px] font-extrabold text-slate-900">{avg}%</p></div>
        <div className={cn(card, "p-3 text-center")}><p className="text-[10.5px] text-slate-500">ผู้ตอบ</p><p className="text-[20px] font-extrabold text-slate-900">{list.length}</p></div>
        <div className={cn(card, "p-3 text-center", openCases > 0 && "border-rose-200 bg-rose-50")}><p className="text-[10.5px] text-slate-500">เคสรอติดตาม</p><p className={cn("text-[20px] font-extrabold", openCases > 0 ? "text-rose-600" : "text-slate-900")}>{openCases}</p></div>
      </div>
      {openCases > 0 && <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-semibold text-rose-800">มีลูกค้าให้คะแนนต่ำ {openCases} ราย รอติดตาม · กดรายการสีแดงเพื่อเปิดเคส</div>}
      <p className="px-1 text-[11px] font-bold text-slate-500">ผลประเมินล่าสุด</p>
      {list.map((r) => (
        <button key={r.id} type="button" onClick={() => setOpenId(r.id)} className={cn(card, "w-full p-3 text-left", r.vocCase && r.vocCase.status !== "closed" && "border-rose-300 bg-rose-50/40")}>
          <div className="flex items-center justify-between gap-2"><p className="text-[12px] font-bold text-slate-800">{r.id} · {store(r.storeCode).name}</p><ScorePill r={r} /></div>
          <p className="text-[11px] text-slate-500">{r.at} · {r.source}{staff(r.rep) ? ` · ${staff(r.rep)}` : ""}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", r.matches.length ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-500")}>{r.matches.length ? `เชื่อมกับ ${r.matches.length} งาน` : "ยังไม่เชื่อมงาน"}</span>
            {r.vocCase && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-semibold text-rose-700">เคส: {r.vocCase.status === "open" ? "รอติดตาม" : r.vocCase.status === "called" ? "โทรแล้ว" : "ปิดแล้ว"}</span>}
          </div>
        </button>
      ))}
    </div>
  );
}

/* ---------- ลิงก์ตามงาน ---------- */
function JobsView({ onPreview }: { onPreview: (ref: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const store = STORES[0];
  const job = JOBS_FOR_LINK.find((j) => j.ref === sel) ?? null;
  const url = surveyUrl(store.token, { job: job?.ref ?? "", rep: "SR0001", src: "job" });
  const qr = useQr(url);
  const { done, copy } = useCopy();
  return (
    <div className="space-y-3">
      <p className="px-1 text-[11.5px] text-slate-500">ในหน้ารายละเอียดงาน (Timeline / BOQ / ลิงก์ชำระเงิน) เมื่องานปิดหรือส่งมอบ ระบบเตือนพนักงานขายให้ส่งแบบประเมิน ลิงก์ฝังเลขงานไว้ ลูกค้าตอบแล้วผูกกับงานอัตโนมัติ ไม่ต้องจับคู่ด้วยเบอร์</p>
      {JOBS_FOR_LINK.map((j) => (
        <div key={j.ref} className={cn(card, "p-3", sel === j.ref && "border-[#d32029] ring-2 ring-red-100")}>
          <p className="text-[11px] text-slate-500"><span className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold">{j.kind}</span>{j.ref}</p>
          <p className="text-[13px] font-bold text-slate-900">{j.title} · {j.customer}</p>
          <p className="text-[11px] text-amber-700">{j.state}</p>
          <button type="button" onClick={() => setSel(sel === j.ref ? null : j.ref)} className={cn(btn, "mt-2 inline-flex items-center gap-1.5 !py-1.5 text-[12px]", sel === j.ref ? "bg-slate-200 text-slate-700" : "bg-[#d32029] text-white")}><Icon name="qr_code_2" style={{ fontSize: 16 }} />{sel === j.ref ? "ซ่อน" : "ส่งแบบประเมินงานนี้"}</button>
          {sel === j.ref && (
            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-center">
              <div className="mx-auto grid h-[170px] w-[170px] place-items-center rounded-xl bg-white ring-1 ring-slate-200">{qr ? <QrImg src={qr} size={160} /> : <span className="text-[11px] text-slate-400">กำลังสร้าง…</span>}</div>
              <p className="mt-2 break-all font-mono text-[10.5px] text-indigo-700">{url}</p>
              <p className="mt-1 text-[10.5px] text-slate-500">ผูกกับงาน {j.ref} · พนักงานผู้ส่ง SR0001</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => copy(url, j.ref)} className={cn(btn, "!py-1.5 text-[12px] bg-slate-900 text-white")}>{done === j.ref ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
                <a href={lineShare(store, url)} target="_blank" rel="noopener noreferrer" className={cn(btn, "!py-1.5 text-[12px] bg-[#06c755] text-white")}>ส่งเข้า LINE</a>
                <button type="button" onClick={() => onPreview(j.ref)} className={cn(btn, "!py-1.5 text-[12px] bg-white text-slate-700 ring-1 ring-slate-200")}>ดูหน้าที่ลูกค้าเห็น</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- Flow ---------- */
function FlowView() {
  const rows: [string, string, string][] = [
    ["1", "Admin / ระบบ", "สร้างลิงก์และ QR ให้ทุกร้านที่เปิดอยู่ (โค้ดสุ่มต่อร้าน) · พนักงานมีลิงก์ของตัวเองผูกกับร้านเดียวกัน"],
    ["2", "ร้าน / พนักงาน", "เปิด เครื่องมือ > แบบประเมินลูกค้า · ดาวน์โหลด QR / พิมพ์ป้ายตั้งโต๊ะ / ส่ง LINE"],
    ["3", "ลูกค้า", "สแกน QR หรือกดลิงก์ ตอบ 3 ขั้นบนมือถือ ไม่ต้อง login"],
    ["4", "ระบบ", "เก็บคำตอบลง cust_sat_lines เดิม (รายงานความพึงพอใจ / สัดส่วนผู้ประเมินใช้ต่อได้) · ชื่อ-เบอร์เก็บแยก"],
    ["5", "ระบบ", "ผูกกับงาน: ถ้ามาจากลิงก์ตามงาน = ผูกทันที ; ถ้ามาจากป้าย = จับคู่ด้วยเบอร์กับ Lead / BOQ / ลิงก์ชำระเงิน / CRM แล้วให้ Coach ยืนยัน"],
    ["6", "Coach / Area", "ดูผล + ประวัติการซื้อของลูกค้า · คะแนนต่ำ = เคสติดตามจนปิด"],
  ];
  return (
    <div className="space-y-3">
      <div className={cn(card, "divide-y divide-slate-100")}>{rows.map((r) => <div key={r[0]} className="flex gap-3 p-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#d32029] text-[11px] font-bold text-white">{r[0]}</span><div><p className="text-[12px] font-bold text-slate-900">{r[1]}</p><p className="text-[11.5px] text-slate-600">{r[2]}</p></div></div>)}</div>
      <div className={cn(card, "p-4 text-[12px] text-slate-600")}>
        <p className="font-bold text-slate-900">แผนการทำ</p>
        <p className="mt-1"><b>เฟส 1</b> ลิงก์/QR ต่อร้าน + ฟอร์มในแอป + ป้ายตั้งโต๊ะ + การ์ดในเครื่องมือ (รันคู่กับ Google Form ระหว่างย้าย)</p>
        <p><b>เฟส 2</b> ลิงก์ตามงาน + จับคู่เบอร์อัตโนมัติ + หน้าประวัติลูกค้า</p>
        <p><b>เฟส 3</b> DI / Odoo ระดับใบสั่งขาย + เคสคะแนนต่ำ + ชวนรีวิว Google</p>
        <p className="mt-2 text-[11px] text-slate-400">ใช้กับ Housing Expert / SCG Home / GT ฟอร์มเดียวกัน · แบบสอบถาม สินค้าและร้าน SCG Home (อีกชุด) ยังแยกไว้</p>
      </div>
    </div>
  );
}

export function SurveyMockScreen() {
  const [tab, setTab] = useState<Tab>("store");
  const [jobRef, setJobRef] = useState<string | null>(null);
  const me = TABS.find((t) => t.key === tab);
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <style>{`@media print { body * { visibility: hidden !important; } #desk-sign, #desk-sign * { visibility: visible !important; } #desk-sign { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(1.5); box-shadow: none; } @page { size: A5; margin: 0; } }`}</style>
      <div className="print:hidden border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[11px] text-amber-800">หน้าตัวอย่าง (mock) — ข้อมูลสมมติ ไม่บันทึกลงระบบจริง · รีเฟรชแล้วกลับค่าเริ่มต้น</div>
      <header className="print:hidden sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-md px-4 pb-2 pt-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0"><p className="text-[10px] text-slate-500">แบบประเมินความพึงพอใจลูกค้า</p><h1 className="truncate text-[17px] font-bold text-slate-900">{tab === "flow" ? "Flow การทำงาน" : "ลิงก์ / QR ต่อร้าน"}</h1></div>
            <button type="button" onClick={() => setTab(tab === "flow" ? "store" : "flow")} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11.5px] font-semibold text-slate-700"><Icon name="account_tree" style={{ fontSize: 16 }} />{tab === "flow" ? "กลับ" : "ดู Flow"}</button>
          </div>
          {tab !== "flow" && <div className="mt-2 flex rounded-full bg-slate-100 p-0.5 text-[10.5px] font-semibold">{TABS.map((t) => <button key={t.key} type="button" onClick={() => { setTab(t.key); if (t.key !== "customer") setJobRef(null); }} className={cn("flex-1 rounded-full px-1.5 py-1.5 transition", tab === t.key ? "bg-white text-[#d32029] shadow" : "text-slate-500")}>{t.label}</button>)}</div>}
          {me && tab !== "flow" && <p className="mt-1 text-[10.5px] text-slate-500">{me.who}</p>}
        </div>
      </header>
      <main className="mx-auto max-w-md space-y-3 px-4 pt-4">
        {tab === "store" && <StoreView />}
        {tab === "customer" && <CustomerView jobRef={jobRef} />}
        {tab === "coach" && <CoachView />}
        {tab === "jobs" && <JobsView onPreview={(r) => { setJobRef(r); setTab("customer"); }} />}
        {tab === "flow" && <FlowView />}
      </main>
    </div>
  );
}
