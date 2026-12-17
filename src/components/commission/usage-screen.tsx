"use client";
/* สรุปการใช้งานแอป (Admin ทุกคน) — ใครเข้าใช้ / ใครควรตาม / รายคน
   ข้อมูลจาก /api/admin/usage ; "เข้าล่าสุด" เป็นค่าโดยประมาณ (เวลาล็อกอิน/ต่ออายุ session ล่าสุด)
   เฟสถัดไป: หน้าที่ใช้ รายคน/รายบทบาท (ต้องเริ่มเก็บการเปิดหน้า) */
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import type { UsageResult, UsageRoleKey, UsageUser } from "@/app/api/admin/usage/route";

const ROLES: { k: UsageRoleKey; l: string; icon: string }[] = [
  { k: "area_head", l: "หัวหน้า Area", icon: "supervisor_account" },
  { k: "area", l: "Area", icon: "manage_accounts" },
  { k: "coach", l: "Coach", icon: "school" },
  { k: "dealer", l: "ร้านค้า", icon: "storefront" },
  { k: "sales", l: "พนักงานขาย", icon: "badge" },
  { k: "central", l: "ทีมส่วนกลาง", icon: "groups" },
];
const roleLabel = (k: UsageRoleKey) => ROLES.find((r) => r.k === k)!.l;
const seen = (d: number | null) => (d === null ? "ยังไม่เคยเข้า" : d === 0 ? "วันนี้" : d === 1 ? "เมื่อวาน" : `${d} วันก่อน`);
const dmy = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${Number(y) + 543}`; };

function Bar({ p, tone = "bg-emerald-500" }: { p: number; tone?: string }) {
  return <div className="h-2 rounded-full bg-slate-100"><div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(0, Math.min(100, p))}%` }} /></div>;
}
function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3"><div className="min-w-0"><h3 className="truncate text-[15px] font-bold text-slate-900">{title}</h3>{sub && <p className="truncate text-[11px] text-slate-500">{sub}</p>}</div><button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
function PersonSheet({ u, onClose }: { u: UsageUser; onClose: () => void }) {
  return (
    <Sheet title={u.name} sub={`${roleLabel(u.roleKey)}${u.storeName ? ` · ${u.storeName}${u.model ? ` · ${u.model}` : ""}` : ""}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 text-[12px]">
        {[["เข้าล่าสุด (โดยประมาณ)", seen(u.seenDays)], ["ล็อกอินล่าสุด", u.signInDays === null ? "ยังไม่เคย" : seen(u.signInDays)], ["มีบัญชีมาแล้ว", `${u.accountDays} วัน`], ["อุปกรณ์ล่าสุด", u.device ?? "–"], ["เครื่องที่ล็อกอินอยู่", u.sessions > 0 ? `${u.sessions} เครื่อง` : "–"], ["บทบาทในระบบ", u.roleRaw]].map(([a, b]) => (
          <div key={a} className="rounded-xl bg-slate-50 p-2.5"><p className="text-[10.5px] text-slate-400">{a}</p><p className="font-bold text-slate-800">{b}</p></div>
        ))}
      </div>
      {u.phone ? <a href={`tel:${u.phone.replace(/[^\d+]/g, "")}`} className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-[13px] font-bold text-white"><Icon name="call" style={{ fontSize: 17 }} />โทร {u.phone}</a> : <p className="mt-3 rounded-xl bg-slate-50 p-2.5 text-center text-[12px] text-slate-400">ไม่มีเบอร์ในระบบ</p>}
      <p className="mt-3 rounded-xl bg-slate-50 p-2.5 text-[10.5px] text-slate-500">&quot;หน้าที่เปิดบ่อย / เปิดล่าสุด&quot; จะมาในเฟสถัดไป (ต้องเริ่มเก็บการเปิดหน้าก่อน) · การดูในฐานะผู้ใช้ของ Admin ไม่นับเป็นการใช้งานของคนนั้น</p>
    </Sheet>
  );
}

/** สวิตช์เก็บการเปิดหน้า (เฟส 2) — Admin เปิด/ปิด ; เริ่มต้นปิด */
function TrackingSwitch() {
  const [st, setSt] = useState<{ enabled: boolean; since: string | null; events: number } | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/admin/usage/config", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!stop && j.ok) setSt({ enabled: j.enabled, since: j.since, events: j.events }); }).catch(() => {});
    return () => { stop = true; };
  }, []);
  if (!st) return null;
  const set = async (enabled: boolean) => {
    setBusy(true); setErr(null);
    const r = await fetch("/api/admin/usage/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "บันทึกไม่สำเร็จ" }));
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? "บันทึกไม่สำเร็จ"); return; }
    setSt({ ...st, enabled, since: enabled ? (st.since ?? new Date().toISOString()) : st.since });
    setAsk(false);
  };
  return (
    <section className="mt-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("h-2.5 w-2.5 rounded-full", st.enabled ? "bg-emerald-500" : "bg-slate-300")} />
        <p className="min-w-0 flex-1 text-[12.5px] text-slate-700"><b>การเก็บการเปิดหน้า (เฟส 2): {st.enabled ? "เปิดอยู่" : "ปิดอยู่"}</b>{st.enabled && st.since ? ` · เริ่ม ${dmy(st.since.slice(0, 10))} · ${st.events.toLocaleString("th-TH")} รายการ` : " · ปิดอยู่จึงยังไม่มีข้อมูลหน้าที่ใช้ / ผู้ใช้ตัวยง"}</p>
        <button type="button" onClick={() => (st.enabled ? set(false) : setAsk(true))} disabled={busy} className={cn("rounded-full px-3.5 py-1.5 text-[12px] font-bold disabled:opacity-50", st.enabled ? "bg-slate-100 text-slate-700" : "bg-emerald-600 text-white")}>{st.enabled ? "ปิดการเก็บ" : "เปิดการเก็บ"}</button>
      </div>
      {err && <p className="mt-1.5 text-[11.5px] text-rose-600">{err}</p>}
      {ask && (
        <Sheet title="เปิดการเก็บการเปิดหน้า" sub="เก็บว่าใครเปิดหน้าไหน เมื่อไร" onClose={() => setAsk(false)}>
          <ul className="list-disc space-y-1 pl-5 text-[12px] text-slate-700">
            <li>เก็บ: ผู้ใช้ · บทบาท · รหัสร้านของผู้ใช้ · ชื่อหน้าแบบสรุป (ไม่มีรหัสร้านที่เปิดดู/เลขงาน) · ประเภทอุปกรณ์ · เวลา</li>
            <li>ไม่เก็บ: ชื่อลูกค้า คำที่พิมพ์ค้นหา เนื้อหาข้อความ ตัวเลขที่เห็นบนจอ</li>
            <li>ไม่นับ: บัญชีทดสอบ และตอน Admin ดูในฐานะผู้ใช้</li>
            <li>เห็นเฉพาะ Admin · ข้อมูลย้อนหลังก่อนเปิดจะไม่มี</li>
          </ul>
          <p className="mt-3 rounded-xl bg-amber-50 p-2.5 text-[11.5px] text-amber-900">แนะนำให้แจ้งผู้ใช้ก่อนเปิด เช่น: “ทีมงานเก็บสถิติการใช้แอป (เปิดหน้าไหน เมื่อไร) เพื่อปรับปรุงให้ใช้ง่ายขึ้นและตามช่วยผู้ที่ยังใช้ไม่ได้ ไม่เก็บข้อมูลลูกค้าหรือเนื้อหาที่พิมพ์ ผู้ดูแลระบบเท่านั้นที่เห็น”</p>
          <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => setAsk(false)} className="rounded-xl bg-slate-100 py-2.5 text-[13px] font-bold text-slate-700">ยังไม่เปิด</button><button type="button" onClick={() => set(true)} disabled={busy} className="rounded-xl bg-emerald-600 py-2.5 text-[13px] font-bold text-white disabled:opacity-50">{busy ? "กำลังเปิด…" : "เปิดการเก็บ"}</button></div>
        </Sheet>
      )}
    </section>
  );
}

export function UsageScreen() {
  const [d, setD] = useState<UsageResult | { ok: false; error: string } | null>(null);
  const [days, setDays] = useState<7 | 30>(7);
  const [tab, setTab] = useState<"overview" | "follow">("overview");
  const [follow, setFollow] = useState<"never" | "idle" | "store">("never");
  const [roleF, setRoleF] = useState<UsageRoleKey | "">("");
  const [pick, setPick] = useState<UsageUser | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/api/admin/usage", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "โหลดไม่สำเร็จ" })).then((j) => { if (!stop) setD(j); });
    return () => { stop = true; };
  }, []);

  const header = (
    <header className="flex items-center gap-2.5 py-3">
      <Link href="/app/home" aria-label="กลับ" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm"><Icon name="arrow_back" /></Link>
      <div className="min-w-0"><h1 className="text-[17px] font-bold text-[#231313]">สรุปการใช้งานแอป</h1><p className="text-[11px] text-slate-500">ใครเข้าใช้ · ใครควรตาม{d && d.ok ? ` · ข้อมูล ณ ${dmy(d.today)}` : ""} · เห็นเฉพาะ Admin</p></div>
    </header>
  );
  if (!d) return <div className="mx-auto max-w-6xl px-3">{header}<div className="h-40 animate-pulse rounded-2xl bg-white" /></div>;
  if (!d.ok) return <div className="mx-auto max-w-6xl px-3">{header}<p className="rounded-2xl bg-white p-6 text-center text-[13px] text-slate-500">{d.error === "forbidden" ? "หน้านี้สำหรับ Admin" : d.error === "unauthenticated" ? "กรุณาเข้าสู่ระบบด้วยบัญชีจริง" : d.error}</p></div>;

  const users = d.users;
  const active = (u: UsageUser) => u.seenDays !== null && u.seenDays < days;
  const total = users.length, act = users.filter(active).length;
  const never = users.filter((u) => u.seenDays === null), idle = users.filter((u) => u.seenDays !== null && u.seenDays >= 14);
  const list = (follow === "never" ? never : idle).filter((u) => !roleF || u.roleKey === roleF).sort((a, b) => (b.seenDays ?? 9999) - (a.seenDays ?? 9999) || a.name.localeCompare(b.name, "th"));
  const csv = () => {
    const rows = [["ชื่อ", "บทบาท", "ร้าน", "เข้าล่าสุด", "เบอร์"], ...list.map((u) => [u.name, roleLabel(u.roleKey), u.storeName ?? "", seen(u.seenDays), u.phone ?? ""])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `usage-${follow}-${d.today}.csv`; a.click();
  };

  return (
    <div className="mx-auto max-w-6xl px-3 pb-16">
      {header}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-slate-200/80 p-0.5">{([["overview", "ภาพรวม"], ["follow", "ควรตาม"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-bold", tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{l}</button>)}</div>
        <div className="flex rounded-full bg-slate-200/80 p-0.5">{([7, 30] as const).map((x) => <button key={x} type="button" onClick={() => setDays(x)} aria-pressed={days === x} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold", days === x ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{x} วัน</button>)}</div>
      </div>

      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {[["ผู้ใช้ที่มีบัญชี", String(total), "ไม่รวมบัญชีทดสอบ", "text-slate-900"], [`ใช้งานใน ${days} วัน`, String(act), `${total ? Math.round((act / total) * 100) : 0}% ของผู้ใช้`, "text-emerald-700"], ["ไม่เข้าเกิน 14 วัน", String(idle.length), "ควรตามไถ่ถาม", "text-amber-700"], ["ยังไม่เคยเข้า", String(never.length), "มีบัญชีแล้วแต่ยังไม่เปิดแอป", "text-rose-700"]].map(([t, v, s, tone]) => (
              <div key={t} className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100"><p className="text-[11.5px] text-slate-500">{t}</p><p className={cn("mt-1 text-[26px] font-bold leading-none", tone)}>{v}</p><p className="mt-1 text-[10.5px] text-slate-400">{s}</p></div>
            ))}
          </div>
          <section className="mt-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
            <p className="mb-2 text-[13px] font-bold text-slate-800">แยกตามบทบาท · ใช้งานใน {days} วัน</p>
            <ul className="space-y-2.5">
              {ROLES.map((R) => {
                const us = users.filter((u) => u.roleKey === R.k);
                if (!us.length) return null;
                const a = us.filter(active).length, nv = us.filter((u) => u.seenDays === null).length, p = Math.round((a / us.length) * 100);
                return (
                  <li key={R.k}>
                    <button type="button" onClick={() => { setRoleF(R.k); setFollow("never"); setTab("follow"); }} className="block w-full text-left">
                      <div className="flex flex-wrap items-center gap-x-2 text-[12.5px]"><Icon name={R.icon} className="text-slate-400" style={{ fontSize: 18 }} /><b className="text-slate-800">{R.l}</b><span className="text-slate-400">{us.length} คน</span><span className="ml-auto"><b className={p >= 70 ? "text-emerald-700" : p >= 40 ? "text-amber-700" : "text-rose-700"}>{a} คน · {p}%</b>{nv > 0 && <span className="ml-2 text-[10.5px] text-rose-600">ยังไม่เคยเข้า {nv}</span>}</span></div>
                      <div className="mt-1"><Bar p={p} tone={p >= 70 ? "bg-emerald-500" : p >= 40 ? "bg-amber-400" : "bg-rose-500"} /></div>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[10.5px] text-slate-400">&quot;ใช้งาน&quot; = มีการล็อกอินหรือเปิดแอปในช่วงนั้น (โดยประมาณ จากเวลาล็อกอิน/ต่ออายุ session ล่าสุด) · ไม่นับบัญชีทดสอบและการดูในฐานะผู้ใช้ของ Admin</p>
          </section>
        </>
      )}

      {tab === "follow" && (
        <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {([["never", `ยังไม่เคยเข้า ${never.length}`], ["idle", `ไม่เข้าเกิน 14 วัน ${idle.length}`], ["store", `ร้านเงียบ ${d.silentStores.length}`]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFollow(k)} aria-pressed={follow === k} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold ring-1", follow === k ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{l}</button>)}
            {follow !== "store" && (
              <>
                <select value={roleF} onChange={(e) => setRoleF(e.target.value as UsageRoleKey | "")} className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px]"><option value="">ทุกบทบาท</option>{ROLES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
                <button type="button" onClick={csv} disabled={!list.length} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40"><Icon name="download" style={{ fontSize: 15 }} />Excel</button>
              </>
            )}
          </div>
          {follow === "store" ? (
            <>
              <p className="mb-2 text-[11.5px] text-slate-500">ร้านที่ไม่มีบัญชีไหนเข้าแอปเกิน 14 วัน (รวมบัญชีร้านและพนักงานขาย) · ส่งให้ Coach / Area ของร้านไปตาม</p>
              <ul className="divide-y divide-slate-100">
                {d.silentStores.slice(0, 80).map((s) => (
                  <li key={s.code} className="py-2 text-[12.5px]">
                    <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-slate-800">{s.name}</b><span className="shrink-0 text-[11px] text-amber-700">{s.seenDays === null ? "ยังไม่เคยเข้า" : `เข้าล่าสุด ${seen(s.seenDays)}`}</span></div>
                    <p className="text-[10.5px] text-slate-400">{s.code}{s.model ? ` · ${s.model}` : ""} · {s.accounts} บัญชี{s.area ? ` · Area ${s.area}` : ""}{s.coach ? ` · Coach ${s.coach}` : ""}</p>
                  </li>
                ))}
                {d.silentStores.length === 0 && <li className="py-6 text-center text-[12px] text-slate-400">ไม่มีร้านเงียบ ✓</li>}
              </ul>
            </>
          ) : (
            <ul className="divide-y divide-slate-100">
              {list.slice(0, 80).map((u) => (
                <li key={u.id}><button type="button" onClick={() => setPick(u)} className="flex w-full items-center gap-3 py-2 text-left">
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", u.seenDays === null ? "bg-rose-500" : "bg-amber-400")} />
                  <span className="min-w-0 flex-1"><b className="block truncate text-[12.5px] text-slate-800">{u.name}</b><span className="block truncate text-[10.5px] text-slate-400">{roleLabel(u.roleKey)}{u.storeName ? ` · ${u.storeName}` : ""}</span></span>
                  <span className={cn("shrink-0 text-[11.5px] font-semibold", u.seenDays === null ? "text-rose-600" : "text-amber-700")}>{seen(u.seenDays)}</span>
                  <Icon name="chevron_right" className="text-slate-300" />
                </button></li>
              ))}
              {list.length === 0 && <li className="py-6 text-center text-[12px] text-slate-400">ไม่มีรายการ ✓</li>}
            </ul>
          )}
          {follow !== "store" && list.length > 80 && <p className="mt-2 text-center text-[11px] text-slate-400">แสดง 80 จาก {list.length} คน · กด Excel เพื่อดูทั้งหมด</p>}
        </section>
      )}
      <TrackingSwitch />
      {pick && <PersonSheet u={pick} onClose={() => setPick(null)} />}
    </div>
  );
}