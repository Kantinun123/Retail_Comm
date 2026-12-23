"use client";
/* =============================================================
   น้องเลขา — /app/chat (แทนหน้าสอบถามเดิม) ?q=คำถาม (ส่งให้อัตโนมัติ เช่น จากแจ้งเตือน)
   ตอบด้วยกฎ + ข้อมูลจริงของแต่ละโมดูล (ไม่ใช้ AI ภายนอก):
   ① สรุปงานเช้านี้ (/api/assistant/brief)  ② ค้นลูกค้า (/api/assistant/customer)
   ③ ตัวเลข ผลประโยชน์ / ยอดขาย / เป้า (API เดิม)  ④ ร่างข้อความ  ⑤ ทางลัดแบบฟอร์ม
   ⑥ FAQ (Google Sheet)  ⑦ ตอบไม่ได้ -> บันทึก + ส่งให้ผู้ดูแล
   ============================================================= */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";
import { AssistantAvatar } from "./assistant-avatar";
import { BottomNav } from "./bottom-nav";
import { useSession } from "@/lib/commission/session";
import { cn } from "@/lib/utils";
import {
  fetchAssistantInfo, fetchBrief, fetchUnanswered, logQuestion, matchFaq, searchCustomers, TONE_CLS,
  type BriefItem, type Contact, type CustomerHit, type Faq,
} from "@/lib/commission/assistant-store";
import { fetchCommissionSummary } from "@/lib/commission/commission-product-store";
import { fetchBaSummary } from "@/lib/commission/ba-incentive-store";
import { fetchLhsSummary } from "@/lib/commission/lhs-commission-store";
import { fetchBackMarginSummary } from "@/lib/commission/back-margin-store";
import { fetchProfitShareSummary } from "@/lib/commission/ba-profit-share-store";
import { fetchPdSummary } from "@/lib/commission/lhs-purchase-discount-store";
import { fetchProductSales } from "@/lib/commission/product-sales-store";
import { fetchServiceSalesSummary } from "@/lib/commission/service-sales-store";
import { fetchTargets, pctLabel, tgTotals, type TargetKind } from "@/lib/commission/targets-store";

type ARole = "sales" | "dealer" | "area" | "admin";
interface Answer { text: string; items?: BriefItem[]; node?: React.ReactNode; draft?: string; cta?: { label: string; href: string } }
interface Msg { id: number; from: "me" | "bot"; text: string; ans?: Answer; loading?: boolean }
interface Ctx { role: ARole; repCode: string | null; dealerCode: string | null; me: string; store: string | null; brief: BriefItem[]; faqs: Faq[]; contact: Contact | null; sheetUrl: string | null }

const card = "bg-white rounded-2xl border border-slate-100 shadow-sm";
const grad = "bg-gradient-to-br from-[#d32029] to-[#8f1114]";
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const pTh = (p: string) => `${TH_M[Number(p.slice(5, 7)) - 1]} ${(Number(p.slice(0, 4)) + 543) % 100}`;
const dTh = (d: string) => `${Number(d.slice(8, 10))} ${TH_M[Number(d.slice(5, 7)) - 1]} ${(Number(d.slice(0, 4)) + 543) % 100}`;
const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const thisMonth = () => { const d = new Date(Date.now() + 7 * 3600e3); return d.toISOString().slice(0, 7); };

/** ส่วนที่ซ่อนไว้ก่อน (ผู้ใช้สั่ง 29 พ.ย. 69: เปิดเฉพาะสรุปงานเช้านี้ + FAQ + คำถามที่ตอบไม่ได้) — เปลี่ยนเป็น true เพื่อเปิดคืน */
const FEATURES = { customer: false, numbers: false, forms: false, drafts: false };
const TOPIC_FEATURE: Record<string, keyof typeof FEATURES> = { cust: "customer", money: "numbers", target: "numbers", form: "forms", draft: "drafts" };
const topicOn = (key: string) => !TOPIC_FEATURE[key] || FEATURES[TOPIC_FEATURE[key]];
const TOPICS: Record<ARole, { key: string; label: string; icon: string; qs: string[] }[]> = {
  sales: [
    { key: "today", label: "งานวันนี้", icon: "today", qs: ["วันนี้ต้องทำอะไรก่อน", "Lead ที่ต้องโทร"] },
    { key: "cust", label: "ค้นลูกค้า", icon: "person_search", qs: ["ค้นลูกค้า (พิมพ์ชื่อหรือเบอร์)"] },
    { key: "money", label: "ผลประโยชน์ / ยอด", icon: "payments", qs: ["ผลประโยชน์ของฉันเดือนล่าสุด", "ยอดขายของฉันเดือนนี้"] },
    { key: "form", label: "แบบฟอร์ม", icon: "description", qs: ["ลูกค้าขอคืนภาษีหัก ณ ที่จ่าย", "ลูกค้ายกเลิกงาน ขอคืนเงิน", "ขอ BOQ DECAAR"] },
    { key: "draft", label: "ร่างข้อความ", icon: "edit_note", qs: ["ร่างข้อความทักลูกค้า Lead ใหม่", "ร่างข้อความแจ้งลูกค้าว่าโอนเงินคืนแล้ว"] },
    { key: "faq", label: "ถามทั่วไป", icon: "help", qs: ["รอบจ่ายผลประโยชน์เมื่อไร", "ทำไมยอดยังไม่ขึ้น", "ติดต่อผู้ดูแลระบบ"] },
  ],
  dealer: [
    { key: "today", label: "งานวันนี้", icon: "today", qs: ["วันนี้ร้านต้องดูอะไร", "Lead ที่ยังไม่ได้ติดต่อ"] },
    { key: "cust", label: "ค้นลูกค้า", icon: "person_search", qs: ["ค้นลูกค้า (พิมพ์ชื่อหรือเบอร์)"] },
    { key: "money", label: "ผลประโยชน์ร้าน", icon: "payments", qs: ["ผลประโยชน์ร้านเดือนล่าสุด", "ยอดขายร้านเดือนนี้"] },
    { key: "target", label: "เป้าหมาย", icon: "flag", qs: ["ยอดขายเทียบเป้าเท่าไร"] },
    { key: "faq", label: "ถามทั่วไป", icon: "help", qs: ["รอบจ่ายผลประโยชน์เมื่อไร", "ทำไมยอดยังไม่ขึ้น", "ติดต่อผู้ดูแลระบบ"] },
  ],
  area: [
    { key: "today", label: "งานวันนี้", icon: "today", qs: ["วันนี้ต้องทำอะไรก่อน", "มีอะไรรออนุมัติบ้าง"] },
    { key: "stores", label: "ร้านที่ควรดู", icon: "storefront", qs: ["ร้านไหนน่าห่วง", "ร้านที่ยังไม่ตรวจเดือนนี้"] },
    { key: "cust", label: "ค้นลูกค้า", icon: "person_search", qs: ["ค้นลูกค้า (พิมพ์ชื่อหรือเบอร์)"] },
    { key: "form", label: "แบบฟอร์ม", icon: "description", qs: ["แจ้งเพิ่มพนักงานใหม่"] },
    { key: "faq", label: "ถามทั่วไป", icon: "help", qs: ["ทำไมยอดยังไม่ขึ้น", "ติดต่อผู้ดูแลระบบ"] },
  ],
  admin: [
    { key: "data", label: "สถานะข้อมูล", icon: "cloud_sync", qs: ["ข้อมูลไหน sync ไม่สำเร็จ"] },
    { key: "approve", label: "รออนุมัติ", icon: "task_alt", qs: ["มีอะไรรออนุมัติบ้าง"] },
    { key: "q", label: "คำถามที่ตอบไม่ได้", icon: "help", qs: ["คำถามที่น้องเลขาตอบไม่ได้"] },
    { key: "cust", label: "ค้นลูกค้า", icon: "person_search", qs: ["ค้นลูกค้า (พิมพ์ชื่อหรือเบอร์)"] },
    { key: "money", label: "ตัวเลขทุกร้าน", icon: "payments", qs: ["ยอดขายเทียบเป้าเท่าไร", "ยอดขายเดือนนี้"] },
  ],
};

