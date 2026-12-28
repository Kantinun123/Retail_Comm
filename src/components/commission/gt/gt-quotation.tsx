/* ใบเสนอราคาค่าถอดแบบหลังคา ฉบับผู้แทนจำหน่าย (นับเป็น PO สั่งซื้อเมื่อร้านอนุมัติ)
   อ้างอิงแบบฟอร์ม "ฟอร์ม PO ถอดแบบหลังคา 2,500 บาท.xlsx" */
import { cn } from "@/lib/utils";
import { quoteAmounts } from "@/lib/commission/gt-shared";

export interface QData {
  no?: string; date: string; shopName: string; tel: string; email: string;
  customer: string; place: string; project: string; tile: string; lines: string[];
  rudyNo?: string; credit: boolean; discountNote?: string; fee: number; approvedBy?: string; approvedAt?: string;
  taxName?: string; taxId?: string; taxAddr?: string;
}

const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thDate = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
const thTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export function QuotationDoc({ d }: { d: QData }) {
  const a = quoteAmounts(d.fee, d.credit);
  const row = (k: string, v: string, strong?: boolean) => (
    <div className="flex gap-2 border-b border-slate-100 py-1 text-[12px]"><span className="w-[34%] shrink-0 text-slate-500">{k}</span><span className={cn("min-w-0 flex-1", strong && "font-bold")}>{v || "-"}</span></div>
  );
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white text-[12.5px] shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-[13px] font-bold">บริษัท เอสซีจี ลีฟวิ่ง แอนด์ เฮาส์ซิ่ง โซลูชัน จำกัด (สำนักงานใหญ่)</p>
        <p className="text-[11px] text-slate-500">เลขที่ 1 ถนนปูนซิเมนต์ไทย แขวงบางซื่อ เขตบางซื่อ กรุงเทพฯ 10800 · เลขประจำตัวผู้เสียภาษี 0105561176543</p>
      </div>
      <div className="px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[15px] font-bold">ใบเสนอราคา ค่าถอดแบบหลังคา <span className="text-[12px] font-normal text-slate-500">ฉบับผู้แทนจำหน่าย</span></p>
          <p className="text-[12px]">เลขที่งาน <b className="font-mono">{d.no ?? "(ออกเลขเมื่ออนุมัติ)"}</b> · วันที่ <b>{thDate(d.date)}</b></p>
        </div>
        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
          <div>
            {row("ชื่อลูกค้า (ร้านค้า)", d.shopName, true)}
            {row("Tel / Email", `${d.tel} · ${d.email}`)}
            {row("ชื่อเจ้าของบ้าน (ลูกค้าของร้าน)", d.customer)}
            {row("สถานที่ก่อสร้าง", d.place)}
          </div>
          <div>
            {row("ประเภทงาน", "บริการถอดแบบโครงทรัสและกระเบื้องหลังคา")}
            {row("สินค้า", "ค่าถอดแบบมาตรฐาน 2,500")}
            {row("รุ่น", d.tile)}
            {row("แบบ", d.project)}
            {row("ผู้แทนขาย", "SE ณุ (วิษณุ คณารักษ์)")}
          </div>
        </div>
        <table className="mt-3 w-full text-[12px]">
          <thead><tr className="bg-slate-100 text-slate-600"><th className="w-10 px-2 py-1 text-center">ลำดับ</th><th className="px-2 py-1 text-left">ค่าบริการติดตั้งตามมาตรฐาน</th><th className="w-14 px-2 py-1 text-center">จำนวน</th><th className="w-12 px-2 py-1 text-center">หน่วย</th><th className="w-24 px-2 py-1 text-right">ราคา/หน่วย</th><th className="w-24 px-2 py-1 text-right">จำนวนเงิน</th></tr></thead>
          <tbody>
            <tr className="border-b border-slate-100 align-top">
              <td className="px-2 py-1 text-center">1</td>
              <td className="px-2 py-1"><p className="font-bold">ค่าถอดแบบหลังคา บ้านเดี่ยว</p>{d.tile && <p className="text-slate-600">{d.tile}</p>}{d.lines.map((l) => <p key={l} className="text-slate-600">☑ {l}</p>)}</td>
              <td className="px-2 py-1 text-center">1</td><td className="px-2 py-1 text-center">งาน</td>
              <td className="px-2 py-1 text-right tabular-nums">{money(a.base)}</td><td className="px-2 py-1 text-right tabular-nums">{money(a.base)}</td>
            </tr>
            {d.credit && <tr className="border-b border-slate-100 text-emerald-700"><td /><td className="px-2 py-1" colSpan={4}>ส่วนลด 100%: {d.discountNote ?? "โค้ดส่วนลดฟรี"}</td><td className="px-2 py-1 text-right tabular-nums">-{money(a.discount)}</td></tr>}
          </tbody>
        </table>
        <div className="mt-2 ml-auto w-full max-w-xs space-y-0.5 text-[12px]">
          <div className="flex justify-between"><span>จำนวนเงินรวมก่อนภาษีมูลค่าเพิ่ม</span><span className="tabular-nums">{money(a.pre)}</span></div>
          <div className="flex justify-between"><span>ภาษีมูลค่าเพิ่ม 7%</span><span className="tabular-nums">{money(a.vat)}</span></div>
          <div className="flex justify-between border-t border-slate-300 pt-1 text-[13.5px] font-bold"><span>จำนวนเงินรวมสุทธิ</span><span className="tabular-nums">฿{money(a.net)}</span></div>
          <p className="text-right text-[11px] text-slate-500">{a.net === 0 ? "ศูนย์บาทถ้วน" : "สองพันห้าร้อยบาทถ้วน"}</p>
        </div>
        <p className="mt-2 text-[11px] text-slate-500"><b>หมายเหตุ:</b> การให้บริการถอดแบบหลังคา อยู่ใน scope เงื่อนไขการให้บริการถอดแบบหลังคาตามที่บริษัทกำหนด ตามเอกสารชี้แจง scope การให้บริการเท่านั้น</p>
        <div className="mt-3 grid gap-3 text-center text-[11.5px] sm:grid-cols-2">
          <div className="rounded-lg border border-dashed border-slate-300 p-2">
            <p className="text-slate-500">ขอยืนยันการสั่งซื้อภายใต้เงื่อนไข · ผู้อนุมัติใบเสนอราคา (ร้านค้า)</p>
            {d.approvedBy ? <><div className="mx-auto mt-2 inline-block -rotate-2 rounded-lg border-2 border-emerald-600 px-4 py-1.5 text-emerald-700"><p className="text-[11px] font-bold tracking-wide">อนุมัติสั่งซื้อ (PO)</p><p className="text-[13px] font-bold">{d.shopName}</p><p className="text-[10.5px]">{thTime(d.approvedAt ?? d.date)}</p></div><p className="mt-1 text-[12px] font-bold text-emerald-700">ผู้อนุมัติ: {d.approvedBy}</p><p className="text-slate-500">อนุมัติในแอป · นับเป็น PO สั่งซื้อ</p></> : <p className="mt-2 text-slate-400">ยังไม่ได้อนุมัติ</p>}
          </div>
          <div className="rounded-lg border border-dashed border-slate-300 p-2"><p className="text-slate-500">ผู้รับออกเอกสาร</p><p className="mt-2 font-bold">SE ณุ</p></div>
        </div>
      </div>
    </div>
  );
}
