"use client";
/* ทีมส่วนกลาง SCG ตรวจร้านแบบไม่ระบุตัวตน (สแกน QR กลาง ไม่ต้อง login) : รหัสทีม -> เลือกร้าน (ยืนยัน GPS) -> ตรวจ 17 ข้อ -> ส่ง */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { resizeForUpload, type AuditPhotoRow } from "@/lib/commission/store-audit-client";
import { GROUPS, ITEMS, itemsOf, type Ans, type GroupKey } from "@/lib/commission/store-audit-items";
import { Banner, CommentField, Criteria, GroupTabs, ItemGuide, NextGroup, PassFail, PhotoField } from "./ui";

const TG = GROUPS.filter((g) => itemsOf(g.key).some((i) => i.third));
const MINE = ITEMS.filter((i) => i.third);
const hintOf = (i: (typeof MINE)[number]) => (i.photoThird === undefined ? i.photo : i.photoThird ?? undefined);
interface Store { code: string; name: string; model: string | null; region: string | null; visits: number }

async function api(body: object) {
  const r = await fetch("/api/public/store-audit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { s: r.status, j: (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; errors?: string[]; token?: string; id?: number; fails?: number; findings?: number } };
}

export function ThirdPartyAudit() {
  const [token, setToken] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [inspector, setInspector] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stores, setStores] = useState<Store[]>([]);
  const [trial, setTrial] = useState(false);
  const [q, setQ] = useState("");
  const [store, setStore] = useState<Store | null>(null);
  const [subId, setSubId] = useState<number | null>(null);
  const [tab, setTab] = useState<GroupKey>(TG[0].key);
  const [ans, setAns] = useState<Record<string, Ans>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, (AuditPhotoRow & { url: string })[]>>({});
  const [done, setDone] = useState<{ fails: number; findings: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!token) return;
    let stop = false;
    fetch(`/api/public/store-audit?token=${encodeURIComponent(token)}`).then(async (r) => {
      if (stop) return;
      if (r.status === 401) { setToken(null); return; }
      const j = await r.json();
      setStores(j.stores ?? []); setTrial(!!j.trial);
    });
    return () => { stop = true; };
  }, [token]);

  async function login() {
    setBusy(true); setErr(null);
    const r = await api({ action: "login", pass });
    setBusy(false);
    if (!r.j.ok || !r.j.token) { setErr(r.j.error ?? "เข้าสู่ระบบไม่สำเร็จ"); return; }
    setToken(r.j.token);
  }
  async function start(s: Store) {
    setBusy(true); setErr(null);
    const pos = await new Promise<GeolocationPosition | null>((res) => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(res, () => res(null), { timeout: 8000, enableHighAccuracy: true }); });
    const r = await api({ action: "start", token, dealer: s.code, inspector: inspector.trim() || undefined, lat: pos?.coords.latitude, lng: pos?.coords.longitude });
    setBusy(false);
    if (!r.j.ok || !r.j.id) { setErr(r.j.error ?? "เริ่มตรวจไม่ได้"); if (r.s === 401) { setToken(null); } return; }
    setStore(s); setSubId(r.j.id);
  }
  async function upload(item: string, file: File): Promise<string | null> {
    const blob = await resizeForUpload(file);
    const f = new FormData();
    f.set("token", token ?? ""); f.set("id", String(subId)); f.set("item", item); f.set("file", new File([blob], "p.jpg", { type: "image/jpeg" }));
    const r = await fetch("/api/public/store-audit/photo", { method: "POST", body: f });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; id?: number; error?: string };
    if (!j.ok || !j.id) return j.error ?? "อัปโหลดไม่สำเร็จ";
    setPhotos((p) => ({ ...p, [item]: [...(p[item] ?? []), { id: j.id as number, item_id: item, emp_rep: "", url: URL.createObjectURL(blob) }] }));
    return null;
  }
  async function submit() {
    setBusy(true); setErrors([]);
    const r = await api({ action: "submit", token, id: subId, answers: MINE.map((i) => ({ item: i.id, ans: ans[i.id] ?? null, comment: note[i.id] || null })) });
    setBusy(false);
    if (!r.j.ok) { setErrors(r.j.errors ?? []); setErr(r.j.error ?? "ส่งไม่สำเร็จ"); return; }
    setDone({ fails: r.j.fails ?? 0, findings: r.j.findings ?? 0 });
  }

  const shown = useMemo(() => stores.filter((s) => !q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()) || s.code.includes(q.trim())).slice(0, 80), [stores, q]);
  const missingPhoto = MINE.filter((i) => hintOf(i) && !(photos[i.id]?.length)).length + (photos.front?.length ? 0 : 1);
  const left = MINE.filter((i) => !ans[i.id]).length;
  const ready = left === 0 && missingPhoto === 0;
  const idx = TG.findIndex((g) => g.key === tab);
  const next = TG[idx + 1];

  return (
    <div className="mx-auto min-h-screen max-w-[520px] bg-[#f7f4f4] px-3 pb-10 pt-4">
      <header className="mb-3 flex items-center gap-2"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name="fact_check" style={{ fontSize: 22 }} /></div><div><h1 className="text-[17px] font-bold leading-tight text-[#231313]">ตรวจมาตรฐานร้าน · ทีมส่วนกลาง</h1><p className="text-[11.5px] text-slate-500">Housing Expert / SCG Home · ไม่ระบุตัวตน</p></div></header>
      {trial && token && <div className="mb-2"><Banner tone="amber"><b>โหมดทดลอง</b> · ข้อมูลที่ส่งตอนนี้จะถูกลบก่อนใช้จริง</Banner></div>}
      {err && !done && <div className="mb-2"><Banner tone="rose">{err}</Banner></div>}

      {!token ? (
        <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <label className="block text-[12.5px] font-semibold text-slate-700">รหัสผ่านทีมส่วนกลาง (เปลี่ยนทุกเดือน)</label>
          <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="กรอกรหัส" autoCapitalize="characters" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[14px] uppercase tracking-widest" />
          <label className="block text-[12.5px] font-semibold text-slate-700">รหัสผู้ตรวจ (ไม่บังคับ · ร้านไม่เห็น)</label>
          <input value={inspector} onChange={(e) => setInspector(e.target.value)} placeholder="เช่น CT-07" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[14px]" />
          <button disabled={!pass || busy} onClick={login} className={cn("w-full rounded-2xl py-2.5 text-[14px] font-bold text-white", pass && !busy ? "bg-[#d32029]" : "bg-slate-300")}>{busy ? "กำลังตรวจสอบ…" : "เริ่มตรวจ"}</button>
        </div>
      ) : done ? (
        <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
          <Icon name="check_circle" className="text-5xl text-emerald-500" />
          <p className="mt-2 text-[15px] font-bold">ส่งผลตรวจแล้ว ขอบคุณครับ</p>
          <p className="mt-1 text-[12px] text-slate-500">ไม่ผ่าน {done.fails} ข้อ · {done.findings > 0 ? `ระบบแจ้งร้านให้แก้ไข ${done.findings} ข้อ (ภายใน 14 วัน) ` : ""}{done.fails > done.findings ? "ข้อพฤติกรรมส่งเป็นคำแนะนำให้ Area ไปโค้ช" : ""}</p>
          <button onClick={() => { setDone(null); setStore(null); setSubId(null); setAns({}); setNote({}); setPhotos({}); }} className="mt-3 rounded-xl bg-[#d32029] px-4 py-2 text-[13px] font-bold text-white">ตรวจร้านถัดไป</button>
        </div>
      ) : !store ? (
        <div className="space-y-3">
          <Banner tone="sky">เลือกร้านที่คุณอยู่ตอนนี้ · ต้องเปิดตำแหน่ง (GPS) และอยู่ในรัศมี 500 ม. จากร้าน · ร้านที่ยังไม่ถูกเยี่ยมอยู่ด้านบน (ร้านไม่เห็นข้อมูลนี้)</Banner>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อร้าน / รหัสร้าน" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px]" />
          <ul className="space-y-2">
            {shown.map((s) => (
              <li key={s.code}><button disabled={busy} onClick={() => start(s)} className="flex w-full items-center justify-between rounded-2xl bg-white p-3 text-left shadow-sm active:scale-[.99] disabled:opacity-60">
                <span><b className="text-[13px] text-slate-800">{s.name}</b><br /><span className="text-[11px] text-slate-500">{s.code} · {s.region ?? ""}</span></span>
                <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", s.visits === 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500")}>{s.visits === 0 ? "ยังไม่เคยเยี่ยม" : `เยี่ยมแล้ว ${s.visits} ครั้ง`}</span>
              </button></li>
            ))}
          </ul>
          {busy && <p className="text-center text-[12px] text-slate-500">กำลังตรวจตำแหน่ง…</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-[12.5px] shadow-sm"><span><b>{store.name}</b> <span className="text-slate-400">{store.code}</span></span><Icon name="location_on" className="text-emerald-600" style={{ fontSize: 18 }} /></div>
          <PhotoField hint="รูปหน้าร้านเพื่อยืนยันว่าอยู่ที่ร้านจริง" photos={photos.front ?? []} onUpload={(f) => upload("front", f)} onDelete={() => {}} noDelete srcOf={(p) => (photos.front ?? []).find((x) => x.id === p.id)?.url ?? ""} />
          <GroupTabs tabs={TG.map((g) => ({ key: g.key, label: g.label.replace("ในร้าน · ", ""), done: itemsOf(g.key).filter((i) => i.third).every((i) => ans[i.id] && (!hintOf(i) || photos[i.id]?.length)) }))} value={tab} onChange={setTab} />
          <Banner tone="amber">ข้อที่เห็นด้วยตาได้ต้องแนบรูปทั้งผ่านและไม่ผ่าน · ข้อพฤติกรรมไม่ต้องแนบรูป (ไม่ถ่ายใบหน้าพนักงาน) ให้เขียนความเห็นแทนได้</Banner>
          <h2 className="text-[14px] font-bold text-slate-800">{TG[idx].label}</h2>
          <div className="space-y-2.5">
            {itemsOf(tab).filter((i) => i.third).map((it) => (
              <div key={it.id} className={cn("rounded-2xl bg-white p-3 shadow-sm", ans[it.id] === "f" && "ring-1 ring-rose-300")}>
                <p className="text-[13px] font-semibold leading-snug text-slate-800">{it.text}</p>
                {it.behavior && <span className="mt-1 inline-block rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">ข้อพฤติกรรม</span>}
                <Criteria it={it} />
                <ItemGuide it={it} />
                <div className="mt-2"><PassFail v={ans[it.id]} onChange={(a) => setAns({ ...ans, [it.id]: a })} /></div>
                {hintOf(it) && <PhotoField hint={hintOf(it) as string} photos={photos[it.id] ?? []} onUpload={(f) => upload(it.id, f)} onDelete={() => {}} noDelete srcOf={(p) => (photos[it.id] ?? []).find((x) => x.id === p.id)?.url ?? ""} />}
                <CommentField value={note[it.id] ?? ""} onChange={(v) => setNote({ ...note, [it.id]: v })} />
              </div>
            ))}
          </div>
          <NextGroup label={next ? next.label.replace("ในร้าน · ", "") : null} onClick={() => setTab(next.key)} />
          {errors.length > 0 && <Banner tone="rose"><ul className="list-disc pl-4">{errors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul></Banner>}
          <button disabled={!ready || busy} onClick={submit} className={cn("w-full rounded-2xl py-3 text-[14.5px] font-bold text-white", ready && !busy ? "bg-[#d32029]" : "bg-slate-300")}>{busy ? "กำลังส่ง…" : ready ? "ส่งผลตรวจ" : `ส่งผลตรวจ (เหลือ ${left} ข้อ${missingPhoto ? ` · ขาดรูป ${missingPhoto}` : ""})`}</button>
        </div>
      )}
    </div>
  );
}