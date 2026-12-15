"use client";
/* ผลคะแนนของร้าน: ร้าน 50% + Area/Coach 50% (หมวดร้าน) · Area/Coach (หมวดพนักงาน) — เห็นตามสิทธิ์ */
import { useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { auditPhotoUrl, monthTH, type AuditData, type AuditPhotoRow } from "@/lib/commission/store-audit-client";
import { GROUPS, ROLE_LABEL, STAFF_PTS, STORE_PTS, applicable, fmt, itemsOf, type AuditEmp } from "@/lib/commission/store-audit-items";
import { Banner } from "./ui";

const mark = (a?: string | null) => (a === "p" ? <span className="text-emerald-600">✓</span> : a === "f" ? <span className="font-bold text-rose-600">✕</span> : <span className="text-slate-300">–</span>);

function Thumbs({ label, photos }: { label: string; photos: AuditPhotoRow[] }) {
  if (photos.length === 0) return null;
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-14 shrink-0 text-[10.5px] text-slate-400">{label}</span>
      {photos.map((p) => <a key={p.id} href={auditPhotoUrl(p.id)} target="_blank" rel="noreferrer"><img src={auditPhotoUrl(p.id)} alt="" loading="lazy" className="h-12 w-12 rounded-lg object-cover ring-1 ring-slate-200" /></a>)}
    </div>
  );
}

