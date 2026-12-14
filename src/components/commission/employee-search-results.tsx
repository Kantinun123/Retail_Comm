"use client";
/* ผลค้นพนักงานใต้ช่องค้นหาของหน้า "ร้านค้าและทีมงาน" — ค้นชื่อ / ชื่อเล่น / รหัสพนักงาน (admin: เบอร์ / Line / อีเมลด้วย)
   กดแล้วเข้าหน้าร้านของเขาและเปิดการ์ดคนนั้น (?emp=) ; Area / Coach แสดงร้านที่ดูแลให้กดต่อได้ */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./icon";
import { cn } from "@/lib/utils";
import { POSITION_SHORT, searchEmployees, type EmployeeHit } from "@/lib/commission/employee-store";

const ALL = "__all__";
interface Props { query: string; model: string; region: string }
export function EmployeeSearchResults({ query, model, region }: Props) {
  const q = query.trim();
  const active = q.replace(/\s/g, "").length >= 2;
  const [state, setState] = useState<{ q: string; hits: EmployeeHit[]; total: number; full: boolean } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchEmployees(q, ctl.signal).then((r) => { if (r && !ctl.signal.aborted) setState({ q, hits: r.results, total: r.total, full: r.full }); });
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, active]);
  if (!active) return null;
  if (!state || state.q !== q) return <p className="text-[11.5px] text-slate-400 px-1">กำลังค้นพนักงาน…</p>;
  // ตัวกรอง Model / ภาค ใช้กับพนักงานที่มีร้านสังกัดเดียว ; Area / Coach ไม่กรอง
  const hits = state.hits.filter((h) => h.supervisor || ((model === ALL || h.model === model) && (region === ALL || h.region === region)));
  if (!hits.length) return <p className="text-[11.5px] text-slate-400 px-1">ไม่พบพนักงานที่ตรงกับ &quot;{q}&quot;</p>;
  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5">
      <p className="text-[12px] font-bold text-slate-800 mb-2 flex items-center gap-1.5">
        <Icon name="badge" style={{ fontSize: 16 }} className="text-[#d32029]" />
        พนักงานที่ตรง {hits.length}{state.total > state.hits.length ? `+ (แสดง ${state.hits.length} จาก ${state.total} · พิมพ์เพิ่มเพื่อให้แคบลง)` : " คน"}
      </p>
      <ul className="divide-y divide-slate-100">
        {hits.map((h) => {
          const label = `${h.name ?? h.repCode}${h.nickname ? ` (${h.nickname})` : ""}`;
          const body = (
            <>
              <Avatar h={h} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                  <span className="truncate">{label}</span>
                  {h.position && <span className="rounded bg-slate-100 px-1.5 text-[10px] font-bold text-slate-600">{POSITION_SHORT[h.position] ?? h.position}{h.level ? ` · ${h.level}` : ""}</span>}
                  {!h.isActive && <span className="rounded bg-slate-200 px-1.5 text-[10px] font-bold text-slate-600">พักงาน</span>}
                </p>
                <p className="truncate text-[11px] text-slate-500">{h.repCode} · {h.supervisor ? `ดูแล ${h.stores.length} ร้าน` : `${h.storeName ?? ""}${h.region ? ` · ${h.region}` : ""}`}</p>
                {(h.phone || h.lineId || h.email) && <p className="truncate text-[10.5px] text-slate-400">{[h.phone, h.lineId && `Line ${h.lineId}`, h.email].filter(Boolean).join(" · ")}</p>}
              </div>
            </>
          );
          return (
            <li key={h.repCode} className="py-2">
              {h.supervisor ? (
                <>
                  <button type="button" onClick={() => setOpen(open === h.repCode ? null : h.repCode)} className="flex w-full items-center gap-3 text-left">
                    {body}
                    <Icon name={open === h.repCode ? "expand_less" : "expand_more"} className="text-slate-300" style={{ fontSize: 20 }} />
                  </button>
                  {open === h.repCode && (
                    <div className="ml-12 mt-1.5 flex flex-wrap gap-1.5">
                      {h.stores.map((s) => <Link key={s.code} href={`/app/store/${s.code}`} className="rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-[#d32029]">{s.name}</Link>)}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Link href={`/app/store/${h.dealerCode}?emp=${encodeURIComponent(h.repCode)}`} className="flex min-w-0 flex-1 items-center gap-3">{body}</Link>
                  {h.phone && <a href={`tel:${h.phone.replace(/[^\d+]/g, "")}`} title="โทร" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Icon name="call" style={{ fontSize: 17 }} /></a>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
function Avatar({ h }: { h: EmployeeHit }) {
  const ini = (h.nickname || h.name || "?").trim().slice(0, 1);
  return h.photoUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={h.photoUrl} alt="" loading="lazy" className={cn("h-10 w-10 shrink-0 rounded-full object-cover", !h.isActive && "opacity-60")} />
    : <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-[14px] font-bold text-indigo-700", !h.isActive && "opacity-60")}>{ini}</span>;
}
