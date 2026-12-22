"use client";
/* แผง Admin ในหน้ารายละเอียดร้าน: ซ่อนผลประโยชน์ของพนักงาน (ทั้งร้าน / รายคน) + สิทธิ์ดูข้อมูลร้านรายคน
   กติกา: รายคน (ตามร้าน/ซ่อน/แสดง) ชนะสวิตช์ร้าน ; ผู้ดูแลร้าน/Area/Coach/Admin เห็นเสมอ ; บังคับที่ API */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";

interface Rep { repCode: string; name: string; nickname: string | null; position: string | null; isActive: boolean; override: "hide" | "show" | null; access: number; hasAccount: boolean; leaderDealerAccess?: boolean; pending: { id: number; level: number; expiresAt: string } | null }
interface LogRow { id: number; at: string; actor_email: string | null; kind: string; rep_code: string | null; old_value: string | null; new_value: string | null; note: string | null }
interface Data { store: { code: string; name: string; hide: boolean; note: string | null }; reps: Rep[]; log: LogRow[] }

const POS: Record<string, string> = { store_exec: "ผู้บริหารร้าน", store_mgr: "ผู้จัดการร้าน", se: "SE", sale_floor: "พนักงานขาย" };
const OVR_LABEL = { inherit: "ตามร้าน", hide: "ซ่อน", show: "แสดง" } as const;
const ACC_LABEL = ["ไม่มี", "ระดับร้าน", "ร้าน+พนักงาน"];
const fmtVal = (kind: string, v: string | null) => {
  if (kind === "store_hide") return v === "true" ? "ซ่อน" : "ไม่ซ่อน";
  if (kind === "person_hide") return OVR_LABEL[(v ?? "inherit") as keyof typeof OVR_LABEL] ?? v ?? "";
  if (v === "pending") return "รอร้านอนุมัติ";
  if (v === "rejected") return "ร้านไม่อนุมัติ";
  if (v === "cancelled") return "ยกเลิกคำขอ";
  return ACC_LABEL[Number(v ?? 0)] ?? v ?? "";
};
const KIND_LABEL: Record<string, string> = {
  store_hide: "ซ่อนผลประโยชน์ทั้งร้าน", person_hide: "ซ่อนผลประโยชน์รายคน", person_access: "สิทธิ์ดูข้อมูลร้าน (Admin ปรับ)", leader_access: "เข้าหน้าร้านค้า (ผู้บริหาร/ผู้จัดการ)",
  access_request: "Admin ขอสิทธิ์ให้ร้านอนุมัติ", access_approved: "ร้านอนุมัติสิทธิ์", access_rejected: "ร้านไม่อนุมัติสิทธิ์", access_revoked: "ร้านยกเลิกสิทธิ์", access_request_cancel: "Admin ยกเลิกคำขอ",
};

