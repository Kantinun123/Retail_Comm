"use client";
/* =============================================================
   ตัวกรอง Timeline ลูกค้า: โมเดลร้าน / ภาค / ผู้ดูแล (Area, Coach) / ร้าน
   - ตัวเลือกมาจาก API เฉพาะในขอบเขตสิทธิ์ของผู้ใช้ และกรองต่อกัน (เลือกโมเดลแล้วภาค/ร้านเหลือเท่าที่มีจริง)
   - ตัวเลือกที่มีทางเดียว (เช่น Area ดูแลแต่ HE) จะซ่อนเอง ; ถ้ามีร้านเดียวไม่แสดงแถบกรองเลย
   ============================================================= */
import { useMemo } from "react";
import { Icon } from "./icon";
import { SearchableSelect, type ComboOption } from "./searchable-select";
import type { TlFilters, TlFilterStore } from "@/lib/commission/customer-timeline-store";

export interface TlSel { model: string; region: string; store: string; sup: string }
export const EMPTY_SEL: TlSel = { model: "", region: "", store: "", sup: "" };
export const hasSel = (s: TlSel) => !!(s.model || s.region || s.store || s.sup);

const regionLabel = (r: string) => (r === "-" ? "ไม่ระบุภาค" : r);
type Key = keyof TlSel;

/** ร้านที่ตรงกับตัวเลือกที่เลือกอยู่ (ยกเว้นตัวที่กำลังคำนวณตัวเลือกของมันเอง) */
const matches = (s: TlFilterStore, sel: TlSel, except?: Key) =>
  (except === "model" || !sel.model || s.model === sel.model) &&
  (except === "region" || !sel.region || s.region === sel.region) &&
  (except === "store" || !sel.store || s.code === sel.store) &&
  (except === "sup" || !sel.sup || s.sups.includes(sel.sup));

function optionsOf(f: TlFilters, sel: TlSel) {
  const tally = (key: "model" | "region", except: Key) => {
    const m = new Map<string, number>();
    f.stores.filter((s) => matches(s, sel, except)).forEach((s) => m.set(s[key], (m.get(s[key]) ?? 0) + s.n));
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "th")).map(([value, n]) => ({ value, n }));
  };
  const supStores = f.stores.filter((s) => matches(s, sel, "sup"));
  const sups = f.sups
    .map((p) => ({ ...p, n: supStores.filter((s) => s.sups.includes(p.code)).reduce((a, s) => a + s.n, 0), has: supStores.some((s) => s.sups.includes(p.code)) }))
    .filter((p) => p.has);
  return { models: tally("model", "model"), regions: tally("region", "region"), sups, stores: f.stores.filter((s) => matches(s, sel, "store")) };
}

/** เปลี่ยนตัวกรองหนึ่งตัวแล้วเคลียร์ตัวที่กลายเป็นเลือกไม่ได้ (เช่น เปลี่ยนโมเดลแล้วร้านเดิมไม่อยู่ในโมเดลนั้น) */
export function applySel(f: TlFilters | null, cur: TlSel, patch: Partial<TlSel>): TlSel {
  let next: TlSel = { ...cur, ...patch };
  if (!f) return next;
  // เลือกร้านแล้ว โมเดล/ภาคตามร้านนั้นอัตโนมัติไม่บังคับ ; แค่ตรวจว่าค่าที่เหลือยังเป็นไปได้
  for (let i = 0; i < 4; i++) {
    const o = optionsOf(f, next);
    const fixed: TlSel = {
      model: next.model && o.models.some((x) => x.value === next.model) ? next.model : "",
      region: next.region && o.regions.some((x) => x.value === next.region) ? next.region : "",
      store: next.store && o.stores.some((x) => x.code === next.store) ? next.store : "",
      sup: next.sup && o.sups.some((x) => x.code === next.sup) ? next.sup : "",
    };
    if (fixed.model === next.model && fixed.region === next.region && fixed.store === next.store && fixed.sup === next.sup) break;
    next = fixed;
  }
  return next;
}

const selectCls = "w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[12.5px] text-slate-800";

export function TimelineFilters({ filters, sel, onChange }: { filters: TlFilters | null; sel: TlSel; onChange: (patch: Partial<TlSel>) => void }) {
  const o = useMemo(() => (filters ? optionsOf(filters, sel) : null), [filters, sel]);
  if (!filters || !o || filters.stores.length <= 1) return null;
  const storeOpts: ComboOption[] = [{ value: "", label: "ทุกร้าน" }, ...o.stores.map((s) => ({ value: s.code, label: s.name, sub: `${s.code} · ${regionLabel(s.region)}`, tag: `${s.n.toLocaleString()} งาน` }))];
  const showModel = o.models.length > 1 || !!sel.model;
  const showRegion = o.regions.length > 1 || !!sel.region;
  const showSup = o.sups.length > 0 && (o.sups.length > 1 || !!sel.sup);
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-3 shadow-sm space-y-2">
      <div className="flex items-center gap-1.5">
        <Icon name="filter_alt" className="text-[#d32029]" style={{ fontSize: 17 }} />
        <b className="text-[12.5px] text-slate-900">กรองตามร้าน</b>
        <span className="text-[10.5px] text-slate-400">ตัวเลขทั้งหน้าเปลี่ยนตามตัวกรอง</span>
        {hasSel(sel) && (
          <button type="button" onClick={() => onChange({ model: "", region: "", store: "", sup: "" })} className="ml-auto rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 active:scale-95">ล้างตัวกรอง</button>
        )}
      </div>
      {(showModel || showRegion) && (
        <div className="grid grid-cols-2 gap-2">
          {showModel && (
            <label className="block text-[10.5px] text-slate-500">โมเดลร้าน
              <select value={sel.model} onChange={(e) => onChange({ model: e.target.value })} className={selectCls}>
                <option value="">ทุกโมเดล</option>
                {o.models.map((m) => <option key={m.value} value={m.value}>{m.value} ({m.n.toLocaleString()})</option>)}
              </select>
            </label>
          )}
          {showRegion && (
            <label className="block text-[10.5px] text-slate-500">ภาค
              <select value={sel.region} onChange={(e) => onChange({ region: e.target.value })} className={selectCls}>
                <option value="">ทุกภาค</option>
                {o.regions.map((r) => <option key={r.value} value={r.value}>{regionLabel(r.value)} ({r.n.toLocaleString()})</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {showSup && (
        <label className="block text-[10.5px] text-slate-500">ผู้ดูแล (Area / Coach)
          <select value={sel.sup} onChange={(e) => onChange({ sup: e.target.value })} className={selectCls}>
            <option value="">ทุกคน</option>
            {o.sups.map((p) => <option key={p.code} value={p.code}>{p.kind === "area" ? "Area" : "Coach"} · {p.name} ({p.n.toLocaleString()})</option>)}
          </select>
        </label>
      )}
      <div>
        <p className="text-[10.5px] text-slate-500 mb-0.5">ร้าน ({o.stores.length.toLocaleString()} ร้านที่มีงาน)</p>
        <SearchableSelect options={storeOpts} value={sel.store} onChange={(v) => onChange({ store: v })} placeholder="ทุกร้าน" searchPlaceholder="พิมพ์ชื่อหรือรหัสร้าน" emptyText="ไม่พบร้าน" icon="storefront" />
      </div>
    </section>
  );
}
