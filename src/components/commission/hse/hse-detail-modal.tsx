"use client";
/* HSE Rewarding · หน้าต่าง "ที่มาของตัวเลข" รายร้าน (ข้อมูลจาก /api/hse/detail) */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { baht, mb, type StoreRow } from "./hse-client";

interface Detail {
  intake: { id: string; date: string | null; p: string; type: string | null; prod: string | null; sub: string | null; stage: string | null; by: string | null; ok: boolean; why: string | null }[];
  evals: { id: string; date: string | null; p: string; by: string | null; pct: number | null; result: string | null; ok: boolean; why: string | null }[];
  csat: { id: number; date: string | null; p: string; score: number | null; top2: boolean; purpose: string | null; prod: string | null; note: string | null }[];
  served: { src: string; ref: string; cust: string | null; p: string; date: string | null; ok: boolean; why: string | null }[];
  product: { p: string; grp: string; g5: string | null; cg: string | null; cgName: string | null; bw: string | null; ch: string | null; ex: string | null; a: number; n: number; ok: boolean; why: string | null }[];
  service: { src: string; ref: string | null; cust: string | null; p: string; date: string | null; g3: string | null; sub: string | null; a: number; ok: boolean; why: string | null }[];
}
export type DetTab = keyof Detail;
const TABS: { k: DetTab; t: string; kpi: string }[] = [
  { k: "intake", t: "แบบรับเข้า", kpi: "KPI1" }, { k: "evals", t: "ผลตรวจร้าน", kpi: "KPI2" }, { k: "csat", t: "แบบประเมิน", kpi: "KPI2" },
  { k: "served", t: "ผู้ใช้บริการ", kpi: "KPI2" }, { k: "product", t: "สินค้า HPB", kpi: "KPI3" }, { k: "service", t: "งานบริการ", kpi: "KPI3" },
];
const HEAD: Record<DetTab, string[]> = {
  intake: ["เลข Opp", "วันที่เปิด", "ประเภท", "สินค้า", "สินค้าย่อย", "สถานะ", "ผู้เปิด"], evals: ["วันที่ตรวจ", "เดือน", "ผู้ตรวจ", "คะแนน", "ผล"],
  csat: ["วันที่ประเมิน", "คะแนนรวม", "วัตถุประสงค์", "สินค้า", "สิ่งที่ควรปรับปรุง"], served: ["ที่มา", "เลขงาน", "ลูกค้า", "วันที่", "เดือน"],
  product: ["เดือน", "กลุ่มสินค้า", "กลุ่มลูกค้า", "บทบาทลูกค้า (BW)", "รายการ", "ยอด"], service: ["ที่มา", "เลขโครงการ", "ลูกค้า / โครงการ", "วันที่", "กลุ่ม", "กลุ่มย่อย", "ยอด"],
};
type DRow = { ok: boolean; cells: (string | number | null)[]; why: string | null; link?: string; linkCol: number };
const crmOpp = (op: string) => `https://scglhs.outsystemsenterprise.com/SCGLHSCRM/Opportunity?OpportunityId=${encodeURIComponent(op)}`;
const d10 = (s: string | null | undefined) => (s ? String(s).slice(0, 10) : "–");

