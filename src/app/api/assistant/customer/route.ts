import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import type { CustomerHit, CustomerRow } from "@/lib/commission/assistant-store";
/**
 * น้องเลขา: ค้นลูกค้าจากชื่อหรือเบอร์ — รวม Lead (CRM) + BOQ + คำขอคืนเงิน + กลุ่ม Line + Win Contract
 * GET ?q=ชื่อ (>= 2 ตัวอักษร) หรือ เบอร์ (>= 4 หลัก)
 * ขอบเขต: admin ทุกร้าน ; Area/Coach/หัวหน้า Area ร้านที่ดูแล ; ร้านค้า ร้านตัวเอง (ไม่รวมคืนเงิน/กลุ่ม Line) ;
 *        พนักงานขาย เฉพาะ Lead / BOQ / คำขอคืนเงิน ของตัวเอง
 */
const ROLES = new Set(["admin", "area_head", "area", "coach", "re", "dealer", "sales"]);
const AREA = new Set(["area_head", "area", "coach", "re"]);
const BOQ_ST: Record<string, string> = { waiting: "รอห้องแบบรับงาน", working: "ห้องแบบกำลังทำ", submitted: "ส่ง BOQ แล้ว รอตรวจ", revise: "ขอแก้ไข", need_info: "ห้องแบบขอข้อมูลเพิ่ม", boq_ok: "BOQ ผ่าน รอเสนอราคา", quoted: "เสนอราคาแล้ว", win: "Win", loss: "Loss", cancelled: "ยกเลิก" };
const RF_ST: Record<string, string> = { pending_approval: "รออนุมัติ", returned: "ตีกลับให้แก้", rejected: "ไม่อนุมัติ", pending_finance: "รอ Finance", finance_working: "Finance กำลังตรวจ", finance_returned: "Finance แจ้งแก้", pending_transfer: "รอบัญชีโอน", transferred: "โอนแล้ว รอแจ้งลูกค้า", closed: "ปิดงาน", cancelled: "ยกเลิก" };
const RF_TYPE: Record<string, string> = { wht: "คืนภาษีหัก ณ ที่จ่าย", full: "คืนเต็มจำนวน", partial: "คืนบางส่วน" };
const LINE_ST: Record<string, string> = { register: "ลงทะเบียนกลุ่มแล้ว", not_register: "มีกลุ่ม ยังไม่ลงทะเบียน", none: "ยังไม่มีกลุ่ม", no_bot: "ยังไม่มีกลุ่ม" };
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dTh = (d: string | null) => (d ? `${Number(d.slice(8, 10))} ${TH_M[Number(d.slice(5, 7)) - 1]} ${(Number(d.slice(0, 4)) + 543) % 100}` : "");
const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const digits = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");
const nameKey = (s: string | null | undefined) => String(s ?? "").replace(/^(นางสาว|น\.ส\.|นาย|นาง|คุณ|khun)\s*/i, "").replace(/\s+/g, "").toLowerCase();
const fmtPhone = (p: string | null) => { const d = digits(p); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : p; };

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  // ซ่อนไว้ก่อน (ผู้ใช้สั่ง 29 พ.ย. 69) — เปิดด้วย env ASSISTANT_CUSTOMER_SEARCH=1 คู่กับ FEATURES.customer ในหน้าจอ
  if (process.env.ASSISTANT_CUSTOMER_SEARCH !== "1") return NextResponse.json({ ok: false, error: "disabled" }, { status: 404 });
  // ค่าที่ผู้ใช้พิมพ์ใช้ในตัวกรอง PostgREST -> ตัดอักขระพิเศษของ filter ออก
  const raw = (req.nextUrl.searchParams.get("q") ?? "").replace(/[,()%*_\\:"'.;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const dq = digits(raw);
  const byPhone = dq.length >= 4;
  if (!byPhone && raw.length < 2) return NextResponse.json({ ok: false, error: "พิมพ์ชื่ออย่างน้อย 2 ตัวอักษร หรือเบอร์อย่างน้อย 4 หลัก" }, { status: 400 });
  const pat = byPhone ? `%${dq.split("").join("%")}%` : `%${raw}%`;
  const isAdmin = ctx.role === "admin";
  const isSales = ctx.role === "sales";
  const isDealer = ctx.role === "dealer";
  const stores = ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
  const sb = createServiceClient();

  // ---- Lead ----
  let lq = sb.from("lead_tracking_lines").select("lead_id, customer_name, phone, phone2, province, district, status, created_date, topic, solution, dealer_code, opp_id, opp_stage, rudy_ids").order("created_date", { ascending: false }).limit(30);
  lq = byPhone ? lq.or(`phone.ilike.${pat},phone2.ilike.${pat}`) : lq.ilike("customer_name", pat);
  if (isSales) lq = lq.eq("rep_code", ctx.repCode ?? "__none__");
  else if (stores) lq = lq.in("dealer_code", stores.length ? stores : ["__none__"]);
  // ---- BOQ ----
  let bq = sb.from("boq_requests").select("id, req_no, customer_name, customer_phone, province, status, need, created_at, dealer_code").eq("is_test", ctx.isTest).order("created_at", { ascending: false }).limit(20);
  bq = byPhone ? bq.ilike("customer_phone", pat) : bq.ilike("customer_name", pat);
  if (isSales) bq = bq.eq("rep_code", ctx.repCode ?? "__none__");
  else if (stores) bq = bq.in("dealer_code", stores.length ? stores : ["__none__"]);
  // ---- คืนเงิน (ไม่รวมร้านค้า) ----
  let rq = isDealer ? null : sb.from("refund_requests").select("id, req_no, cust_name, cust_phone, status, refund_type, refund_amount, dealer_code, created_at").eq("is_test", ctx.isTest).order("created_at", { ascending: false }).limit(20);
  if (rq) {
    rq = byPhone ? rq.ilike("cust_phone", pat) : rq.ilike("cust_name", pat);
    if (isSales) rq = rq.eq("requester_id", ctx.userId);
    else if (!isAdmin) rq = rq.or(`approver_id.eq.${ctx.userId}${stores?.length ? `,dealer_code.in.(${stores.join(",")})` : ""}`);
  }
  // ---- กลุ่ม Line (Admin / Area เท่านั้น ; ไม่มีเบอร์ในข้อมูล ค้นด้วยชื่อ) ----
  const lineOk = (isAdmin || AREA.has(ctx.role)) && !byPhone;
  const [leads, boqs, refunds, lastBatch] = await Promise.all([
    lq,
    bq,
    rq ?? Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
    lineOk ? sb.from("line_tracking_jobs").select("batch").order("batch", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const err = leads.error || boqs.error || refunds.error;
  if (err) return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  let lines: Record<string, unknown>[] = [];
  if (lineOk && lastBatch.data) {
    let q = sb.from("line_tracking_jobs").select("project_number, customer_name, customer_status, customer_dealer, h5, order_date").eq("batch", (lastBatch.data as { batch: number }).batch).ilike("customer_name", pat).limit(20);
    if (stores) q = q.in("customer_dealer", stores.length ? stores : ["__none__"]);
    lines = ((await q).data ?? []) as Record<string, unknown>[];
  }

  // ---- Win Contract ----
  const rudy = [...new Set((leads.data ?? []).flatMap((l) => (l.rudy_ids as string[] | null) ?? []))];
  const win = new Map<string, number>();
  if (rudy.length) {
    const { data } = await sb.from("service_sales_lines").select("project_number, amount_incl_vat").in("project_number", rudy.slice(0, 300));
    (data ?? []).forEach((s) => win.set(s.project_number as string, (win.get(s.project_number as string) ?? 0) + Number(s.amount_incl_vat ?? 0)));
  }
  // ---- ชื่อร้าน ----
  const codes = [...new Set([...(leads.data ?? []).map((x) => x.dealer_code), ...(boqs.data ?? []).map((x) => x.dealer_code), ...(refunds.data ?? []).map((x) => x.dealer_code), ...lines.map((x) => x.customer_dealer)].filter((x): x is string => typeof x === "string" && !!x))];
  const { data: ds } = codes.length ? await sb.from("dealers").select("code, name").in("code", codes) : { data: [] as { code: string; name: string }[] };
  const dn = new Map((ds ?? []).map((d) => [d.code as string, d.name as string]));

  /* ---- รวมเป็นรายลูกค้า: เบอร์ (9 หลักท้าย) ถ้ามี ไม่งั้นชื่อ ---- */
  const hits = new Map<string, CustomerHit>();
  const nameToKey = new Map<string, string>();
  const put = (name: string | null, phone: string | null, extra: Partial<CustomerHit>, row: CustomerRow) => {
    const p = digits(phone).slice(-9);
    const nk = nameKey(name);
    const key = (p.length === 9 ? `p:${p}` : null) ?? nameToKey.get(nk) ?? `n:${nk}`;
    if (nk && !nameToKey.has(nk)) nameToKey.set(nk, key);
    const h = hits.get(key) ?? { name: name ?? "(ไม่มีชื่อ)", phone: fmtPhone(phone), area: null, store: null, topic: null, rows: [] };
    if (!h.phone && phone) h.phone = fmtPhone(phone);
    h.area ??= extra.area ?? null;
    h.store ??= extra.store ?? null;
    h.topic ??= extra.topic ?? null;
    h.rows.push(row);
    hits.set(key, h);
  };
  for (const l of leads.data ?? []) {
    const dealer = l.dealer_code as string | null;
    put(l.customer_name as string | null, (l.phone as string | null) ?? (l.phone2 as string | null), { area: [l.district, l.province].filter(Boolean).join(" · ") || null, store: dealer ? dn.get(dealer) ?? dealer : null, topic: (l.topic as string | null) ?? (l.solution as string | null) }, {
      kind: "lead", icon: "contact_phone", tone: l.status === "New" ? "red" : l.status === "Qualified" ? "emerald" : "slate",
      label: `Lead ${l.lead_id}`, detail: [l.topic ?? l.solution, `เข้า ${dTh(l.created_date as string)}`].filter(Boolean).join(" · "),
      status: `${l.status}${l.opp_id ? ` · Opp ${l.opp_stage ?? ""}`.trimEnd() : ""}`,
      href: isSales || !dealer ? "/app/leads" : `/app/leads?d=${dealer}`,
    });
    const w = ((l.rudy_ids as string[] | null) ?? []).reduce((s, x) => s + (win.get(x) ?? 0), 0);
    if (w > 0) put(l.customer_name as string | null, l.phone as string | null, {}, { kind: "win", icon: "workspace_premium", tone: "violet", label: "Win Contract", detail: `${((l.rudy_ids as string[]) ?? []).join(", ")} (รวม VAT)`, status: baht(w), href: null });
  }
  for (const b of boqs.data ?? []) {
    put(b.customer_name as string | null, b.customer_phone as string | null, { area: (b.province as string | null) ?? null, store: dn.get(b.dealer_code as string) ?? null }, {
      kind: "boq", icon: "architecture", tone: ["need_info", "submitted"].includes(b.status as string) ? "red" : b.status === "win" ? "emerald" : "blue",
      label: `BOQ ${b.req_no}`, detail: `${b.need === "boq_3d" ? "BOQ + 3D" : "BOQ"} · ขอ ${dTh(String(b.created_at).slice(0, 10))}`, status: BOQ_ST[b.status as string] ?? String(b.status), href: `/app/boq/${b.id}`,
    });
  }
  for (const r of refunds.data ?? []) {
    put(r.cust_name as string | null, r.cust_phone as string | null, { store: dn.get(r.dealer_code as string) ?? null }, {
      kind: "refund", icon: "currency_exchange", tone: ["returned", "finance_returned", "transferred"].includes(r.status as string) ? "red" : "amber",
      label: `คืนเงิน ${r.req_no}`, detail: `${RF_TYPE[r.refund_type as string] ?? ""} · ${baht(Number(r.refund_amount ?? 0))}`, status: RF_ST[r.status as string] ?? String(r.status), href: `/app/refund/${r.id}`,
    });
  }
  for (const j of lines) {
    put(j.customer_name as string | null, null, { store: dn.get(j.customer_dealer as string) ?? null }, {
      kind: "line", icon: "forum", tone: j.customer_status === "register" ? "emerald" : "amber",
      label: "กลุ่ม Line ลูกค้า", detail: `งาน ${j.project_number}${j.h5 ? ` · ${j.h5}` : ""}`, status: LINE_ST[j.customer_status as string] ?? "ไม่มีข้อมูล", href: "/app/line-groups",
    });
  }
  const list = [...hits.values()].sort((a, b) => b.rows.length - a.rows.length);
  return NextResponse.json({ ok: true, hits: list.slice(0, 8), truncated: list.length > 8 });
}
