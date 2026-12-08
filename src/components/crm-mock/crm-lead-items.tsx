"use client";
/* ทำทีละรายการที่ลูกค้าสนใจ : รายการไหนสนใจ -> เปิด Opp (เลือกเส้นทางตามชนิดงาน) ; ไม่สนใจ -> ปิดเฉพาะรายการนั้น */
import { useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { DEALER_STORES, LOST_REASONS, SOLUTION_FIELDS, cleanInterests, dtTh, itemKey, routeOfInterest, solutionOf, type Interest, type ItemState, type Lead, type OppPurpose } from "./crm-mock-data";
import { inputCls } from "./crm-ui";

export interface ItemHandlers {
  onOpp: (i: Interest, purpose: OppPurpose) => void;
  onDealer: (i: Interest, store: string) => void;
  onCloseItem: (i: Interest, reason: string) => void;
  onOpenJob: (id: string) => void;
}

const STATE_CHIP: Record<ItemState["state"], { label: string; cls: string; icon: string }> = {
  opp: { label: "เปิด Opp แล้ว", cls: "bg-emerald-50 text-emerald-700", icon: "rocket_launch" },
  dealer: { label: "ส่งให้ร้านแล้ว", cls: "bg-fuchsia-50 text-fuchsia-700", icon: "storefront" },
  closed: { label: "ไม่สนใจ", cls: "bg-slate-100 text-slate-500", icon: "block" },
};
const btn = "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold transition";

export function LeadItems({ lead, open, h }: { lead: Lead; open: boolean; h: ItemHandlers }) {
  const list = cleanInterests(lead.interests);
  const [closing, setClosing] = useState<string | null>(null);
  const [reason, setReason] = useState(LOST_REASONS[0]);
  const [dealerFor, setDealerFor] = useState<string | null>(null);
  const [store, setStore] = useState(DEALER_STORES[0]);
  if (list.length === 0) return null;
  const done = (lead.items ?? []).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-bold text-slate-700">ทำทีละรายการ</p>
        <span className="text-[11px] text-slate-400">ดำเนินการแล้ว {Math.min(done, list.length)}/{list.length} รายการ</span>
      </div>
      {list.map((i) => {
        const k = itemKey(i);
        const st = lead.items?.find((x) => x.key === k);
        const r = routeOfInterest(i);
        const sol = r === "solution" ? SOLUTION_FIELDS[solutionOf(i)].title : null;
        return (
          <div key={k} className={cn("rounded-xl border p-3", st ? "border-slate-200 bg-slate-50/70" : "border-indigo-200 bg-white")}>
            <div className="flex flex-wrap items-center gap-2">
              <Icon name={i.kind === "product" ? "inventory_2" : "handyman"} className="!text-[17px] text-slate-400" />
              <b className="min-w-0 flex-1 text-[12.5px] text-slate-900">{i.item}<span className="ml-1 text-[10.5px] font-normal text-slate-400">{i.group}{r === "roof" ? " · Roof Installation" : sol ? ` · ${sol}` : ""}</span></b>
              {st && <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold", STATE_CHIP[st.state].cls)}><Icon name={STATE_CHIP[st.state].icon} style={{ fontSize: 12 }} />{STATE_CHIP[st.state].label}</span>}
            </div>
            {st && (
              <p className="mt-1 text-[11px] text-slate-500">
                {st.state === "opp" && <>{st.purpose === "product" ? "ประมาณการสินค้า (ขายสินค้าอย่างเดียว)" : "ใบเสนอราคา Solution"} · <button onClick={() => st.ref && h.onOpenJob(st.ref)} className="font-bold text-indigo-600 hover:underline">{st.ref}</button></>}
                {st.state === "dealer" && <>ส่งให้ {st.ref}</>}
                {st.state === "closed" && <>เหตุผล: {st.reason}</>}
                <span className="ml-1 text-slate-400">· {dtTh(st.at)}</span>
              </p>
            )}
            {!st && open && closing !== k && dealerFor !== k && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(r === "roof" || r === "product") && <button onClick={() => h.onOpp(i, "product")} className={cn(btn, "bg-fuchsia-600 text-white hover:bg-fuchsia-700")}><Icon name="calculate" style={{ fontSize: 15 }} />ประมาณการสินค้า</button>}
                {r === "roof" && <button onClick={() => h.onOpp(i, "solution")} className={cn(btn, "bg-indigo-600 text-white hover:bg-indigo-700")}><Icon name="request_quote" style={{ fontSize: 15 }} />ใบเสนอราคา Solution</button>}
                {r === "solution" && <button onClick={() => h.onOpp(i, "solution")} className={cn(btn, "bg-indigo-600 text-white hover:bg-indigo-700")}><Icon name="rocket_launch" style={{ fontSize: 15 }} />สร้าง Opp {sol}</button>}
                {r === "product" && <button onClick={() => setDealerFor(k)} className={cn(btn, "border border-slate-200 bg-white text-slate-700 hover:border-fuchsia-300")}><Icon name="storefront" style={{ fontSize: 15 }} />ส่งให้ร้าน</button>}
                <button onClick={() => setClosing(k)} className={cn(btn, "text-rose-600 hover:bg-rose-50")}><Icon name="block" style={{ fontSize: 15 }} />ไม่สนใจ</button>
              </div>
            )}
            {closing === k && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <select value={reason} onChange={(e) => setReason(e.target.value)} className={cn(inputCls, "!w-auto !py-1.5 text-[12px]")}>{LOST_REASONS.map((x) => <option key={x}>{x}</option>)}</select>
                <button onClick={() => { h.onCloseItem(i, reason); setClosing(null); }} className={cn(btn, "bg-rose-600 text-white")}>ยืนยันปิดรายการนี้</button>
                <button onClick={() => setClosing(null)} className={cn(btn, "text-slate-500")}>ยกเลิก</button>
              </div>
            )}
            {dealerFor === k && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <select value={store} onChange={(e) => setStore(e.target.value)} className={cn(inputCls, "!w-auto !py-1.5 text-[12px]")}>{DEALER_STORES.map((x) => <option key={x}>{x}</option>)}</select>
                <button onClick={() => { h.onDealer(i, store); setDealerFor(null); }} className={cn(btn, "bg-fuchsia-600 text-white")}>ส่งให้ร้าน</button>
                <button onClick={() => setDealerFor(null)} className={cn(btn, "text-slate-500")}>ยกเลิก</button>
              </div>
            )}
          </div>
        );
      })}
      <p className="text-[10.5px] text-slate-400">ประมาณการสินค้า = ทำประมาณการให้ร้านเสนอราคาขายสินค้า · ใบเสนอราคา Solution = ขายพร้อมติดตั้ง · ทุกรายการจบแล้ว ระบบสรุปสถานะ Lead ให้เอง</p>
    </div>
  );
}
