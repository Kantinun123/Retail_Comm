"use client";
/* Checklist Solar (Onnex by SCG) + สกรีนการรับงานตาม "เงื่อนไขการรับงาน Solar Cell rev1 11/09/2026" */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { baht } from "./crm-mock-data";
import { inputCls } from "./crm-ui";

/* ขนาดแพ็กเกจเทียบ BTU แอร์ที่เปิดพร้อมกัน (ตาราง Onnex) */
const PKG: [number, number][] = [[18000, 3.75], [27000, 5], [36000, 6.25], [72000, 10], [108000, 15.63], [162000, 25.8]];
const pkgOf = (btu: number) => (btu <= 0 ? null : (PKG.find(([b]) => btu <= b) ?? PKG[PKG.length - 1])[1]);

/* กระเบื้อง SCG : ใช้ Solar Fix ได้ / ใช้ Solar Hook / ไม่รับติดตั้ง */
const SCG_TILES: { name: string; fix: "fix" | "hook" | "no" }[] = [
  { name: "CPAC Monier เอลาบานา (สันลอนใหญ่)", fix: "fix" }, { name: "CPAC Monier เซ็นจูเรียน (สันลอนเล็ก)", fix: "fix" },
  { name: "Neustile Modern", fix: "fix" }, { name: "Neustile Timble / Cedar Look (ลายไม้)", fix: "fix" },
  { name: "Prestige / Prestige Slim", fix: "fix" }, { name: "Excella Grace / Modern / Classic / Cresta", fix: "fix" },
  { name: "Celica Curve", fix: "hook" }, { name: "Elitar", fix: "hook" },
  { name: "Neustile Oriental / Diamond Cut", fix: "no" }, { name: "รุ่นที่เลิกผลิต / ไม่ทราบรุ่น", fix: "hook" },
];
const OTHER_ROOF = ["กระเบื้องดินเผา / กระเบื้องว่าว", "Shingle roof", "หลังคาสังกะสี", "Polycarbonate / อะคริลิก / ไวนิล / UPVC", "ไฟเบอร์ซีเมนต์รุ่นอื่น (จตุลอน ไตรลอน ลอนคลื่น ไอยรา พรีม่า)", "ดาดฟ้าคอนกรีต / พื้นดิน / ลานจอด", "วัสดุธรรมชาติ / กระเบื้องนำเข้า"];

type V = Record<string, string>;
export interface SolarResult { verdict: "ok" | "cond" | "no" | "incomplete"; reasons: string[]; costs: [string, number | string][]; pkg: number | null; values: Record<string, string> }

