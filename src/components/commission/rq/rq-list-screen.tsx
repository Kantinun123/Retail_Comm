"use client";
/* รายการใบเบิกอุปกรณ์ตามบทบาท : โค้ช (ของฉัน/ร้านที่ดูแล) · Area (รออนุมัติ) · Admin (คิวจัดส่ง + สต็อก) */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { PushToggle } from "../push-toggle";
import { KIND_LABEL, dTh, fetchRqList, type RqListItem, type RqRole, type RqStatus } from "@/lib/commission/rq-store";
import { Icon, Pill, btn, card, tab } from "./rq-ui";

type Tab = { key: string; label: string; match: (r: RqListItem) => boolean };
const st = (...s: RqStatus[]) => (r: RqListItem) => s.includes(r.status);
function tabsFor(role: RqRole): Tab[] {
  if (role === "dealer") return [
    { key: "pay", label: "รอชำระเงิน", match: st("buy_sent") },
    { key: "all", label: "ทั้งหมด", match: () => true },
  ];
  if (role === "billing") return [
    { key: "slip", label: "รอตรวจสลิป", match: st("buy_paid") },
    { key: "rcpt", label: "รอแนบใบเสร็จ", match: (r) => r.caps.receipt },
    { key: "all", label: "ทั้งหมด", match: () => true },
  ];
  if (role === "admin") return [
    { key: "todo", label: "ต้องจัดส่ง", match: st("pending_admin", "backorder") },
    { key: "buy", label: "ซื้อเสื้อ", match: (r) => r.kind === "buy" && r.status.startsWith("buy_") },
    { key: "area", label: "รอ Area", match: st("pending_area") },
    { key: "wait", label: "รอผู้เบิกยืนยัน", match: st("shipped") },
    { key: "all", label: "ทั้งหมด", match: () => true },
  ];
  if (role === "area") return [
    { key: "wait", label: "รออนุมัติ", match: st("pending_area") },
    { key: "all", label: "ทั้งหมด", match: () => true },
  ];
  return [
    { key: "all", label: "ทั้งหมด", match: () => true },
    { key: "wait", label: "รออนุมัติ", match: st("pending_area") },
    { key: "buy", label: "ซื้อเสื้อ", match: (r) => r.kind === "buy" && r.status.startsWith("buy_") },
    { key: "recv", label: "รอยืนยันรับของ", match: st("shipped") },
    { key: "back", label: "ค้างส่ง", match: st("backorder") },
    { key: "done", label: "จบแล้ว", match: st("received", "closed_short", "rejected", "unavailable", "cancelled") },
  ];
}

