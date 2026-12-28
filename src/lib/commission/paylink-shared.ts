/* ขอลิงก์ชำระเงิน Sfinpay — ค่าคงที่ + คำนวณยอด (ใช้ร่วม client / server) */
export const SFINPAY_QUICK_PAY = "https://admin.sfinpay.com/admin/quick-pay";
/** ลิงก์ Sfinpay หมดอายุ (วัน) นับจาก Sale Admin ส่งลิงก์ */
export const LINK_DAYS = 7;
/** วันหมดอายุที่ Sale Admin คีย์: ไกลสุดจากวันนี้ (วัน) — เกินนี้ถือว่าคีย์ผิด */
export const MAX_EXPIRY_DAYS = 90;
/** เกินกี่วันให้เตือน (ไม่บล็อก) */
export const WARN_EXPIRY_DAYS = 30;

/** วันที่ YYYY-MM-DD ตามเวลาไทย */
export const bkkDate = (ms: number = Date.now()) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
/** ค่าตั้งต้นวันหมดอายุ = วันนี้ + LINK_DAYS (เวลาไทย) */
export const defaultExpiry = (ms: number = Date.now()) => bkkDate(ms + LINK_DAYS * 86400000);
/** วันหมดอายุ (วันที่) -> เวลาสิ้นวันตามเวลาไทย เป็น ISO */
export const expiryEndIso = (day: string) => new Date(`${day}T23:59:59+07:00`).toISOString();
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/** ตรวจวันหมดอายุของลิงก์: error = บล็อก (ใช้ทั้ง client/server) ; warns = เตือนให้ยืนยัน (client) */
export function checkExpiry(day: string, dueDate: string | null | undefined, nowMs: number = Date.now()): { error: string | null; warns: string[] } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return { error: "กรุณาเลือกวันหมดอายุของลิงก์", warns: [] };
  const diff = dayDiff(day, bkkDate(nowMs));
  if (diff < 0) return { error: "วันหมดอายุเป็นวันที่ผ่านมาแล้ว", warns: [] };
  if (diff > MAX_EXPIRY_DAYS) return { error: `วันหมดอายุไกลเกิน ${MAX_EXPIRY_DAYS} วัน ตรวจวันที่ในหน้า Sfinpay อีกครั้ง`, warns: [] };
  const warns: string[] = [];
  if (diff > WARN_EXPIRY_DAYS) warns.push(`วันหมดอายุอยู่ห่างจากวันนี้ ${diff} วัน (ปกติราว ${LINK_DAYS} วัน)`);
  if (dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dayDiff(day, dueDate) < 0) warns.push("ลิงก์จะหมดอายุก่อนวันที่ลูกค้าต้องชำระ (ชำระภายในวันที่)");
  return { error: null, warns };
}
/** เตือน (ไม่บล็อก) ถ้าลิงก์ไม่ใช่โดเมน sfinpay.com */
export function sfinLinkWarn(link: string): string | null {
  try {
    const h = new URL(link).hostname.toLowerCase();
    return h === "sfinpay.com" || h.endsWith(".sfinpay.com") ? null : `ลิงก์นี้ไม่ใช่โดเมน sfinpay.com (${h}) · ตรวจว่าวางถูกลิงก์`;
  } catch { return "ลิงก์ไม่ถูกรูปแบบ"; }
}
export const WHT_RATE = 3;
export const MAX_INST = 4;
/** Reference ID ใน Sfinpay ห้ามซ้ำ + รับเฉพาะอังกฤษ/ตัวเลข (ไม่รับ #) : SO, SO_1, SO_2 ... */
export const REF_SUFFIX = "_";
export const refFor = (so: string, n: number) => (n <= 0 ? so : `${so}${REF_SUFFIX}${n}`);
export const SALE_TYPES = ["deposit", "install"] as const;
export type SaleType = (typeof SALE_TYPES)[number];
export const SALE_TYPE_LABEL: Record<SaleType, string> = { deposit: "ค่าเตรียมการ", install: "ค่าบริการติดตั้ง SCG LHS" };
export type Method = "qr" | "card";
export const METHOD_LABEL: Record<Method, string> = { qr: "สแกนจ่าย", card: "บัตรเครดิตออนไลน์" };
export const RELINK_REASONS = ["ลิงก์หมดอายุ", "ลูกค้าเปลี่ยนวิธีชำระ", "ยอดเงินเปลี่ยน", "ลูกค้าชำระไม่ผ่าน", "อื่นๆ"];
/** เหตุผลที่ต้องพิมพ์ข้อความประกอบ */
export const RELINK_NEED_MSG = ["ยอดเงินเปลี่ยน", "อื่นๆ"];
export type PaylinkStatus = "waiting" | "working" | "link_sent" | "next" | "closed" | "cancelled";
export const STATUS_META: Record<PaylinkStatus, { label: string; cls: string }> = {
  waiting: { label: "รอ Sale Admin รับงาน", cls: "bg-amber-100 text-amber-800" },
  working: { label: "กำลังออกลิงก์", cls: "bg-sky-100 text-sky-800" },
  link_sent: { label: "ส่งลิงก์แล้ว · รอลูกค้าชำระ", cls: "bg-indigo-100 text-indigo-800" },
  next: { label: "รอขอลิงก์งวดถัดไป", cls: "bg-violet-100 text-violet-800" },
  closed: { label: "ชำระครบ · ปิดงาน", cls: "bg-emerald-100 text-emerald-800" },
  cancelled: { label: "ยกเลิก", cls: "bg-slate-200 text-slate-600" },
};
/** Rudy sale_type -> ประเภทงานของฟอร์ม (งานสำรวจ = ไม่อยู่ในขอบเขต) */
export const saleTypeFromRudy = (v: string | null | undefined): SaleType | "survey" | null =>
  v === "งานเตรียมการ" ? "deposit" : v === "งานติดตั้ง" ? "install" : v === "งานสำรวจ" ? "survey" : null;

