import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * ช่วยกรอกฟอร์มขอคืนเงิน : GET ?q=<เลขใบเสร็จ CSD / SO / Project / งาน BA>
 * -> { kind, orders: [{ so, project, name, place, group, custCategory, custName, taxId, docStatus, receipts[], paid, matched? }], used: [{ receipt, reqNo }] }
 * ขอบเขต: พนักงานขาย = ร้านของตัวเอง ; พนักงานขายส่วนกลาง / Finance / บัญชี / Admin = ทุกร้าน ; บทบาทอื่น = ไม่ได้
 * ใบเสร็จต้องพิมพ์ครบ (ค้นแบบตรงตัว) กันการไล่ดูใบเสร็จคนอื่น
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });
type Kind = "receipt" | "so" | "project" | "ba" | "unknown";
const detect = (v: string): Kind => (/^CSD-/.test(v) ? "receipt" : /^(BA|Q)[\w-]{4,}$/.test(v) ? "ba" : /^RD\d{15,}$/.test(v) ? "so" : /^RD\d{6,14}$/.test(v) ? "project" : "unknown");
const ALL_SCOPE = new Set(["sales_central", "admin", "finance", "accounting"]);
const MAX = 20;

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  if (ctx.role !== "sales" && !ALL_SCOPE.has(ctx.role)) return fail(403, "forbidden");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (q.length < 6 || q.length > 40) return fail(400, "ใส่เลขให้ครบ");
  const kind = detect(q);
  if (kind === "unknown") return NextResponse.json({ ok: true, kind, orders: [], used: [] }, { headers: H });
  const sb = createServiceClient();
  const scope = ALL_SCOPE.has(ctx.role) || ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
  if (scope && !scope.length) return NextResponse.json({ ok: true, kind, orders: [], used: [] }, { headers: H });

  if (kind === "ba") {
    let b = sb.from("ba_service_sales_lines").select("job_code, customer_name, amount, dealer_code, service_group, product_name, win_date").eq("job_code", q).limit(10);
    if (scope) b = b.in("dealer_code", scope);
    const { data } = await b;
    const rows = data ?? [];
    const orders = rows.length ? [{
      so: null, project: q, name: (rows[0].product_name as string | null) ?? (rows[0].service_group as string | null), place: null, group: "reno", custCategory: null,
      custName: (rows[0].customer_name as string | null) ?? null, taxId: null, docStatus: null, receipts: [], paid: Math.round(rows.reduce((a, r) => a + Number(r.amount ?? 0), 0) * 100) / 100, ba: true,
    }] : [];
    return NextResponse.json({ ok: true, kind, orders, used: [] }, { headers: H });
  }

  let soList: string[] = [];
  let matched: string | null = null;
  if (kind === "receipt") {
    const { data } = await sb.from("refund_lookup_receipts").select("so_no").eq("receipt_no", q).maybeSingle();
    if (data) { soList = [data.so_no as string]; matched = q; }
  }
  let sel = sb.from("refund_lookup").select("so_no, project_no, project_name, place, job_group, dealer_code, cust_category, cust_name, tax_id, doc_status, receipts, paid_total, order_date").limit(MAX);
  if (kind === "receipt") { if (!soList.length) return NextResponse.json({ ok: true, kind, orders: [], used: [] }, { headers: H }); sel = sel.in("so_no", soList); }
  else if (kind === "so") sel = sel.eq("so_no", q);
  else sel = sel.eq("project_no", q).order("order_date", { ascending: false });
  if (scope) sel = sel.in("dealer_code", scope);
  const { data, error } = await sel;
  if (error) return fail(500, error.message);
  const orders = (data ?? []).map((r) => ({
    so: r.so_no, project: r.project_no, name: r.project_name, place: r.place, group: r.job_group, custCategory: r.cust_category, custName: r.cust_name, taxId: r.tax_id,
    docStatus: r.doc_status, receipts: (r.receipts as { no: string; inst: number; amount: number; date: string | null; method: string | null }[]) ?? [], paid: Number(r.paid_total ?? 0), matched,
  }));
  // ใบเสร็จที่เคยใช้ขอคืนแล้ว (เตือน ไม่ห้าม — คืนบางส่วนอาจมีหลายครั้ง) ; ไม่นับคำขอที่ยกเลิก/ไม่อนุมัติ
  const allReceipts = orders.flatMap((o) => o.receipts.map((x) => x.no));
  const { data: used } = allReceipts.length
    ? await sb.from("refund_requests").select("req_no, receipt_no, status, is_test").not("status", "in", "(cancelled,rejected)").or(allReceipts.map((n) => `receipt_no.ilike.%${n.replace(/[%,()]/g, "")}%`).join(","))
    : { data: [] };
  const usedOut = (used ?? []).filter((u) => !!u.is_test === ctx.isTest).flatMap((u) => allReceipts.filter((n) => String(u.receipt_no ?? "").toUpperCase().includes(n)).map((n) => ({ receipt: n, reqNo: u.req_no as string })));
  return NextResponse.json({ ok: true, kind, orders, used: usedOut }, { headers: H });
}
