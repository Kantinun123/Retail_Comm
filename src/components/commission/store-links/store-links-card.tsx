"use client";
/* ช่องทางออนไลน์ของร้าน (หน้ารายละเอียดร้าน)
   - แสดงแบบย่อ (แถวไอคอน) + "ดูทั้งหมด" ขยายเป็นรายการตามกลุ่ม
   - ไม่มีลิงก์: คนที่ดูอย่างเดียวไม่เห็นอะไร ; Admin / บัญชีร้าน เห็นปุ่มบางๆ "+ เพิ่มช่องทางออนไลน์"
   - Admin แก้ตรง ; ร้านส่งคำขอ ; Admin / Area / Coach ของร้านอนุมัติในการ์ดนี้ */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { GROUP_TH, PLATFORMS, checkLink, linkTitle, platformOf, prettyUrl, type GroupKey } from "@/lib/commission/store-link-platforms";
import { PlatformBadge } from "./platform-badge";

export interface StoreLink { id: number; platform: string; label: string | null; url: string; by: string | null; approvedBy: string | null; updatedAt: string }
export interface LinkRequest { id: number; kind: "add" | "edit" | "delete"; targetId: number | null; platform: string; label: string | null; url: string; status: "pending" | "rejected"; reason: string | null; by: string | null; reviewer: string | null; at: string }
export interface StoreLinksData { links: StoreLink[]; requests: LinkRequest[]; caps: { view: boolean; edit: boolean; request: boolean; review: boolean }; store?: { name: string; address: string | null; map: string | null } | null }

/* ---------- คัดลอก / แชร์ ---------- */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    // เบราว์เซอร์ที่ไม่ให้ใช้ clipboard API (เช่น http / in-app browser) -> วิธีเดิม
    try {
      const t = document.createElement("textarea");
      t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(t);
      return ok;
    } catch { return false; }
  }
}
/** มือถือ = หน้าต่างแชร์ของเครื่อง (LINE / Messenger / อีเมล ฯลฯ) ; ไม่รองรับ = คัดลอกแทน */
async function shareOrCopy(d: { title: string; text: string; url?: string }): Promise<"shared" | "copied" | "cancel" | "fail"> {
  const nav = navigator as Navigator & { share?: (x: ShareData) => Promise<void> };
  if (nav.share) {
    try { await nav.share(d); return "shared"; } catch (e) { if (e instanceof DOMException && e.name === "AbortError") return "cancel"; }
  }
  return (await copyText(d.url ? `${d.text}\n${d.url}`.trim() : d.text)) ? "copied" : "fail";
}
const canNativeShare = () => typeof navigator !== "undefined" && typeof (navigator as Navigator & { share?: unknown }).share === "function";

