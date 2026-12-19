"use client";
/* ส่วน "ขอเปิด User ในแอปต่างๆ" ในฟอร์มเพิ่มพนักงาน (ติ๊กเลือกได้ ค่าเริ่มต้น = ครบ) */
import { REQUESTABLE_APPS } from "@/lib/commission/app-request-options";

export function AppRequestTicks({ value, onChange, note }: { value: string[]; onChange: (v: string[]) => void; note?: string }) {
  const on = new Set(value);
  const toggle = (k: string) => onChange(on.has(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <p className="text-[12px] font-bold text-slate-700">ขอเปิด User ในแอปต่างๆ <span className="font-normal text-slate-400">(ไม่บังคับ)</span></p>
      <p className="mb-2 text-[11px] text-slate-500">Retail Comm สร้างให้อัตโนมัติ · ไม่ติ๊ก = ขอทีหลังได้ที่หน้า “บัญชีแอป”{note ? ` · ${note}` : ""}</p>
      <div className="grid gap-1.5">
        {REQUESTABLE_APPS.map((a) => (
          <label key={a.k} className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-200">
            <input type="checkbox" checked={on.has(a.k)} onChange={() => toggle(a.k)} className="h-4 w-4 accent-emerald-600" />
            <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-bold text-slate-800">{a.t}</span><span className="block truncate text-[10.5px] text-slate-500">{a.s}</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}