/* ---------- ทางลัดแบบฟอร์ม ---------- */
interface FormShortcut { title: string; when: string; steps: string[]; docs?: string[]; note?: string; cta: string; href: string }
const FORMS: Record<string, FormShortcut> = {
  wht: {
    title: "ขอคืนภาษีหัก ณ ที่จ่าย (WHT)", when: "ลูกค้านิติบุคคลหักภาษี 3% แต่ชำระเต็มจำนวนมาก่อน",
    steps: ["กรอกคำขอในแอป (เลือกประเภท WHT ไว้ให้แล้ว)", "ส่งเอกสารตัวจริงทางพัสดุ แล้วใส่เลขพัสดุ", "ผู้อนุมัติตามกลุ่มงาน → Finance ตรวจ → บัญชีโอน", "แจ้งลูกค้าเมื่อโอนแล้ว (กด \"แจ้งลูกค้าแล้ว\" ในคำขอ)"],
    docs: ["หนังสือรับรองหัก ณ ที่จ่ายตัวจริง", "หนังสือรับรองบริษัท / ภ.พ.20", "สำเนา Book bank (ชื่อตรงกับเอกสาร, เซ็นรับรอง)", "สลิปโอนเงิน", "ใบเสร็จ CSD"],
    note: "ส่งเอกสารก่อนวันที่ 25 ของเดือน", cta: "เปิดฟอร์มคืนเงิน (WHT)", href: "/app/refund/new?type=wht",
  },
  full: {
    title: "ลูกค้ายกเลิกงาน ขอคืนเงิน", when: "คืนเต็มจำนวน (ยกเลิกทั้งงาน) หรือคืนบางส่วน",
    steps: ["กรอกคำขอในแอป เลือกคืนเต็มจำนวน / คืนบางส่วน", "แนบเอกสารตามประเภทลูกค้า แล้วส่งตัวจริงทางพัสดุ", "ผู้อนุมัติตามกลุ่มงาน → Finance → บัญชีโอน"],
    docs: ["นิติบุคคล: ภ.พ.20 + Book bank (เซ็นรับรอง) + สลิปโอน + ใบเสร็จ", "บุคคลธรรมดา: บัตรประชาชน + Book bank (เซ็นรับรอง) + สลิปโอน + ใบเสร็จ"],
    cta: "เปิดฟอร์มคืนเงิน", href: "/app/refund/new",
  },
  boq: {
    title: "ขอ BOQ สินค้า DECAAR", when: "ลูกค้าต้องการถอดแบบ / 3D ก่อนเสนอราคา",
    steps: ["กรอกข้อมูลลูกค้า + จุดที่ใช้สินค้า (พื้นที่แต่ละจุด)", "แนบรูปหน้างาน / แบบแปลน", "ห้องแบบรับงาน · SLA BOQ 3 วัน / BOQ+3D 5 วันทำการ"],
    cta: "ขอ BOQ ใหม่", href: "/app/boq/new",
  },
  emp: { title: "แจ้งเพิ่มพนักงานใหม่", when: "ร้านมีพนักงานขายเข้าใหม่", steps: ["กรอกข้อมูลพนักงาน + รูป", "Admin ตรวจและอนุมัติ"], cta: "แจ้งเพิ่มพนักงาน", href: "/app/employee-requests" },
};

