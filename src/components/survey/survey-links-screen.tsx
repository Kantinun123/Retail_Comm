"use client";
/* แบบประเมินความพึงพอใจบริการ — หน้า "เครื่องมือ" ของร้าน / พนักงาน / Area / Admin
   ลิงก์ + QR ต่อร้าน (และของพนักงานแต่ละคน) · ส่ง LINE · ดาวน์โหลด QR · ป้ายตั้งโต๊ะพิมพ์ได้ · คำตอบล่าสุด */
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/commission/icon";
import { BoqHeader, btn, card, inputCls } from "@/components/commission/boq/boq-shared";
import { cn } from "@/lib/utils";
import { SURVEY_TITLE, logosFor, surveyLink } from "@/lib/commission/survey-shared";

interface StoreOpt { code: string; name: string; model: string | null }
interface LinksResp { ok: boolean; error?: string; stores: StoreOpt[]; dealer: StoreOpt | null; canRotate?: boolean; store: { token: string } | null; mine: { token: string } | null; stats?: { month: number; total: number } }
interface RespItem { id: string; at: string; source: string | null; rep: string | null; overall: number | null; refer: number | null; impress: string; improve: string; contactOk: boolean; name: string | null; phone: string | null }

const baseUrl = () => process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== "undefined" ? window.location.origin : "");