const Opt = ({ v, cur, on, children }: { v: string; cur?: string; on: (v: string) => void; children: React.ReactNode }) => (
  <button type="button" onClick={() => on(cur === v ? "" : v)} className={cn("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] transition", cur === v ? "border-sky-500 bg-sky-50 font-bold text-sky-800" : "border-slate-200 bg-white text-slate-600 hover:border-sky-300")}>
    <Icon name={cur === v ? "check_box" : "check_box_outline_blank"} style={{ fontSize: 16 }} />{children}
  </button>
);
function Row({ icon, label, sub, children }: { icon: string; label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 border-t border-sky-100 py-2.5 sm:grid-cols-[210px_1fr]">
      <div className="flex items-start gap-2"><Icon name={icon} className="!text-[19px] text-sky-600" /><span className="text-[12.5px] font-semibold text-slate-800">{label}{sub && <span className="block text-[10.5px] font-normal text-slate-400">{sub}</span>}</span></div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
const num = (s?: string) => Number((s ?? "").replace(/[^\d]/g, "")) || 0;

export function SolarChecklist({ onChange }: { onChange: (r: SolarResult) => void }) {
  const [v, setV] = useState<V>({});
  const s = (k: string) => (x: string) => setV((o) => ({ ...o, [k]: x }));
  const txt = (k: string, ph: string, w = "!w-28") => <input value={v[k] ?? ""} onChange={(e) => s(k)(e.target.value.replace(/[^\d,]/g, ""))} placeholder={ph} inputMode="numeric" className={cn(inputCls, w, "!py-1.5 text-right tabular-nums")} />;

  const r = useMemo<SolarResult>(() => {
    const no: string[] = [], cond: string[] = [], costs: [string, number | string][] = [];
    const tile = SCG_TILES.find((t) => t.name === v.tileModel);
    if (v.owner === "no") no.push("ลูกค้าไม่ใช่เจ้าของอาคาร/เจ้าของมิเตอร์ (ยื่นขอขนานไฟไม่ได้)");
    if (v.house === "build") cond.push("บ้านระหว่างก่อสร้าง/รีโนเวท: รับเป็นใบเสนอราคาจากแบบ (Pre-Quotation) อายุ 30 วัน ต้องติดตั้งภายใน 6 เดือนหลังชำระ");
    if (v.roof === "other") no.push(`วัสดุ/พื้นที่ติดตั้ง "${v.otherRoof || "อื่นๆ"}" อยู่ในรายการไม่รับติดตั้ง`);
    if (v.roof === "fiber") cond.push("หลังคาลอนคู่ไฟเบอร์ซีเมนต์: ต้องเปิดงาน Top Up Roof หรือเปลี่ยนเป็นเมทัลชีทก่อน");
    if (v.roof === "tile" && v.brand === "scg" && tile?.fix === "no") no.push(`กระเบื้อง ${tile.name} ไม่รับติดตั้ง`);
    if (v.roof === "tile" && v.brand && v.brand !== "scg") cond.push("กระเบื้องที่ไม่ใช่ SCG: ทีมสำรวจตรวจรุ่น ถ้าเป็นรุ่นเลิกผลิต/นำเข้า ไม่รับติดตั้ง");
    if (v.roof === "metal" && v.metalScrew === "curve") no.push("เมทัลชีทยิงสกรูสันลอนโค้ง หรือส่วนเรียบกว้างน้อยกว่า 25 มม. ไม่รับติดตั้ง");
    if (v.roof === "metal" && v.metalScrew === "double") no.push("หลังคาเสริมแปปูเมทัลชีททับของเดิม (Double Roof) น้ำหนักเกิน 20 กก./ตร.ม.");
    if (v.frame === "wood") no.push("โครงหลังคาไม้ (แป จันทัน อะเส) ไม่รับติดตั้ง");
    if (v.frame === "other") cond.push("โครงหลังคาไม่ทราบชนิด: ให้ทีมสำรวจตรวจ อาจต้องเสริมโครงสร้าง");
    if (v.slope === "steep") no.push("หลังคาชันเกิน 40 องศา");
    if (v.coat === "yes") no.push("หลังคาพ่น PU Foam ใต้วัสดุมุง หรือทาเคมียาแนวรอยต่อ/หัวสกรู");
    if (v.floors === "2") costs.push(["นั่งร้าน อาคาร 2 ชั้น (ถ้าต้องใช้)", 1690]);
    if (v.floors === "3") { costs.push(["นั่งร้าน อาคาร 3-4 ชั้น", 3380]); cond.push("อาคาร 3 ชั้นขึ้นไป: มีค่าใช้จ่ายงานติดตั้งและล้างแผงเพิ่ม"); }
    if (v.floors === "5") { costs.push(["เครนติดตั้ง (ต่อวัน)", 12000]); cond.push("อาคารสูงเกิน 4 ชั้น: ต้องใช้เครน"); }
    if (v.service === "no") costs.push(["เจาะช่องเซอร์วิสใต้หลังคา", 6000]);
    if (v.access === "no") costs.push(["ขนสินค้าเพิ่ม (รถเข้าหน้างานไม่ได้)", "ทีมช่างประเมิน"]);
    if (v.breaker === "big") costs.push(["CT + Power Meter (เมนเบรกเกอร์ใหญ่กว่าที่ Inverter รองรับ)", "ตามรุ่น"]);
    if (v.lightning === "yes") costs.push(["ยกระดับอุปกรณ์ป้องกันฟ้าผ่า (บ้านมีสายล่อฟ้า)", "ตามหน้างาน"]);
    if (v.battery === "yes") cond.push("Backup ได้แบบบางวงจร (Partial) เท่านั้น บ้านต้องมีกราวด์แบบ TN-C-S ไม่รับ backup อุปกรณ์การแพทย์/ลิฟต์");
    const dayBtu = num(v.dayBtu);
    const pkg = pkgOf(dayBtu);
    const needed = [v.bill, v.meter, v.dayUse, v.roof, v.frame, v.owner, v.house];
    const verdict: SolarResult["verdict"] = no.length ? "no" : needed.some((x) => !x) ? "incomplete" : cond.length || costs.length ? "cond" : "ok";
    const labels: Record<string, string> = {
      "ค่าไฟต่อเดือน": v.bill === "lt" ? "น้อยกว่า 3,000" : v.bill === "gt" ? "มากกว่า 3,000" : v.bill === "x" ? `${v.billX ?? ""} บาท` : "",
      "ขนาดมิเตอร์": v.meter === "1" ? "1 เฟส" : v.meter === "3" ? "3 เฟส" : v.meter === "na" ? "ไม่ทราบ" : "",
      "ใช้ไฟกลางวัน": v.dayUse === "yes" ? `ใช่ · แอร์ ${v.dayAc ?? "-"} เครื่อง ${v.dayBtu ?? "-"} BTU` : v.dayUse === "no" ? "ไม่ใช่" : "",
      "สนใจแบตเตอรี่": { yes: "ใช่", no: "ไม่ใช่", na: "ไม่แน่ใจ" }[v.battery as "yes"] ?? "",
      "ใช้ไฟกลางคืน": v.nightAc || v.nightBtu ? `แอร์ ${v.nightAc ?? "-"} เครื่อง ${v.nightBtu ?? "-"} BTU` : "",
      "สิทธิรัฐ": [v.tax === "1" && "ลดหย่อนภาษี", v.sell === "sell" && "ขายไฟ", v.sell === "nosell" && "ไม่ขายไฟ"].filter(Boolean).join(", "),
      "Solar ชาร์จรถ EV": [v.ev === "yes" ? "ต้องการ" : v.ev === "no" ? "ไม่ต้องการ" : "", v.evIn === "yes" ? `ติด Charger แล้ว (${{ breaker: "ผ่านแผงเบรกเกอร์", c2: "วงจรที่ 2", na: "ไม่ทราบ" }[v.evHow as "c2"] ?? "-"})` : v.evIn === "no" ? `ยังไม่ติด${v.evWith === "yes" ? " ต้องการติดพร้อม Solar" : ""}` : ""].filter(Boolean).join(" · "),
      "วัสดุหลังคา": v.roof === "tile" ? `กระเบื้องคอนกรีต ${v.brand === "scg" ? `SCG ${v.tileModel ?? ""}` : v.brand === "non" ? "Non SCG" : "ไม่ทราบยี่ห้อ"}` : v.roof === "metal" ? "เมทัลชีท" : v.roof === "fiber" ? "ลอนคู่ไฟเบอร์ซีเมนต์ (Top Up)" : v.roof === "other" ? v.otherRoof ?? "อื่นๆ" : "",
      "โครงหลังคา": { steel: "เหล็ก", truss: "Truss", wood: "ไม้", other: "อื่นๆ / ไม่ทราบ" }[v.frame as "steel"] ?? "",
      "ความต้องการอื่น": v.note ?? "",
      "ผลสกรีน": { ok: "รับงานได้", cond: "รับงานได้ มีเงื่อนไข/ค่าใช้จ่ายเพิ่ม", no: "ไม่รับงาน", incomplete: "ข้อมูลยังไม่ครบ" }[verdict],
      ...(pkg ? { "แพ็กเกจแนะนำ": `${pkg} kW` } : {}),
    };
    return { verdict, reasons: [...no, ...cond], costs, pkg, values: Object.fromEntries(Object.entries(labels).filter(([, x]) => x)) };
  }, [v]);
  useEffect(() => onChange(r), [r, onChange]);

  const tile = SCG_TILES.find((t) => t.name === v.tileModel);
  const vc = { ok: ["bg-emerald-50 border-emerald-300 text-emerald-800", "verified", "รับงานได้"], cond: ["bg-amber-50 border-amber-300 text-amber-900", "rule", "รับงานได้ มีเงื่อนไข / ค่าใช้จ่ายเพิ่ม"], no: ["bg-rose-50 border-rose-300 text-rose-800", "block", "ไม่รับงาน"], incomplete: ["bg-slate-50 border-slate-200 text-slate-600", "pending", "กรอกข้อมูลหลักให้ครบเพื่อสกรีน"] }[r.verdict];

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-sky-200 bg-gradient-to-b from-sky-50 to-white p-4">
        <div className="mb-1 flex items-center gap-2"><Icon name="solar_power" className="!text-[22px] text-sky-600" /><h3 className="text-[15px] font-bold text-slate-900">Checklist Solar</h3><span className="ml-auto text-[11px] font-bold text-sky-700">ONNEX by SCG</span></div>
        <Row icon="payments" label="ค่าไฟเฉลี่ยต่อเดือน"><Opt v="lt" cur={v.bill} on={s("bill")}>น้อยกว่า 3,000 บาท</Opt><Opt v="gt" cur={v.bill} on={s("bill")}>มากกว่า 3,000 บาท</Opt><Opt v="x" cur={v.bill} on={s("bill")}>ระบุ</Opt>{v.bill === "x" && <>{txt("billX", "4,500")}<span className="text-[12px]">บาท</span></>}</Row>
        <Row icon="speed" label="ขนาดมิเตอร์"><Opt v="1" cur={v.meter} on={s("meter")}>1 เฟส</Opt><Opt v="3" cur={v.meter} on={s("meter")}>3 เฟส</Opt><Opt v="na" cur={v.meter} on={s("meter")}>ไม่ทราบ</Opt></Row>
        <Row icon="light_mode" label="ใช้ไฟกลางวัน"><Opt v="yes" cur={v.dayUse} on={s("dayUse")}>ใช่</Opt><Opt v="no" cur={v.dayUse} on={s("dayUse")}>ไม่ใช่</Opt></Row>
        {v.dayUse === "yes" && <Row icon="ac_unit" label="กลางวัน: เปิดแอร์" sub="ใช้คำนวณขนาดแพ็กเกจ">{txt("dayAc", "2", "!w-16")}<span className="text-[12px]">เครื่อง รวม</span>{txt("dayBtu", "27,000")}<span className="text-[12px]">BTU</span></Row>}
        <Row icon="battery_charging_full" label="สนใจแบตเตอรี่"><Opt v="yes" cur={v.battery} on={s("battery")}>ใช่</Opt><Opt v="no" cur={v.battery} on={s("battery")}>ไม่ใช่</Opt><Opt v="na" cur={v.battery} on={s("battery")}>ไม่แน่ใจ/อื่นๆ</Opt></Row>
        <Row icon="dark_mode" label="กลางคืน: เปิดแอร์">{txt("nightAc", "1", "!w-16")}<span className="text-[12px]">เครื่อง รวม</span>{txt("nightBtu", "12,000")}<span className="text-[12px]">BTU</span></Row>
        <Row icon="account_balance" label="สิทธิทางรัฐบาลที่ต้องการ"><Opt v="1" cur={v.tax} on={s("tax")}>ลดหย่อนภาษี</Opt><Opt v="sell" cur={v.sell} on={s("sell")}>ขายไฟ</Opt><Opt v="nosell" cur={v.sell} on={s("sell")}>ไม่ขายไฟ</Opt></Row>
        <Row icon="electric_car" label="ต้องการใช้ Solar ชาร์จรถไฟฟ้า"><Opt v="yes" cur={v.ev} on={s("ev")}>ใช่</Opt><Opt v="no" cur={v.ev} on={s("ev")}>ไม่ใช่</Opt></Row>
        <Row icon="ev_station" label="ติดตั้ง EV Charger แล้ว"><Opt v="yes" cur={v.evIn} on={s("evIn")}>ใช่</Opt><Opt v="no" cur={v.evIn} on={s("evIn")}>ไม่ใช่</Opt></Row>
        {v.evIn === "yes" && <Row icon="power" label="ติดแบบใด"><Opt v="breaker" cur={v.evHow} on={s("evHow")}>ผ่านแผงเบรกเกอร์</Opt><Opt v="c2" cur={v.evHow} on={s("evHow")}>วงจรที่ 2</Opt><Opt v="na" cur={v.evHow} on={s("evHow")}>ไม่ทราบ</Opt></Row>}
        {v.evIn === "no" && <Row icon="solar_power" label="ต้องการให้ติดพร้อม Solar"><Opt v="yes" cur={v.evWith} on={s("evWith")}>ใช่</Opt><Opt v="no" cur={v.evWith} on={s("evWith")}>ไม่ใช่</Opt></Row>}
        <Row icon="roofing" label="ต้องการติดตั้งบนวัสดุใด">
          <Opt v="tile" cur={v.roof} on={s("roof")}>กระเบื้องคอนกรีต</Opt><Opt v="metal" cur={v.roof} on={s("roof")}>เมทัลชีท</Opt><Opt v="fiber" cur={v.roof} on={s("roof")}>ลอนคู่ไฟเบอร์ซีเมนต์ (Top Up)</Opt><Opt v="other" cur={v.roof} on={s("roof")}>อื่นๆ</Opt>
        </Row>
        {v.roof === "tile" && <Row icon="grid_view" label="ยี่ห้อกระเบื้อง"><Opt v="scg" cur={v.brand} on={s("brand")}>SCG</Opt><Opt v="non" cur={v.brand} on={s("brand")}>Non SCG</Opt><Opt v="na" cur={v.brand} on={s("brand")}>ไม่แน่ใจ/ไม่ทราบ</Opt>
          {v.brand === "scg" && <select value={v.tileModel ?? ""} onChange={(e) => s("tileModel")(e.target.value)} className={cn(inputCls, "!w-auto !py-1.5 text-[12px]")}><option value="">รุ่นกระเบื้อง...</option>{SCG_TILES.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          {tile && <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", tile.fix === "fix" ? "bg-emerald-50 text-emerald-700" : tile.fix === "hook" ? "bg-sky-50 text-sky-700" : "bg-rose-50 text-rose-700")}>{tile.fix === "fix" ? "ใช้ Solar Fix (รับประกันรั่ว 3 ปี)" : tile.fix === "hook" ? "ใช้ Solar Hook (รับประกันรั่ว 2 ปี)" : "ไม่รับติดตั้ง"}</span>}</Row>}
        {v.roof === "metal" && <Row icon="view_week" label="ลักษณะเมทัลชีท"><Opt v="flat" cur={v.metalScrew} on={s("metalScrew")}>สันลอนเรียบ / ไม่ยิงสกรู</Opt><Opt v="curve" cur={v.metalScrew} on={s("metalScrew")}>ยิงสกรู สันลอนโค้ง / แคบกว่า 25 มม.</Opt><Opt v="double" cur={v.metalScrew} on={s("metalScrew")}>ปูทับหลังคาเดิม (Double Roof)</Opt></Row>}
        {v.roof === "other" && <Row icon="help" label="วัสดุ / พื้นที่"><select value={v.otherRoof ?? ""} onChange={(e) => s("otherRoof")(e.target.value)} className={cn(inputCls, "!w-auto !py-1.5 text-[12px]")}><option value="">เลือก...</option>{OTHER_ROOF.map((o) => <option key={o}>{o}</option>)}</select></Row>}
        <Row icon="foundation" label="โครงหลังคา"><Opt v="steel" cur={v.frame} on={s("frame")}>เหล็ก</Opt><Opt v="truss" cur={v.frame} on={s("frame")}>Truss</Opt><Opt v="wood" cur={v.frame} on={s("frame")}>ไม้</Opt><Opt v="other" cur={v.frame} on={s("frame")}>อื่นๆ / ไม่ทราบ</Opt></Row>
        <Row icon="description" label="ความต้องการอื่นๆ เพิ่มเติม"><input value={v.note ?? ""} onChange={(e) => s("note")(e.target.value)} placeholder="เช่น อยากให้ติดฝั่งหน้าบ้าน" className={inputCls} /></Row>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-1 flex items-center gap-2"><Icon name="fact_check" className="!text-[20px] text-indigo-600" /><h3 className="text-[14px] font-bold text-slate-900">สกรีนการรับงาน</h3><span className="text-[11px] text-slate-400">ตามเงื่อนไขการรับงาน Solar Cell rev1</span></div>
        <Row icon="badge" label="ลูกค้าเป็นเจ้าของบ้าน / เจ้าของมิเตอร์"><Opt v="yes" cur={v.owner} on={s("owner")}>ใช่</Opt><Opt v="no" cur={v.owner} on={s("owner")}>ไม่ใช่ (บ้านเช่า / บ้านพักราชการ)</Opt></Row>
        <Row icon="construction" label="สถานะบ้าน"><Opt v="done" cur={v.house} on={s("house")}>สร้างเสร็จแล้ว</Opt><Opt v="build" cur={v.house} on={s("house")}>ระหว่างก่อสร้าง / รีโนเวท</Opt></Row>
        <Row icon="apartment" label="ความสูงอาคาร"><Opt v="1" cur={v.floors} on={s("floors")}>1 ชั้น</Opt><Opt v="2" cur={v.floors} on={s("floors")}>2 ชั้น (ไม่เกิน 10 ม.)</Opt><Opt v="3" cur={v.floors} on={s("floors")}>3-4 ชั้น</Opt><Opt v="5" cur={v.floors} on={s("floors")}>สูงกว่า 4 ชั้น</Opt></Row>
        <Row icon="stairs" label="ช่องเซอร์วิสขึ้นใต้หลังคา"><Opt v="yes" cur={v.service} on={s("service")}>มี</Opt><Opt v="no" cur={v.service} on={s("service")}>ไม่มี</Opt><Opt v="na" cur={v.service} on={s("service")}>ไม่ทราบ</Opt></Row>
        <Row icon="change_history" label="ความชันหลังคา"><Opt v="ok" cur={v.slope} on={s("slope")}>ปกติ</Opt><Opt v="steep" cur={v.slope} on={s("slope")}>ชันเกิน 40°</Opt></Row>
        <Row icon="format_paint" label="พ่น PU Foam ใต้หลังคา หรือทาเคมียาแนว"><Opt v="no" cur={v.coat} on={s("coat")}>ไม่มี</Opt><Opt v="yes" cur={v.coat} on={s("coat")}>มี</Opt></Row>
        <Row icon="local_shipping" label="รถเข้าหน้างานได้"><Opt v="yes" cur={v.access} on={s("access")}>ได้</Opt><Opt v="no" cur={v.access} on={s("access")}>ไม่ได้</Opt></Row>
        <Row icon="electric_meter" label="เมนเบรกเกอร์" sub="Huawei 250A · Enphase 200A · SigEnergy 100A"><Opt v="small" cur={v.breaker} on={s("breaker")}>ไม่เกิน 100A</Opt><Opt v="big" cur={v.breaker} on={s("breaker")}>มากกว่า 100A</Opt><Opt v="na" cur={v.breaker} on={s("breaker")}>ไม่ทราบ</Opt></Row>
        <Row icon="bolt" label="บ้านมีสายล่อฟ้า"><Opt v="no" cur={v.lightning} on={s("lightning")}>ไม่มี</Opt><Opt v="yes" cur={v.lightning} on={s("lightning")}>มี</Opt></Row>
      </div>

      <div className={cn("space-y-2 rounded-2xl border p-4 text-[12px]", vc[0])}>
        <p className="flex items-center gap-1.5 text-[14px] font-bold"><Icon name={vc[1]} className="!text-[20px]" />ผลสกรีน: {vc[2]}</p>
        {r.reasons.length > 0 && <ul className="list-disc space-y-0.5 pl-5">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
        {r.costs.length > 0 && (
          <div className="rounded-xl bg-white/80 p-2.5 text-slate-700"><p className="mb-1 font-bold">ค่าใช้จ่ายเพิ่มที่ต้องแจ้งลูกค้า</p>
            {r.costs.map(([k, c]) => <div key={k} className="flex justify-between gap-2"><span>{k}</span><b className="tabular-nums">{typeof c === "number" ? baht(c) : c}</b></div>)}</div>
        )}
        {r.pkg && <p className="rounded-xl bg-white/80 p-2.5 text-slate-700"><Icon name="solar_power" className="!text-[16px] align-middle text-sky-600" /> แพ็กเกจแนะนำจากแอร์กลางวัน {v.dayBtu} BTU: <b>{r.pkg} kW</b> <span className="text-slate-400">(คำนวณคร่าวๆ ใช้ร่วมกับทีวี ตู้เย็น หลอดไฟได้)</span></p>}
        {v.bill === "lt" && v.dayUse === "no" && <p className="rounded-xl bg-white/80 p-2.5 text-amber-800">ค่าไฟต่ำและใช้ไฟกลางวันน้อย ระยะคืนทุนอาจนาน แนะนำคุยเรื่องแบตเตอรี่หรือแพ็กเกจเล็ก</p>}
        <p className="text-[10.5px] opacity-70">แจ้งลูกค้า: ต้องมี Internet 2.4 GHz ที่จุดติดตั้ง Inverter เพื่อดูการผลิตผ่านแอป · เดินสายลอยในท่อ/ราง หรือบนโถงหลังคา · ผลสุดท้ายยืนยันหลังทีมสำรวจเข้าหน้างาน</p>
      </div>
    </div>
  );
}
