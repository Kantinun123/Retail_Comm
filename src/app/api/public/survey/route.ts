import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cleanJob, cleanSource, custSatRow, hashIp, ipOf, linkByToken, logosFor, validateAnswers } from "@/lib/server/survey";

const H = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status, headers: H });
const MIN_FILL_MS = 6000; // กรอกเร็วกว่านี้ = บอท
const IP_LIMIT = 15, IP_WINDOW_MIN = 10; // ร้านใช้ Wi-Fi เดียวกันหลายคนได้ จึงตั้งไม่ต่ำ

/** (สาธารณะ ไม่ต้อง login) ข้อมูลร้านสำหรับหัวฟอร์ม */
export async function GET(req: NextRequest) {
  const sb = createServiceClient();
  const found = await linkByToken(sb, String(req.nextUrl.searchParams.get("token") ?? "").toUpperCase());
  if (!found) return bad("ลิงก์นี้ใช้งานไม่ได้แล้ว กรุณาขอลิงก์ใหม่จากร้าน", 404);
  return NextResponse.json({ ok: true, store: { name: found.dealer.name, model: found.dealer.model, logos: logosFor(found.dealer.model) } }, { headers: H });
}

/** (สาธารณะ) ส่งคำตอบ : ตรวจ -> เก็บคำตอบดิบ + เขียนลง cust_sat_lines (สเกล 10) */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return bad("bad request");
  if (b.hp) return NextResponse.json({ ok: true }, { headers: H }); // ช่องหลอกบอท: ตอบเหมือนสำเร็จ แต่ไม่บันทึก
  if (!(Number(b.t) >= MIN_FILL_MS)) return bad("กรุณาตรวจคำตอบอีกครั้งแล้วส่งใหม่", 429);
  const sb = createServiceClient();
  const found = await linkByToken(sb, String(b.token ?? "").toUpperCase());
  if (!found) return bad("ลิงก์นี้ใช้งานไม่ได้แล้ว กรุณาขอลิงก์ใหม่จากร้าน", 404);
  const v = validateAnswers(b);
  if (!v.ok) return bad(v.error, 422);
  const ipHash = hashIp(ipOf(req));
  const since = new Date(Date.now() - IP_WINDOW_MIN * 60000).toISOString();
  const { count } = await sb.from("survey_responses").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if ((count ?? 0) >= IP_LIMIT) return bad("ส่งบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", 429);
  const a = v.a;
  if (a.contactOk) {
    // เบอร์เดียวกันส่งซ้ำในร้านเดียวกันภายใน 24 ชม. = ซ้ำ
    const { data: dup } = await sb.from("survey_responses").select("id").eq("dealer_code", found.dealer.code).eq("customer_phone", a.phone).gte("created_at", new Date(Date.now() - 86400000).toISOString()).limit(1);
    if (dup?.length) return bad("เบอร์นี้ส่งแบบประเมินแล้ววันนี้ ขอบคุณค่ะ", 409);
  }
  const { data: resp, error } = await sb.from("survey_responses").insert({
    link_id: found.link.id, dealer_code: found.dealer.code, rep_code: found.link.rep_code, source: cleanSource(b.src), job_ref: cleanJob(b.job),
    answers: { purposes: a.purposes, products: a.products, r: a.r, usedEstimate: a.usedEstimate, est: a.est, overall: a.overall, refer: a.refer, impress: a.impress, improve: a.improve },
    contact_ok: a.contactOk, customer_name: a.contactOk ? a.name : null, customer_phone: a.contactOk ? a.phone : null,
    consent_at: a.contactOk ? new Date().toISOString() : null, ip_hash: ipHash,
  }).select("id").single();
  if (error || !resp) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  const { error: e2 } = await sb.from("cust_sat_lines").insert(custSatRow(a, found.dealer, resp.id as string));
  if (e2) { await sb.from("survey_responses").delete().eq("id", resp.id); return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500); }
  const low = a.overall <= 2 || Object.values(a.r).some((x) => x <= 2);
  return NextResponse.json({ ok: true, high: a.overall >= 4 && a.refer >= 9, low, contactOk: a.contactOk }, { headers: H });
}