export function StoreAccessPanel({ dealerCode }: { dealerCode: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let stop = false;
    fetch(`/api/admin/store-access?dealerCode=${encodeURIComponent(dealerCode)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (stop) return; if (j.ok) { setD(j); setNote(j.store.note ?? ""); setErr(""); } else setErr(j.error ?? "โหลดไม่สำเร็จ"); })
      .catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [dealerCode, reload]);

  const post = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/admin/store-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!j.ok) setErr(j.error ?? "บันทึกไม่สำเร็จ"); else setReload((n) => n + 1);
    } catch { setErr("บันทึกไม่สำเร็จ"); }
    setBusy(false);
  }, []);

  const active = (d?.reps ?? []).filter((r) => r.isActive);
  const hiddenNow = (r: Rep) => (r.override ? r.override === "hide" : d?.store.hide === true);

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 text-left">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon name="admin_panel_settings" style={{ fontSize: 19 }} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-slate-900">สิทธิ์ข้อมูลและผลประโยชน์ (Admin)</p>
          <p className="truncate text-[11.5px] text-slate-500">{d ? (d.store.hide ? "ร้านนี้ซ่อนผลประโยชน์พนักงาน" : "ร้านนี้แสดงผลประโยชน์พนักงานตามปกติ") : err || "กำลังโหลด…"}</p>
        </div>
        <Icon name={open ? "expand_less" : "expand_more"} className="text-slate-400" />
      </button>
      {open && d && (
        <div className="mt-3 space-y-4">
          {err && <p className="rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}
          <div className="rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-slate-800">ซ่อนผลประโยชน์ของพนักงานในแอป (ทั้งร้าน)</p>
                <p className="text-[11px] text-slate-500">ซ่อน BA / Product / LHS Commission ของพนักงานที่ดูของตัวเอง · แต้มกิจกรรมยังเห็น · ร้านค้า/Area/Coach/Admin ยังเห็น</p>
              </div>
              <button disabled={busy} onClick={() => post({ action: "store_hide", dealerCode, hide: !d.store.hide, note })} aria-label="สวิตช์ซ่อนผลประโยชน์ทั้งร้าน"
                className={cn("relative h-7 w-14 shrink-0 rounded-full transition", d.store.hide ? "bg-[#d32029]" : "bg-slate-300")}>
                <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", d.store.hide ? "left-7" : "left-0.5")} />
              </button>
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="หมายเหตุ (ไม่บังคับ)" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px]" />
            {note !== (d.store.note ?? "") && <button disabled={busy} onClick={() => post({ action: "store_hide", dealerCode, hide: d.store.hide, note })} className="mt-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-[11.5px] font-bold text-white">บันทึกหมายเหตุ</button>}
          </div>

          <div>
            <p className="mb-1.5 text-[12px] font-bold text-slate-600">รายคน ({active.length} คน · รายคนชนะสวิตช์ร้าน)</p>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
              {active.map((r) => (
                <li key={r.repCode} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-[13px] font-semibold text-slate-800">{r.nickname ? `${r.name} (${r.nickname})` : r.name}</p>
                    <p className="text-[11px] text-slate-400">{POS[r.position ?? ""] ?? r.position ?? "พนักงาน"} · {r.repCode} · {hiddenNow(r) ? "ตอนนี้ซ่อน" : "ตอนนี้เห็น"}</p>
                  </div>
                  <label className="text-[11px] text-slate-500">ผลประโยชน์
                    <select disabled={busy} value={r.override ?? "inherit"} onChange={(e) => post({ action: "person", repCode: r.repCode, benefitsOverride: e.target.value === "inherit" ? null : e.target.value })} className="ml-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[12px] font-semibold">
                      <option value="inherit">ตามร้าน</option><option value="hide">ซ่อน</option><option value="show">แสดง</option>
                    </select>
                  </label>
                  {(r.position === "store_exec" || r.position === "store_mgr") ? (
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-500" title="ผู้บริหาร/ผู้จัดการร้านเข้าหน้าร้านค้าและทำงานในนามร้านได้ทันทีหลัง login (สิทธิ์เท่าบัญชีร้าน)">
                      เข้าหน้าร้านค้า (ในนามร้าน)
                      <button type="button" role="switch" aria-checked={r.leaderDealerAccess !== false} disabled={busy} onClick={() => post({ action: "person", repCode: r.repCode, leaderDealerAccess: r.leaderDealerAccess === false })} className={cn("relative h-6 w-11 rounded-full transition disabled:opacity-50", r.leaderDealerAccess !== false ? "bg-emerald-500" : "bg-slate-300")}>
                        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.leaderDealerAccess !== false ? "left-[22px]" : "left-0.5")} />
                      </button>
                      <span className="font-bold">{r.leaderDealerAccess !== false ? "เปิด" : "ปิด (เห็นแบบพนักงาน)"}</span>
                    </label>
                  ) : (
                  <label className="text-[11px] text-slate-500">ดูข้อมูลร้าน
                    <select disabled={busy || !r.hasAccount} value={r.access} onChange={(e) => post({ action: "person", repCode: r.repCode, storeViewAccess: Number(e.target.value) })} className="ml-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[12px] font-semibold disabled:opacity-50">
                      {ACC_LABEL.map((t, i) => <option key={t} value={i}>{t}</option>)}
                    </select>
                  </label>
                  )}
                  {!r.hasAccount && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ยังไม่มีบัญชี</span>}
                  {r.pending && (
                    <span className="flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-bold text-amber-700">
                      รอร้านอนุมัติ: {ACC_LABEL[r.pending.level]} · หมดอายุ {new Date(r.pending.expiresAt).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}
                      <button type="button" disabled={busy} onClick={() => post({ action: "cancel_request", id: r.pending!.id })} className="underline">ยกเลิกคำขอ</button>
                    </span>
                  )}
                </li>
              ))}
              {!active.length && <li className="px-3 py-3 text-[12px] text-slate-400">ยังไม่มีพนักงานในร้านนี้</li>}
            </ul>
            <p className="mt-1 text-[10.5px] text-slate-400">ดูข้อมูลร้าน: ระดับร้าน = ดูในมุมร้านค้า · ร้าน+พนักงาน = ดูในฐานะพนักงานในร้านได้ด้วย (อ่านอย่างเดียว บันทึกประวัติ) · การเพิ่มสิทธิ์ต้องให้ร้านค้ากดอนุมัติก่อน (หมดอายุ 14 วัน) สิทธิ์จึงเริ่มทำงาน · การลดหรือปิดสิทธิ์มีผลทันที · เปิดได้เมื่อมีบัญชีแล้ว</p>
          </div>

          {d.log.length > 0 && (
            <div>
              <p className="mb-1.5 text-[12px] font-bold text-slate-600">ประวัติการเปลี่ยนแปลง</p>
              <ul className="space-y-1 text-[11.5px] text-slate-500">
                {d.log.slice(0, 10).map((l) => (
                  <li key={l.id}>{new Date(l.at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} · {KIND_LABEL[l.kind] ?? l.kind}{l.rep_code ? ` (${l.rep_code})` : ""}: {fmtVal(l.kind, l.old_value)} → <b className="text-slate-700">{fmtVal(l.kind, l.new_value)}</b> · {l.actor_email ?? "—"}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