const r2 = (n: number) => Math.round(n * 100) / 100;
export function netAmount(total: number, wht: boolean) {
  const base = r2(total / 1.07);
  const whtAmt = wht ? r2((base * WHT_RATE) / 100) : 0;
  return { base, vat: r2(total - base), whtAmt, net: r2(total - whtAmt) };
}
/** ยอดแต่ละงวด (งวดสุดท้ายรับเศษสตางค์ให้รวมเท่ายอดจริง) */
export function instAmounts(total: number, wht: boolean, pcts: number[]) {
  const { net } = netAmount(total, wht);
  const out = pcts.map((p) => r2((net * p) / 100));
  if (out.length) out[out.length - 1] = r2(net - out.slice(0, -1).reduce((a, b) => a + b, 0));
  return out;
}
/** ค่าตั้งต้น % ต่องวด (2 งวด = 30/70) */
export function defaultPcts(n: number): number[] {
  if (n <= 1) return [100];
  if (n === 2) return [30, 70];
  if (n === 3) return [30, 40, 30];
  const each = Math.floor(100 / n);
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? each : 100 - each * (n - 1)));
}
export const baht = (n: number) => `฿${n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtPhone = (p: string | null | undefined) => {
  const d = String(p ?? "").replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : d;
};

/* ---------- คัดลอกครั้งเดียว -> วางใน Sfinpay Quick Pay (bookmarklet) ----------
   แอปกรอกฟอร์มของเว็บอื่นตรงๆ ไม่ได้ (คนละ origin) -> คัดลอกเป็นข้อความ RCPAY1{json} แล้ว bookmarklet ที่รันในหน้า Sfinpay
   อ่าน clipboard (หรือให้วางในกล่อง) แล้วหาช่องจากหัวข้อ (label) กรอกให้ ; ไม่ส่งข้อมูลไปที่ไหน
   ทดสอบกับหน้าจริงแล้ว (24 ธ.ค. 69): หัวข้อวันที่ = "ชำระภายในวันที่" ; ต้องกรอกวันที่เป็นช่องสุดท้าย (กันไปลงช่องรายละเอียด) */
export interface SfinpayPayload { ref: string; due: string; desc: string; name: string; phone: string; email: string; item: string; amount: string }
export const SFINPAY_FIELDS: { key: keyof SfinpayPayload; labels: string[]; title: string }[] = [
  { key: "ref", labels: ["Reference ID", "Reference"], title: "Reference ID" },
  { key: "due", labels: ["กำหนดชำระภายในวันที่", "ชำระภายในวันที่", "กำหนดชำระ"], title: "ชำระภายในวันที่" },
  { key: "desc", labels: ["รายละเอียด"], title: "รายละเอียด" },
  { key: "name", labels: ["ชื่อ-นามสกุล", "ชื่อนามสกุล"], title: "ชื่อ-นามสกุล" },
  { key: "phone", labels: ["เบอร์โทรศัพท์", "เบอร์โทร"], title: "เบอร์โทรศัพท์" },
  { key: "email", labels: ["อีเมล", "Email"], title: "อีเมล" },
  { key: "item", labels: ["สินค้าที่ 1", "สินค้าที่1", "ชื่อสินค้า"], title: "สินค้าที่ 1" },
  { key: "amount", labels: ["ยอดชำระ", "ราคา"], title: "ยอดชำระ (บาท)" },
];
const BOOKMARKLET_SRC = `(async()=>{
const F=${JSON.stringify(SFINPAY_FIELDS.map((f) => [f.key, f.labels]))};
let t="";try{t=await navigator.clipboard.readText()}catch(e){}
if(!/^RCPAY1/.test(t||""))t=prompt("วางข้อมูลที่คัดลอกจาก Retail Comm (Ctrl+V) แล้วกด OK")||"";
if(!/^RCPAY1/.test(t)){alert("ไม่พบข้อมูลจาก Retail Comm\\nกด 'คัดลอกสำหรับ Sfinpay' ในแอปก่อน");return}
let d;try{d=JSON.parse(t.slice(6))}catch(e){alert("ข้อมูลไม่ถูกต้อง ลองคัดลอกใหม่");return}
const N=s=>String(s||"").replace(/[\\s*:：]/g,"").toLowerCase();
const BAD=["hidden","checkbox","radio","button","submit","file"];
const vis=e=>e.offsetParent!==null||e.getClientRects().length>0;
const fields=[...document.querySelectorAll("input,textarea")].filter(e=>!BAD.includes(e.type)&&vis(e));
const isDate=e=>e.type==="date"||/date|วันที่/i.test((e.name||"")+(e.id||"")+(e.getAttribute("formcontrolname")||""))||/^\\d{1,2}\\/\\d{1,2}\\/\\d{4}$/.test(e.value||"")||/dd|mm|yyyy/i.test(e.placeholder||"");
const used=new Set();
const okFor=(k,e)=>e&&!used.has(e)&&(k==="due"?isDate(e):e.type!=="date");
const near=(k,h)=>{let p=h.parentElement;for(let i=0;i<3&&p;i++,p=p.parentElement){const c=[...p.querySelectorAll("input,textarea")].filter(e=>fields.includes(e)&&(h.compareDocumentPosition(e)&4)&&okFor(k,e));if(c.length)return c[0]}return null};
const find=(k,ls)=>{for(const l of ls){const L=N(l);
const byAttr=fields.find(e=>okFor(k,e)&&N((e.getAttribute("aria-label")||"")+(e.placeholder||"")).startsWith(L));if(byAttr)return byAttr;
const heads=[...document.querySelectorAll("label,span,div,p,th,td,legend,h1,h2,h3,h4,h5,h6")].filter(n=>{const x=N(n.textContent);return x.length&&x.length<=L.length+12&&x.startsWith(L)}).reverse();
for(const h of heads){const f=h.htmlFor&&document.getElementById(h.htmlFor);if(okFor(k,f))return f;const e=near(k,h);if(e)return e}}return null};
const setV=(e,v)=>{const p=e.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;e.focus();Object.getOwnPropertyDescriptor(p,"value").set.call(e,v);["input","change","blur"].forEach(k=>e.dispatchEvent(new Event(k,{bubbles:true})));e.style.outline="2px solid #10b981";e.style.backgroundColor="#ecfdf5"};
const q=String(d.due||"").split("-");const dmy=q.length===3?q[2]+"/"+q[1]+"/"+q[0]:"";
const ok=[],miss=[];let dueNote="";
const ORDER=[...F.filter(x=>x[0]!=="due"),...F.filter(x=>x[0]==="due")];
for(const[k,ls]of ORDER){if(d[k]==null||d[k]===""){miss.push(ls[0]);continue}
let e=null;if(k==="due"){const ds=[...document.querySelectorAll("input[type=date]")];e=ds.length===1&&!used.has(ds[0])?ds[0]:find(k,ls)}else e=find(k,ls);
if(!e){miss.push(ls[0]);if(k==="due")dueNote="\\nวันที่ชำระ: เลือกเองเป็น "+dmy;continue}used.add(e);
let v=String(d[k]);if(k==="due")v=e.type==="date"?d.due:dmy;else if(k==="phone")v=v.replace(/\\D/g,"");else if(e.type==="number")v=v.replace(/,/g,"");
setV(e,v);
if(k==="due"&&e.value!==v){e.style.outline="2px solid #f59e0b";e.style.backgroundColor="#fffbeb";miss.push(ls[0]);dueNote="\\nวันที่ชำระ: วางให้ไม่ได้ เลือกเองเป็น "+dmy;continue}
ok.push(ls[0])}
alert("Retail Comm กรอกให้แล้ว "+ok.length+"/"+F.length+" ช่อง"+(miss.length?"\\nไม่พบ/วางไม่ได้: "+miss.join(", "):"")+dueNote+"\\n\\nตรวจข้อมูล + เลือก ผู้ขาย/ผู้รับเงิน และรายการในช่องเลือกเอง แล้วกด สร้างรายการชำระเงิน")})()`;
export const SFINPAY_BOOKMARKLET = "javascript:" + encodeURIComponent(BOOKMARKLET_SRC.replace(/\n/g, ""));
export const sfinpayPayload = (p: SfinpayPayload) => "RCPAY1" + JSON.stringify(p);
