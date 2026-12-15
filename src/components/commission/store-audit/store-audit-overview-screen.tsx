"use client";
/* ภาพรวมเครือข่าย (Admin / หัวหน้า Area): แผนที่ความร้อน ร้าน × หมวด · เทียบ Area/Coach กับคนนอก · งานค้าง */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { monthTH } from "@/lib/commission/store-audit-client";
import { GROUPS } from "@/lib/commission/store-audit-items";
import { Banner } from "./ui";

interface Row { code: string; name: string; model: string | null; region: string | null; area: string | null; total: number | null; groups: Record<string, number | null>; dealerStatus: string | null; areaStatus: string | null; areaBy: string | null; thirdCount: number; openFindings: number }
interface Resp { ok: boolean; error?: string; period: string; trial: boolean; closesOn: string; closed: boolean; summary: { stores: number; avg: number | null; dealerDone: number; areaDone: number; thirdStores: number; openFindings: number; pass90: number }; rows: Row[]; compare: { area: string; n: number; areaRate: number; thirdRate: number; dealerRate: number | null }[] }

const SHORT: Record<string, string> = { out: "นอกร้าน", booth: "Booth", counter: "เคาน์เตอร์", ready: "ความพร้อม", est: "ประมาณการ", sales: "ขาย" };
const heat = (v: number | null) => (v == null ? "bg-slate-50 text-slate-300" : v >= 90 ? "bg-emerald-100 text-emerald-800" : v >= 75 ? "bg-lime-100 text-lime-800" : v >= 60 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800");
type Sort = "total" | "name" | "area" | string;

export function StoreAuditOverviewScreen() {
  const [period, setPeriod] = useState<string | undefined>(undefined);
  const [d, setD] = useState<Resp | null>(null);
  const [sort, setSort] = useState<Sort>("total");
  const [model, setModel] = useState("all");
  const [area, setArea] = useState("all");
  useEffect(() => {
    let stop = false;
    fetch(`/api/store-audit/overview${period ? `?period=${period}` : ""}`, { cache: "no-store" }).then(async (r) => { const j = (await r.json().catch(() => ({ ok: false }))) as Resp; if (!stop) setD(r.status === 401 ? { ...j, ok: false, error: "กรุณาเข้าสู่ระบบด้วยบัญชีจริง" } : j); });
    return () => { stop = true; };
  }, [period]);
  const rows = useMemo(() => {
    const l = (d?.rows ?? []).filter((r) => (model === "all" || r.model === model) && (area === "all" || r.area === area));
    const v = (r: Row) => (sort === "total" ? r.total ?? -1 : sort in SHORT ? r.groups[sort] ?? -1 : 0);
    return [...l].sort((a, b) => (sort !== "name" && sort !== "area" && (v(a) < 0) !== (v(b) < 0) ? (v(a) < 0 ? 1 : -1) : sort === "name" ? a.name.localeCompare(b.name, "th") : sort === "area" ? (a.area ?? "").localeCompare(b.area ?? "", "th") : v(a) - v(b)));
  }, [d, sort, model, area]);
  if (!d) return <div className="py-16 text-center"><Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" /></div>;
  if (!d.ok) return <Banner tone="rose">{d.error === "forbidden" ? "เฉพาะผู้ดูแลระบบและหัวหน้า Area" : d.error ?? "โหลดไม่สำเร็จ"}</Banner>;
  const s = d.summary;
  const models = [...new Set(d.rows.map((r) => r.model).filter(Boolean))] as string[];
  const areas = [...new Set(d.rows.map((r) => r.area).filter(Boolean))].sort() as string[];
  const notDealer = d.rows.filter((r) => r.dealerStatus !== "submitted");
  const notArea = d.rows.filter((r) => r.areaStatus !== "submitted");
  const cur = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  const prev = (() => { const [y, m] = cur.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; })();

  return (
    <div className="space-y-4 pb-10">
      <header className="flex flex-wrap items-end gap-2 py-2">
        <div className="flex-1"><h1 className="text-[18px] font-bold text-[#231313]">ภาพรวมตรวจมาตรฐานร้าน</h1><p className="text-[12px] text-slate-500">{monthTH(d.period)} · ปิดรับ {d.closesOn.split("-").reverse().join("/")}{d.closed ? " (ปิดแล้ว)" : ""}</p></div>
        {[prev, cur].map((p) => <button key={p} onClick={() => setPeriod(p)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold ring-1", d.period === p ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-600 ring-slate-200")}>{monthTH(p)}</button>)}
      </header>
      {d.trial && <Banner tone="amber"><b>โหมดทดลอง</b> · ตัวเลขทั้งหมดมาจากข้อมูลทดลอง</Banner>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["คะแนนเฉลี่ย", s.avg ?? "–", "text-slate-900"], ["ร้านส่ง self-audit", `${s.dealerDone}/${s.stores}`, "text-emerald-600"], ["Area/Coach ตรวจแล้ว", `${s.areaDone}/${s.stores}`, "text-amber-600"], ["ร้านที่คนนอกตรวจ", `${s.thirdStores}/${s.stores}`, "text-sky-600"], ["ร้านที่ได้ ≥ 90", `${s.pass90}`, "text-emerald-700"], ["ข้อที่รอร้านแก้ไข", `${s.openFindings}`, "text-rose-600"]].map(([l, v, c]) => (
          <div key={l as string} className="rounded-2xl bg-white p-3.5 shadow-sm"><p className="text-[11.5px] text-slate-500">{l}</p><p className={cn("text-[24px] font-bold", c as string)}>{v}</p></div>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <h2 className="mr-auto text-[13.5px] font-bold">คะแนนร้าน × หมวด (% ของคะแนนเต็ม)</h2>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-[12px]"><option value="all">ทุกโมเดล</option>{models.map((m) => <option key={m}>{m}</option>)}</select>
          <select value={area} onChange={(e) => setArea(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-[12px]"><option value="all">ทุก Area</option>{areas.map((a) => <option key={a}>{a}</option>)}</select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-[12px]">
            <thead><tr className="bg-slate-50 text-slate-500">
              <th className="cursor-pointer px-4 py-2 text-left font-semibold" onClick={() => setSort("name")}>ร้าน</th>
              <th className="cursor-pointer text-left font-semibold" onClick={() => setSort("area")}>Area</th>
              {GROUPS.map((g) => <th key={g.key} className="cursor-pointer font-semibold" onClick={() => setSort(g.key)}>{SHORT[g.key]}</th>)}
              <th className="cursor-pointer px-3 font-semibold" onClick={() => setSort("total")}>คะแนน ↑</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className="border-t border-slate-50">
                  <td className="px-4 py-1.5"><Link href={`/app/store-audit/${r.code}`} className="font-semibold text-slate-800 hover:text-[#d32029]">{r.name}</Link><br /><span className="text-[10.5px] text-slate-400">{r.code} · {r.dealerStatus === "submitted" ? "ร้านส่งแล้ว" : "ร้านยังไม่ส่ง"} · {r.areaStatus === "submitted" ? "Area ตรวจแล้ว" : "Area ยังไม่ตรวจ"}{r.thirdCount ? ` · คนนอก ${r.thirdCount}` : ""}</span></td>
                  <td className="text-[11px] text-slate-500">{r.area ?? "–"}</td>
                  {GROUPS.map((g) => <td key={g.key} className="p-1 text-center"><span className={cn("block rounded-md py-1.5 font-semibold", heat(r.groups[g.key]))}>{r.groups[g.key] ?? "–"}</span></td>)}
                  <td className="px-3 text-center text-[14px] font-bold">{r.total == null ? "–" : Math.round(r.total * 10) / 10}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold"><Icon name="balance" style={{ fontSize: 18 }} />อัตราผ่าน: Area/Coach เทียบคนนอก (ข้อเดียวกัน)</h2>
          <p className="mb-2 text-[11px] text-slate-500">หมวดร้าน 11 ข้อ ในร้านที่มีผลทั้งสองฝ่าย · ต่างเกิน 15 จุด = ควรทบทวนการให้คะแนน · ร้านไม่เห็นรายงานนี้</p>
          {d.compare.length === 0 && <p className="py-4 text-center text-[12px] text-slate-400">ยังไม่มีร้านที่มีผลทั้ง Area/Coach และคนนอก</p>}
          {d.compare.map((g) => (
            <div key={g.area} className="mb-3">
              <div className="flex justify-between text-[12px]"><b>{g.area}</b><span className={cn("font-semibold", g.areaRate - g.thirdRate > 15 ? "text-rose-600" : "text-slate-500")}>ต่าง {g.areaRate - g.thirdRate} จุด{g.areaRate - g.thirdRate > 15 ? " · ควรทบทวน" : ""} · {g.n} ข้อ</span></div>
              {[["Area/Coach", g.areaRate, "bg-sky-400"], ["คนนอก", g.thirdRate, "bg-amber-400"], ...(g.dealerRate != null ? [["ร้านตรวจเอง", g.dealerRate, "bg-violet-400"]] : [])].map(([l, v, c]) => (
                <div key={l as string} className="mt-1 flex items-center gap-2"><span className="w-20 text-[10.5px] text-slate-500">{l} {v}%</span><div className="h-2 flex-1 rounded-full bg-slate-100"><div className={cn("h-2 rounded-full", c as string)} style={{ width: `${v}%` }} /></div></div>
              ))}
            </div>
          ))}
        </section>
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold"><Icon name="notifications_active" style={{ fontSize: 18 }} />งานค้าง</h2>
          <ul className="mt-2 space-y-2 text-[12px]">
            <li className="rounded-xl bg-rose-50 p-2.5 ring-1 ring-rose-200"><b>ร้านยังไม่ส่ง self-audit {notDealer.length} ร้าน</b> · ไม่ส่ง = ส่วนของร้านเป็น 0 (−16.5)<p className="mt-1 text-[11px] text-rose-800">{notDealer.slice(0, 8).map((r) => r.name).join(" · ")}{notDealer.length > 8 ? ` · อีก ${notDealer.length - 8}` : ""}</p></li>
            <li className="rounded-xl bg-amber-50 p-2.5 ring-1 ring-amber-200"><b>Area/Coach ยังไม่ตรวจ {notArea.length} ร้าน</b> · ระบบเตือนอัตโนมัติ 5 วันสุดท้ายของเดือน<p className="mt-1 text-[11px] text-amber-800">{notArea.slice(0, 8).map((r) => `${r.name}${r.area ? ` (${r.area})` : ""}`).join(" · ")}{notArea.length > 8 ? ` · อีก ${notArea.length - 8}` : ""}</p></li>
            {d.rows.filter((r) => r.openFindings > 0).slice(0, 6).map((r) => <li key={r.code} className="rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-200"><b>{r.name}</b> รอแก้ไข {r.openFindings} ข้อ</li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}