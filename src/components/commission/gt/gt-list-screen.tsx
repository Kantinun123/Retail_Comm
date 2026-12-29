"use client";
/* รายการงานแจ้งทำแบบประมาณการ GT ตามบทบาท
   - ร้าน GT: งานของร้าน + แจ้งงานใหม่ + โค้ดส่วนลด · SE ณุ: คิวรับงาน / ตีกลับ · Sale Admin: ตรวจเอกสาร + ปิดขายใน Rudy
   - วางบิล: งานที่จบแล้ว + สถานะ Rudy + สถานะวางบิล · Area / Admin: ทุกงาน (Admin เห็นงานที่ต้องตรวจกับ Rudy) */
import Link from "next/link";
import { RqToolsCard } from "../rq/rq-tools-card";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { PushToggle } from "../push-toggle";
import { baht, dTh, fetchGtList, type GtListItem, type GtRole } from "@/lib/commission/gt-store";
import { Icon, Money, Pill, RUDY_WARN, RudyChip, RudyOpen, ageDays, btn, card, rudyState } from "./gt-ui";

type Tab = { key: string; label: string; match: (j: GtListItem) => boolean };
const st = (...s: string[]) => (j: GtListItem) => s.includes(j.status);
const billState = (j: GtListItem): "free" | "billed" | "todo" => (j.useCode ? "free" : j.status === "billed" ? "billed" : "todo");
const NOTE: Partial<Record<GtRole, string>> = {
  shop: "เปิดไว้เพื่อรู้ทันทีเมื่อ SE ณุ รับงาน / ตีกลับ / ส่งใบเสนอราคา",
  se: "เปิดไว้เพื่อรู้ทันทีเมื่อมีงานใหม่ / ร้านแก้ไขแล้ว / Sale Admin ตีกลับ",
  sa: "เปิดไว้เพื่อรู้ทันทีเมื่อ SE ส่งใบเสนอราคามาให้ตรวจ",
  bill: "เปิดไว้เพื่อรู้ทันทีเมื่อมีงานจบ พร้อมวางบิล",
  area: "เปิดไว้เพื่อรู้ทันทีเมื่อมีคำขอโค้ดส่วนลดรออนุมัติ",
};
function tabsFor(role: GtRole): Tab[] {
  if (role === "staff") return [
    { key: "all", label: "ทั้งหมด", match: () => true }, { key: "fix", label: "ต้องแก้ไข", match: st("draft", "returned") },
    { key: "approve", label: "รอผู้บริหารอนุมัติ", match: st("pending_shop") },
    { key: "doing", label: "กำลังดำเนินการ", match: st("waiting", "working", "sa_wait", "sa_doing") }, { key: "done", label: "จบแล้ว", match: st("closed", "billed") },
  ];
  if (role === "shop") return [
    { key: "all", label: "ทั้งหมด", match: () => true }, { key: "approve", label: "รออนุมัติ", match: st("pending_shop") }, { key: "fix", label: "รอแก้ไข", match: st("returned", "draft") },
    { key: "doing", label: "กำลังดำเนินการ", match: st("waiting", "working", "sa_wait", "sa_doing") }, { key: "done", label: "จบแล้ว", match: st("closed", "billed") },
  ];
  if (role === "se") return [
    { key: "wait", label: "รอรับงาน", match: st("waiting") }, { key: "mine", label: "งานของฉัน", match: st("working") },
    { key: "fix", label: "รอร้านแก้ไข", match: st("returned") }, { key: "all", label: "ทั้งหมด", match: () => true },
  ];
  if (role === "sa") return [
    { key: "wait", label: "รอตรวจเอกสาร", match: st("sa_wait") }, { key: "doing", label: "ดาวน์โหลดแล้ว · กำลังทำใน Rudy", match: st("sa_doing") }, { key: "done", label: "จบแล้ว", match: st("closed", "billed") },
  ];
  if (role === "bill") return [
    { key: "all", label: "ทั้งหมด", match: () => true }, { key: "todo", label: "ยังไม่วางบิล", match: (j) => billState(j) === "todo" },
    { key: "billed", label: "วางบิลแล้ว", match: (j) => billState(j) === "billed" }, { key: "free", label: "ไม่ต้องวางบิล", match: (j) => billState(j) === "free" },
  ];
  return [
    { key: "all", label: "ทั้งหมด", match: () => true }, { key: "doing", label: "กำลังดำเนินการ", match: st("waiting", "working", "returned", "sa_wait", "sa_doing") },
    ...(role === "admin" ? [{ key: "rudy", label: "ต้องตรวจกับ Rudy", match: (j: GtListItem) => RUDY_WARN.includes(rudyState(j)) }] : []),
    { key: "done", label: "จบแล้ว", match: st("closed", "billed") },
  ];
}
function Item({ j, role }: { j: GtListItem; role: GtRole }) {
  const waitFix = j.status === "returned";
  const mine = role === "se" && (j.status === "waiting" || j.status === "working");
  return (
    <Link href={`/app/gt/${j.id}`} className={cn(card, "block p-3.5 transition hover:-translate-y-0.5", mine && "border-amber-200")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-[12px] font-bold text-indigo-700">{j.reqNo}</span><Pill s={j.status} /><Money it={j} />
        {role !== "shop" && role !== "staff" && role !== "se" && <RudyChip it={j} />}
        {j.status === "sa_doing" && j.dlAt && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", ageDays(j.dlAt) > 2 ? "bg-rose-100 text-rose-700" : "bg-fuchsia-50 text-fuchsia-700")}>ดาวน์โหลดแล้ว {ageDays(j.dlAt)} วัน{ageDays(j.dlAt) > 2 ? " · ค้างเกิน 2 วัน" : ""}</span>}
        {waitFix && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10.5px] font-bold text-orange-700">รอร้านแก้ไข · หยุดนับ SLA</span>}
        {j.isTest && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ทดสอบ</span>}
      </div>
      <p className="mt-1 text-[13px] font-bold">{j.customerName} <span className="font-normal text-slate-500">· {j.projectName}</span></p>
      <p className="truncate text-[11.5px] text-slate-500">{role !== "shop" && role !== "staff" && <b className="text-slate-700">{j.dealerName} · </b>}{j.province} {j.district} · {j.requesterName}{j.requesterPhone ? ` · ${j.requesterPhone}` : ""} · แจ้ง {dTh(j.createdAt)}</p>
      {role === "bill" && <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]"><span className="font-mono">{j.rudyNo}</span><RudyOpen it={j} /><span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-600">{billState(j) === "free" ? "ไม่ต้องวางบิล" : billState(j) === "billed" ? `วางบิลแล้ว ${j.billedAt ? dTh(j.billedAt) : ""}${j.billNo ? ` · ${j.billNo}` : ""}` : `ยังไม่วางบิล · ${baht(j.fee)}`}</span></div>}
    </Link>
  );
}

export function GtListScreen() {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchGtList>> | null>(null);
  const [error, setError] = useState("");
  const [tabKey, setTabKey] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    const go = () => fetchGtList().then((d) => live && setData(d)).catch((e) => live && setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    void go();
    const t = setInterval(() => void go(), 30000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const role = data?.role ?? "none";
  const tabs = useMemo(() => tabsFor(role), [role]);
  const tab = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const items = useMemo(() => (data?.items ?? []).filter((j) => tab?.match(j)).filter((j) => !q.trim() || `${j.reqNo} ${j.customerName} ${j.projectName} ${j.dealerName} ${j.rudyNo ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())), [data, tab, q]);
  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!data) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  if (role === "none") return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-500")}>บัญชีนี้ไม่มีสิทธิ์ใช้หน้านี้</div></div>;
  if (!data.enabled) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-500")}>ระบบแจ้งทำแบบประมาณการ GT ยังไม่เปิดใช้งาน</div></div>;
  const all = data.items;
  const todoBill = all.filter((j) => billState(j) === "todo" && j.status === "closed");
  const warn = all.filter((j) => RUDY_WARN.includes(rudyState(j))).length;
  const title = { shop: "แจ้งทำแบบประมาณการ · Model GT", staff: "แจ้งทำแบบประมาณการ · Model GT", se: "SE ณุ · ผู้ทำแบบประมาณการ GT (ทั้งประเทศ)", sa: "Sale Admin · ตรวจเอกสาร + ปิดขายใน Rudy", bill: "วางบิล · ค่าทำแบบ Model GT", area: "แจ้งทำแบบประมาณการ GT (Area · แจ้งเพื่อทราบ + อนุมัติโค้ด)", admin: "แจ้งทำแบบประมาณการ GT (Admin)", none: "" }[role];
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1"><h1 className="text-[18px] font-bold">{title}</h1>{(role === "shop" || role === "staff") && <p className="text-[12px] text-slate-500">{data.dealerName} · ค่าทำแบบ {baht(2500)} ต่องาน · ประมาณการเสร็จใน 5 วันทำการ</p>}</div>
        {(role === "shop" || role === "staff") && <Link href="/app/gt/new" className={cn(btn, "bg-[#d32029] text-white")}><Icon name="add" style={{ fontSize: 17 }} />แจ้งทำแบบประมาณการ</Link>}
        {(role === "shop" || role === "se" || role === "area" || role === "admin") && <Link href="/app/gt/codes" className={cn(btn, "bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="sell" style={{ fontSize: 16 }} />โค้ดส่วนลด</Link>}
        {role === "sa" && <Link href="/app/paylink" className={cn(btn, "bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="link" style={{ fontSize: 16 }} />ลิงก์ชำระเงิน</Link>}
      </div>
      {role === "bill" && <RqToolsCard />}
      {role === "bill" && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["รอวางบิล", `${todoBill.length} งาน`], ["ยอดรอวางบิล", baht(todoBill.reduce((a, r) => a + r.fee, 0))], ["วางบิลแล้ว", `${all.filter((j) => billState(j) === "billed").length} งาน`], ["ไม่ต้องวางบิล", `${all.filter((j) => billState(j) === "free").length} งาน`]].map(([t, v]) => <div key={t} className={cn(card, "p-3 text-center")}><p className="text-[10.5px] text-slate-500">{t}</p><p className="text-[15px] font-bold">{v}</p></div>)}</div>}
      {role === "admin" && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Rudy ตรงกับแอป", `${all.filter((j) => rudyState(j) === "closed_ok").length} งาน`], ["ควรตรวจกับ Rudy", `${warn} งาน`], ["รอข้อมูลจาก Rudy", `${all.filter((j) => rudyState(j) === "pending").length} งาน`], ["รอวางบิล", `${todoBill.length} งาน · ${baht(todoBill.reduce((a, r) => a + r.fee, 0))}`]].map(([t, v]) => <div key={t} className={cn(card, "p-3 text-center")}><p className="text-[10.5px] text-slate-500">{t}</p><p className={cn("text-[14px] font-bold", t === "ควรตรวจกับ Rudy" && warn ? "text-amber-700" : "")}>{v}</p></div>)}</div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((t) => <button key={t.key} onClick={() => setTabKey(t.key)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold", tab?.key === t.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{t.label} {all.filter(t.match).length}</button>)}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เลขที่งาน / ลูกค้า / ร้าน / RD" className="ml-auto w-56 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] outline-none" />
      </div>
      {items.length === 0 ? <p className={cn(card, "p-6 text-center text-[12.5px] text-slate-400")}>ไม่มีรายการ</p> : <div className="space-y-2">{items.map((j) => <Item key={j.id} j={j} role={role} />)}</div>}
      {NOTE[role] && <PushToggle hideWhenOn offNote={NOTE[role]} />}
    </div>
  );
}