/* ---------- ตัวเลข (API เดิม) ---------- */
const lastOf = (months: { period: string; amount: number }[]) => [...months].sort((a, b) => (a.period < b.period ? 1 : -1))[0] ?? null;
async function benefitsAnswer(c: Ctx): Promise<Answer> {
  if (c.role === "sales") {
    if (!c.repCode) return { text: "ไม่พบรหัสพนักงานของคุณ ติดต่อผู้ดูแลระบบค่ะ" };
    const [cp, ba, lhs] = await Promise.all([fetchCommissionSummary(null, c.repCode), fetchBaSummary(null, c.repCode), fetchLhsSummary(null, c.repCode)]);
    const rows = [
      { label: "Product Commission", href: "/app/commission-product", m: lastOf(cp.months.map((x) => ({ period: x.period, amount: x.net }))) },
      { label: "BA Commission", href: "/app/ba-incentive", m: lastOf(ba.months.map((x) => ({ period: x.period, amount: x.incentive }))) },
      { label: "LHS Commission", href: "/app/lhs-commission", m: lastOf(lhs.months.map((x) => ({ period: x.period, amount: x.payment }))) },
    ];
    return { text: "ผลประโยชน์ของคุณ เดือนล่าสุดที่มีข้อมูลของแต่ละประเภทค่ะ", node: <AmountList rows={rows} />, cta: { label: "ดูหน้าหลักของฉัน", href: "/app/home-staff" } };
  }
  if (c.role === "area" && !c.dealerCode) return areaPickStore();
  const dc = c.dealerCode;
  const [bm, ps, pd] = await Promise.all([fetchBackMarginSummary(dc), fetchProfitShareSummary(dc), fetchPdSummary(dc)]);
  const rows = [
    { label: "Back Margin", href: "/app/back-margin", m: lastOf(bm.months.map((x) => ({ period: x.period, amount: x.payoutTotal ?? x.lineTotal }))) },
    { label: "LHS Channel Discount", href: "/app/lhs-purchase-discount", m: lastOf(pd.months.map((x) => ({ period: x.period, amount: x.discount }))) },
    { label: "BA Profit Share", href: "/app/ba-profit-share", m: lastOf(ps.months.map((x) => ({ period: x.period, amount: x.profitShare }))) },
  ].filter((r) => r.m);
  return { text: `ผลประโยชน์${dc ? "ของร้าน" : "รวมทุกร้าน"} เดือนล่าสุดที่มีข้อมูลค่ะ`, node: <AmountList rows={rows} />, cta: { label: "ดูหน้าหลักร้าน", href: "/app/home" } };
}
async function salesAnswer(c: Ctx): Promise<Answer> {
  if (c.role === "area" && !c.dealerCode) return areaPickStore();
  const rep = c.role === "sales" ? c.repCode : null;
  const dc = c.role === "sales" ? null : c.dealerCode;
  const [prod, rudy, ba] = await Promise.all([fetchProductSales({ dealerCode: dc, repCode: rep, lite: true }), fetchServiceSalesSummary(dc, "rudy", rep), fetchServiceSalesSummary(dc, "ba", rep)]);
  const m = thisMonth(), y = m.slice(0, 4);
  const sum = (ms: { period: string; amount: number }[] | undefined, f: (p: string) => boolean) => (ms ?? []).filter((x) => f(x.period)).reduce((a, x) => a + x.amount, 0);
  const rows = [
    { label: "ยอดขายสินค้า (DI / Odoo)", href: "/app/product-sales", ms: prod?.months },
    { label: "ยอดขาย LHS/Rudy (รวม VAT)", href: "/app/service-sales/lhs", ms: rudy.ok ? rudy.months : [] },
    { label: "ยอดขาย BA (gmv)", href: "/app/service-sales/ba", ms: ba.ok ? ba.months : [] },
  ].map((r) => ({ label: r.label, href: r.href, month: sum(r.ms, (p) => p === m), ytd: sum(r.ms, (p) => p.startsWith(y)) }));
  return {
    text: `ยอดขาย${c.role === "sales" ? "ของคุณ" : dc ? "ของร้าน" : "ทุกร้าน"} ${pTh(m)} (เดือนนี้ถึงวันที่ข้อมูลล่าสุด) และสะสมปี ${Number(y) + 543}`,
    node: (
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-[12px]">
        {rows.map((r) => (
          <li key={r.label}><Link href={r.href} className="flex items-center gap-2 px-3 py-2 hover:bg-red-50"><span className="flex-1 min-w-0 truncate font-semibold text-slate-800">{r.label}</span><span className="text-right"><b className="tnum block text-slate-900">{baht(r.month)}</b><span className="tnum text-[10.5px] text-slate-500">ปีนี้ {baht(r.ytd)}</span></span></Link></li>
        ))}
      </ul>
    ),
  };
}
async function targetAnswer(c: Ctx): Promise<Answer> {
  if (c.role === "sales") return { text: "ตอนนี้ยังไม่มีเป้ารายคนค่ะ เป้ามีเฉพาะระดับร้าน ถามยอดขายของคุณได้ด้วยคำว่า \"ยอดขายของฉันเดือนนี้\"" };
  if (c.role === "area" && !c.dealerCode) return areaPickStore();
  const y = thisMonth().slice(0, 4), cur = thisMonth();
  const kinds: { kind: TargetKind; label: string; href: string }[] = [
    { kind: "service_sales", label: "ยอดขายงานบริการ", href: "/app/service-sales" },
    { kind: "product_sales", label: "ยอดขายสินค้า", href: "/app/product-sales" },
    { kind: "design_intake", label: "แบบรับเข้า", href: "/app/design-intake" },
  ];
  const res = await Promise.all(kinds.map((k) => fetchTargets(k.kind, c.dealerCode, y)));
  const rows = kinds.map((k, i) => ({ ...k, t: res[i].ok && res[i].hasTarget ? tgTotals(res[i].months, (p) => p < cur) : null })).filter((r) => r.t && r.t.target > 0);
  if (!rows.length) return { text: "ยังไม่มีข้อมูลเป้าของปีนี้ค่ะ" };
  return {
    text: `เทียบเป้า สะสมปี ${Number(y) + 543} ถึงเดือนที่ครบล่าสุด${c.dealerCode ? "" : " (ทุกร้าน)"} ค่ะ`,
    node: (
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-[12px]">
        {rows.map((r) => (
          <li key={r.kind}><Link href={r.href} className="flex items-center gap-2 px-3 py-2 hover:bg-red-50"><span className="flex-1 min-w-0"><b className="block text-slate-800">{r.label}</b><span className="tnum text-[10.5px] text-slate-500">ทำได้ {r.kind === "design_intake" ? `${Math.round(r.t!.actual)} แบบ` : baht(r.t!.actual)} / เป้า {r.kind === "design_intake" ? `${Math.round(r.t!.target)} แบบ` : baht(r.t!.target)}</span></span><b className={cn("tnum text-[15px]", (r.t!.pct ?? 0) >= 1 ? "text-emerald-700" : (r.t!.pct ?? 0) >= 0.8 ? "text-emerald-600" : (r.t!.pct ?? 0) >= 0.5 ? "text-amber-700" : "text-[#d32029]")}>{pctLabel(r.t!.pct)}</b></Link></li>
        ))}
      </ul>
    ),
  };
}
const areaPickStore = (): Answer => ({ text: "ตัวเลขของร้านต้องเลือกร้านก่อนค่ะ เปิดร้านที่ดูแล แล้วกด \"ดูข้อมูลร้าน\" จากนั้นกลับมาถามน้องเลขาได้เลย", cta: { label: "ร้านที่ดูแล", href: "/app/stores" } });