/** dealer = ร้านค้าดูร้านตัวเอง (รายการแบบการ์ด ไม่มีลิงก์ CRM / Excel) ; prelim = ระหว่างรอบ (แนะนำให้แก้ข้อมูลได้) */
export function HseDetailModal({ s, tab: tab0, round, canExcel, onClose, dealer = false, prelim = false }: { s: StoreRow; tab: DetTab; round: string; canExcel: boolean; onClose: () => void; dealer?: boolean; prelim?: boolean }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<DetTab>(tab0);
  const [show, setShow] = useState<"all" | "ok" | "no">("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    let stop = false;
    fetch(`/api/hse/detail?round=${encodeURIComponent(round)}&dealer=${encodeURIComponent(s.code)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (stop) return; if (j?.ok) setD(j.detail as Detail); else setErr(j?.error ?? "โหลดไม่สำเร็จ"); })
      .catch(() => { if (!stop) setErr("โหลดไม่สำเร็จ"); });
    return () => { stop = true; };
  }, [round, s.code]);
  const m = s.metrics;
  const rows = useMemo<DRow[]>(() => {
    if (!d) return [];
    const all: DRow[] = tab === "intake" ? d.intake.map((r) => ({ ok: r.ok, why: r.why, link: crmOpp(r.id), linkCol: 0, cells: [r.id, d10(r.date), r.type === "material" ? "Material" : r.type ?? "–", r.prod ?? "–", r.sub ?? "–", r.stage ?? "–", r.by ?? "–"] }))
      : tab === "evals" ? d.evals.map((r) => ({ ok: r.ok, why: r.why, linkCol: -1, cells: [d10(r.date), r.p, r.by ?? "–", r.pct === null ? "–" : `${r.pct}%`, r.result ?? "–"] }))
      : tab === "csat" ? d.csat.map((r) => ({ ok: r.top2, why: r.top2 ? null : "ไม่ใช่ Top 2 Box (คะแนนรวม < 9)", linkCol: -1, cells: [d10(r.date), r.score ?? "–", r.purpose ?? "–", r.prod ?? "–", r.note ?? ""] }))
      : tab === "served" ? d.served.map((r) => ({ ok: r.ok, why: r.why, link: r.src === "Opp CRM" ? crmOpp(r.ref) : undefined, linkCol: 1, cells: [r.src, r.ref, r.cust ?? "–", d10(r.date), r.p] }))
      : tab === "product" ? d.product.map((r) => ({ ok: r.ok, why: r.why, linkCol: -1, cells: [r.p, r.g5 ? `${r.g5} (${r.grp})` : r.grp, `${r.cg ?? ""} ${r.cgName ?? ""}`.trim() || "–", r.bw ?? "–", r.n, baht(r.a)] }))
      : d.service.map((r) => ({ ok: r.ok, why: r.why, linkCol: -1, cells: [r.src, r.ref ?? "–", r.cust ?? "–", d10(r.date), r.g3 ?? "–", r.sub ?? "–", baht(r.a)] }));
    // ร้านค้า: ไม่มีลิงก์ CRM (ร้านอาจไม่มีสิทธิ์) ; ระหว่างรอบ บอกวิธีแก้แบบรับเข้าที่ไม่ระบุสินค้า
    const fixed = dealer ? all.map((r) => ({ ...r, link: undefined, why: prelim && tab === "intake" && r.why?.startsWith("ไม่ระบุสินค้า") ? `${r.why} → แก้ใน CRM แล้วจะนับในรอบ sync ถัดไป` : r.why })) : all;
    const s2 = q.trim().toLowerCase();
    return fixed.filter((r) => (show === "all" || (show === "ok") === r.ok) && (!s2 || r.cells.some((c) => String(c ?? "").toLowerCase().includes(s2))));
  }, [d, tab, show, q, dealer, prelim]);
  /** ยอดสินค้าแยกตามเหตุผลที่ไม่นับ (ตอบคำถาม "ทำไมยอด HSE น้อยกว่ายอดขาย") */
  const productWhy = useMemo(() => {
    if (!d || tab !== "product") return null;
    const g = new Map<string, { a: number; ok: boolean }>();
    for (const r of d.product) {
      const k = r.ok ? "นับ (Home Owner / Local Contractor · 5 กลุ่มสินค้า)" : !r.g5 ? "กลุ่มสินค้าไม่อยู่ใน 5 กลุ่ม (เช่น WINDSOR)" : r.ex ? `${r.ex}` : `ลูกค้า ${r.bw ?? "ไม่ระบุบทบาท"}`;
      const v = g.get(k) ?? { a: 0, ok: r.ok }; v.a += r.a; g.set(k, v);
    }
    const tot = [...g.values()].reduce((n, v) => n + v.a, 0);
    return { tot, rows: [...g].map(([k, v]) => ({ k, ...v })).sort((a, b) => Number(b.ok) - Number(a.ok) || b.a - a.a) };
  }, [d, tab]);
  const counts = useMemo(() => {
    if (!d) return null;
    const arr = (d[tab] as { ok?: boolean; top2?: boolean }[]).map((r) => (tab === "csat" ? !!r.top2 : !!r.ok));
    return { ok: arr.filter(Boolean).length, no: arr.filter((x) => !x).length };
  }, [d, tab]);
  const SUM: Record<DetTab, string> = {
    intake: m.intake === m.intakeAll ? `นับ ${m.intake} แบบ (แบบรับเข้าทั้งหมด ตรงกับหน้าแบบรับเข้ารายเดือน)` : `นับ ${m.intake} แบบ (แบบที่ระบุสินค้า) จากแบบรับเข้าทั้งหมด ${m.intakeAll}`,
    evals: `Store Standard เฉลี่ย ${m.std ?? "–"}% จาก ${m.stdMonths} ครั้งที่นับ`,
    csat: `Top 2 Box ${m.top2 ?? "–"}% · ${m.csat} แบบประเมิน (ตัวตั้งของอัตราตอบ)`,
    served: `ผู้ใช้บริการ ${m.served} ราย (Opp CRM ตัดลูกค้าซ้ำภายในช่วงโปรแกรม ไม่รวมงานสำรวจ BA) · อัตราตอบ ${m.resp ?? "–"}%`,
    product: `สินค้า HPB ที่นับ ${mb(m.product)} จากยอดสินค้าทั้งหมด ${mb(m.productAll)}`,
    service: `งานบริการ B2C ที่นับ ${mb(m.service)}`,
  };
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col rounded-t-3xl bg-white sm:rounded-3xl">
        <div className="flex items-start gap-2 border-b border-slate-100 p-4">
          <div className="min-w-0 flex-1"><h3 className="text-[16px] font-bold text-slate-900">ที่มาของตัวเลข · {s.name}</h3><p className="text-[12px] text-slate-500">{s.code}</p></div>
          {canExcel && <a href={`/api/hse/excel?round=${encodeURIComponent(round)}&dealer=${encodeURIComponent(s.code)}`} className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] font-bold text-emerald-700"><Icon name="download" style={{ fontSize: 16 }} />Excel ร้านนี้</a>}
          <button onClick={onClose} aria-label="ปิดรายละเอียด"><Icon name="close" /></button>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2">
          {TABS.map((t) => (
            <button key={t.k} onClick={() => { setTab(t.k); setShow("all"); setQ(""); }} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1", tab === t.k ? (dealer ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-indigo-600 text-white ring-indigo-600") : "bg-white text-slate-600 ring-slate-200")}>
              <span className="mr-1 opacity-70">{t.kpi}</span>{dealer && t.k === "served" ? "ลูกค้าที่เปิด Opp" : dealer && t.k === "csat" ? "ผู้ตอบแบบประเมิน" : t.t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-2">
          <p className="min-w-0 flex-1 text-[12.5px] text-slate-700">{SUM[tab]}</p>
          {counts && ([["all", `ทั้งหมด ${counts.ok + counts.no}`], ["ok", `${tab === "csat" ? "Top 2" : "นับ"} ${counts.ok}`], ["no", `${tab === "csat" ? "ไม่ใช่ Top 2" : "ไม่นับ"} ${counts.no}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setShow(k)} className={cn("rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1", show === k ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-200")}>{l}</button>
          ))}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นในรายการ" className="w-40 rounded-lg border border-slate-200 px-2.5 py-1 text-[12px]" />
        </div>
        {productWhy && productWhy.tot > 0 && (
          <div className="mx-4 mb-2 rounded-xl bg-slate-50 p-2.5 text-[12px]">
            <p className="mb-1 font-bold text-slate-700">ยอดสินค้าทั้งหมด {mb(productWhy.tot)} แยกตามเหตุผล</p>
            {productWhy.rows.map((r) => (
              <div key={r.k} className="flex items-center gap-2 py-0.5">
                <span className="w-24 shrink-0"><span className={cn("block h-2 rounded-full", r.ok ? "bg-emerald-500" : "bg-rose-300")} style={{ width: `${Math.max(2, (r.a / productWhy.tot) * 100)}%` }} /></span>
                <span className="min-w-0 flex-1 truncate text-slate-600">{r.k}</span><b className={r.ok ? "text-emerald-700" : "text-slate-500"}>{mb(r.a)}</b>
              </div>
            ))}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
          {err ? <p className="py-10 text-center text-[13px] text-rose-600">{err}</p> : !d ? <p className="py-10 text-center text-[13px] text-slate-400">กำลังโหลดรายละเอียด…</p> : dealer ? (
            <ul className="divide-y divide-slate-100">
              {rows.slice(0, 500).map((r, i) => {
                const [main, ...rest] = r.cells.map((c) => (c === null || c === "" ? null : String(c)));
                return (
                  <li key={i} className={cn("flex items-start gap-2.5 px-1 py-2", !r.ok && "bg-rose-50/40")}>
                    <span className={cn("mt-0.5 inline-flex h-5 shrink-0 items-center rounded px-1.5 text-[10px] font-bold", r.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600")}>{tab === "csat" ? (r.ok ? "9–10" : "< 9") : r.ok ? "นับ" : "ไม่นับ"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-slate-800">{main ?? "–"}</p>
                      <p className="text-[11.5px] text-slate-500">{rest.map((c, j) => (c && c !== "–" ? `${HEAD[tab][j + 1]}: ${c}` : null)).filter(Boolean).join(" · ")}</p>
                      {r.why && <p className="text-[11.5px] text-rose-600">{r.why}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <table className="w-full whitespace-nowrap text-[12px]">
              <thead className="sticky top-0 bg-white"><tr className="text-left text-[10.5px] font-semibold text-slate-400">
                <th className="py-1.5 pr-2">นับ</th>{HEAD[tab].map((h) => <th key={h} className="px-2">{h}</th>)}<th className="px-2">เหตุผลที่ไม่นับ</th>
              </tr></thead>
              <tbody>
                {rows.slice(0, 500).map((r, i) => (
                  <tr key={i} className={cn("border-t border-slate-100", !r.ok && "bg-rose-50/40 text-slate-500")}>
                    <td className="py-1 pr-2"><Icon name={r.ok ? "check_circle" : "remove_circle"} fill className={r.ok ? "text-emerald-500" : "text-rose-400"} style={{ fontSize: 16 }} /></td>
                    {r.cells.map((c, j) => (
                      <td key={j} className="max-w-[260px] truncate px-2" title={String(c ?? "")}>
                        {j === r.linkCol && r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 hover:underline">{c}</a> : c}
                      </td>
                    ))}
                    <td className="px-2 text-[11.5px] text-rose-600">{r.why ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {rows.length > 500 && <p className="py-2 text-center text-[11.5px] text-slate-400">แสดง 500 รายการแรกจาก {rows.length.toLocaleString("th-TH")}{canExcel ? " · ดาวน์โหลด Excel เพื่อดูทั้งหมด" : ""}</p>}
        </div>
      </div>
    </div>
  );
}
