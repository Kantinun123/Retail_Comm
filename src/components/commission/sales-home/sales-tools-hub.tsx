"use client";
/* เครื่องมือ (หน้าใหม่พนักงานขาย) — แบบฟอร์ม/คำขอ -> ระบบที่ใช้ร่วม -> ค้นหา Timeline ลูกค้า -> คู่มือช่วยขาย (Google Sheet เดิม)
   ซ่อน "พัฒนาตัวเอง" ไว้ก่อน (ผู้ใช้สั่ง 9 ธ.ค. 69) ; คู่มือที่ยังไม่มีลิงก์ไม่แสดงให้พนักงานขาย */
import { GtToolsCard } from "../gt/gt-tools-card";
import { RqToolsCard } from "../rq/rq-tools-card";
import { RqRoundCard } from "../rq/rq-round-card";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { cn } from "@/lib/utils";
import { KIND_META, categoriesOf, fetchSalesTools, type SalesTool } from "@/lib/commission/sales-tools-store";
import { SalesHeader, SectionTitle, glass } from "./shared";
import { AreaBenefitCards } from "./area-benefit-picker";
import { LeaderViewCard } from "./leader-view-card";
import { PromotionsSection } from "@/components/commission/promotions-section";
import { usePaylinkEnabled } from "@/lib/commission/paylink-store";

const FORMS = [
  { t: "ขอ BOQ DECAAR", s: "ส่งงานให้ห้องแบบทำ BOQ / 3D", i: "design_services", href: "/app/boq/new" },
  { t: "ขอคืนเงินลูกค้า", s: "WHT / คืนเต็มจำนวน / คืนบางส่วน", i: "currency_exchange", href: "/app/refund/new" },
  { t: "ขอลิงก์ชำระเงิน", s: "ลูกค้าชำระตรง SCG · Sfinpay", i: "add_link", href: "/app/paylink/new" },
  { t: "BOQ ของฉัน", s: "สถานะ + ห้องคุยงาน", i: "history", href: "/app/boq" },
  { t: "คำขอคืนเงินของฉัน", s: "สถานะทุกคำขอ", i: "receipt_long", href: "/app/refund" },
  { t: "ลิงก์ชำระเงินของฉัน", s: "สถานะลิงก์ · งวดชำระ", i: "link", href: "/app/paylink" },
  { t: "แบบประเมินความพึงพอใจบริการ", s: "QR / ลิงก์ให้ลูกค้าประเมินร้าน · ป้ายตั้งโต๊ะ", i: "qr_code_2", href: "/app/survey" },
  { t: "บัญชีแอปของฉัน", s: "User CRM / Rudy / Speedy / Q-Chang ฯลฯ", i: "key", href: "/app/accounts" },
];
/** ระบบที่ใช้ร่วม: เปิดหน้า login ของแต่ละระบบในแท็บใหม่ (ไม่ใช่ SSO) */
const APPS = [
  { t: "SCG LHS CRM", s: "Lead / Opportunity", i: "contacts", url: "https://scglhs.outsystemsenterprise.com/SCGLHSCRM/" },
  { t: "Rudy", s: "โครงการหลังคา / ใบเสนอราคา", i: "roofing", url: "https://roof.merudy.com/" },
  { t: "Q-Chang จองสำรวจ", s: "business.q-chang.com", i: "event_available", url: "https://business.q-chang.com/login" },
  { t: "Q-Chang เช็คสถานะงาน", s: "partner-portal.q-chang.com", i: "home_repair_service", url: "https://partner-portal.q-chang.com/login" },
  { t: "Speedy", s: "ใบเสนอราคา Speedy", i: "request_quote", url: "https://speedyquotation.scg.com/v3/login" },
  { t: "Roof Estimate", s: "smartdesign-reg.com", i: "architecture", url: "https://smartdesign-reg.com/account/login" },
  { t: "App Script", s: "แจ้งขีดแนวอะเส / สำรวจ / ไฟล์งาน", i: "description", url: "https://script.google.com/a/macros/q-chang.com/s/AKfycbwfaBfAEQEKJ3U-ngeXcLwLcLgj90OoVBvJ92P5e-WFTCiB8CR3PJycRWSSOEjVgShf/exec" },
];

