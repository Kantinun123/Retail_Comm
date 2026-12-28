"use client";
/* หน้าพิมพ์ใบเสนอราคา / PO ค่าทำแบบ (บันทึกเป็น PDF ด้วยปุ่มพิมพ์ของเบราว์เซอร์) */
import { useEffect, useState } from "react";
import { fetchGt, type GtDetail } from "@/lib/commission/gt-store";
import { QuotationDoc } from "./gt-quotation";
import { codeNote, quoteData } from "./gt-doc";

export function GtPoScreen({ id }: { id: number }) {
  const [d, setD] = useState<GtDetail | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { fetchGt(id).then(setD).catch((e) => setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ")); }, [id]);
  if (err) return <p className="p-6 text-[13px] text-rose-700">{err}</p>;
  if (!d) return <p className="p-6 text-[13px] text-slate-400">กำลังโหลด…</p>;
  const it = d.item;
  const qd = quoteData({
    no: it.reqNo, date: it.createdAt, shopName: it.dealerName ?? it.dealerCode, tel: it.requesterPhone ?? "", email: it.requesterEmail ?? "", customerName: it.customerName ?? "",
    subdistrict: it.subdistrict ?? "", district: it.district ?? "", province: it.province ?? "", projectName: it.projectName ?? "", tilePath: it.tilePath,
    svcProduct: it.svcProduct, svcLump: it.svcLump, svcLumpSub: it.svcLumpSub, svcSolution: it.svcSolution, solar: it.solar, heat: it.heat, fascia: it.fascia,
    credit: it.useCode, fee: it.fee, discountNote: d.codeInfo ? codeNote({ code: it.code, system: d.codeInfo.system, org: d.codeInfo.org, decidedBy: d.codeInfo.decidedBy }) : undefined,
    approvedBy: it.approvedBy ?? undefined, approvedAt: it.approvedAt ?? undefined,
  });
  return (
    <div className="mx-auto max-w-3xl p-4 print:p-0">
      <div className="mb-3 flex items-center gap-2 print:hidden">
        <button onClick={() => window.print()} className="rounded-xl bg-slate-900 px-4 py-2 text-[12.5px] font-bold text-white">พิมพ์ / บันทึกเป็น PDF</button>
        <span className="text-[11.5px] text-slate-500">เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ แล้วนำไปแนบใน Rudy</span>
      </div>
      <QuotationDoc d={qd} />
    </div>
  );
}
