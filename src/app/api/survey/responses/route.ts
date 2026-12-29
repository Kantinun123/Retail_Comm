import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { surveyRoleOk } from "@/lib/server/survey";

const H = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: H });

/**
 * คำตอบล่าสุดที่เข้ามาทางลิงก์/QR ของแอป (รวมชื่อ-เบอร์เมื่อลูกค้ายินยอมให้ติดต่อกลับ)
 * ขอบเขต: admin / Area / Coach / ร้านเจ้าของ = ทุกคำตอบของร้านที่เข้าถึงได้ ; พนักงานขาย = เฉพาะคำตอบผ่านลิงก์ของตัวเอง
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (!surveyRoleOk(ctx)) return bad("forbidden", 403);
  const dealer = req.nextUrl.searchParams.get("dealer") ?? "";
  if (!dealer) return bad("ระบุร้าน");
  if (ctx.allowedDealerCodes !== "all" && !ctx.allowedDealerCodes.includes(dealer)) return bad("forbidden", 403);
  const sb = createServiceClient();
  let q = sb.from("survey_responses").select("id, created_at, rep_code, source, answers, contact_ok, customer_name, customer_phone").eq("dealer_code", dealer).order("created_at", { ascending: false }).limit(30);
  if (ctx.role === "sales") {
    if (!ctx.repCode) return NextResponse.json({ ok: true, items: [] }, { headers: H });
    q = q.eq("rep_code", ctx.repCode);
  }
  const { data, error } = await q;
  if (error) return bad(error.message, 500);
  const reps = [...new Set((data ?? []).map((r) => r.rep_code).filter(Boolean))] as string[];
  const { data: rr } = reps.length ? await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", reps) : { data: [] };
  const nameOf = new Map((rr ?? []).map((r) => [r.rep_code as string, (r.nickname as string | null) || (r.name as string)]));
  const items = (data ?? []).map((r) => {
    const a = (r.answers ?? {}) as Record<string, unknown>;
    return {
      id: r.id, at: r.created_at, source: r.source, rep: r.rep_code ? nameOf.get(r.rep_code as string) ?? r.rep_code : null,
      overall: a.overall ?? null, refer: a.refer ?? null, impress: a.impress ?? "", improve: a.improve ?? "",
      contactOk: !!r.contact_ok, name: r.contact_ok ? r.customer_name : null, phone: r.contact_ok ? r.customer_phone : null,
    };
  });
  return NextResponse.json({ ok: true, items }, { headers: H });
}