/** หน้าต่าง "แชร์ช่องทางของร้าน" : เลือกช่องทาง + ที่อยู่/แผนที่ -> คัดลอกข้อความ / ส่งเข้า LINE / แชร์ */
function ShareSheet({ data, onClose }: { data: StoreLinksData; onClose: () => void }) {
  const [pick, setPick] = useState<Set<number>>(() => new Set(data.links.map((l) => l.id)));
  const [withMap, setWithMap] = useState(!!data.store?.map);
  const [withAddr, setWithAddr] = useState(false);
  const [note, setNote] = useState("");
  const name = data.store?.name ?? "ร้าน";
  const text = [
    name,
    withAddr && data.store?.address ? `ที่อยู่: ${data.store.address}` : null,
    withMap && data.store?.map ? `แผนที่: ${data.store.map}` : null,
    ...data.links.filter((l) => pick.has(l.id)).map((l) => `${linkTitle(l.platform, l.label)}: ${l.url}`),
  ].filter(Boolean).join("\n");
  const flash = (t: string) => { setNote(t); setTimeout(() => setNote(""), 2000); };
  const toggle = (id: number) => setPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const empty = !pick.size && !(withMap && data.store?.map);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="แชร์ช่องทางของร้าน">
      <button type="button" aria-label="ปิด" onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 sm:rounded-3xl">
        <div className="mb-2 flex items-center gap-2"><Icon name="share" className="text-[#d32029]" /><p className="flex-1 text-[15px] font-bold text-slate-900">แชร์ช่องทางของร้าน</p><button onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100"><Icon name="close" /></button></div>
        <p className="mb-2 text-[11.5px] text-slate-500">เลือกสิ่งที่จะส่ง แล้วกดคัดลอก / ส่งเข้า LINE / แชร์ · ส่งให้ลูกค้าหรือหน่วยงานได้เลย (ไม่มีข้อมูลภายในของแอป)</p>
        <div className="space-y-1.5">
          {data.store?.map && <label className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12.5px]"><input type="checkbox" checked={withMap} onChange={(e) => setWithMap(e.target.checked)} className="h-4 w-4 accent-[#d32029]" /><Icon name="location_on" className="text-[#d32029]" style={{ fontSize: 18 }} /><span className="flex-1 font-semibold text-slate-700">แผนที่ร้าน (Google Maps)</span></label>}
          {data.store?.address && <label className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12.5px]"><input type="checkbox" checked={withAddr} onChange={(e) => setWithAddr(e.target.checked)} className="h-4 w-4 accent-[#d32029]" /><Icon name="home_pin" className="text-slate-500" style={{ fontSize: 18 }} /><span className="flex-1 font-semibold text-slate-700">ที่อยู่ร้าน</span></label>}
          {data.links.map((l) => (
            <label key={l.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12.5px]">
              <input type="checkbox" checked={pick.has(l.id)} onChange={() => toggle(l.id)} className="h-4 w-4 accent-[#d32029]" />
              <PlatformBadge k={l.platform} size={22} />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-700">{linkTitle(l.platform, l.label)}</span><span className="block truncate text-[10.5px] text-slate-400">{prettyUrl(l.url)}</span></span>
            </label>
          ))}
        </div>
        <p className="mb-1 mt-3 text-[11px] font-bold text-slate-500">ตัวอย่างข้อความ</p>
        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-slate-900 p-3 text-[11.5px] leading-relaxed text-slate-100">{text}</pre>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button disabled={empty} onClick={async () => flash((await copyText(text)) ? "คัดลอกข้อความแล้ว" : "คัดลอกไม่สำเร็จ")} className="flex flex-col items-center gap-0.5 rounded-xl bg-slate-100 py-2 text-[11.5px] font-bold text-slate-700 disabled:opacity-40"><Icon name="content_copy" />คัดลอก</button>
          <a aria-disabled={empty} href={`https://line.me/R/share?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={cn("flex flex-col items-center gap-0.5 rounded-xl bg-[#06c755] py-2 text-[11.5px] font-bold text-white", empty && "pointer-events-none opacity-40")}><span className="text-[13px] font-black leading-6">LINE</span>ส่งเข้า LINE</a>
          <button disabled={empty} onClick={async () => { const r = await shareOrCopy({ title: name, text }); if (r === "copied") flash("เครื่องนี้แชร์ตรงไม่ได้ · คัดลอกให้แล้ว"); else if (r === "fail") flash("แชร์ไม่สำเร็จ"); }} className="flex flex-col items-center gap-0.5 rounded-xl bg-[#d32029] py-2 text-[11.5px] font-bold text-white disabled:opacity-40"><Icon name="ios_share" />{canNativeShare() ? "แชร์" : "แชร์ (คัดลอก)"}</button>
        </div>
        {note && <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-center text-[12px] font-semibold text-emerald-800">{note}</p>}
      </div>
    </div>
  );
}

/** โหลดข้อมูลช่องทางของร้าน (ใช้ร่วมกันทั้งไอคอนบนหัวร้านและการ์ด) */
export function useStoreLinks(code: string) {
  const [data, setData] = useState<StoreLinksData | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let stop = false;
    fetch(`/api/store-links?code=${encodeURIComponent(code)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!stop && j.ok) setData(j); }).catch(() => {});
    return () => { stop = true; };
  }, [code, tick]);
  return { data, reload: () => setTick((n) => n + 1) };
}

