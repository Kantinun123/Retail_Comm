"use client";
/* เปิด Opp ชนิดสำรวจ (Smart Solution / BA): ไม่มีขั้นรับแบบ/ถอดแบบ มีค่าสำรวจและทีมสำรวจแทน */
import { useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { MODEL_LABEL, OWNERS, SOLUTION_FIELDS, SURVEY_FEE, type Lead, type Model } from "./crm-mock-data";
import { Drawer, Field, btnPrimary, inputCls } from "./crm-ui";
import { TH_PROVINCES } from "./th-geo";
import { SolarChecklist, type SolarResult } from "./crm-solar";

export interface SurveyInput { customer: string; phone: string; province: string; model: Model; owner: string; scope: string; leadId?: string; info?: Record<string, string> }

export type SurveyPrefill = { customer: string; phone: string; province: string; scope: string };
export function NewSurveyDrawer({ open, lead, prefill, onClose, onCreate }: { open: boolean; lead: Lead | null; prefill?: SurveyPrefill; onClose: () => void; onCreate: (i: SurveyInput) => void }) {
  return (
    <Drawer open={open} onClose={onClose} title="เปิด Opp ชนิดสำรวจ" subtitle={lead ? `จาก Lead ${lead.id} · ${lead.name}` : "Smart Solution / BA · เก็บค่าสำรวจก่อนส่งทีมสำรวจ"}>
      {open && <Body key={lead?.id ?? prefill?.scope ?? "new"} lead={lead} prefill={prefill} onCreate={onCreate} />}
    </Drawer>
  );
}

function Body({ lead, prefill, onCreate }: { lead: Lead | null; prefill?: SurveyPrefill; onCreate: (i: SurveyInput) => void }) {
  const [f, setF] = useState({ customer: prefill?.customer ?? lead?.name ?? "", phone: prefill?.phone ?? lead?.phone ?? "", province: prefill?.province ?? lead?.province ?? "", model: "he" as Model, owner: OWNERS[0], scope: prefill?.scope ?? lead?.interest ?? "" });
  const isSolar = lead?.pick?.solution === "solar";
  const sol = lead?.pick?.solution && !isSolar ? SOLUTION_FIELDS[lead.pick.solution] : null;
  const [solar, setSolar] = useState<SolarResult | null>(null);
  const blocked = isSolar && solar?.verdict === "no";
  const [info, setInfo] = useState<Record<string, string>>({});
  const ok = f.customer.trim() && f.phone.trim() && f.province.trim() && f.scope.trim();
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ชื่อลูกค้า *"><input value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} className={inputCls} /></Field>
        <Field label="เบอร์โทร *"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inputCls} /></Field>
        <Field label="จังหวัดหน้างาน *"><select value={f.province} onChange={(e) => setF({ ...f, province: e.target.value })} className={inputCls}><option value="">เลือกจังหวัด...</option>{TH_PROVINCES.map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="โมเดลร้าน">
          <select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value as Model })} className={inputCls}>{(Object.keys(MODEL_LABEL) as Model[]).map((m) => <option key={m} value={m}>{MODEL_LABEL[m]}</option>)}</select>
        </Field>
        <Field label="ผู้ดูแล">
          <select value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} className={inputCls}>{OWNERS.map((o) => <option key={o}>{o}</option>)}</select>
        </Field>
        <Field label="งานที่ต้องการ *"><input value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} className={inputCls} placeholder="เช่น ติดตั้งแอร์ 3 ห้อง" /></Field>
      </div>
      {isSolar && <SolarChecklist onChange={setSolar} />}
      {sol && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4">
          <h3 className="mb-1 flex items-center gap-1.5 text-[13.5px] font-bold text-slate-900"><Icon name="fact_check" style={{ fontSize: 18 }} />ข้อมูลเฉพาะ {sol.title}</h3>
          <p className="mb-3 text-[11.5px] text-slate-500">ถามลูกค้าเท่าที่ทราบ ไม่บังคับ ข้อมูลนี้ส่งต่อให้ทีมสำรวจเตรียมงาน</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {sol.fields.map((x) => (
              <Field key={x.k} label={x.label}>
                {x.opts
                  ? <select value={info[x.k] ?? ""} onChange={(e) => setInfo({ ...info, [x.k]: e.target.value })} className={inputCls}><option value="">เลือก...</option>{x.opts.map((o) => <option key={o}>{o}</option>)}</select>
                  : <input value={info[x.k] ?? ""} onChange={(e) => setInfo({ ...info, [x.k]: e.target.value })} placeholder={x.ph} className={inputCls} />}
              </Field>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 text-[12px] leading-relaxed text-slate-600">
        <b className="text-sky-800">ขั้นตอนของ Opp ชนิดสำรวจ:</b> เก็บค่าสำรวจ ฿{SURVEY_FEE.toLocaleString("en-US")} (ค่าสมมติ) → ส่งงานให้ทีมสำรวจ → ทีมสำรวจส่งรายงานและใบเสนอราคากลับมา → ทีมขายเสนอราคา → ปิดขายและเก็บค่าติดตั้ง (หักค่าสำรวจ) → เตรียมของ ติดตั้ง ส่งมอบ
      </div>
      {blocked && <p className="text-right text-[11.5px] font-semibold text-rose-600">ไม่ผ่านเงื่อนไขการรับงาน กลับไปหน้า Lead แล้วกด &ldquo;ไม่สนใจ&rdquo; เพื่อปิดรายการนี้พร้อมเหตุผล</p>}
      <div className="flex justify-end pb-2">
        <button disabled={!ok || blocked} onClick={() => onCreate({ customer: f.customer.trim(), phone: f.phone.trim(), province: f.province.trim(), model: f.model, owner: f.owner, scope: f.scope.trim(), leadId: lead?.id, info: isSolar ? solar?.values : sol ? Object.fromEntries(Object.entries(info).filter(([, v]) => v.trim())) : undefined })} className={cn(btnPrimary, (!ok || blocked) && "opacity-50")}>
          <Icon name="rocket_launch" style={{ fontSize: 18 }} />{blocked ? "ไม่ผ่านเงื่อนไขรับงาน" : "เปิด Opp สำรวจ"}
        </button>
      </div>
    </>
  );
}