/** หมวดใน Sheet พิมพ์ละเอียดต่างกัน (ROOF-TRUSS / ROOF / BOARD / WOOD / Lead Time ...) -> รวมเป็นหมวดหลักสำหรับปุ่มกรอง */
function mainCat(c: string): string {
  const u = c.toUpperCase();
  if (!u.trim()) return "อื่นๆ";
  if (u.includes("TRUSS")) return "TRUSS";
  if (u.startsWith("ROOF")) return "ROOF";
  if (u.startsWith("LEAD TIME")) return "Lead Time";
  if (u.includes("GUTTER")) return "รางน้ำฝน";
  return c.split("/")[0].trim();
}
const DEALER_FORMS = [
  { t: "BOQ DECAAR ของร้าน", s: "งานที่พนักงานในร้านขอ (ดูอย่างเดียว)", i: "design_services", href: "/app/boq" },
  { t: "ลิงก์ชำระเงินของร้าน", s: "สถานะการชำระของลูกค้า (ดูอย่างเดียว)", i: "link", href: "/app/paylink" },
  { t: "ความคืบหน้าข้อสอบ SE", s: "ข้อสอบ Competency ของพนักงานในร้าน", i: "quiz", href: "/app/exam/progress" },
  { t: "ตรวจมาตรฐานร้าน", s: "ตรวจด้วยตัวเองทุกเดือน · ผลคะแนน", i: "fact_check", href: "/app/store-audit" },
  { t: "แบบประเมินความพึงพอใจบริการ", s: "QR / ลิงก์ให้ลูกค้าประเมินร้าน · ป้ายตั้งโต๊ะ", i: "qr_code_2", href: "/app/survey" },
  { t: "สิทธิ์ดูข้อมูลร้านของพนักงาน", s: "อนุมัติ / ยกเลิกสิทธิ์ที่ผู้ดูแลระบบขอ", i: "how_to_reg", href: "/app/store-access" },
];
/** Area / Coach / หัวหน้า Area: ทางลัดค้นข้อมูลและรายงาน (งานที่ต้องทำอยู่ที่ "ติดตามงาน") */
const AREA_FORMS = [
  { t: "ร้านที่ดูแลและทีมงาน", s: "รายชื่อร้าน · พนักงาน · ค้นพนักงาน", i: "groups", href: "/app/stores" },
  { t: "แผนที่ร้าน", s: "จุดร้าน · สีตาม % เป้า · นำทาง", i: "map", href: "/app/map" },
  { t: "ยอดขายและเป้า (รายงานเดิม)", s: "เทียบเป้า / ปีก่อน รายร้าน", i: "flag", href: "/app/sales-overview" },
  { t: "รายการงาน BOQ ร้านที่ดูแล", s: "สถานะ + ห้องคุยงาน (ดูอย่างเดียว)", i: "design_services", href: "/app/boq" },
  { t: "คำขอคืนเงิน", s: "สถานะคำขอของร้านที่ดูแล", i: "currency_exchange", href: "/app/refund" },
  { t: "ลิงก์ชำระเงิน", s: "สถานะการชำระของร้านที่ดูแล", i: "link", href: "/app/paylink" },
  { t: "ตรวจมาตรฐานร้าน", s: "ผลคะแนน · ข้อที่ต้องแก้", i: "fact_check", href: "/app/store-audit" },
  { t: "HSE Rewarding", s: "ผลรางวัลร้านที่ดูแล", i: "workspace_premium", href: "/app/hse" },
  { t: "ความคืบหน้าข้อสอบ SE", s: "ข้อสอบ Competency ของพนักงาน", i: "quiz", href: "/app/exam/progress" },
  { t: "แบบประเมินความพึงพอใจบริการ", s: "QR / ลิงก์ของร้านที่ดูแล · คำตอบล่าสุด", i: "qr_code_2", href: "/app/survey" },
  { t: "จับคู่ชื่อพนักงานขาย", s: "ชื่อใน DI / Odoo ↔ รายชื่อพนักงาน", i: "link", href: "/app/rep-matching" },
  { t: "บัญชีแอปของฉัน", s: "User ในแอปที่ใช้ทำงาน", i: "key", href: "/app/accounts" },
];
export function SalesToolsHub({ variant = "sales" }: { variant?: "sales" | "dealer" | "area" }) {
  const dealer = variant === "dealer" || variant === "area";
  const payOn = usePaylinkEnabled();
  const area = variant === "area";
  const router = useRouter();
  const [items, setItems] = useState<SalesTool[] | null>(null);
  const [err, setErr] = useState("");
  const [boqCan, setBoqCan] = useState(false);
  useEffect(() => { if (dealer) return; fetch("/api/boq?mode=access").then((r) => r.json()).then((j) => setBoqCan(!!j.canCreate)).catch(() => {}); }, [dealer]);
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tq, setTq] = useState("");
  useEffect(() => {
    let stop = false;
    fetchSalesTools().then((x) => !stop && setItems(x)).catch((e) => !stop && setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, []);
  const visible = useMemo(() => (items ?? []).filter((t) => !!t.url), [items]);
  const cats = useMemo(() => categoriesOf(visible.map((t) => ({ ...t, category: mainCat(t.category) }))), [visible]);
  const kw = q.trim().toLowerCase();
  const list = visible.filter((t) => (!cat || mainCat(t.category) === cat) && (!kw || `${t.title} ${t.category} ${t.description.join(" ")}`.toLowerCase().includes(kw)));
  const chip = (on: boolean) => cn("rounded-full px-2.5 py-1 text-[11.5px] font-bold", on ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200");
  return (
    <>
      <SalesHeader title="เครื่องมือ" />
      {area && <AreaBenefitCards />}
      {variant === "sales" && <LeaderViewCard />}
      <SectionTitle icon="assignment" title={area ? "ข้อมูลและรายงาน" : dealer ? "ของร้าน" : "แบบฟอร์ม / คำขอ"} />
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {(area ? AREA_FORMS : dealer ? DEALER_FORMS : FORMS).filter((x) => (x.href !== "/app/boq/new" || boqCan) && (!x.href.startsWith("/app/paylink") || payOn)).map((x) => (
          <Link key={x.t} href={x.href} className={cn(glass, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5")}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon name={x.i} /></span>
            <div className="min-w-0 flex-1"><p className="text-[13px] font-bold text-slate-800">{x.t}</p><p className="truncate text-[11.5px] text-slate-500">{x.s}</p></div>
            <Icon name="chevron_right" className="text-slate-300" />
          </Link>
        ))}
      </div>

      <div className="mt-2 grid gap-2 empty:hidden sm:grid-cols-2"><GtToolsCard /><RqToolsCard /><RqRoundCard /></div>
      <PromotionsSection className="mt-5" />

      <SectionTitle icon="open_in_new" title="ระบบที่ใช้ร่วม" note="เปิดแท็บใหม่" />
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
        {APPS.map((a) => (
          <a key={a.t} href={a.url} target="_blank" rel="noopener noreferrer" className={cn(glass, "flex items-center gap-2.5 p-2.5 transition hover:-translate-y-0.5 sm:gap-3 sm:p-3")}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 sm:h-10 sm:w-10"><Icon name={a.i} /></span>
            <div className="min-w-0 flex-1"><p className="text-[12.5px] font-bold leading-tight text-slate-800 sm:text-[13px]">{a.t}</p><p className="hidden truncate text-[11.5px] text-slate-500 sm:block">{a.s}</p></div>
            <Icon name="open_in_new" className="hidden text-slate-300 sm:block" style={{ fontSize: 18 }} />
          </a>
        ))}
      </div>
      <p className="mt-1.5 text-[10.5px] text-slate-400">login ด้วยบัญชีของแต่ละระบบ</p>

      <SectionTitle icon="search" title="ค้นหา Timeline ลูกค้า" note="งานลูกค้าอยู่ขั้นไหน" />
      <form onSubmit={(e) => { e.preventDefault(); router.push(`/app/timeline${tq.trim() ? `?q=${encodeURIComponent(tq.trim())}` : ""}`); }} className="flex items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
          <Icon name="timeline" className="text-indigo-500" style={{ fontSize: 18 }} />
          <input value={tq} onChange={(e) => setTq(e.target.value)} placeholder="ชื่อลูกค้า / เลข Rudy / Opp / งาน Q-Chang" className="w-full bg-transparent text-[13px] outline-none" />
        </label>
        <button className="rounded-xl bg-indigo-600 px-4 py-2 text-[12.5px] font-bold text-white">ค้นหา</button>
      </form>

      <SectionTitle icon="menu_book" title="คู่มือช่วยขาย" note={items ? `${visible.length} รายการ` : undefined} />
      {cats.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <button onClick={() => setCat(null)} className={chip(!cat)}>ทั้งหมด {visible.length}</button>
          {cats.map((c) => <button key={c.name} onClick={() => setCat(cat === c.name ? null : c.name)} className={chip(cat === c.name)}>{c.name} {c.n}</button>)}
        </div>
      )}
      <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เช่น Truss, Re-Roof, Decaar" className="w-full bg-transparent text-[13px] outline-none" />
      </div>
      {err && <p className="rounded-xl bg-rose-50 p-3 text-[12px] text-rose-700">โหลดคู่มือไม่สำเร็จ: {err}</p>}
      {!items && !err && <p className="py-6 text-center text-[12px] text-slate-400">กำลังโหลด…</p>}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((t, i) => (
          <a key={`${t.no}-${i}`} href={t.url!} target="_blank" rel="noopener noreferrer" className={cn(glass, "flex items-center gap-3 p-3 transition hover:-translate-y-0.5")}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Icon name={KIND_META[t.kind].icon} /></span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[12.5px] font-bold leading-snug text-slate-800">{t.title}</p>
              <p className="truncate text-[11px] text-slate-500">{t.category} · {KIND_META[t.kind].label}</p>
            </div>
          </a>
        ))}
        {items && !list.length && <p className="text-[12px] text-slate-400">ไม่พบคู่มือ</p>}
      </div>
      <p className="mt-2 text-[10.5px] text-slate-400">ทีมแก้รายการใน Google Sheet ได้เลย · บางรายการต้องเข้าระบบ Google ของบริษัท</p>
      <div className="h-4" />
      <BottomNav active="tools" />
    </>
  );
}