const KIND_TH = { add: "ขอเพิ่ม", edit: "ขอแก้", delete: "ขอลบ" } as const;
const nameOf = (k: string, label: string | null) => (k === "other" ? label ?? "อื่นๆ" : platformOf(k).t) + (k !== "other" && label ? ` · ${label}` : "");
const pathOf = (u: string) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname !== "/" ? x.pathname : ""}`; } catch { return u; } };
const uniq = (links: StoreLink[]) => [...new Map(links.map((l) => [l.platform, l])).values()];

async function post(body: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetch("/api/store-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    return r.ok && j?.ok ? null : j?.error ?? `HTTP ${r.status}`;
  } catch { return "บันทึกไม่สำเร็จ"; }
}

/** ไอคอนลัดบนหัวร้าน (เฉพาะลิงก์ที่อนุมัติแล้ว ; ไม่มีลิงก์ = ไม่แสดง) */
export function StoreLinksQuick({ data, max = 7 }: { data: StoreLinksData | null; max?: number }) {
  if (!data?.links.length) return null;
  const u = uniq(data.links);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {u.slice(0, max).map((l) => (
        <a key={l.platform} href={l.url} target="_blank" rel="noopener noreferrer" title={nameOf(l.platform, l.label)} aria-label={platformOf(l.platform).t} className="transition hover:-translate-y-0.5">
          <PlatformBadge k={l.platform} size={30} ring />
        </a>
      ))}
      {data.links.length > Math.min(max, u.length) && <a href="#store-links" className="text-[11px] font-semibold text-red-100 underline-offset-2 hover:underline">+{data.links.length - Math.min(max, u.length)}</a>}
    </div>
  );
}

type Draft = { id: number | null; platform: string; label: string; url: string };

export function StoreLinksCard({ code, data, reload, startOpen = false }: { code: string; data: StoreLinksData | null; reload: () => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const [rejecting, setRejecting] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const groups = useMemo(() => {
    const m = new Map<GroupKey, StoreLink[]>();
    for (const l of data?.links ?? []) { const g = platformOf(l.platform).group; (m.get(g) ?? m.set(g, []).get(g)!).push(l); }
    return (Object.keys(GROUP_TH) as GroupKey[]).filter((g) => m.has(g)).map((g) => ({ g, items: m.get(g)! }));
  }, [data]);
  if (!data) return null;
  const { links, requests, caps } = data;
  const canChange = caps.edit || caps.request;
  const pending = requests.filter((r) => r.status === "pending");
  const showReq = caps.edit || caps.request || caps.review;
  // ดูอย่างเดียว + ไม่มีลิงก์ + ไม่มีคำขอให้ตรวจ = ไม่แสดงอะไร (หน้าจอคลีน)
  if (!links.length && !canChange && !(caps.review && pending.length)) return null;

  const run = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setErr("");
    const e = await post({ code, ...body });
    setBusy(false);
    if (e) { setErr(e); return false; }
    setFlash(ok); reload(); return true;
  };
  const save = async () => {
    if (!draft) return;
    const r = checkLink(draft.platform, draft.url);
    if ("error" in r) return setErr(r.error);
    if (draft.platform === "other" && !draft.label.trim()) return setErr("ช่องทาง “อื่นๆ” ต้องตั้งชื่อที่แสดง");
    const body = { platform: draft.platform, label: draft.label, url: r.url };
    const ok = caps.edit
      ? await run({ action: draft.id ? "update" : "add", id: draft.id, ...body }, "บันทึกแล้ว")
      : await run({ action: "request", kind: draft.id ? "edit" : "add", targetId: draft.id, ...body }, "ส่งคำขอแล้ว · รอ Admin หรือ Area/Coach ตรวจ");
    if (ok) setDraft(null);
  };
  const del = async (l: StoreLink) => {
    if (!window.confirm(caps.edit ? `ลบ ${nameOf(l.platform, l.label)}?` : `ส่งคำขอลบ ${nameOf(l.platform, l.label)} ให้ Admin / Area ตรวจ?`)) return;
    await run(caps.edit ? { action: "delete", id: l.id } : { action: "request", kind: "delete", targetId: l.id }, caps.edit ? "ลบแล้ว" : "ส่งคำขอลบแล้ว");
  };
  const move = async (i: number, d: -1 | 1) => {
    const ids = links.map((l) => l.id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await run({ action: "reorder", ids }, "เรียงลำดับแล้ว");
  };
  const pendingOf = (id: number) => pending.find((r) => r.targetId === id);

  // ไม่มีลิงก์ + ยังไม่เปิดแก้ : ปุ่มบางๆ บรรทัดเดียว
  if (!links.length && !edit && !requests.length) {
    return (
      <button id="store-links" onClick={() => { setEdit(true); setOpen(true); setDraft({ id: null, platform: "facebook", label: "", url: "" }); }} className="w-full rounded-2xl border border-dashed border-slate-300 bg-white/60 py-2.5 text-[12.5px] font-bold text-slate-500 transition hover:bg-white">
        + เพิ่มช่องทางออนไลน์ของร้าน <span className="font-normal text-slate-400">(เว็บไซต์ / Facebook / LINE OA / TikTok …)</span>
      </button>
    );
  }

  return (
    <section id="store-links" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Icon name="public" className="text-[#d32029]" />
        <h3 className="flex-1 text-[14px] font-bold text-slate-900">ช่องทางออนไลน์ของร้าน <span className="font-normal text-slate-400">({links.length})</span></h3>
        {links.length > 0 && !edit && <button onClick={() => setSharing(true)} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[12px] font-bold text-slate-700" title="แชร์ / คัดลอกช่องทางของร้าน"><Icon name="share" style={{ fontSize: 15 }} />แชร์</button>}
        {canChange && <button onClick={() => { setEdit((v) => !v); setOpen(true); setDraft(null); setErr(""); setFlash(""); }} className={cn("rounded-full px-3 py-1 text-[12px] font-bold", edit ? "bg-slate-900 text-white" : "bg-rose-50 text-[#d32029]")}>{edit ? "เสร็จ" : caps.edit ? "แก้ไข" : "เพิ่ม / แก้ไข"}</button>}
      </div>
      {flash && <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12px] font-semibold text-emerald-800">{flash}</p>}
      {err && !draft && <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-700">{err}</p>}

      {/* คำขอจากร้าน : ร้าน = ติดตาม/ยกเลิก ; ผู้ตรวจ = อนุมัติ/ไม่อนุมัติ */}
      {showReq && requests.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {requests.map((q) => (
            <div key={q.id} className={cn("rounded-xl px-2.5 py-2 text-[12px]", q.status === "pending" ? "bg-amber-50 text-amber-900" : "bg-rose-50 text-rose-800")}>
              <div className="flex items-center gap-2">
                <PlatformBadge k={q.platform} size={24} />
                <span className="min-w-0 flex-1">
                  <b>{q.status === "pending" ? "รอตรวจ" : "ไม่อนุมัติ"}</b> · {KIND_TH[q.kind]} {nameOf(q.platform, q.label)}
                  <a href={q.url} target="_blank" rel="noopener noreferrer" className="block truncate text-[11px] underline opacity-80">{q.url}</a>
                  {q.status === "rejected" && q.reason && <span className="block text-[11px]">เหตุผล ({q.reviewer ?? "ผู้ตรวจ"}): {q.reason}</span>}
                  {caps.review && <span className="block text-[10.5px] opacity-70">โดย {q.by ?? "ร้าน"}</span>}
                </span>
                {caps.request && q.status === "rejected" && <button disabled={busy} onClick={() => run({ action: "dismiss", id: q.id }, "")} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-rose-700">รับทราบ</button>}
                {caps.request && !caps.review && q.status === "pending" && <button disabled={busy} onClick={() => run({ action: "cancel", id: q.id }, "ยกเลิกคำขอแล้ว")} className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600">ยกเลิก</button>}
              </div>
              {caps.review && q.status === "pending" && (rejecting === q.id ? (
                <div className="mt-2 space-y-1.5">
                  <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="เหตุผลที่ไม่อนุมัติ (บังคับ ร้านจะเห็น) เช่น ไม่ใช่เพจของร้าน / ลิงก์เปิดไม่ได้" className="w-full resize-none rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-[12.5px] text-slate-800" />
                  <div className="flex gap-2">
                    <button disabled={busy || !reason.trim()} onClick={async () => { if (await run({ action: "reject", id: q.id, reason }, "ไม่อนุมัติแล้ว · แจ้งร้านแล้ว")) { setRejecting(null); setReason(""); } }} className="flex-1 rounded-lg bg-rose-600 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">ยืนยันไม่อนุมัติ</button>
                    <button onClick={() => { setRejecting(null); setReason(""); }} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex gap-2">
                  <button disabled={busy} onClick={() => run({ action: "approve", id: q.id }, "อนุมัติแล้ว · แสดงในหน้าร้าน")} className="flex-1 rounded-lg bg-emerald-600 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">อนุมัติ</button>
                  <button disabled={busy} onClick={() => { setRejecting(q.id); setReason(""); }} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-rose-700 ring-1 ring-rose-200">ไม่อนุมัติ</button>
                </div>
              ))}
            </div>
          ))}
          {caps.review && pending.length > 0 && <p className="text-[10.5px] text-slate-500">กดเปิดลิงก์ดูก่อนอนุมัติว่าเป็นของร้านจริง</p>}
        </div>
      )}

      {/* แบบย่อ : แถวไอคอน + ดูทั้งหมด */}
      {!edit && links.length > 0 && !open && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {uniq(links).map((l) => <a key={l.platform} href={l.url} target="_blank" rel="noopener noreferrer" title={nameOf(l.platform, l.label)} aria-label={platformOf(l.platform).t} className="transition hover:-translate-y-0.5"><PlatformBadge k={l.platform} size={36} /></a>)}
          <button onClick={() => setOpen(true)} className="ml-auto rounded-full bg-slate-100 px-3 py-1 text-[12px] font-bold text-slate-600">ดูทั้งหมด ({links.length})</button>
        </div>
      )}

      {/* แบบเต็ม : จัดกลุ่ม */}
      {!edit && links.length > 0 && open && (
        <div className="mt-3 space-y-3">
          {groups.map(({ g, items }) => (
            <div key={g}>
              <p className="mb-1.5 text-[11px] font-bold text-slate-400">{GROUP_TH[g]}</p>
              <div className="grid gap-2 md:grid-cols-2">
                {items.map((l) => (
                  <div key={l.id} className="flex items-center gap-1 rounded-xl border border-slate-200 p-2 transition hover:border-slate-300 hover:shadow-sm">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2.5">
                      <PlatformBadge k={l.platform} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold text-slate-800">{nameOf(l.platform, l.label)}</span><span className="block truncate text-[11px] text-slate-400">{pathOf(l.url)}</span></span>
                    </a>
                    <button onClick={async () => { if (await copyText(l.url)) { setCopied(l.id); setTimeout(() => setCopied((v) => (v === l.id ? null : v)), 1500); } }} title="คัดลอกลิงก์" aria-label={`คัดลอกลิงก์ ${nameOf(l.platform, l.label)}`} className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", copied === l.id ? "bg-emerald-50 text-emerald-600" : "text-slate-400 hover:bg-slate-100")}><Icon name={copied === l.id ? "check" : "content_copy"} style={{ fontSize: 17 }} /></button>
                    <button onClick={async () => { const r = await shareOrCopy({ title: `${data.store?.name ?? ""} · ${nameOf(l.platform, l.label)}`.replace(/^ · /, ""), text: `${data.store?.name ? `${data.store.name} · ` : ""}${nameOf(l.platform, l.label)}`, url: l.url }); if (r === "copied") { setCopied(l.id); setTimeout(() => setCopied((v) => (v === l.id ? null : v)), 1500); } }} title="แชร์" aria-label={`แชร์ ${nameOf(l.platform, l.label)}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><Icon name="ios_share" style={{ fontSize: 17 }} /></button>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <button onClick={() => setOpen(false)} className="w-full rounded-lg py-1 text-[12px] font-bold text-slate-500 hover:bg-slate-50">ย่อ</button>
        </div>
      )}

      {/* แก้ไข */}
      {edit && (
        <div className="mt-3 space-y-2">
          {links.map((l, i) => {
            const pend = pendingOf(l.id);
            return (
              <div key={l.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2">
                <PlatformBadge k={l.platform} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-bold text-slate-800">{nameOf(l.platform, l.label)}{pend && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-800">{KIND_TH[pend.kind]} รอตรวจ</span>}</span>
                  <span className="block truncate text-[10.5px] text-slate-400">{l.url}{l.by ? ` · ${l.by}` : ""}{l.approvedBy ? ` · อนุมัติโดย ${l.approvedBy}` : ""}</span>
                </span>
                {caps.edit && <>
                  <button disabled={busy || i === 0} onClick={() => move(i, -1)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="เลื่อนขึ้น"><Icon name="arrow_upward" style={{ fontSize: 17 }} /></button>
                  <button disabled={busy || i === links.length - 1} onClick={() => move(i, 1)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="เลื่อนลง"><Icon name="arrow_downward" style={{ fontSize: 17 }} /></button>
                </>}
                <button disabled={busy || !!pend} onClick={() => { setDraft({ id: l.id, platform: l.platform, label: l.label ?? "", url: l.url }); setErr(""); }} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="แก้ไข"><Icon name="edit" style={{ fontSize: 17 }} /></button>
                <button disabled={busy || !!pend} onClick={() => del(l)} className="rounded-md p-1 text-rose-500 hover:bg-rose-50 disabled:opacity-30" aria-label="ลบ"><Icon name="delete" style={{ fontSize: 17 }} /></button>
              </div>
            );
          })}
          {!draft && <button onClick={() => { setDraft({ id: null, platform: "facebook", label: "", url: "" }); setErr(""); }} className="w-full rounded-xl border border-dashed border-slate-300 py-2.5 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50">+ เพิ่มช่องทาง</button>}
          {draft && (
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <p className="mb-2 text-[12px] font-bold text-slate-700">{draft.id ? "แก้ไขช่องทาง" : "เพิ่มช่องทาง"}{caps.request && !caps.edit && <span className="ml-1 font-normal text-amber-700">· ส่งให้ Admin / Area ตรวจก่อนแสดง</span>}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-[11px] font-bold text-slate-600">แพลตฟอร์ม
                  <select value={draft.platform} onChange={(e) => { setDraft({ ...draft, platform: e.target.value }); setErr(""); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] font-normal">
                    {(Object.keys(GROUP_TH) as GroupKey[]).map((g) => <optgroup key={g} label={GROUP_TH[g]}>{PLATFORMS.filter((x) => x.group === g).map((x) => <option key={x.k} value={x.k}>{x.t}</option>)}</optgroup>)}
                  </select>
                </label>
                <label className="text-[11px] font-bold text-slate-600">ชื่อที่แสดง {draft.platform === "other" ? <span className="text-rose-600">*</span> : <span className="font-normal text-slate-400">(ไม่บังคับ เช่น เพจหลัก / สาขา 2)</span>}
                  <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} maxLength={40} placeholder={draft.platform === "other" ? "เช่น Blockdit / Pantip" : "เว้นว่างได้"} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] font-normal" />
                </label>
                <label className="text-[11px] font-bold text-slate-600 sm:col-span-2">ลิงก์ <span className="text-rose-600">*</span>
                  <div className="mt-1 flex items-center gap-2"><PlatformBadge k={draft.platform} /><input value={draft.url} onChange={(e) => { setDraft({ ...draft, url: e.target.value }); setErr(""); }} placeholder={platformOf(draft.platform).hint} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] font-normal" /></div>
                </label>
              </div>
              <p className="mt-1.5 text-[10.5px] text-slate-500">{platformOf(draft.platform).hosts.length ? `รับเฉพาะ ${platformOf(draft.platform).hosts.join(" / ")}` : "ลิงก์ https ใดก็ได้"}{platformOf(draft.platform).normalize ? " · พิมพ์ @ชื่อบัญชี ได้ ระบบแปลงเป็นลิงก์ให้" : ""}</p>
              {err && <p className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-700">{err}</p>}
              <div className="mt-2 flex gap-2">
                <button disabled={busy} onClick={save} className="flex-1 rounded-lg bg-[#d32029] py-2 text-[13px] font-bold text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : caps.edit ? "บันทึก" : "ส่งให้ตรวจ"}</button>
                <button onClick={() => { setDraft(null); setErr(""); }} className="rounded-lg bg-white px-4 py-2 text-[12.5px] font-bold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
              </div>
            </div>
          )}
        </div>
      )}
      {sharing && <ShareSheet data={data} onClose={() => setSharing(false)} />}
      {canChange && <p className="mt-3 text-[10.5px] text-slate-400">{caps.edit ? "Admin แก้แล้วมีผลทันที · คำขอจากร้านต้องให้ Admin หรือ Area/Coach ของร้านตรวจก่อนแสดง" : "ลิงก์ที่ส่งจะแสดงหลัง Admin หรือ Area/Coach ตรวจแล้ว (แจ้งผลในกระดิ่ง)"}</p>}
    </section>
  );
}
