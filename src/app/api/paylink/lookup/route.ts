import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { paylinkAllowed, paylinkRoleOf, saleTypeFromRudy } from "@/lib/server/paylink";
/**
 * ช่วยกรอกฟอร์มขอลิงก์ชำระเงิน : GET ?q=<Rudy SO / Project>
 * ขอบเขต = ร้านของ SE เท่านั้น ; เติม ประเภทงาน (sale_type) / โซลูชั่น / ชื่อลูกค้า / ยอดรวม VAT / จำนวนงวด / เลขผู้เสียภาษี
 * เบอร์ลูกค้า: Rudy ไม่มี -> ลองจากคำขอลิงก์เดิมของ SO/Project เดียวกัน (SE เคยกรอก)
 */
const H = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: H });
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return fail(401, "unauthenticated");
  if (paylinkRoleOf(ctx) !== "sales" || !paylinkAllowed(ctx)) return fail(403, "forbidden");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^RD\d{6,}$/.test(q)) return fail(400, "พิมพ์เลข Rudy SO หรือ Project (ขึ้นต้น RD)");
  const so = /^RD\d{15,}$/.test(q);
  const sb = createServiceClient();
  const scope = ctx.allowedDealerCodes === "all" ? null : ctx.allowedDealerCodes;
  if (scope && !scope.length) return NextResponse.json({ ok: true, orders: [] }, { headers: H });
  let sel = sb.from("refund_lookup").select("so_no, project_no, project_name, solution, dealer_code, cust_category, cust_name, tax_id, sale_type, plan_amount, plan_installment, doc_status, order_date").limit(20);
  sel = so ? sel.eq("so_no", q) : sel.eq("project_no", q).order("so_no");
  if (scope) sel = sel.in("dealer_code", scope);
  const { data, error } = await sel;
  if (error) return fail(500, error.message);
  const projects = [...new Set((data ?? []).map((r) => r.project_no as string))];
  const { data: prev } = projects.length ? await sb.from("paylink_requests").select("project_no, cust_phone, created_at").in("project_no", projects).eq("is_test", ctx.isTest).order("created_at", { ascending: false }).limit(20) : { data: [] };
  const phoneOf = new Map<string, string>();
  for (const p of prev ?? []) if (!phoneOf.has(p.project_no as string)) phoneOf.set(p.project_no as string, p.cust_phone as string);
  const orders = (data ?? []).map((r) => {
    // Rudy บางแถวระบุ "บุคคลธรรมดา" ทั้งที่ชื่อเป็นบริษัท -> ดูชื่อด้วย
    const juristic = /นิติ/.test(String(r.cust_category ?? "")) || (!!r.tax_id && /^\d{13}$/.test(String(r.tax_id))) || /^(บริษัท|บจก|หจก|ห้างหุ้นส่วน)/.test(String(r.cust_name ?? "").trim());
    return {
      so: r.so_no, project: r.project_no, solution: r.solution ?? r.project_name, rudySaleType: r.sale_type ?? null,
      saleType: saleTypeFromRudy(r.sale_type as string | null), custName: r.cust_name, custType: juristic ? "company" : "person",
      taxId: juristic ? r.tax_id : null, amount: Number(r.plan_amount) > 0 ? Number(r.plan_amount) : null,
      planInstallment: Number(r.plan_installment) > 0 ? Number(r.plan_installment) : 1, phone: phoneOf.get(r.project_no as string) ?? null,
    };
  });
  return NextResponse.json({ ok: true, orders }, { headers: H });
}