/* ---------- ร่างข้อความ ---------- */
const leadDraft = (c: Ctx, customer?: string | null, topic?: string | null) =>
  `สวัสดีครับ/ค่ะ คุณ${customer ?? "[ชื่อลูกค้า]"} ${c.me}${c.store ? ` จาก${c.store}` : ""} ได้รับข้อมูลว่าคุณสนใจ${topic ? ` ${topic}` : "สินค้าและบริการของ SCG"} สะดวกให้โทรกลับเพื่อแนะนำรายละเอียด และนัดดูหน้างานช่วงไหนดีครับ/คะ`;
const refundDraft = (c: Ctx) =>
  `เรียนคุณ[ชื่อลูกค้า] บริษัทได้โอนเงินคืนจำนวน ฿[ยอดเงิน] เข้าบัญชีของคุณแล้วเมื่อวันที่ [วันที่โอน] (คำขอ [เลขคำขอ]) รบกวนตรวจสอบยอดเงิน หากมีข้อสงสัยติดต่อ${c.me}ได้เลยครับ/ค่ะ`;

/* ---------- ตอบคำถาม ---------- */
async function answerOf(c: Ctx, q: string, onDraft: (customer: CustomerHit) => void): Promise<Answer> {
  const has = (...k: string[]) => k.some((x) => q.toLowerCase().includes(x.toLowerCase()));
  const b = c.brief;
  const pick = (keys: string[]) => b.filter((i) => keys.some((k) => i.key.startsWith(k)));
  if (c.role === "admin" && has("ตอบไม่ได้")) return { text: "คำถามที่ยังไม่มีคำตอบ 30 วันล่าสุดค่ะ เพิ่มคำตอบใน Google Sheet แล้วน้องเลขาจะตอบได้ภายใน 10 นาที", node: <UnansweredPanel sheetUrl={c.sheetUrl} /> };
  // คำถามที่ตรงกับ FAQ ทุกตัวอักษร (เช่น กดปุ่มคำถาม) ตอบจาก FAQ ก่อน
  const exact = c.faqs.find((f) => f.q.replace(/\s+/g, "") === q.replace(/\s+/g, "") && (!f.roles || f.roles.includes(c.role)));
  if (exact) return exact.a === "__contact__" ? { text: "ติดต่อผู้ดูแลระบบได้ที่นี่ค่ะ", node: <ContactCard c={c.contact} /> } : { text: exact.a, cta: exact.href && exact.cta ? { label: exact.cta, href: exact.href } : undefined };
  // ค้นลูกค้า: มีเบอร์ 4 หลักขึ้นไป หรือขึ้นต้นด้วย ค้น / ลูกค้า
  const digitsN = q.replace(/\D/g, "").length;
  if (FEATURES.customer && (digitsN >= 4 || /^(ค้น|หา|ลูกค้า|ประวัติ)/.test(q.trim()))) {
    const term = q.replace(/ค้นหา|ค้น|หา|ประวัติ|ลูกค้า|ชื่อ|เบอร์|โทร|\(.*?\)/g, " ").trim();
    if (term.replace(/\D/g, "").length < 4 && term.length < 2) return { text: "พิมพ์ชื่อลูกค้า (อย่างน้อย 2 ตัวอักษร) หรือเบอร์ (อย่างน้อย 4 หลัก) ได้เลยค่ะ เช่น \"สมชาย\" หรือ \"0812345678\"" };
    const r = await searchCustomers(term);
    if (!r) return { text: "ค้นลูกค้าไม่สำเร็จค่ะ ลองใหม่อีกครั้ง" };
    if (!r.hits.length) return { text: `ไม่พบลูกค้า "${term}" ในขอบเขตของคุณค่ะ (ค้นจาก Lead CRM, BOQ, คำขอคืนเงิน และกลุ่ม Line)` };
    return { text: `พบลูกค้า ${r.hits.length}${r.truncated ? "+" : ""} ราย ค่ะ`, node: <div className="space-y-2">{r.hits.map((h, i) => <CustomerCard key={i} h={h} onDraft={c.role === "sales" || c.role === "dealer" ? () => onDraft(h) : undefined} />)}</div> };
  }
  // ทางลัดแบบฟอร์ม
  if (FEATURES.forms) {
  if (c.role === "sales" && has("ภาษีหัก", "wht", "หัก ณ ที่จ่าย")) return { text: "ขอคืนภาษีหัก ณ ที่จ่าย ทำตามนี้ค่ะ", node: <FormCard f={FORMS.wht} /> };
  if (c.role === "sales" && has("ยกเลิกงาน", "ขอคืนเงิน", "คืนเงินลูกค้า") && !has("ร่าง", "โอน")) return { text: "ลูกค้ายกเลิกงาน ขอคืนเงิน ทำตามนี้ค่ะ", node: <FormCard f={FORMS.full} /> };
  if (c.role === "sales" && has("boq", "ถอดแบบ") && !has("ค้าง")) return { text: "ขอ BOQ สินค้า DECAAR ทำตามนี้ค่ะ", node: <FormCard f={FORMS.boq} /> };
  if ((c.role === "area" || c.role === "admin") && has("เพิ่มพนักงาน", "พนักงานใหม่")) return { text: "แจ้งเพิ่มพนักงานใหม่ ทำตามนี้ค่ะ", node: <FormCard f={FORMS.emp} /> };
  }
  // ร่างข้อความ
  if (FEATURES.drafts && has("ร่าง")) return has("โอน", "คืนเงิน") ? { text: "ร่างข้อความแจ้งลูกค้าให้แล้วค่ะ แก้ส่วนใน [ ] ก่อนส่ง (ดูยอดและวันที่โอนในคำขอคืนเงิน)", draft: refundDraft(c) } : { text: "ร่างข้อความทักลูกค้า Lead ใหม่ให้แล้วค่ะ ค้นชื่อลูกค้าก่อนแล้วกด \"ร่างข้อความ\" ในการ์ดลูกค้า ระบบจะใส่ชื่อและเรื่องที่สนใจให้", draft: leadDraft(c) };
  // จากสรุปงาน
  if (has("sync", "อัปเดตล่าสุด", "ข้อมูลไหน")) { const it = pick(["sync"]); return it.length ? { text: "งาน sync ที่รอบล่าสุดไม่สำเร็จค่ะ", items: it } : { text: "sync ทุกงานรอบล่าสุดสำเร็จค่ะ ✓", cta: { label: "ศูนย์ข้อมูล", href: "/app/data-center" } }; }
  if (has("รออนุมัติ", "อนุมัติ")) { const it = pick(["refund-approve", "accounts", "emp-req"]); return it.length ? { text: "รายการที่รออนุมัติค่ะ", items: it } : { text: "ตอนนี้ไม่มีรายการรออนุมัติค่ะ ✓" }; }
  if (has("น่าห่วง", "ยังไม่ตรวจ", "ร้านไหน")) { const it = pick(["eval-missing", "lead-stores"]); return it.length ? { text: "ร้านที่ควรดูก่อนค่ะ", items: it } : { text: "ร้านที่ดูแลไม่มีเรื่องค้างค่ะ ✓" }; }
  if (has("lead", "ลีด", "ต้องโทร", "ยังไม่ได้ติดต่อ")) { const it = pick(["lead"]); return it.length ? { text: "Lead ที่ต้องติดต่อค่ะ กดเพื่อเปิดรายชื่อพร้อมเบอร์ลูกค้า", items: it } : { text: "ไม่มี Lead ค้างค่ะ ✓", cta: { label: "ติดตาม Lead Online", href: "/app/leads" } }; }
  // ตัวเลข
  if (FEATURES.numbers && has("ผลประโยชน์", "ค่าคอม", "คอมมิชชัน", "ได้เงิน")) return benefitsAnswer(c);
  if (FEATURES.numbers && has("เป้า")) return targetAnswer(c);
  if (FEATURES.numbers && has("ยอดขาย", "ยอด")) return salesAnswer(c);
  if (has("วันนี้", "ทำอะไร", "ดูอะไร", "งานค้าง")) {
    const it = [...b.filter((i) => i.urgent), ...b.filter((i) => !i.urgent)].slice(0, 4);
    return it.length ? { text: `เริ่มจาก ${it.length} เรื่องนี้ก่อนค่ะ`, items: it } : { text: "วันนี้ไม่มีงานค้างค่ะ ✓" };
  }
  // FAQ
  const f = matchFaq(c.faqs, q, c.role);
  if (f) return f.a === "__contact__" ? { text: "ติดต่อผู้ดูแลระบบได้ที่นี่ค่ะ", node: <ContactCard c={c.contact} /> } : { text: f.a, cta: f.href && f.cta ? { label: f.cta, href: f.href } : undefined };
  // ตอบไม่ได้ -> บันทึกไว้ให้ admin
  void logQuestion(q, false);
  return { text: "ขอโทษค่ะ น้องเลขายังตอบเรื่องนี้ไม่ได้ บันทึกคำถามไว้ให้ผู้ดูแลเพิ่มคำตอบแล้ว ถ้าต้องการคำตอบตอนนี้ กดส่งคำถามให้ผู้ดูแล หรือโทรได้เลยค่ะ", node: <ContactCard c={c.contact} ask={q} /> };
}

