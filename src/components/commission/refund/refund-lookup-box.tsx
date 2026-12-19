"use client";
/* ฟอร์มขอคืนเงิน : ช่องค้นหาช่องเดียว (เลขใบเสร็จ CSD / SO / Project / งาน BA) -> เติมข้อมูลในฟอร์มให้ (แก้ได้ทุกช่อง)
   ใบเสร็จ = ทางหลัก (ตรงงวดที่ลูกค้าจ่าย) ; SO / Project = ให้เลือกใบเสร็จต่อ ; ค้นไม่เจอ = กรอกเองในช่องเดิม */
import { useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

export interface LookupReceipt { no: string; inst: number; amount: number; date: string | null; method: string | null }
interface Order { so: string | null; project: string; name: string | null; place: string | null; group: string | null; custCategory: string | null; custName: string | null; taxId: string | null; docStatus: string | null; receipts: LookupReceipt[]; paid: number; matched?: string | null; ba?: boolean }
export interface LookupFill { group: string | null; projectNo: string; soNo: string; receiptNo: string; projectName: string; custType: "company" | "person" | null; custName: string; taxId: string; paid: number | null }
type Kind = "receipt" | "so" | "project" | "ba" | "unknown";
const KIND_TH: Record<Kind, string> = { receipt: "เลขใบเสร็จ CSD", so: "เลข SO", project: "เลข Project", ba: "งาน BA / Q-Chang", unknown: "ยังไม่รู้รูปแบบ" };
const detect = (raw: string): Kind => { const v = raw.trim().toUpperCase(); return /^CSD-/.test(v) ? "receipt" : /^(BA|Q)[\w-]{4,}$/.test(v) ? "ba" : /^RD\d{15,}$/.test(v) ? "so" : /^RD\d{6,14}$/.test(v) ? "project" : "unknown"; };
const baht = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thDate = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${Number(d.slice(0, 4)) + 543}` : "-");

export function RefundLookupBox({ onApply }: { onApply: (f: LookupFill, note: string) => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "warn" | "err"; s: string } | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [pickSo, setPickSo] = useState<Order | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [used, setUsed] = useState<{ receipt: string; reqNo: string }[]>([]);
  const kind = detect(q);

  const apply = (o: Order, receipts: LookupReceipt[]) => {
    const company = o.custCategory ? /นิติ/.test(o.custCategory) : !!o.taxId;
    const paid = receipts.length ? Math.round(receipts.reduce((a, r) => a + r.amount, 0) * 100) / 100 : o.ba ? o.paid : null;
    onApply({
      group: o.group, projectNo: o.project, soNo: o.so ?? "", receiptNo: receipts.map((r) => r.no).join(", "),
      projectName: [o.name, o.place].filter(Boolean).join(" · "), custType: o.custCategory || o.taxId ? (company ? "company" : "person") : null,
      custName: o.custName ?? "", taxId: company ? o.taxId ?? "" : "", paid,
    }, receipts.length ? `ใบเสร็จ ${receipts.length} ใบ รวม ${baht(paid ?? 0)} บาท` : "ไม่มีใบเสร็จในระบบ");
    const usedHit = used.filter((u) => receipts.some((r) => r.no === u.receipt));
    const others = o.receipts.filter((r) => !receipts.some((x) => x.no === r.no));
    setMsg({
      t: usedHit.length ? "warn" : "ok",
      s: `เติมข้อมูลให้แล้ว · ตรวจอีกครั้งก่อนส่ง${others.length ? ` · SO นี้มีใบเสร็จอีก ${others.length} ใบ (กดค้นด้วยเลข SO เพื่อเลือกเพิ่ม)` : ""}${usedHit.length ? ` · ⚠ ใบเสร็จนี้มีคำขอคืนเงินอยู่แล้ว (${[...new Set(usedHit.map((u) => u.reqNo))].join(", ")})` : ""}`,
    });
    setOrders(null); setPickSo(null);
  };
  const choose = (o: Order) => {
    if (!o.receipts.length) { apply(o, []); setMsg({ t: "warn", s: "SO นี้ยังไม่มีใบเสร็จในระบบ (ลูกค้าอาจยังไม่ชำระ หรือข้อมูลยังไม่อัปเดต) · เติมข้อมูลงานให้แล้ว กรอกเลขใบเสร็จเองได้" }); return; }
    setPickSo(o); setSel(new Set(o.receipts.map((r) => r.no)));
  };

  const search = async () => {
    const v = q.trim().toUpperCase().replace(/\s+/g, "");
    setMsg(null); setOrders(null); setPickSo(null);
    if (kind === "unknown") return setMsg({ t: "err", s: "รูปแบบเลขไม่ถูกต้อง · ใบเสร็จขึ้นต้น CSD- / SO และ Project ขึ้นต้น RD / งาน BA ขึ้นต้น BA หรือ Q" });
    setBusy(true);
    try {
      const r = await fetch(`/api/refund/lookup?q=${encodeURIComponent(v)}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setMsg({ t: "err", s: j?.error === "forbidden" ? "บัญชีนี้ค้นข้อมูลไม่ได้ · กรอกเองในช่องด้านล่าง" : j?.error ?? "ค้นไม่สำเร็จ" }); return; }
      const list = (j.orders ?? []) as Order[];
      setUsed(j.used ?? []);
      if (!list.length) { setMsg({ t: "warn", s: "ไม่พบในระบบ (ข้อมูลอาจยังไม่อัปเดต หรืออยู่นอกร้านของคุณ) · กรอกเองในช่องด้านล่างได้" }); return; }
      if (kind === "receipt") { const o = list[0]; apply(o, o.receipts.filter((x) => x.no === v)); return; }
      if (kind === "ba") { apply(list[0], []); setMsg({ t: "ok", s: "พบงาน BA · เติมข้อมูลเท่าที่มีให้แล้ว (งาน BA ไม่มีใบเสร็จ CSD ในระบบ)" }); return; }
      const live = list.filter((o) => o.docStatus !== "cancel" || o.receipts.length);
      if (kind === "so" || live.length === 1) { choose(live[0] ?? list[0]); return; }
      setOrders(list);
      setMsg({ t: "ok", s: `พบ ${list.length} SO ในโครงการนี้ · เลือก SO` });
    } finally { setBusy(false); }
  };
  const usedOf = (no: string) => used.filter((u) => u.receipt === no).map((u) => u.reqNo);

  return (
    <div className="rounded-xl bg-rose-50/60 p-3 ring-1 ring-rose-100">
      <label className="text-[12px] font-bold text-slate-700">ค้นจากเลขใบเสร็จ / SO / Project <span className="font-normal text-slate-500">(แนะนำเลขใบเสร็จ CSD · เติมข้อมูลให้อัตโนมัติ)</span></label>
      <div className="mt-1.5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={{ fontSize: 18 }} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setMsg(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} placeholder="CSD-LH-BPM-… / RD… / BA…" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 font-mono text-[13.5px] focus:border-[#d32029] focus:outline-none" />
        </div>
        <button type="button" disabled={busy || !q.trim()} onClick={() => void search()} className="rounded-xl bg-[#d32029] px-4 text-[13px] font-bold text-white disabled:opacity-40">{busy ? "…" : "ค้นหา"}</button>
      </div>
      {q.trim() && <p className="mt-1 text-[11px] text-slate-500">รูปแบบที่ระบบอ่านได้: <b className={kind === "unknown" ? "text-rose-600" : "text-slate-700"}>{KIND_TH[kind]}</b></p>}
      {msg && <p className={cn("mt-2 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold", msg.t === "ok" ? "bg-emerald-50 text-emerald-800" : msg.t === "warn" ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-700")}>{msg.s}</p>}

      {orders && (
        <div className="mt-2 space-y-1.5">
          {orders.map((o) => (
            <button type="button" key={o.so ?? o.project} disabled={o.docStatus === "cancel" && !o.receipts.length} onClick={() => choose(o)} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-left disabled:opacity-40">
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[12.5px] font-bold text-slate-800">{o.so}</span>
                <span className="text-[11px] text-slate-500">{o.docStatus === "cancel" ? "ยกเลิกแล้ว · " : ""}{o.receipts.length ? `ใบเสร็จ ${o.receipts.length} ใบ · ${baht(o.paid)} บาท` : "ยังไม่มีใบเสร็จ"}</span>
              </span>
              <Icon name="chevron_right" className="text-slate-300" />
            </button>
          ))}
        </div>
      )}

      {pickSo && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[12px] font-bold text-slate-700">SO <span className="font-mono">{pickSo.so}</span> · เลือกใบเสร็จที่ขอคืน</p>
          {pickSo.receipts.map((r) => (
            <label key={r.no} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-[12px]">
              <input type="checkbox" checked={sel.has(r.no)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.no)) n.delete(r.no); else n.add(r.no); return n; })} className="h-4 w-4 accent-[#d32029]" />
              <span className="min-w-0 flex-1">
                <span className="block font-mono font-semibold text-slate-800">{r.no}</span>
                <span className="text-slate-500">งวด {r.inst} · {thDate(r.date)}{r.method ? ` · ${r.method}` : ""}</span>
                {usedOf(r.no).length > 0 && <span className="block text-[11px] font-semibold text-amber-700">⚠ มีคำขอคืนเงินแล้ว: {usedOf(r.no).join(", ")}</span>}
              </span>
              <b className="text-slate-800">{baht(r.amount)}</b>
            </label>
          ))}
          <button type="button" disabled={!sel.size} onClick={() => apply(pickSo, pickSo.receipts.filter((r) => sel.has(r.no)))} className="w-full rounded-xl bg-[#d32029] py-2 text-[13px] font-bold text-white disabled:opacity-40">ใช้ใบเสร็จที่เลือก ({sel.size})</button>
        </div>
      )}
      <p className="mt-1.5 text-[10.5px] text-slate-400">ค้นได้เฉพาะงานในขอบเขตของคุณ · เลขใบเสร็จต้องพิมพ์ครบ · ข้อมูลจากระบบ Rudy อัปเดตตามรอบ sync · ข้อมูลที่เติมแก้ได้ทุกช่อง</p>
    </div>
  );
}