export function AuditResult({ data }: { data: AuditData }) {
  const [open, setOpen] = useState<string | null>(null);
  const sc = data.score;
  const side = data.side;
  const dAns = new Map((data.dealerData?.answers ?? []).map((a) => [`${a.item_id}|${a.emp_rep}`, a]));
  const aAns = new Map((data.areaData?.answers ?? []).map((a) => [`${a.item_id}|${a.emp_rep}`, a]));
  const ph = (d: AuditData["dealerData"], item: string, emp = "") => (d?.photos ?? []).filter((p) => p.item_id === item && p.emp_rep === emp);
  const emps: AuditEmp[] = data.emps.map((e) => ({ rep: e.rep, name: e.name, nickname: e.nickname, role: e.snapshotRole ?? e.role ?? "both", absent: e.absent }));

  if (!sc) {
    return (
      <div className="space-y-3">
        <Banner tone="sky">
          {side === "area" ? "ผลคะแนนจะแสดงเมื่อคุณส่งผลตรวจของร้านนี้" : side === "se" ? "ผลทักษะของคุณจะแสดงเมื่อปิดรอบ (หลังวันที่ 3 ของเดือนถัดไป) หรือเมื่อร้านและ Area/Coach ตรวจครบ (ช่วงทดลอง)" : "ผลคะแนนจะแสดงเมื่อปิดรอบ (หลังวันที่ 3 ของเดือนถัดไป) หรือเมื่อร้านและ Area/Coach ส่งผลครบ (ช่วงทดลอง)"}
        </Banner>
        <div className="grid grid-cols-2 gap-2 text-[12.5px]">
          <div className="rounded-xl bg-white p-3 shadow-sm"><p className="text-slate-500">ร้านตรวจเอง</p><p className="font-bold">{data.dealerSub ? (data.dealerSub.status === "submitted" ? "ส่งแล้ว" : "กำลังกรอก") : "ยังไม่เริ่ม"}</p></div>
          <div className="rounded-xl bg-white p-3 shadow-sm"><p className="text-slate-500">Area / Coach</p><p className="font-bold">{data.areaSub ? (data.areaSub.status === "submitted" ? "ส่งแล้ว" : `กำลังตรวจโดย ${data.areaSub.by ?? "-"}`) : "ยังไม่เริ่ม"}</p></div>
        </div>
      </div>
    );
  }

  if (side === "se") {
    const mine = emps.find((e) => e.rep && data.areaData?.answers.some((a) => a.emp_rep === e.rep));
    return (
      <div className="space-y-3">
        <Banner tone="violet">ผลทักษะของคุณ {monthTH(data.period)} · เห็นเฉพาะของตัวเอง</Banner>
        {GROUPS.filter((g) => g.side === "staff").map((g) => (
          <section key={g.key} className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <h3 className="flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-bold"><Icon name={g.icon} style={{ fontSize: 17 }} />{g.label}</h3>
            <ul className="divide-y divide-slate-50">
              {itemsOf(g.key).map((it, i) => { const a = (data.areaData?.answers ?? []).find((x) => x.item_id === it.id && x.emp_rep === mine?.rep); return a ? <li key={it.id} className="flex items-start gap-2 px-4 py-2 text-[12.5px]"><span className="w-5 text-center">{mark(a.ans)}</span><span className="flex-1 text-slate-700">{i + 1}. {it.text}{a.comment && <span className="mt-0.5 block text-[11.5px] text-slate-500">ความเห็น: {a.comment}</span>}</span></li> : null; })}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <p className="text-[12px] text-slate-500">{data.dealer.name} · {monthTH(data.period)}</p>
          <div className="mt-1 flex items-end gap-2"><span className="text-[44px] font-bold leading-none text-slate-900">{fmt(sc.total)}</span><span className="pb-1 text-slate-400">/ 100</span></div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11.5px]">
            <span className={cn("rounded-full px-2.5 py-1 font-semibold ring-1", sc.dealerMissing ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200")}>{sc.dealerMissing ? "ร้านยังไม่ส่ง (ส่วนของร้าน = 0)" : "ร้านส่งแล้ว"}</span>
            <span className={cn("rounded-full px-2.5 py-1 font-semibold ring-1", sc.areaMissing ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200")}>{sc.areaMissing ? "รอผล Area/Coach" : `Area/Coach ส่งแล้ว (${data.areaSub?.by ?? ""})`}</span>
            {data.trial && <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-800">โหมดทดลอง</span>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">ภาพรวมร้าน</p><p className="text-[20px] font-bold">{fmt(sc.storePts)}<span className="text-[12px] font-normal text-slate-400"> / {STORE_PTS}</span></p></div>
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">ภาพรวมพนักงาน</p><p className="text-[20px] font-bold">{fmt(sc.staffPts)}<span className="text-[12px] font-normal text-slate-400"> / {STAFF_PTS}</span></p></div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
        {GROUPS.map((g) => {
          const items = itemsOf(g.key);
          const gs = items.reduce((s, it) => s + (sc.byItem[it.id] ?? 0), 0);
          const max = items.reduce((s, it) => s + it.pts, 0);
          return (
            <div key={g.key} className="border-b border-slate-100 last:border-0">
              <button type="button" onClick={() => setOpen(open === g.key ? null : g.key)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <Icon name={g.icon} className="text-slate-500" />
                <span className="flex-1"><b className="text-[13px]">{g.label}</b><br /><span className="text-[11px] text-slate-400">ผู้ตรวจ: {g.who}</span></span>
                <span className="text-[14px] font-bold">{fmt(gs)}<span className="text-[11px] font-normal text-slate-400"> / {max}</span></span>
                <Icon name={open === g.key ? "expand_less" : "expand_more"} className="text-slate-400" />
              </button>
              {open === g.key && (
                <ul className="divide-y divide-slate-50 border-t border-slate-50">
                  {items.map((it, i) => (
                    <li key={it.id} className="px-4 py-2.5 text-[12.5px]">
                      <div className="flex items-start gap-2">
                        <span className="flex-1 leading-snug text-slate-700"><span className="text-slate-400">{i + 1}.</span> {it.text}</span>
                        {g.side === "store" && <span className="flex shrink-0 gap-3 text-center text-[12px]"><span title="ร้าน">{mark(dAns.get(`${it.id}|`)?.ans)}<br /><span className="text-[9px] text-slate-400">ร้าน</span></span><span title="Area/Coach">{mark(aAns.get(`${it.id}|`)?.ans)}<br /><span className="text-[9px] text-slate-400">Area</span></span></span>}
                        <b className="w-14 shrink-0 text-right">{fmt(sc.byItem[it.id] ?? 0)}<span className="font-normal text-slate-400">/{it.pts}</span></b>
                      </div>
                      {g.side === "store" ? (
                        <div className="mt-1.5 space-y-1">
                          <Thumbs label="ร้าน" photos={ph(data.dealerData, it.id)} />
                          <Thumbs label="Area/Coach" photos={ph(data.areaData, it.id)} />
                          {dAns.get(`${it.id}|`)?.comment && <p className="text-[11.5px] text-slate-500">ร้าน: {dAns.get(`${it.id}|`)?.comment}</p>}
                          {aAns.get(`${it.id}|`)?.comment && <p className="text-[11.5px] text-slate-500">Area/Coach: {aAns.get(`${it.id}|`)?.comment}</p>}
                        </div>
                      ) : (
                        <div className="mt-1.5 space-y-1">
                          {applicable(it.g, emps).map((e) => (
                            <div key={e.rep} className="flex flex-wrap items-center gap-2 text-[11.5px] text-slate-600">
                              <span className="w-24 shrink-0">{mark(aAns.get(`${it.id}|${e.rep}`)?.ans)} {e.nickname ?? e.name} <span className="text-[10px] text-slate-400">{ROLE_LABEL[e.role]}</span></span>
                              <Thumbs label="" photos={ph(data.areaData, it.id, e.rep)} />
                            </div>
                          ))}
                          {applicable(it.g, emps).length === 0 && <p className="text-[11.5px] text-rose-600">ไม่มีพนักงานในหมวดนี้ = 0 คะแนน</p>}
                          {aAns.get(`${it.id}|`)?.comment && <p className="text-[11.5px] text-slate-500">Area/Coach: {aAns.get(`${it.id}|`)?.comment}</p>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}