export function RqListScreen() {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchRqList>> | null>(null);
  const [error, setError] = useState("");
  const [tabKey, setTabKey] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    const go = () => fetchRqList().then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    void go();
    const t = setInterval(() => void go(), 30000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const role = data?.role ?? "none";
  const tabs = useMemo(() => tabsFor(role), [role]);
  const active = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const items = useMemo(() => (data?.items ?? []).filter((r) => active?.match(r)).filter((r) => !q.trim() || `${r.req_no} ${r.store_label ?? ""} ${r.requester_name ?? ""} ${r.purpose}`.toLowerCase().includes(q.trim().toLowerCase())), [data, active, q]);
  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!data) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  if (role === "none") return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-500")}>บัญชีนี้ไม่มีสิทธิ์ใช้หน้านี้</div></div>;
  if (!data.enabled) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-500")}>ระบบเบิกอุปกรณ์ยังไม่เปิดใช้งาน</div></div>;
  const all = data.items;
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] font-bold">{role === "dealer" || role === "billing" ? "ซื้อเสื้อโปโล" : "เบิกอุปกรณ์"}</h1>
          <p className="text-[12px] text-slate-500">{role === "dealer" ? "ใบเสนอราคาเสื้อของร้าน · โอนเงินแล้วแนบสลิป" : role === "billing" ? "บัญชี · ตรวจสลิปและแนบใบเสร็จ/ใบกำกับภาษี" : role === "admin" ? "Admin · คุมสต็อกและจัดส่ง" : role === "area" ? "Area · อนุมัติใบเบิกของร้านที่ดูแล" : "โค้ช · เบิกป้าย/อุปกรณ์ให้ร้านที่ดูแล"}</p>
        </div>
        {(role === "coach" || role === "admin" || role === "area") && <Link href="/app/rq/round" className={cn(btn, "bg-white text-rose-700 ring-1 ring-rose-200")}><Icon name="checkroom" style={{ fontSize: 17 }} />รอบสั่งเสื้อ</Link>}
        {(role === "coach" || role === "admin") && <Link href="/app/rq/new" className={cn(btn, "bg-[#d32029] text-white")}><Icon name="add" style={{ fontSize: 17 }} />เบิกใหม่</Link>}
        {role === "admin" && <Link href="/app/rq/settings" className={cn(btn, "bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="settings" style={{ fontSize: 16 }} />ตั้งค่าซื้อเสื้อ</Link>}
        {role === "admin" && <Link href="/app/rq/stock" className={cn(btn, "bg-white text-slate-700 ring-1 ring-slate-200")}><Icon name="inventory_2" style={{ fontSize: 16 }} />สต็อกสินค้า</Link>}
      </div>
      <PushToggle hideWhenOn offNote="เปิดไว้เพื่อรู้ทันทีเมื่อมีใบเบิกรออนุมัติ / ส่งมอบสินค้าแล้ว" />
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((t) => <button key={t.key} onClick={() => setTabKey(t.key)} className={tab(active?.key === t.key)}>{t.label} {all.filter(t.match).length}</button>)}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เลขที่ / ร้าน / ผู้เบิก" className="ml-auto w-52 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] outline-none" />
      </div>
      {items.length === 0 ? <p className={cn(card, "p-6 text-center text-[12.5px] text-slate-400")}>ไม่มีรายการ</p> : (
        <div className="space-y-2">
          {items.map((r) => (
            <Link key={r.id} href={`/app/rq/${r.id}`} className={cn(card, "block p-3.5 transition hover:-translate-y-0.5", (r.caps.approve || r.caps.ship || r.caps.receive || r.caps.pay || r.caps.verify || r.caps.receipt || r.caps.sendQuote || r.caps.stockOk) && "border-amber-200")}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[12px] font-bold text-indigo-700">{r.req_no}</span><Pill s={r.status} />
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">{KIND_LABEL[r.kind]}</span>
                {r.is_test && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">ทดสอบ</span>}
                <span className="ml-auto text-[11px] text-slate-400">{dTh(r.created_at)}</span>
              </div>
              <p className="mt-1 text-[13px] font-bold">{r.store_label ?? "-"}</p>
              <p className="text-[11.5px] text-slate-500">{r.requester_name} · {r.ship_method} · “{r.purpose}” · {r.qtyTotal} ชิ้น{r.sentTotal > 0 ? ` (ส่งแล้ว ${r.sentTotal})` : ""}</p>
              {r.caps.approve && <p className="mt-1 text-[11.5px] font-bold text-amber-700">รอคุณอนุมัติ</p>}
              {r.caps.pay && <p className="mt-1 text-[11.5px] font-bold text-sky-700">รอคุณโอนเงินและแนบสลิป</p>}
              {r.caps.verify && <p className="mt-1 text-[11.5px] font-bold text-violet-700">รอคุณตรวจสลิป</p>}
              {r.caps.receipt && <p className="mt-1 text-[11.5px] font-bold text-emerald-700">รอแนบใบเสร็จ/ใบกำกับภาษี</p>}
              {r.caps.sendQuote && r.status === "buy_draft" && <p className="mt-1 text-[11.5px] font-bold text-amber-700">ส่งใบเสนอราคาให้ร้าน</p>}
              {r.caps.stockOk && <p className="mt-1 text-[11.5px] font-bold text-rose-700">รอยืนยันสต็อกจริง</p>}
              {r.caps.ship && <p className="mt-1 text-[11.5px] font-bold text-sky-700">รอคุณจัดส่ง</p>}
              {r.caps.receive && role !== "admin" && <p className="mt-1 text-[11.5px] font-bold text-violet-700">กดยืนยันเมื่อได้รับสินค้า</p>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
