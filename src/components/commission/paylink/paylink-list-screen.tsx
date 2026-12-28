"use client";
/* รายการขอลิงก์ชำระเงินตามบทบาท
   - SE: คำขอของตัวเอง + ปุ่มขอลิงก์ใหม่ ; Sale Admin: รอรับงาน / งานของฉัน ; admin / ร้านค้า / Area: ทั้งหมดในขอบเขต (อ่านอย่างเดียว) */
import { GtToolsCard } from "../gt/gt-tools-card";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "../icon";
import { PushToggle } from "../push-toggle";
import { cn } from "@/lib/utils";
import { doLogout, useSession } from "@/lib/commission/session";
import { isSaleAdminRole } from "@/lib/commission/types";
import { STATUS_META, baht, dateTh, daysLeft, fetchPaylinkList, type PaylinkListItem, type PaylinkRole } from "@/lib/commission/paylink-store";
import { BoqHeader, btn, card } from "../boq/boq-shared";

type Tab = { key: string; label: string; match: (j: PaylinkListItem) => boolean };
export function PaylinkPill({ status, className }: { status: PaylinkListItem["status"]; className?: string }) {
  const m = STATUS_META[status];
  return <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap", m.cls, className)}>{m.label}</span>;
}
function Row({ j, role, me }: { j: PaylinkListItem; role: PaylinkRole; me: string }) {
  const relink = j.status === "working" && j.lastKind && j.lastKind !== "first";
  const left = j.status === "link_sent" && j.expiresAt ? daysLeft(j.expiresAt) : null;
  const mine = (role === "sales" && (j.status === "link_sent" || j.status === "next")) || (role === "sale_admin" && j.adminId === me && j.status === "working");
  return (
    <Link href={`/app/paylink/${j.id}`} className={cn(card, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5", mine && "ring-2 ring-rose-200")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[12px] font-bold text-indigo-700">{j.reqNo}</span>
          <PaylinkPill status={j.status} />
          {relink && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-700">{j.lastKind === "next" ? `ขอลิงก์งวดที่ ${j.inst + 1}` : `ขอลิงก์ใหม่ รอบ ${j.lastRound}`}</span>}
          {left !== null && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", left <= 1 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>{left < 0 ? "ลิงก์หมดอายุ" : `ลิงก์เหลือ ${left} วัน`}</span>}
          {j.isTest && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">ทดสอบ</span>}
        </div>
        <p className="mt-0.5 truncate text-[13px] font-bold text-slate-800">{j.custName} <span className="font-normal text-slate-500">· {j.saleType}</span></p>
        <p className="truncate text-[11.5px] text-slate-500">
          {role !== "sales" && <b className="text-slate-700">{[j.dealerName, j.requesterName].filter(Boolean).join(" · ")} · </b>}
          {j.soNo}{j.insts > 1 ? ` · งวด ${j.inst + 1}/${j.insts}` : ""} · Sale Admin {j.adminName ?? "-"}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[14px] font-bold tabular-nums">{baht(j.amount)}</p>
        <p className="text-[10.5px] text-slate-400">ชำระภายใน {dateTh(j.dueDate)}</p>
      </div>
    </Link>
  );
}

export function PaylinkListScreen() {
  const { session } = useSession();
  const [data, setData] = useState<{ role: PaylinkRole; me: string; enabled: boolean; items: PaylinkListItem[] } | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    let stop = false;
    fetchPaylinkList().then((d) => !stop && setData(d)).catch((e) => !stop && setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, []);
  const role = data?.role ?? "none";
  const me = data?.me ?? "";
  const tabs: Tab[] = useMemo(() => {
    const open = (j: PaylinkListItem) => j.status !== "closed" && j.status !== "cancelled";
    const done = (j: PaylinkListItem) => !open(j);
    if (role === "sales") return [
      { key: "todo", label: "ต้องทำ", match: (j) => j.status === "link_sent" || j.status === "next" },
      { key: "wait", label: "รอ Sale Admin", match: (j) => j.status === "waiting" || j.status === "working" },
      { key: "done", label: "ปิดแล้ว", match: done },
      { key: "all", label: "ทั้งหมด", match: () => true },
    ];
    if (role === "sale_admin") return [
      { key: "wait", label: "รอรับงาน", match: (j) => j.status === "waiting" },
      { key: "mine", label: "งานของฉัน", match: (j) => j.adminId === me && open(j) },
      { key: "done", label: "ปิดแล้ว", match: done },
      { key: "all", label: "ทั้งหมด", match: () => true },
    ];
    return [
      { key: "open", label: "กำลังดำเนินการ", match: open },
      { key: "done", label: "ปิดแล้ว", match: done },
      { key: "all", label: "ทั้งหมด", match: () => true },
    ];
  }, [role, me]);
  const items = useMemo(() => data?.items ?? [], [data]);
  const active = tabs.find((t) => t.key === tab) ?? tabs.find((t) => items.some(t.match)) ?? tabs[0];
  const kw = q.trim().toLowerCase();
  const list = items.filter(active.match).filter((j) => !kw || `${j.reqNo} ${j.soNo} ${j.projectNo} ${j.custName} ${j.dealerName ?? ""} ${j.requesterName}`.toLowerCase().includes(kw))
    .sort((a, b) => (role === "sale_admin" && active.key === "mine" ? Number(b.status === "working") - Number(a.status === "working") : 0) || b.updatedAt.localeCompare(a.updatedAt));
  const team = isSaleAdminRole(session?.role);
  return (
    <>
      <BoqHeader eyebrow="ลิงก์ชำระเงิน · Sfinpay" title="ลิงก์ชำระเงิน Sfinpay" sub="Roof Installation ลูกค้าชำระตรง SCG · ค่าเตรียมการ / ค่าบริการติดตั้ง" back={team ? undefined : role === "sales" ? "/app/tools" : "/app/home"} />
      <div className="space-y-3 pb-24">
        {(role === "sales" || role === "sale_admin") && <PushToggle hideWhenOn offNote={role === "sale_admin" ? "เปิดไว้เพื่อรู้ทันทีเมื่อมีคำขอลิงก์ใหม่ / SE ขอลิงก์ใหม่" : "เปิดไว้เพื่อรู้ทันทีเมื่อได้ลิงก์ชำระเงิน"} />}
        {role === "sale_admin" && <GtToolsCard />}
        {data && !data.enabled && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-800">ระบบขอลิงก์ชำระเงินยังไม่เปิดใช้งาน</p>}
        {role === "sales" && data?.enabled && (
          <Link href="/app/paylink/new" className={cn(btn, "flex items-center justify-center gap-1.5 bg-[#d32029] text-white")}><Icon name="add_link" style={{ fontSize: 18 }} />ขอลิงก์ชำระเงินใหม่</Link>
        )}
        {err && <p className="rounded-xl bg-rose-50 p-3 text-[12px] text-rose-700">{err}</p>}
        {!data && !err && <p className="py-8 text-center text-[12px] text-slate-400">กำลังโหลด…</p>}
        {data && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {tabs.map((t) => {
                const n = items.filter(t.match).length;
                return <button key={t.key} onClick={() => setTab(t.key)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-bold", active.key === t.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{t.label} {n}</button>;
              })}
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
              <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="เลขที่คำขอ / SO / Project / ลูกค้า / ร้าน" className="w-full bg-transparent text-[13px] outline-none" />
            </label>
            {list.length === 0 ? <p className={cn(card, "p-6 text-center text-[12.5px] text-slate-400")}>ไม่มีรายการ</p> : <div className="space-y-2">{list.map((j) => <Row key={j.id} j={j} role={role} me={me} />)}</div>}
          </>
        )}
        {team && <button onClick={() => doLogout()} className="mx-auto block pt-4 text-[12px] font-bold text-slate-500 underline">ออกจากระบบ</button>}
      </div>
    </>
  );
}
