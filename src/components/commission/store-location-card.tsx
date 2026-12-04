"use client";
/* ที่อยู่ร้าน + ปุ่มเปิด Google Maps / นำทาง (ทุกบทบาทที่เห็นร้านนี้) ; Admin ตั้งหมุดเองได้ (sync จาก SAP ไม่ทับ) */
import { useEffect, useState } from "react";
import { Icon } from "./icon";
import { googleMapsDirections, googleMapsPin, googleMapsSearch } from "@/lib/geo/maps-link";
import { fetchStoreLocation, resetStorePin, saveStorePin, type StoreLocation } from "@/lib/commission/store-map-store";
import { cn } from "@/lib/utils";

export function StoreLocationCard({ code, admin }: { code: string; admin: boolean }) {
  const [loc, setLoc] = useState<StoreLocation | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [addr, setAddr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    let stop = false;
    fetchStoreLocation(code).then((r) => { if (!stop && r.ok) setLoc(r.location); });
    return () => { stop = true; };
  }, [code, reload]);

  if (!loc) return null;
  const has = loc.lat != null && loc.lng != null;
  const locked = loc.source === "manual" || loc.addressSource === "manual";
  const search = googleMapsSearch(`${loc.name} ${loc.address ?? ""}`.trim());

  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await saveStorePin(code, pin, addr.trim() || null);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, t: r.error }); return; }
    setMsg({ ok: true, t: `บันทึกหมุดแล้ว (${r.lat}, ${r.lng})` });
    setEditing(false); setPin(""); setReload((n) => n + 1);
  };
  const reset = async () => {
    if (!window.confirm("กลับไปใช้ที่อยู่และพิกัดจาก SAP?")) return;
    setBusy(true); setMsg(null);
    const r = await resetStorePin(code);
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, t: r.error }); return; }
    setMsg({ ok: true, t: "กลับไปใช้ค่าจาก SAP แล้ว" });
    setReload((n) => n + 1);
  };

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900">
          <Icon name="location_on" className="text-lg text-[#d32029]" />
          ที่ตั้งร้าน
        </h3>
        {admin && (
          <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", locked ? "bg-sky-50 text-sky-700" : "bg-slate-100 text-slate-600")}>
            {loc.source === "manual" ? "หมุดตั้งเอง" : loc.addressSource === "manual" ? "ที่อยู่ตั้งเอง · หมุด SAP" : "จาก SAP"}
          </span>
        )}
      </div>
      <p className="text-[12.5px] leading-relaxed text-slate-700">{loc.address ?? "ยังไม่มีที่อยู่"}</p>
      {admin && loc.warn && (
        <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11.5px] text-amber-900">
          <Icon name="warning" style={{ fontSize: 16 }} className="mt-px shrink-0" />
          ควรตรวจหมุด: {loc.warn}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a href={has ? googleMapsPin(loc.lat!, loc.lng!) : search} target="_blank" rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-[12px] font-bold text-slate-700 transition-all hover:-translate-y-0.5 active:scale-95">
          <Icon name="map" style={{ fontSize: 18 }} />{has ? "เปิดใน Google Maps" : "ค้นใน Google Maps"}
        </a>
        {has ? (
          <a href={googleMapsDirections(loc.lat!, loc.lng!)} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#d32029] py-2 text-[12px] font-bold text-white transition-all hover:-translate-y-0.5 active:scale-95">
            <Icon name="directions" style={{ fontSize: 18 }} />นำทาง
          </a>
        ) : (
          <span className="flex items-center justify-center rounded-xl bg-slate-50 py-2 text-[11.5px] text-slate-400">ยังไม่มีพิกัด</span>
        )}
      </div>

      {admin && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {!editing ? (
            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
              <button onClick={() => { setEditing(true); setAddr(loc.address ?? ""); setMsg(null); }} className="rounded-full border border-red-100 bg-red-50 px-3 py-1 font-bold text-[#d32029] active:scale-95">
                แก้หมุด / ที่อยู่
              </button>
              {locked && (
                <button onClick={reset} disabled={busy} className="rounded-full border border-slate-200 px-3 py-1 font-bold text-slate-600 active:scale-95 disabled:opacity-50">
                  ใช้ค่าจาก SAP
                </button>
              )}
              {has && <span className="text-slate-400">{loc.lat}, {loc.lng}</span>}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11.5px] text-slate-500">
                เปิด <a href={search} target="_blank" rel="noopener noreferrer" className="font-bold text-[#d32029] underline">Google Maps ค้นชื่อร้าน</a> แล้วกดแชร์ คัดลอกลิงก์มาวาง หรือกดค้างที่ตำแหน่งร้านแล้วคัดลอกตัวเลขพิกัด
              </p>
              <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="ลิงก์ Google Maps หรือ 13.8257, 100.5676"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none focus:border-red-300" />
              <textarea value={addr} onChange={(e) => setAddr(e.target.value)} rows={2} placeholder="ที่อยู่ร้าน"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none focus:border-red-300" />
              <div className="flex gap-2">
                <button onClick={save} disabled={busy || !pin.trim()} className="rounded-xl bg-[#d32029] px-4 py-2 text-[12px] font-bold text-white active:scale-95 disabled:opacity-50">
                  {busy ? "กำลังบันทึก…" : "บันทึกหมุด"}
                </button>
                <button onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-[12px] font-bold text-slate-600">ยกเลิก</button>
              </div>
              <p className="text-[10.5px] text-slate-400">หมุดที่ตั้งเองจะไม่ถูกทับเมื่อ sync ไฟล์ SAP รอบถัดไป</p>
            </div>
          )}
          {msg && <p className={cn("mt-2 text-[11.5px] font-semibold", msg.ok ? "text-emerald-700" : "text-rose-700")}>{msg.t}</p>}
          {locked && loc.sapAddress && loc.sapAddress !== loc.address && (
            <p className="mt-2 text-[10.5px] text-slate-400">ที่อยู่ SAP: {loc.sapAddress}</p>
          )}
        </div>
      )}
    </section>
  );
}
