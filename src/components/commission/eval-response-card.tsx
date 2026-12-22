"use client";

/* =============================================================
   สัดส่วนผู้ประเมิน = คนที่ตอบแบบประเมิน / ลูกค้าที่ใช้บริการ
   - Housing Expert : ผู้ประเมินแบบสอบถามงานบริการ / Opp CRM (ไม่รวมงานสำรวจ BA ตรงกับ HSE KPI2)
   - SCG Home       : ผู้ประเมินแบบสอบถามสินค้าและร้าน / Job ที่ขายสินค้าได้ใน Odoo (ลูกค้าซ้ำใกล้กันนับ 1)
   ร้านเดียว = แสดงเฉพาะโมเดลของร้านนั้น ; admin/หัวหน้า Area ทุกร้าน = แสดงทั้งสองโมเดล
   ============================================================= */
import { useEffect, useState } from "react";
import { Icon } from "./icon";

interface Row {
  model: "Housing Expert" | "SCG Home";
  period: string;
  respondents: number;
  jobs_a: number;
  jobs_b: number;
}

const MONTH_TH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const mLabel = (p: string) => MONTH_TH[Number(p.split("-")[1])] ?? p;
const n0 = (n: number) => n.toLocaleString("th-TH");
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const fmtPct = (v: number | null) => (v == null ? "-" : `${v.toFixed(1)}%`);

type Range = Partial<Record<Row["model"], { from: string | null; to: string | null } | null>>;

function ModelBlock({ model, rows, year, range }: { model: Row["model"]; rows: Row[]; year: string; range: Range }) {
  const months = rows
    // นับเฉพาะเดือนที่แบบสอบถามเก็บข้อมูลจริง (ก่อนเริ่ม/หลังข้อมูลล่าสุด ไม่ใช่ "ไม่มีคนตอบ")
    .filter((r) => { const g = range[model]; return !g?.from || !g?.to || (r.period >= g.from && r.period <= g.to); })
    .filter((r) => r.model === model && r.period.startsWith(year + "-") && r.jobs_a + r.jobs_b > 0)
    .sort((a, b) => (a.period < b.period ? -1 : 1));
  if (months.length === 0) return null;
  const he = model === "Housing Expert";
  const resp = months.reduce((s, r) => s + r.respondents, 0);
  const a = months.reduce((s, r) => s + r.jobs_a, 0);
  const b = months.reduce((s, r) => s + r.jobs_b, 0);
  const jobs = a + b;
  const total = pct(resp, jobs);
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-slate-900">{model}</p>
          <p className="text-[11px] text-slate-400">
            ผู้ประเมิน {n0(resp)} / ลูกค้าที่ใช้บริการ {n0(jobs)}
          </p>
          <p className="text-[10px] text-slate-400">
            {he ? `ลูกค้า Opp CRM ${n0(a)} (ตัดลูกค้าซ้ำแล้ว · ไม่รวมงานสำรวจ BA)` : `Job Odoo ${n0(a)} (ลูกค้าซ้ำใกล้กันนับ 1)`}
          </p>
        </div>
        <p className="tnum text-[26px] font-bold leading-none text-[#a11119] shrink-0">{fmtPct(total)}</p>
      </div>
      <div className="mt-2.5 space-y-1.5">
        {months.map((r) => {
          /* สะสมภายในครึ่งปีเดียวกัน (ม.ค.-มิ.ย. / ก.ค.-ธ.ค.) ให้ตรงกับช่วงตัดลูกค้าซ้ำ — คำตอบมักมาหลังลูกค้าเข้าใช้บริการ รายเดือนเดี่ยวจึงเกิน 100% ได้ */
          const half = (p: string) => p.slice(0, 4) + (Number(p.slice(5, 7)) <= 6 ? "A" : "B");
          const upto = months.filter((m) => half(m.period) === half(r.period) && m.period <= r.period);
          const cr = upto.reduce((s, m) => s + m.respondents, 0);
          const cj = upto.reduce((s, m) => s + m.jobs_a + m.jobs_b, 0);
          const v = pct(cr, cj);
          return (
            <div key={r.period} className="flex items-center gap-2 text-[11px]">
              <span className="w-9 text-slate-500 shrink-0">{mLabel(r.period)}</span>
              <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full rounded-full bg-[#d32029]" style={{ width: `${Math.min(100, (v ?? 0) * (he ? 2.5 : 10))}%` }} />
              </div>
              <span className="tnum w-28 text-right text-slate-500 shrink-0">
                {n0(cr)}/{n0(cj)} · <b className="text-slate-700">{fmtPct(v)}</b>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EvalResponseCard({ dealerCode, year }: { dealerCode: string | null; year: string | null }) {
  const [data, setData] = useState<{ code: string | null; rows: Row[]; range: Range } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const q = dealerCode ? `?dealerCode=${encodeURIComponent(dealerCode)}` : "";
    fetch(`/api/eval-response-rate${q}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled && j.ok) setData({ code: dealerCode, rows: j.rows as Row[], range: (j.range ?? {}) as Range });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dealerCode]);

  const rows = data && data.code === dealerCode ? data.rows : null;
  const range: Range = data && data.code === dealerCode ? data.range : {};
  const y = year ?? String(new Date().getFullYear());
  if (!rows) return null;
  const has = rows.some((r) => r.period.startsWith(y + "-"));
  if (!has) return null;
  return (
    <section className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 space-y-3">
      <h3 className="text-[15px] font-bold text-slate-900 flex items-center gap-1.5">
        <Icon name="percent" className="text-lg text-[#d32029]" />
        สัดส่วนผู้ประเมิน
        <span className="text-[12px] font-semibold text-slate-400">· ปี {Number(y) + 543}</span>
      </h3>
      <ModelBlock model="Housing Expert" rows={rows} year={y} range={range} />
      <ModelBlock model="SCG Home" rows={rows} year={y} range={range} />
      <p className="text-[10px] text-slate-400">
        ผู้ประเมิน ÷ ลูกค้าที่ใช้บริการ · รายเดือนเป็นยอดสะสมในครึ่งปี (ม.ค.-มิ.ย. / ก.ค.-ธ.ค.) และตัดลูกค้าซ้ำตามครึ่งปี เหมือนเกณฑ์ HSE · นับเฉพาะเดือนที่มีการเก็บแบบสอบถาม · ตัวเลขอาจต่างจากรายงาน Power BI เล็กน้อย เพราะวิธีรวมลูกค้าและคัดกรองต่างกัน
      </p>
    </section>
  );
}