/* ---------- หน้า ---------- */
export function AssistantScreen() {
  const { session, ready } = useSession();
  const sp = useSearchParams();
  const auto = useRef(sp.get("q"));
  const [brief, setBrief] = useState<BriefItem[] | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [info, setInfo] = useState<{ faqs: Faq[]; contact: Contact | null; sheetUrl: string | null }>({ faqs: [], contact: null, sheetUrl: null });
  const [msgs, setMsgs] = useState<Msg[]>([{ id: 1, from: "bot", text: "สวัสดีค่ะ น้องเลขาสรุปงานเช้านี้ไว้ด้านบนแล้ว ถามเรื่องงานวันนี้ หรือคำถามทั่วไปได้เลยค่ะ ถ้าน้องเลขายังตอบไม่ได้ จะส่งคำถามถึงผู้ดูแลระบบให้" }]);
  const [text, setText] = useState("");
  const [topic, setTopic] = useState<string | null>(null);
  const [briefOpen, setBriefOpen] = useState(true);
  const nextId = useRef(10);
  const endRef = useRef<HTMLDivElement>(null);
  const role: ARole = !session ? "dealer" : session.isAdmin ? "admin" : session.isArea ? "area" : session.isSales ? "sales" : "dealer";
  const buildCtx = (b: BriefItem[] | null, i: { faqs: Faq[]; contact: Contact | null; sheetUrl: string | null }): Ctx | null =>
    session
      ? {
          role,
          repCode: session.repCode ?? null,
          dealerCode: role === "admin" ? session.storeFilter : role === "area" ? session.areaViewDealer : role === "dealer" ? session.dealer.code : null,
          me: (role === "dealer" ? session.dealer?.name : role === "sales" ? session.repName : role === "area" ? session.areaName : session.me?.name) || session.me?.name || "",
          store: role === "sales" || role === "dealer" ? session.dealer?.name ?? null : null,
          brief: b ?? [],
          faqs: i.faqs,
          contact: i.contact,
          sheetUrl: i.sheetUrl,
        }
      : null;
  const ctx = buildCtx(brief, info);

  function push(m: Omit<Msg, "id">) {
    const id = nextId.current++;
    setMsgs((x) => [...x, { ...m, id }]);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
    return id;
  }
  function draftFor(h: CustomerHit) {
    const c = ctx;
    if (!c) return;
    push({ from: "bot", text: `ร่างข้อความถึงคุณ${h.name}ให้แล้วค่ะ แก้ไขได้ก่อนส่ง`, ans: { text: "", draft: leadDraft(c, h.name, h.topic) } });
  }
  function send(q: string, c: Ctx | null = ctx) {
    const t = q.trim();
    if (!t || !c) return;
    setText("");
    setTopic(null);
    push({ from: "me", text: t });
    const id = push({ from: "bot", text: "", loading: true });
    answerOf(c, t, draftFor)
      .catch(() => ({ text: "เกิดข้อผิดพลาด ลองใหม่อีกครั้งค่ะ" }) as Answer)
      .then((a) => {
        setMsgs((x) => x.map((m) => (m.id === id ? { ...m, loading: false, text: a.text, ans: a } : m)));
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
      });
  }
  useEffect(() => {
    if (!ready || !session) return;
    let cancelled = false;
    Promise.all([fetchBrief(), fetchAssistantInfo()]).then(([b, i]) => {
      if (cancelled) return;
      setBrief(b?.items ?? []);
      setToday(b?.today ?? null);
      if (i) setInfo({ faqs: i.faqs, contact: i.contact, sheetUrl: i.faqSheetUrl });
      // ?q= จากแจ้งเตือน: ส่งหลังโหลดสรุปงานเสร็จ (ใช้ข้อมูลล่าสุด)
      const q = auto.current;
      auto.current = null;
      if (q) send(q, buildCtx(b?.items ?? [], { faqs: i?.faqs ?? [], contact: i?.contact ?? null, sheetUrl: i?.faqSheetUrl ?? null }));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวเมื่อ session พร้อม
  }, [ready, !!session]);

  if (!ready || !session) return null;
  const topics = TOPICS[role].filter((t) => topicOn(t.key));
  const activeTopic = topics.find((t) => t.key === topic);
  const pickQ = (q: string) => (q.includes("(พิมพ์") ? (setText("ค้นลูกค้า "), setTopic(null)) : send(q));
  const who = ctx?.me;

  return (
    <>
      <header className="flex items-center gap-2.5 py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <AssistantAvatar size={44} shape="tile" />
        <div className="min-w-0">
          <p className="font-bold text-[15.5px] text-[#231313] leading-tight">น้องเลขา</p>
          <p className="text-[11px] text-slate-500 truncate">ผู้ช่วยประจำวัน{who ? ` ของ${who}` : ""}</p>
        </div>
      </header>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 lg:items-start">
        <div className="space-y-3 pb-44 lg:pb-24">
          <div className="lg:hidden"><BriefCard items={brief} today={today} open={briefOpen} onToggle={() => setBriefOpen(!briefOpen)} /></div>
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
              {m.from === "bot" && <AssistantAvatar size={32} className="mr-2 mt-0.5 border border-rose-200" />}
              <div className={cn("px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm whitespace-pre-line", m.ans?.node || m.ans?.items || m.ans?.draft ? "w-full max-w-[92%]" : "max-w-[80%]", m.from === "me" ? "bg-gradient-to-br from-[#d32029] to-[#c01f27] text-white rounded-2xl rounded-br-md" : "bg-white text-slate-700 border border-slate-100 rounded-2xl rounded-bl-md")}>
                {m.loading ? <span className="inline-flex gap-1 py-1">{[0, 1, 2].map((i) => <span key={i} className="w-1.5 h-1.5 rounded-full bg-slate-300 animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />)}</span> : m.text}
                {m.ans?.items && <ul className="mt-2 space-y-1.5">{m.ans.items.map((it) => <li key={it.key}><BriefRow it={it} /></li>)}</ul>}
                {m.ans?.node && <div className="mt-2.5">{m.ans.node}</div>}
                {m.ans?.draft && <DraftBox text={m.ans.draft} />}
                {m.ans?.cta && (/^(https?:|\/api\/)/.test(m.ans.cta.href)
            ? <a href={m.ans.cta.href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 rounded-xl bg-red-50 px-3 py-1.5 text-[12px] font-bold text-[#d32029]">{m.ans.cta.label}<Icon name="open_in_new" style={{ fontSize: 15 }} /></a>
            : <Link href={m.ans.cta.href} className="mt-2 inline-flex items-center gap-1 rounded-xl bg-red-50 px-3 py-1.5 text-[12px] font-bold text-[#d32029]">{m.ans.cta.label}<Icon name="chevron_right" style={{ fontSize: 16 }} /></Link>)}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <aside className="hidden lg:block space-y-3 lg:sticky lg:top-16">
          <BriefCard items={brief} today={today} open onToggle={() => {}} fixed />
          <section className={cn(card, "p-3")}>
            <p className="text-[12.5px] font-bold text-slate-800 mb-2">ถามน้องเลขา</p>
            <div className="space-y-2.5">
              {topics.map((t) => (
                <div key={t.key}>
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1"><Icon name={t.icon} style={{ fontSize: 14 }} />{t.label}</p>
                  <div className="flex flex-wrap gap-1.5">{t.qs.map((q) => <button key={q} type="button" onClick={() => pickQ(q)} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:border-[#d32029] hover:text-[#a11119]">{q}</button>)}</div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
      <div className="fixed bottom-16 lg:bottom-0 inset-x-0 lg:left-60 z-20 bg-[#f7f4f4]/95 backdrop-blur border-t border-slate-200">
        <div className="max-w-md md:max-w-2xl lg:max-w-6xl mx-auto px-4 py-2 space-y-2">
          <div className="lg:hidden flex gap-1.5 overflow-x-auto pb-0.5">
            {topics.map((t) => <button key={t.key} type="button" onClick={() => setTopic(topic === t.key ? null : t.key)} className={cn("shrink-0 flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold", topic === t.key ? "bg-[#d32029] border-[#d32029] text-white" : "bg-white border-slate-200 text-slate-700")}><Icon name={t.icon} style={{ fontSize: 14 }} />{t.label}</button>)}
          </div>
          {activeTopic && <ul className="lg:hidden rounded-2xl border border-slate-200 bg-white p-1.5">{activeTopic.qs.map((q) => <li key={q}><button type="button" onClick={() => pickQ(q)} className="w-full rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-slate-700 hover:bg-red-50">{q}</button></li>)}</ul>}
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-center gap-2 lg:pr-[380px]">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="ถามน้องเลขา…" className="flex-1 min-w-0 bg-white text-[14px] rounded-full px-4 py-2.5 border border-slate-200 focus:border-[#d32029] focus:ring-2 focus:ring-[#d32029]/15 focus:outline-none" />
            <button type="submit" aria-label="ส่ง" disabled={!text.trim()} className={cn("w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 disabled:opacity-40", grad)}><Icon name="send" className="text-xl" /></button>
          </form>
        </div>
      </div>
      <BottomNav active="chat" />
    </>
  );
}

/* ---------- ชิ้นส่วน ---------- */
function BriefCard({ items, today, open, onToggle, fixed }: { items: BriefItem[] | null; today: string | null; open: boolean; onToggle: () => void; fixed?: boolean }) {
  const urgent = (items ?? []).filter((i) => i.urgent).length;
 return (
    <section className={cn(card, "p-3")}>
      <button type="button" onClick={onToggle} disabled={fixed} className="w-full flex items-center gap-2 text-left">
        <Icon name="wb_sunny" className="text-amber-500" style={{ fontSize: 20 }} />
        <span className="flex-1 min-w-0">
          <b className="text-[13.5px] text-slate-900">สรุปงานเช้านี้</b>
          <span className="block text-[10.5px] text-slate-500">{today ? `${dTh(today)} · ` : ""}{items === null ? "กำลังโหลด…" : `${items.length} เรื่อง${urgent ? ` · ด่วน ${urgent}` : ""}`}</span>
        </span>
        {!fixed && <Icon name={open ? "expand_less" : "expand_more"} className="text-slate-400" />}
      </button>
      {open && items === null && <div className="mt-2 h-16 rounded-xl bg-slate-50 animate-pulse" />}
      {open && items?.length === 0 && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] font-semibold text-emerald-700">ไม่มีงานค้างวันนี้ ✓</p>}
      {open && !!items?.length && <ul className="mt-2 space-y-1.5">{items.map((it) => <li key={it.key}><BriefRow it={it} /></li>)}</ul>}
    </section>
  );
}
function BriefRow({ it }: { it: BriefItem }) {
  return (
    <Link href={it.href} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-2.5 py-2 hover:bg-red-50 transition">
      <span className={cn("w-8 h-8 rounded-xl flex items-center justify-center shrink-0", TONE_CLS[it.tone])}><Icon name={it.icon} style={{ fontSize: 17 }} /></span>
      <span className="flex-1 min-w-0"><b className="block text-[12.5px] text-slate-800 truncate">{it.title}</b>{it.sub && <span className="block text-[10.5px] text-slate-500 truncate">{it.sub}</span>}</span>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-bold tnum", TONE_CLS[it.tone])}>{it.count}</span>
      <Icon name="chevron_right" className="text-slate-300 shrink-0" style={{ fontSize: 18 }} />
    </Link>
  );
}
function AmountList({ rows }: { rows: { label: string; href: string; m: { period: string; amount: number } | null }[] }) {
  if (!rows.length) return <p className="rounded-xl bg-slate-50 p-3 text-[12px] text-slate-500">ยังไม่มีข้อมูลผลประโยชน์</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-[12px]">
      {rows.map((r) => (
        <li key={r.label}><Link href={r.href} className="flex items-center gap-2 px-3 py-2 hover:bg-red-50"><span className="flex-1 min-w-0"><b className="block truncate text-slate-800">{r.label}</b><span className="text-[10.5px] text-slate-500">{r.m ? `เดือน ${pTh(r.m.period)}` : "ยังไม่มีข้อมูล"}</span></span><b className={cn("tnum", r.m && r.m.amount ? "text-[#a11119]" : "text-slate-400")}>{r.m ? baht(r.m.amount) : "-"}</b></Link></li>
      ))}
    </ul>
  );
}
function CustomerCard({ h, onDraft }: { h: CustomerHit; onDraft?: () => void }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[12px]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><b className="block text-[14px] text-slate-900 break-words">{h.name}</b><p className="text-[11px] text-slate-500">{[h.area, h.store].filter(Boolean).join(" · ") || "-"}</p></div>
        {h.phone && <a href={`tel:${h.phone.replace(/[^0-9+]/g, "")}`} className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white flex items-center gap-1"><Icon name="call" style={{ fontSize: 15 }} />{h.phone}</a>}
      </div>
      <ul className="mt-2 space-y-1.5">
        {h.rows.map((r, i) => {
          const body = (
            <>
              <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", TONE_CLS[r.tone])}><Icon name={r.icon} style={{ fontSize: 15 }} /></span>
              <span className="flex-1 min-w-0">
                <b className="block truncate text-slate-800">{r.label}</b>
                <span className="block truncate text-[10.5px] text-slate-500">{r.detail}</span>
                <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-bold", TONE_CLS[r.tone])}>{r.status}</span>
              </span>
            </>
          );
          return <li key={i}>{r.href ? <Link href={r.href} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2 hover:bg-red-50">{body}<Icon name="chevron_right" className="text-slate-300 shrink-0" style={{ fontSize: 18 }} /></Link> : <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2">{body}</div>}</li>;
        })}
      </ul>
      {onDraft && <button type="button" onClick={onDraft} className="mt-2 w-full rounded-xl border border-violet-200 bg-violet-50 py-2 text-[12px] font-bold text-violet-700 flex items-center justify-center gap-1"><Icon name="edit_note" style={{ fontSize: 16 }} />ร่างข้อความทักลูกค้า</button>}
    </div>
  );
}
function DraftBox({ text }: { text: string }) {
  const [v, setV] = useState(text);
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 rounded-xl bg-violet-50 p-2.5">
      <textarea value={v} onChange={(e) => setV(e.target.value)} rows={5} className="w-full resize-y rounded-lg border border-violet-100 bg-white p-2 text-[12.5px] text-slate-700" />
      <div className="mt-1.5 flex gap-1.5">
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(v); setCopied(true); }} className="rounded-lg bg-violet-600 px-3 py-1.5 text-[11.5px] font-bold text-white">{copied ? "คัดลอกแล้ว ✓" : "คัดลอก"}</button>
        <a href={`https://line.me/R/share?text=${encodeURIComponent(v)}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#06c755] px-3 py-1.5 text-[11.5px] font-bold text-white">ส่งทาง LINE</a>
      </div>
    </div>
  );
}
function FormCard({ f }: { f: FormShortcut }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[12px]">
      <b className="text-[13px] text-slate-900">{f.title}</b>
      <p className="text-[11px] text-slate-500">ใช้เมื่อ: {f.when}</p>
      <ol className="mt-2 space-y-1">{f.steps.map((s, i) => <li key={s} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-red-50 text-[10.5px] font-bold text-[#d32029]">{i + 1}</span><span className="text-slate-700">{s}</span></li>)}</ol>
      {f.docs && <div className="mt-2 rounded-xl bg-amber-50 p-2.5"><p className="text-[11px] font-bold text-amber-900 mb-1">เอกสารที่ต้องใช้</p><ul className="list-disc pl-4 text-[11.5px] text-slate-700 space-y-0.5">{f.docs.map((d) => <li key={d}>{d}</li>)}</ul></div>}
      {f.note && <p className="mt-1.5 text-[11px] font-semibold text-red-600">{f.note}</p>}
      <Link href={f.href} className={cn("mt-2.5 w-full rounded-xl py-2.5 text-[13px] font-bold text-white flex items-center justify-center gap-1.5", grad)}><Icon name="edit_document" style={{ fontSize: 17 }} />{f.cta}</Link>
    </div>
  );
}
function ContactCard({ c, ask }: { c: Contact | null; ask?: string }) {
  const [sent, setSent] = useState<"idle" | "sending" | "done" | "fail">("idle");
  if (!c) return null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[12px]">
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center shrink-0"><Icon name="support_agent" className="text-slate-600" /></div>
        <div className="min-w-0"><b className="block text-[13px] text-slate-900">{c.name}</b><span className="text-[11px] text-slate-500">{c.role}</span></div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`} className="rounded-xl bg-emerald-600 py-2 text-[12px] font-bold text-white flex items-center justify-center gap-1"><Icon name="call" style={{ fontSize: 15 }} />{c.phone}</a>
        <a href={`mailto:${c.email}`} className="rounded-xl border border-slate-200 py-2 text-[12px] font-bold text-slate-700 flex items-center justify-center gap-1"><Icon name="mail" style={{ fontSize: 15 }} />อีเมล</a>
      </div>
      {ask && (
        <button type="button" disabled={sent === "sending" || sent === "done"} onClick={() => { setSent("sending"); logQuestion(ask, true).then((ok) => setSent(ok ? "done" : "fail")); }} className={cn("mt-1.5 w-full rounded-xl py-2 text-[12px] font-bold flex items-center justify-center gap-1", sent === "done" ? "bg-slate-100 text-slate-500" : "bg-red-50 text-[#d32029]")}>
          <Icon name={sent === "done" ? "check_circle" : "forward_to_inbox"} style={{ fontSize: 15 }} />
          {sent === "done" ? "ส่งคำถามให้ผู้ดูแลแล้ว" : sent === "sending" ? "กำลังส่ง…" : sent === "fail" ? "ส่งไม่สำเร็จ ลองอีกครั้ง" : "ส่งคำถามนี้ให้ผู้ดูแล"}
        </button>
      )}
    </div>
  );
}
const ROLE_TH: Record<string, string> = { sales: "พนักงานขาย", dealer: "ร้านค้า", area: "Area/Coach", admin: "Admin", other: "อื่น ๆ" };
function UnansweredPanel({ sheetUrl }: { sheetUrl: string | null }) {
  const [rows, setRows] = useState<{ q: string; n: number; roles: string[]; last: string; sent: number }[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchUnanswered().then((r) => !cancelled && setRows(r?.rows ?? []));
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 text-[12px]">
      {rows === null ? <div className="h-16 rounded-xl bg-slate-50 animate-pulse" /> : rows.length === 0 ? <p className="text-slate-500">ยังไม่มีคำถามที่ตอบไม่ได้ ✓</p> : (
        <ul className="divide-y divide-slate-50">
          {rows.map((u) => (
            <li key={u.q} className="py-1.5 flex items-center gap-2">
              <span className="flex-1 min-w-0"><b className="block text-slate-800 break-words">{u.q}</b><span className="text-[10.5px] text-slate-500">{u.roles.map((r) => ROLE_TH[r] ?? r).join(", ")} · ล่าสุด {dTh(u.last.slice(0, 10))}{u.sent ? ` · ส่งถึงคุณ ${u.sent}` : ""}</span></span>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">{u.n} ครั้ง</span>
            </li>
          ))}
        </ul>
      )}
      {sheetUrl ? (
        <a href={sheetUrl} target="_blank" rel="noopener noreferrer" className="mt-2 w-full rounded-xl border border-slate-200 py-2 text-[12px] font-bold text-slate-700 flex items-center justify-center gap-1"><Icon name="table_view" style={{ fontSize: 15 }} />เปิด Google Sheet คำตอบ</a>
      ) : (
        <p className="mt-2 rounded-xl bg-amber-50 p-2 text-[11px] text-amber-900">ยังไม่ได้เชื่อม Google Sheet คำตอบ (ตั้ง ASSISTANT_FAQ_GSHEET_ID) — ตอนนี้ใช้คำตอบชุดเริ่มต้น</p>
      )}
    </div>
  );
}
