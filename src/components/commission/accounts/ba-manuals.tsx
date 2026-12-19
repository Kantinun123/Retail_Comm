"use client";
/* คู่มือ BA Portal (ไฟล์ PPTX/PDF ใน Storage private) : ทุกคนที่ login เปิดดู/ดาวน์โหลดได้ ; Admin อัปโหลด/ลบได้ (admin=true) */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface Manual { id: number; title: string; ext: string; size: number; url: string | null }
const MIME: Record<string, string> = { pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt: "application/vnd.ms-powerpoint", pdf: "application/pdf" };
const FALLBACK = "https://www.canva.com/design/DAG_MsbKrNk/jxl3wZoD0kW0YCu5J0BEug/view";
const mb = (n: number) => `${(n / 1048576).toFixed(n >= 1048576 * 10 ? 0 : 1)} MB`;

export function BaManuals({ admin = false }: { admin?: boolean }) {
  const [items, setItems] = useState<Manual[] | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [reload, setReload] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stop = false;
    fetch("/api/app-accounts/manuals", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j.ok) { setItems(j.items); setIsAdmin(!!j.isAdmin); } else setItems([]); }).catch(() => !stop && setItems([]));
    return () => { stop = true; };
  }, [reload]);

  async function upload(file: File) {
    setErr(""); setBusy(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const name = (title.trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 150);
      const r = await fetch("/api/app-accounts/manuals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "upload-url", name: file.name, size: file.size }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error(j?.error ?? `HTTP ${r.status}`);
      const { error } = await createClient().storage.from("app-manuals").uploadToSignedUrl(j.path, j.token, file, { contentType: MIME[ext] ?? file.type });
      if (error) throw new Error(error.message);
      const r2 = await fetch("/api/app-accounts/manuals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "register", title: name, path: j.path, size: file.size }) });
      const j2 = await r2.json().catch(() => null);
      if (!r2.ok || !j2?.ok) throw new Error(j2?.error ?? `HTTP ${r2.status}`);
      setTitle(""); setReload((n) => n + 1);
    } catch (e) { setErr(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  }
  async function remove(m: Manual) {
    if (!window.confirm(`ลบคู่มือ “${m.title}” ?`)) return;
    setBusy(true);
    await fetch("/api/app-accounts/manuals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: m.id }) }).catch(() => null);
    setBusy(false); setReload((n) => n + 1);
  }

  const canEdit = admin && isAdmin;
  return (
    <div className="space-y-1.5">
      {items === null && <p className="text-[11.5px] text-slate-400">กำลังโหลดคู่มือ…</p>}
      {items?.map((m) => (
        <div key={m.id} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
          <Icon name="description" className="text-orange-500" style={{ fontSize: 18 }} />
          <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-slate-800">{m.title}<span className="ml-1.5 font-normal text-slate-400">{m.ext.toUpperCase()} · {mb(m.size)}</span></span>
          {m.url && <a href={m.url} target="_blank" rel="noopener noreferrer" className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">เปิด/ดาวน์โหลด</a>}
          {canEdit && <button disabled={busy} onClick={() => remove(m)} className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 disabled:opacity-40">ลบ</button>}
        </div>
      ))}
      {items && items.length === 0 && <p className="text-[11.5px] text-slate-500">ยังไม่มีไฟล์คู่มือในระบบ · <a href={FALLBACK} target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 underline">ดูคู่มือบน Canva</a></p>}
      {canEdit && (
        <div className={cn("rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2.5")}>
          <p className="mb-1.5 text-[11.5px] font-bold text-slate-700">เพิ่มคู่มือ (.pptx / .pdf ไม่เกิน 25MB · ต้อง login ถึงจะเปิดได้)</p>
          <div className="flex flex-wrap items-center gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ชื่อที่แสดง (เว้นว่าง = ใช้ชื่อไฟล์)" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px]" />
            <input ref={fileRef} type="file" accept=".pptx,.ppt,.pdf" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} className="text-[11.5px]" />
          </div>
          {busy && <p className="mt-1 text-[11px] text-slate-500">กำลังอัปโหลด…</p>}
          {err && <p className="mt-1 text-[11.5px] text-rose-600">{err}</p>}
        </div>
      )}
    </div>
  );
}