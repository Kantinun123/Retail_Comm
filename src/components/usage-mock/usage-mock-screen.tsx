"use client";
/* Mock: สรุปการใช้งานแอป (Admin ทุกคน) — ใครเข้าใช้ / เข้าดูอะไร / ใครควรตาม
   - เฟส 1 (ทำได้จากข้อมูลที่มีอยู่): ภาพรวมการใช้งานตามบทบาท, ใครยังไม่เคยเข้า / ไม่เข้านาน, ร้านเงียบ, รายคน (เข้าล่าสุด/อุปกรณ์)
   - เฟส 2 (ต้องเก็บการเปิดหน้าเพิ่ม): หน้าที่ใช้ รายคน/รายบทบาท, แนวโน้มรายวัน, ช่วงเวลา — ป้าย "เฟส 2"
   ข้อมูลตัวอย่างทั้งหมด (ชื่อสมมุติ) · ตรึงวันที่ 16 ธ.ค. 69 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

type Role = "area_head" | "area" | "coach" | "dealer" | "sales";
const ROLES: { k: Role; l: string; n: number; act: number; never: number; icon: string }[] = [
  { k: "area_head", l: "หัวหน้า Area", n: 1, act: 1, never: 0, icon: "supervisor_account" },
  { k: "area", l: "Area", n: 6, act: 0.95, never: 0, icon: "manage_accounts" },
  { k: "coach", l: "Coach", n: 7, act: 0.85, never: 0.05, icon: "school" },
  { k: "dealer", l: "ร้านค้า", n: 64, act: 0.55, never: 0.12, icon: "storefront" },
  { k: "sales", l: "พนักงานขาย", n: 61, act: 0.45, never: 0.22, icon: "badge" },
];
const PAGES = ["ผลงาน", "ติดตามงาน", "เครื่องมือ", "Timeline ลูกค้า", "Lead Online", "BOQ DECAAR", "ขอคืนเงิน", "ใบเสนอราคาแจ้งผลิต", "ตรวจมาตรฐานร้าน", "น้องเลขา", "ผลประโยชน์ของฉัน"];
const PAGE_W: Record<Role, number[]> = {
  area_head: [5, 3, 2, 1, 1, 1, 1, 1, 2, 1, 0], area: [5, 4, 3, 2, 2, 2, 2, 2, 3, 1, 0], coach: [3, 5, 3, 3, 2, 2, 2, 3, 5, 1, 0],
  dealer: [4, 3, 1, 3, 3, 2, 1, 0, 2, 1, 5], sales: [0, 5, 2, 5, 5, 4, 3, 4, 1, 2, 5],
};
const DEVICES = ["iPhone", "Android", "คอมพิวเตอร์"];
const MODELS = ["Housing Expert", "SCG Home"];
const TODAY = "16 ธ.ค. 69";

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
interface User {
  id: string; name: string; role: Role; store: string | null; model: string | null; phone: string;
  firstDays: number; lastDays: number | null; device: string; activeDays30: number; days14: boolean[];
  pages: { p: string; n: number }[]; recent: { p: string; ago: string }[];
}
const USERS: User[] = (() => {
  const out: User[] = [];
  let seed = 11;
  ROLES.forEach((R) => {
    for (let i = 0; i < R.n; i++) {
      const r = rng(seed++ * 7919);
      const never = r() < R.never;
      const lastDays = never ? null : r() < R.act ? Math.floor(r() * r() * 7) : 7 + Math.floor(r() * 38);
      const storeIdx = R.k === "dealer" || R.k === "sales" ? 1 + Math.floor(r() * 64) : null;
      const first = 20 + Math.floor(r() * 90);
      const act30 = never ? 0 : lastDays! < 7 ? 6 + Math.floor(r() * 18) : lastDays! < 30 ? 1 + Math.floor(r() * 6) : 0;
      const w = PAGE_W[R.k];
      const pages = PAGES.map((p, k) => ({ p, n: act30 === 0 ? 0 : Math.round(w[k] * act30 * (0.5 + r()) * 1.6) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
      out.push({
        id: `${R.k}-${i}`,
        name: R.k === "area_head" ? "หัวหน้า Area ตัวอย่าง" : R.k === "dealer" ? `ผู้ดูแลร้านตัวอย่าง ${i + 1}` : `${R.l}ตัวอย่าง ${i + 1}`,
        role: R.k, store: storeIdx ? `ร้านตัวอย่าง ${String.fromCharCode(65 + (storeIdx % 9))}${String(storeIdx).padStart(2, "0")}` : null,
        model: storeIdx ? MODELS[storeIdx % 5 === 0 ? 1 : 0] : null, phone: `08${Math.floor(r() * 9)}-xxx-${String(Math.floor(r() * 9000) + 1000)}`,
        firstDays: first, lastDays, device: DEVICES[Math.floor(r() * 3)], activeDays30: act30,
        days14: Array.from({ length: 14 }, (_, d) => (never ? false : lastDays! <= d && r() < Math.min(0.9, act30 / 18 + 0.1))),
        pages, recent: pages.slice(0, 5).map((x, k) => ({ p: x.p, ago: k === 0 && lastDays === 0 ? "วันนี้ 08:" + String(10 + Math.floor(r() * 49)) : `${(lastDays ?? 0) + k} วันก่อน` })),
      });
    }
  });
  return out;
})();

const roleLabel = (k: Role) => ROLES.find((r) => r.k === k)!.l;
const seen = (d: number | null) => (d === null ? "ยังไม่เคยเข้า" : d === 0 ? "วันนี้" : d === 1 ? "เมื่อวาน" : `${d} วันก่อน`);
const P2 = () => <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[9.5px] font-bold text-violet-700">เฟส 2</span>;

function Sheet({ title, sub, onClose, web, children }: { title: string; sub?: string; onClose: () => void; web: boolean; children: ReactNode }) {
  return (
    <div className={cn(web ? "fixed" : "absolute", "inset-0 z-50 flex items-end justify-center bg-black/35 sm:items-center")} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[90%] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3"><div className="min-w-0"><h3 className="text-[15px] font-bold text-slate-900">{title}</h3>{sub && <p className="text-[11px] text-slate-500">{sub}</p>}</div><button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
const Bar = ({ p, tone = "bg-emerald-500" }: { p: number; tone?: string }) => <div className="h-2 rounded-full bg-slate-100"><div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(0, Math.min(100, p))}%` }} /></div>;

function PersonSheet({ u, web, onClose }: { u: User; web: boolean; onClose: () => void }) {
  const max = Math.max(1, ...u.pages.map((x) => x.n));
  return (
    <Sheet web={web} onClose={onClose} title={u.name} sub={`${roleLabel(u.role)}${u.store ? ` · ${u.store} · ${u.model}` : ""}`}>
      <div className="grid grid-cols-2 gap-2 text-[12px]">
        {[["เข้าล่าสุด", seen(u.lastDays)], ["มีบัญชีมาแล้ว", `${u.firstDays} วัน`], ["ใช้งานใน 30 วัน", u.lastDays === null ? "–" : `${u.activeDays30} วัน`], ["อุปกรณ์", u.lastDays === null ? "–" : u.device]].map(([a, b]) => (
          <div key={a} className="rounded-xl bg-slate-50 p-2.5"><p className="text-[10.5px] text-slate-400">{a}</p><p className="font-bold text-slate-800">{b}</p></div>
        ))}
      </div>
      <a href="#" onClick={(e) => e.preventDefault()} className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-[12.5px] font-bold text-white"><Icon name="call" style={{ fontSize: 17 }} />โทร {u.phone}</a>
      <p className="mb-1 mt-4 flex items-center text-[12px] font-bold text-slate-700">14 วันที่ผ่านมา<P2 /></p>
      <div className="flex gap-1">{u.days14.map((a, i) => <span key={i} title={`${14 - i} วันก่อน`} className={cn("h-6 flex-1 rounded", a ? "bg-emerald-500" : "bg-slate-100")} />)}</div>
      <div className="mt-0.5 flex justify-between text-[9.5px] text-slate-400"><span>14 วันก่อน</span><span>วันนี้</span></div>
      <p className="mb-1.5 mt-4 flex items-center text-[12px] font-bold text-slate-700">หน้าที่เปิดบ่อย (30 วัน)<P2 /></p>
      {u.pages.length === 0 ? <p className="text-[12px] text-slate-400">ยังไม่มีการเปิดหน้า</p> : (
        <ul className="space-y-1.5">{u.pages.slice(0, 6).map((x) => <li key={x.p}><div className="flex justify-between text-[11.5px]"><span className="text-slate-600">{x.p}</span><b className="text-slate-800">{x.n} ครั้ง</b></div><Bar p={(x.n / max) * 100} tone="bg-sky-500" /></li>)}</ul>
      )}
      <p className="mb-1.5 mt-4 flex items-center text-[12px] font-bold text-slate-700">เปิดล่าสุด<P2 /></p>
      <ul className="divide-y divide-slate-100 text-[12px]">{u.recent.map((x, i) => <li key={i} className="flex justify-between py-1.5"><span className="text-slate-700">{x.p}</span><span className="text-slate-400">{x.ago}</span></li>)}</ul>
      <p className="mt-3 rounded-xl bg-violet-50 p-2.5 text-[10.5px] text-violet-800">ส่วน “เฟส 2” ต้องเริ่มเก็บการเปิดหน้า (เก็บเฉพาะชื่อหน้า ไม่เก็บสิ่งที่พิมพ์/ชื่อลูกค้า) · การดูในฐานะผู้ใช้ของ Admin ไม่นับเป็นการใช้งานของคนนั้น</p>
    </Sheet>
  );
}

export function UsageMockScreen() {
  const [device, setDevice] = useState<"mobile" | "web">("web");
  const web = device === "web";
  const [days, setDays] = useState<7 | 30>(7);
  const [tab, setTab] = useState<"overview" | "follow" | "top" | "pages">("overview");
  const [topSort, setTopSort] = useState<"days" | "recent">("days");
  const [follow, setFollow] = useState<"never" | "idle" | "store">("never");
  const [roleF, setRoleF] = useState<Role | "">("");
  const [pick, setPick] = useState<User | null>(null);

  const active = (u: User) => u.lastDays !== null && u.lastDays < days;
  const total = USERS.length, act = USERS.filter(active).length;
  const never = USERS.filter((u) => u.lastDays === null), idle = USERS.filter((u) => u.lastDays !== null && u.lastDays >= 14);
  const stores = [...new Set(USERS.filter((u) => u.store).map((u) => u.store!))].map((s) => ({ s, us: USERS.filter((u) => u.store === s) })).filter((x) => x.us.every((u) => u.lastDays === null || u.lastDays >= 14));
  const list = (follow === "never" ? never : idle).filter((u) => !roleF || u.role === roleF).sort((a, b) => (b.lastDays ?? 999) - (a.lastDays ?? 999));

  const page = (
    <div className="@container bg-[#f7f4f4] pb-10">
      <div className={cn("mx-auto px-3", web ? "max-w-6xl" : "max-w-3xl")}>
        <header className="py-3">
          <h1 className="text-[19px] font-bold text-[#231313]">สรุปการใช้งานแอป</h1>
          <p className="text-[12px] text-slate-500">ใครเข้าใช้ · เปิดอะไร · ใครควรตาม · ข้อมูล ณ {TODAY} · เห็นเฉพาะ Admin</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex rounded-full bg-slate-200/80 p-0.5">{([["overview", "ภาพรวม"], ["follow", "ควรตาม"], ["top", "ผู้ใช้ตัวยง"], ["pages", "หน้าที่ใช้"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-bold", tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{l}{(k === "pages" || k === "top") && <P2 />}</button>)}</div>
            <div className="flex rounded-full bg-slate-200/80 p-0.5">{([7, 30] as const).map((d) => <button key={d} type="button" onClick={() => setDays(d)} aria-pressed={days === d} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold", days === d ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{d} วัน</button>)}</div>
          </div>
        </header>

        {tab === "overview" && (
          <>
            <div className="grid grid-cols-2 gap-2.5 @3xl:grid-cols-4">
              {[["ผู้ใช้ที่มีบัญชี", String(total), "คน", "text-slate-900"], [`ใช้งานใน ${days} วัน`, String(act), `${Math.round((act / total) * 100)}% ของผู้ใช้`, "text-emerald-700"], ["ไม่เข้าเกิน 14 วัน", String(idle.length), "ควรตามไถ่ถาม", "text-amber-700"], ["ยังไม่เคยเข้า", String(never.length), "มีบัญชีแล้วแต่ยังไม่เปิดแอป", "text-rose-700"]].map(([t, v, s, tone]) => (
                <div key={t} className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100"><p className="text-[11.5px] text-slate-500">{t}</p><p className={cn("mt-1 text-[26px] font-bold leading-none", tone)}>{v}</p><p className="mt-1 text-[10.5px] text-slate-400">{s}</p></div>
              ))}
            </div>

            <section className="mt-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
              <p className="mb-2 text-[13px] font-bold text-slate-800">แยกตามบทบาท · ใช้งานใน {days} วัน</p>
              <ul className="space-y-2.5">
                {ROLES.map((R) => {
                  const us = USERS.filter((u) => u.role === R.k), a = us.filter(active).length, nv = us.filter((u) => u.lastDays === null).length, p = Math.round((a / us.length) * 100);
                  return (
                    <li key={R.k}>
                      <button type="button" onClick={() => { setRoleF(R.k); setFollow("never"); setTab("follow"); }} className="block w-full text-left">
                        <div className="flex items-center gap-2 text-[12.5px]"><Icon name={R.icon} className="text-slate-400" style={{ fontSize: 18 }} /><b className="text-slate-800">{R.l}</b><span className="text-slate-400">{us.length} คน</span><span className="ml-auto"><b className={p >= 70 ? "text-emerald-700" : p >= 40 ? "text-amber-700" : "text-rose-700"}>{a} คน · {p}%</b>{nv > 0 && <span className="ml-2 text-[10.5px] text-rose-600">ยังไม่เคยเข้า {nv}</span>}</span></div>
                        <div className="mt-1"><Bar p={p} tone={p >= 70 ? "bg-emerald-500" : p >= 40 ? "bg-amber-400" : "bg-rose-500"} /></div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            <div className="mt-3 grid gap-3 @3xl:grid-cols-2">
              <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                <p className="mb-1 flex items-center text-[13px] font-bold text-slate-800">ผู้ใช้ที่ใช้งานในแต่ละวัน (30 วัน)<P2 /></p>
                <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="h-24 w-full"><polyline fill="none" stroke="#10b981" strokeWidth="2" vectorEffect="non-scaling-stroke" points={Array.from({ length: 30 }, (_, i) => { const wk = (i % 7) >= 5; const v = 34 + (i * 0.7) + Math.sin(i * 1.3) * 5 - (wk ? 18 : 0); return `${(i / 29) * 300},${80 - v}`; }).join(" ")} /></svg>
                <p className="text-[10.5px] text-slate-400">เห็นวันหยุด (ลดลง) และช่วงเปิดหน้าใหม่ของ Area (เพิ่มขึ้น)</p>
              </section>
              <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                <p className="mb-1 flex items-center text-[13px] font-bold text-slate-800">หน้าใหม่ของ Area ใช้ได้ผลไหม<P2 /></p>
                <ul className="space-y-1.5 text-[12px]">{[["เปิดแอปแล้วเข้า \"ผลงาน\" ก่อน", 94], ["กดแถบ \"มีงานรอคุณ\" ต่อ", 61], ["ใช้ปุ่ม \"ดูในมุมร้านค้า\"", 38], ["ดูรายการ Job (กดการ์ดสรุป)", 45]].map(([t, v]) => <li key={String(t)}><div className="flex justify-between"><span className="text-slate-600">{t}</span><b>{v}%</b></div><Bar p={Number(v)} tone="bg-sky-500" /></li>)}</ul>
                <p className="mt-1 text-[10.5px] text-slate-400">% ของ Area/Coach ที่เปิดแอปใน 7 วัน</p>
              </section>
            </div>
          </>
        )}

        {tab === "follow" && (
          <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              {([["never", `ยังไม่เคยเข้า ${never.length}`], ["idle", `ไม่เข้าเกิน 14 วัน ${idle.length}`], ["store", `ร้านเงียบ ${stores.length}`]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFollow(k)} aria-pressed={follow === k} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold ring-1", follow === k ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{l}</button>)}
              {follow !== "store" && <select value={roleF} onChange={(e) => setRoleF(e.target.value as Role | "")} className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px]"><option value="">ทุกบทบาท</option>{ROLES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>}
            </div>
            {follow === "store" ? (
              <>
                <p className="mb-2 text-[11.5px] text-slate-500">ร้านที่ไม่มีใครเข้าแอปเกิน 14 วัน (รวมบัญชีร้านและพนักงาน) · ส่งให้ Coach / Area ของร้านไปตาม</p>
                <ul className="divide-y divide-slate-100">{stores.slice(0, 12).map((x) => <li key={x.s} className="flex items-center gap-2 py-2 text-[12.5px]"><span className="min-w-0 flex-1"><b className="block truncate text-slate-800">{x.s}</b><span className="text-[10.5px] text-slate-400">{x.us.length} บัญชี · เข้าล่าสุด {seen(Math.min(...x.us.map((u) => u.lastDays ?? 999)) === 999 ? null : Math.min(...x.us.map((u) => u.lastDays ?? 999)))}</span></span><span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">Coach ตัวอย่าง 3</span></li>)}</ul>
              </>
            ) : (
              <ul className="divide-y divide-slate-100">
                {list.slice(0, 40).map((u) => (
                  <li key={u.id}><button type="button" onClick={() => setPick(u)} className="flex w-full items-center gap-3 py-2 text-left">
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", u.lastDays === null ? "bg-rose-500" : "bg-amber-400")} />
                    <span className="min-w-0 flex-1"><b className="block truncate text-[12.5px] text-slate-800">{u.name}</b><span className="block truncate text-[10.5px] text-slate-400">{roleLabel(u.role)}{u.store ? ` · ${u.store}` : ""}</span></span>
                    <span className={cn("shrink-0 text-[11.5px] font-semibold", u.lastDays === null ? "text-rose-600" : "text-amber-700")}>{seen(u.lastDays)}</span>
                    <Icon name="chevron_right" className="text-slate-300" />
                  </button></li>
                ))}
                {list.length === 0 && <li className="py-6 text-center text-[12px] text-slate-400">ไม่มีรายการ ✓</li>}
              </ul>
            )}
            {follow !== "store" && list.length > 40 && <p className="mt-2 text-center text-[11px] text-slate-400">แสดง 40 จาก {list.length} คน · ดาวน์โหลด Excel ได้ในระบบจริง</p>}
          </section>
        )}

        {tab === "top" && (() => {
          const us = USERS.filter((u) => u.lastDays !== null && (!roleF || u.role === roleF)).sort((a, b) => topSort === "days" ? b.activeDays30 - a.activeDays30 || (a.lastDays ?? 99) - (b.lastDays ?? 99) : (a.lastDays ?? 99) - (b.lastDays ?? 99) || b.activeDays30 - a.activeDays30).slice(0, 15);
          return (
            <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <p className="mr-auto text-[13px] font-bold text-slate-800">ใครเข้าใช้บ่อยสุด · 30 วัน<P2 /></p>
                <div className="flex rounded-full bg-slate-100 p-0.5">{([["days", "ใช้บ่อยสุด"], ["recent", "ใช้ล่าสุด"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTopSort(k)} aria-pressed={topSort === k} className={cn("rounded-full px-3 py-1 text-[11.5px] font-bold", topSort === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>{l}</button>)}</div>
                <select value={roleF} onChange={(e) => setRoleF(e.target.value as Role | "")} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px]"><option value="">ทุกบทบาท</option>{ROLES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
              </div>
              <ul className="divide-y divide-slate-100">
                {us.map((u, i) => (
                  <li key={u.id}><button type="button" onClick={() => setPick(u)} className="flex w-full items-center gap-3 py-2 text-left">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-[12px] font-bold text-slate-600">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[12.5px] text-slate-800">{u.name}</b>
                      <span className="block truncate text-[10.5px] text-slate-400">{roleLabel(u.role)}{u.store ? ` · ${u.store}` : ""} · ล่าสุด {seen(u.lastDays)} · เปิด “{u.recent[0]?.p ?? "-"}”</span>
                    </span>
                    <span className="w-28 shrink-0"><span className="flex justify-between text-[11px]"><b className="text-emerald-700">{u.activeDays30}/30 วัน</b><span className="text-slate-400">{u.pages.reduce((a, x) => a + x.n, 0)} ครั้ง</span></span><Bar p={(u.activeDays30 / 30) * 100} /></span>
                    <Icon name="chevron_right" className="text-slate-300" />
                  </button></li>
                ))}
              </ul>
              <p className="mt-2 text-[10.5px] text-slate-400">&quot;ใช้บ่อย&quot; = จำนวนวันที่เข้าใช้ใน 30 วัน (ไม่ใช่จำนวนครั้งที่กด) · นับเฉพาะการเปลี่ยนหน้าที่ผู้ใช้ทำเอง ไม่นับการโหลดอัตโนมัติ</p>
            </section>
          );
        })()}

        {tab === "pages" && (() => {
          const us = USERS.filter((u) => !roleF || u.role === roleF);
          const k30 = days === 7 ? 0.25 : 1;
          const agg = PAGES.map((p) => ({ p, views: us.reduce((a, u) => a + (u.pages.find((x) => x.p === p)?.n ?? 0) * k30, 0), people: us.filter((u) => (u.pages.find((x) => x.p === p)?.n ?? 0) > 0).length }));
          const used = agg.filter((x) => x.views > 0).sort((a, b) => b.views - a.views), unused = agg.filter((x) => x.views === 0);
          const mx = Math.max(1, ...used.map((x) => x.views));
          const active = us.filter((u) => u.lastDays !== null);
          const first = (() => { const m = new Map<string, number>(); active.forEach((u) => { const f = u.pages[0]?.p; if (f) m.set(f, (m.get(f) ?? 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5); })();
          const hours = Array.from({ length: 24 }, (_, h) => Math.max(0, Math.round((active.length * 0.55) * Math.exp(-(((h - (roleF === "area" || roleF === "area_head" ? 8.5 : 11)) ** 2) / 14)) + (h >= 13 && h <= 16 ? active.length * 0.18 : 0))));
          const hmax = Math.max(1, ...hours);
          const dev = ["iPhone", "Android", "คอมพิวเตอร์"].map((d) => ({ d, n: active.filter((u) => u.device === d).length }));
          return (
            <div className="space-y-3">
              <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-800">หน้าไหนถูกใช้มากที่สุด · {days} วัน<P2 />
                  <select value={roleF} onChange={(e) => setRoleF(e.target.value as Role | "")} className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] font-normal"><option value="">ทุกบทบาท</option>{ROLES.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select>
                </p>
                <ul className="space-y-2">{used.map((x) => <li key={x.p}><div className="flex justify-between text-[12px]"><span className="text-slate-700">{x.p}</span><span className="text-slate-500"><b className="text-slate-800">{x.people}</b> คน · {Math.round(x.views).toLocaleString("th-TH")} ครั้ง</span></div><Bar p={(x.views / mx) * 100} tone="bg-sky-500" /></li>)}</ul>
                <p className="mt-2 text-[10.5px] text-slate-400">แสดงจำนวนคนคู่กับจำนวนครั้ง เพราะคนใช้หนักคนเดียวอาจทำให้หน้านั้นดูนิยมเกินจริง</p>
              </section>
              <div className="grid gap-3 @3xl:grid-cols-2">
                <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                  <p className="mb-1.5 text-[13px] font-bold text-slate-800">ไม่มีใครเปิดเลย · {days} วัน<P2 /></p>
                  {unused.length === 0 ? <p className="text-[12px] text-slate-400">ทุกหน้ามีคนเปิดแล้ว ✓</p> : <div className="flex flex-wrap gap-1.5">{unused.map((x) => <span key={x.p} className="rounded-full bg-rose-50 px-2.5 py-1 text-[11.5px] font-semibold text-rose-700">{x.p}</span>)}</div>}
                  <p className="mt-2 text-[10.5px] text-slate-400">ฟีเจอร์ที่บทบาทนี้ไม่เคยเปิด = ยังไม่รู้จัก (ควรสอน/ย้ายที่) หรืออาจไม่จำเป็น</p>
                </section>
                <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                  <p className="mb-1.5 text-[13px] font-bold text-slate-800">เปิดแอปแล้วเข้าหน้าไหนก่อน<P2 /></p>
                  <ul className="space-y-1.5">{first.map(([p, n]) => <li key={p}><div className="flex justify-between text-[12px]"><span className="text-slate-700">{p}</span><b className="text-slate-800">{Math.round((n / Math.max(1, active.length)) * 100)}%</b></div><Bar p={(n / Math.max(1, active.length)) * 100} tone="bg-violet-500" /></li>)}</ul>
                </section>
                <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                  <p className="mb-1.5 text-[13px] font-bold text-slate-800">ช่วงเวลาที่เปิดใช้ (ชั่วโมงของวัน)<P2 /></p>
                  <div className="flex h-20 items-end gap-0.5">{hours.map((v, h) => <span key={h} title={`${h}:00 · ${v} คน`} className="flex-1 rounded-t bg-emerald-500/80" style={{ height: `${Math.max(3, (v / hmax) * 100)}%` }} />)}</div>
                  <div className="mt-0.5 flex justify-between text-[9.5px] text-slate-400"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
                </section>
                <section className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-100">
                  <p className="mb-1.5 text-[13px] font-bold text-slate-800">อุปกรณ์ที่ใช้<P2 /></p>
                  <div className="flex h-5 overflow-hidden rounded-full">{dev.map((x, i) => <span key={x.d} title={`${x.d} ${x.n}`} className={["bg-sky-500", "bg-emerald-500", "bg-slate-400"][i]} style={{ width: `${(x.n / Math.max(1, active.length)) * 100}%` }} />)}</div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11.5px] text-slate-600">{dev.map((x, i) => <span key={x.d}><span className={cn("mr-1 inline-block h-2 w-2 rounded-full", ["bg-sky-500", "bg-emerald-500", "bg-slate-400"][i])} />{x.d} {Math.round((x.n / Math.max(1, active.length)) * 100)}%</span>)}</div>
                </section>
              </div>
              <p className="px-1 text-[10.5px] text-slate-400">ไม่นับบัญชีทดสอบและการดูในฐานะผู้ใช้ของ Admin · เก็บเฉพาะชื่อหน้าแบบสรุป ไม่เก็บชื่อลูกค้าหรือคำค้นหา</p>
            </div>
          );
        })()}
      </div>
    </div>
  );

  const overlays = pick && <PersonSheet u={pick} web={web} onClose={() => setPick(null)} />;
  return (
    <div className="min-h-screen bg-[#f7f4f4]">
      <div className="border-b border-amber-200 bg-amber-50/95 px-3 py-2 text-[12px]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
          <b className="text-amber-800">MOCK · สรุปการใช้งานแอป (Admin)</b>
          <div className="flex rounded-full bg-white p-0.5 ring-1 ring-amber-200">{([["mobile", "มือถือ"], ["web", "เว็บไซต์"]] as const).map(([k, l]) => <button key={k} onClick={() => setDevice(k)} aria-pressed={device === k} className={cn("rounded-full px-3 py-1 font-semibold", device === k ? "bg-amber-500 text-white" : "text-amber-800")}>{l}</button>)}</div>
          <span className="ml-auto text-amber-700">ข้อมูลตัวอย่าง · ป้าย “เฟส 2” = ต้องเริ่มเก็บการเปิดหน้าก่อน</span>
        </div>
      </div>
      {web ? <>{page}{overlays}</> : (
        <div className="py-4">
          <div className="relative mx-auto h-[780px] w-[390px] max-w-full overflow-hidden rounded-[34px] border-[9px] border-slate-800 bg-[#f7f4f4] shadow-xl">
            <div className="h-full overflow-y-auto">{page}</div>
            {overlays}
          </div>
        </div>
      )}
    </div>
  );
}