function useQr(text: string | null) {
  const [res, setRes] = useState<{ t: string; d: string } | null>(null);
  useEffect(() => {
    if (!text) return;
    let on = true;
    QRCode.toDataURL(text, { margin: 1, width: 720, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } })
      .then((d) => { if (on) setRes({ t: text, d }); }).catch(() => {});
    return () => { on = false; };
  }, [text]);
  return text && res && res.t === text ? res.d : null;
}
function LogoImg({ src, alt, className }: { src: string; alt: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={className} />;
}
function QrImg({ src, size }: { src: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR แบบประเมิน" style={{ width: size, height: size }} />;
}
const dateTh = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const lineShare = (name: string, url: string) => `https://line.me/R/share?text=${encodeURIComponent(`ขอบคุณที่ใช้บริการ ${name}\nรบกวนประเมินความพึงพอใจ ใช้เวลาไม่ถึง 1 นาที\n${url}`)}`;

/** ป้ายตั้งโต๊ะ: SCG Home = โลโก้ HSE + SCG Home คู่กัน ; HSE = HSE อย่างเดียว */
function DeskSign({ store, qr, url }: { store: StoreOpt; qr: string | null; url: string }) {
  const logos = logosFor(store.model);
  return (
    <div id="desk-sign" className="mx-auto w-[300px] rounded-3xl border-4 border-[#d32029] bg-white p-5 text-center shadow-lg">
      <div className="flex items-center justify-center gap-3">
        {logos.map((l) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={l.src} src={l.src} alt={l.alt} className="h-[72px] w-[72px] object-contain" />
        ))}
      </div>
      <p className="mt-2 text-[16px] font-extrabold leading-tight text-slate-900">{store.name}</p>
      <p className="mt-2 text-[19px] font-extrabold leading-tight text-[#d32029]">{SURVEY_TITLE}</p>
      <p className="mt-1 text-[12px] text-slate-600">บอกเราหน่อยว่าคุณพอใจแค่ไหน</p>
      <div className="mx-auto mt-3 grid h-[200px] w-[200px] place-items-center rounded-2xl bg-white ring-1 ring-slate-200">
        {qr ? <QrImg src={qr} size={190} /> : <span className="text-[11px] text-slate-400">กำลังสร้าง QR…</span>}
      </div>
      <p className="mt-3 text-[13px] font-bold text-slate-800">สแกนด้วยกล้องมือถือ · ใช้เวลาไม่ถึง 1 นาที</p>
      <p className="mt-1 break-all text-[9.5px] text-slate-400">{url.replace(/\?.*$/, "")}</p>
    </div>
  );
}

export function SurveyLinksScreen() {
  const [dealer, setDealer] = useState<string | null>(null);
  const [data, setData] = useState<LinksResp | null>(null);
  const [err, setErr] = useState("");
  const [reload, setReload] = useState(0);
  const [who, setWho] = useState<"shop" | "me">("shop");
  const [copied, setCopied] = useState<string | null>(null);
  const [resp, setResp] = useState<RespItem[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stop = false;
    fetch(`/api/survey/links${dealer ? `?dealer=${encodeURIComponent(dealer)}` : ""}`).then((r) => r.json()).then((j: LinksResp) => {
      if (stop) return;
      if (!j.ok) { setErr(j.error ?? "โหลดไม่สำเร็จ"); setData(null); return; }
      setErr(""); setData(j);
      if (j.dealer) {
        fetch(`/api/survey/responses?dealer=${encodeURIComponent(j.dealer.code)}`).then((r) => r.json()).then((x) => !stop && setResp(x.ok ? x.items : [])).catch(() => !stop && setResp([]));
      }
    }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [dealer, reload]);

  const store = data?.dealer ?? null;
  const token = who === "me" && data?.mine ? data.mine.token : data?.store?.token ?? null;
  const base = baseUrl();
  const url = token ? surveyLink(base, token, { src: "qr" }) : null;
  const lineUrl = token ? surveyLink(base, token, { src: "line" }) : null;
  const qr = useQr(url);
  const copy = (text: string, key: string) => { navigator.clipboard?.writeText(text).catch(() => {}); setCopied(key); setTimeout(() => setCopied(null), 1500); };
  async function rotate() {
    if (!store || !confirm("หมุนโค้ดลิงก์ใหม่?\nQR / ป้ายตั้งโต๊ะที่พิมพ์ไว้เดิมจะใช้ไม่ได้ทันที")) return;
    setBusy(true);
    const r = await fetch("/api/survey/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "rotate", dealer: store.code, rep: null }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    setBusy(false);
    if (r.ok) setReload((x) => x + 1); else alert(r.error ?? "หมุนโค้ดไม่สำเร็จ");
  }

  if (err) return (<><BoqHeader eyebrow="เครื่องมือ" title={SURVEY_TITLE} back="/app/tools" /><p className="py-10 text-center text-[13px] text-slate-500">{err}</p></>);
  if (!data) return (<><BoqHeader eyebrow="เครื่องมือ" title={SURVEY_TITLE} back="/app/tools" /><p className="py-10 text-center text-[12px] text-slate-400">กำลังโหลด…</p></>);
  if (!store) return (<><BoqHeader eyebrow="เครื่องมือ" title={SURVEY_TITLE} back="/app/tools" /><p className="py-10 text-center text-[13px] text-slate-500">ยังไม่มีร้านที่คุณดูแล</p></>);
  const warnLocal = typeof window !== "undefined" && /localhost|127\.0\.0\.1/.test(window.location.hostname);
  return (
    <>
      <style>{`@media print { body * { visibility: hidden !important; } #desk-sign, #desk-sign * { visibility: visible !important; } #desk-sign { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(1.5); box-shadow: none; } @page { size: A5; margin: 0; } }`}</style>
      <div className="print:hidden">
        <BoqHeader eyebrow="เครื่องมือ" title={SURVEY_TITLE} sub="ลิงก์ / QR ให้ลูกค้าประเมินร้าน · ผลเข้าหน้าความพึงพอใจอัตโนมัติ" back="/app/tools" />
      </div>
      <div className="space-y-3 pb-6">
        <div className="print:hidden space-y-3">
          {data.stores.length > 1 && (
            <div className={cn(card, "p-3")}>
              <label className="text-[11px] font-semibold text-slate-500">เลือกร้าน</label>
              <select value={store.code} onChange={(e) => { setDealer(e.target.value); setWho("shop"); setResp(null); }} className={cn(inputCls, "mt-1")}>
                {data.stores.map((s) => <option key={s.code} value={s.code}>{s.name} · {s.model}</option>)}
              </select>
            </div>
          )}
          <div className={cn(card, "p-4")}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="text-[14px] font-bold text-slate-900">{store.name}</p><p className="text-[11.5px] text-slate-500">{store.model} · ตอบผ่านแอปแล้ว เดือนนี้ <b>{data.stats?.month ?? 0}</b> · ทั้งหมด {data.stats?.total ?? 0}</p></div>
              <div className="flex shrink-0 gap-1">{logosFor(store.model).map((l) => <LogoImg key={l.src} src={l.src} alt={l.alt} className="h-10 w-10 rounded-lg object-contain ring-1 ring-slate-100" />)}</div>
            </div>
            {data.mine && (
              <div className="mt-3 flex rounded-full bg-slate-100 p-0.5 text-[12px] font-semibold">
                <button type="button" onClick={() => setWho("shop")} className={cn("flex-1 rounded-full px-2 py-1.5", who === "shop" ? "bg-white text-[#d32029] shadow" : "text-slate-500")}>ลิงก์ของร้าน</button>
                <button type="button" onClick={() => setWho("me")} className={cn("flex-1 rounded-full px-2 py-1.5", who === "me" ? "bg-white text-[#d32029] shadow" : "text-slate-500")}>ลิงก์ของฉัน</button>
              </div>
            )}
            <div className="mt-3 grid place-items-center rounded-2xl bg-slate-50 p-3">
              <div className="grid h-[214px] w-[214px] place-items-center rounded-xl bg-white ring-1 ring-slate-200">{qr ? <QrImg src={qr} size={204} /> : <span className="text-[11px] text-slate-400">กำลังสร้าง QR…</span>}</div>
              {url && <p className="mt-2 break-all text-center font-mono text-[11px] text-indigo-700">{url}</p>}
              {who === "me" && <p className="mt-1 text-[11px] font-semibold text-emerald-700">ลิงก์นี้ผูกกับคุณ · คำตอบที่เข้ามาขึ้นในรายการของคุณ</p>}
            </div>
            {warnLocal && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[11.5px] text-amber-800">คุณกำลังเปิดจากเครื่องทดสอบ (localhost) · QR นี้ใช้งานจริงไม่ได้ ให้สร้างจากเว็บจริง</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!url} onClick={() => url && copy(url, "url")} className={cn(btn, "inline-flex items-center gap-1.5 bg-slate-900 text-white")}><Icon name="content_copy" style={{ fontSize: 16 }} />{copied === "url" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
              {lineUrl && <a href={lineShare(store.name, lineUrl)} target="_blank" rel="noopener noreferrer" className={cn(btn, "bg-[#06c755] text-white")}>ส่งเข้า LINE</a>}
              {qr && <a href={qr} download={`QR-${store.code}${who === "me" ? "-me" : ""}.png`} className={cn(btn, "inline-flex items-center gap-1.5 bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="download" style={{ fontSize: 16 }} />ดาวน์โหลด QR (PNG)</a>}
            </div>
            <p className="mt-2 text-[10.5px] text-slate-400">ลิงก์ที่ส่งทาง LINE และ QR แยกแหล่งที่มาให้เอง เพื่อดูว่าช่องทางไหนได้คำตอบมากกว่า</p>
          </div>
          <div className={cn(card, "p-4")}>
            <p className="text-[13px] font-bold text-slate-900">ป้ายตั้งโต๊ะหน้าร้าน</p>
            <p className="mb-3 text-[11.5px] text-slate-500">กด พิมพ์ / บันทึก PDF แล้วเลือกขนาดกระดาษ A5 (หรือ A6) พิมพ์ตั้งโต๊ะรับลูกค้าได้เลย</p>
          </div>
        </div>
        <div className={cn(card, "p-4 print:border-0 print:p-0 print:shadow-none")}>
          <DeskSign store={store} qr={qr} url={url ?? ""} />
          <button type="button" disabled={!qr} onClick={() => window.print()} className={cn(btn, "mt-3 flex w-full items-center justify-center gap-1.5 bg-[#d32029] text-white print:hidden")}><Icon name="print" style={{ fontSize: 17 }} />พิมพ์ / บันทึกเป็น PDF</button>
        </div>
        {data.canRotate && (
          <div className="print:hidden rounded-2xl border border-slate-200 bg-white p-3 text-[11.5px] text-slate-500">
            ผู้ดูแลระบบ: เมื่อโค้ดหลุดหรือถูกสแปม หมุนโค้ดใหม่ได้ (ป้ายเดิมใช้ไม่ได้)
            <button type="button" disabled={busy || who === "me"} onClick={rotate} className="ml-2 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-rose-600 ring-1 ring-rose-200 disabled:opacity-40">หมุนโค้ดลิงก์ของร้าน</button>
          </div>
        )}
        <div className={cn(card, "print:hidden p-4")}>
          <p className="text-[13px] font-bold text-slate-900">คำตอบล่าสุดผ่านลิงก์ / QR ของแอป</p>
          <p className="text-[11px] text-slate-400">ชื่อ-เบอร์แสดงเฉพาะลูกค้าที่ยินยอมให้ติดต่อกลับ · เห็นเฉพาะผู้ที่เกี่ยวข้องกับร้านนี้</p>
          {resp === null && <p className="mt-3 text-[12px] text-slate-400">กำลังโหลด…</p>}
          {resp && resp.length === 0 && <p className="mt-3 text-[12px] text-slate-400">ยังไม่มีคำตอบ</p>}
          <ul className="mt-2 space-y-2">
            {(resp ?? []).map((r) => (
              <li key={r.id} className="rounded-xl border border-slate-100 p-2.5 text-[12px]">
                <div className="flex items-center justify-between gap-2"><span className="text-slate-500">{dateTh(r.at)}{r.rep ? ` · ${r.rep}` : ""}</span><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", (r.overall ?? 0) >= 4 ? "bg-emerald-100 text-emerald-700" : (r.overall ?? 0) >= 3 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700")}>โดยรวม {r.overall}/5 · แนะนำ {r.refer}/10</span></div>
                {r.impress && <p className="mt-1 text-slate-700"><b className="text-emerald-700">ประทับใจ:</b> {r.impress}</p>}
                {r.improve && <p className="mt-1 text-slate-700"><b className="text-rose-700">ปรับปรุง:</b> {r.improve}</p>}
                <p className="mt-1 text-[11.5px] text-slate-500">{r.contactOk ? <>ติดต่อกลับได้: <b className="text-slate-800">{r.name}</b> · {r.phone}</> : "ไม่สะดวกให้ติดต่อกลับ"}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

