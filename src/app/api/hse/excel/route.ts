import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { finalOf, type HseDetail, type HseMetrics, type HseOverride, type HseRound } from "@/lib/server/hse";

/** HSE Rewarding · Excel ชุดตรวจสอบ 9 sheet (มีชื่อลูกค้า) — admin เท่านั้น ; บันทึกผู้ดาวน์โหลด ; ?dealer= = ร้านเดียว */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const dealer = req.nextUrl.searchParams.get("dealer");
  const code = req.nextUrl.searchParams.get("round");
  const sb = createServiceClient();
  let rq = sb.from("hse_rounds").select("*");
  rq = code ? rq.eq("code", code) : rq.order("period_from", { ascending: false }).limit(1);
  const { data: roundRow } = await rq.maybeSingle();
  const round = roundRow as HseRound | null;
  if (!round) return NextResponse.json({ ok: false, error: "ไม่พบรอบ" }, { status: 404 });
  let q = sb.from("hse_results").select("dealer_code, dealer_name, region, metrics, detail").eq("round_id", round.id).order("dealer_code");
  if (dealer) q = q.eq("dealer_code", dealer);
  const [{ data: res, error }, { data: ovs }, { data: logs }] = await Promise.all([
    q,
    sb.from("hse_overrides").select("*").eq("round_id", round.id),
    sb.from("hse_override_log").select("*").eq("round_id", round.id).eq("action", "override").order("at"),
  ]);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const ov = new Map((ovs ?? []).map((o) => [o.dealer_code as string, o as HseOverride]));
  const R = round.rules;
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Record<string, unknown>[]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ หมายเหตุ: "ไม่มีรายการ" }]);
    const keys = Object.keys(rows[0] ?? { หมายเหตุ: 1 });
    ws["!cols"] = keys.map((k) => ({ wch: Math.min(40, Math.max(10, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? "").length))) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  const okTxt = (b: boolean) => (b ? "นับ" : "ไม่นับ");
  const d10 = (s: string | null) => (s ? String(s).slice(0, 10) : null);
  const stores = (res ?? []).map((r) => ({ code: r.dealer_code as string, name: r.dealer_name as string, region: r.region as string | null, m: r.metrics as HseMetrics, d: (r.detail ?? { intake: [], evals: [], csat: [], served: [], product: [], service: [] }) as HseDetail }));
  const logBy = (c: string) => (logs ?? []).filter((l) => l.dealer_code === c).map((l) => `${l.change} (${l.reason})`).join(" | ");
  add("1 สรุปรายร้าน", stores.map(({ code, name, region, m }) => {
    const f = finalOf(m, R, ov.get(code));
    return {
      รหัสร้าน: code, ร้าน: name, ภาค: region,
      "KPI1 แบบรับเข้า (นับ)": m.intake, "KPI1 แบบรับเข้าทั้งหมด": m.intakeAll, "KPI1 ผล": f.k1 ? `Step ${f.k1}` : "ไม่ผ่าน", "KPI1 เงิน": f.r1,
      "KPI2 Store Std (%)": m.std, "KPI2 Top 2 Box (%)": m.top2, "KPI2 แบบประเมิน": m.csat, "KPI2 ผู้ใช้บริการ": m.served, "KPI2 อัตราตอบ (%)": m.resp, "KPI2 ผล": f.k2 ? "ผ่าน" : "ไม่ผ่าน", "KPI2 เงิน": f.r2,
      "KPI3 สินค้า HPB": m.product, "KPI3 สินค้าทั้งหมด": m.productAll, "KPI3 บริการ B2C": m.service, "KPI3 รวม": m.sales, "KPI3 ผล": f.k3 ? `Step ${f.k3}` : "ไม่ผ่าน", "KPI3 เงิน": f.r3,
      ค่าระบบ: m.total, ที่จ่าย: f.total, สถานะ: f.status === "pay" ? "จ่าย" : f.status === "hold" ? "ระงับไว้ก่อน" : "ไม่จ่าย", ปรับโดยทีม: f.adjusted ? "ใช่" : "", เหตุผลการปรับ: logBy(code),
    };
  }));
  const each = <T,>(pick: (d: HseDetail) => T[], map: (r: T) => Record<string, unknown>) => stores.flatMap((s) => pick(s.d).map((r) => ({ รหัสร้าน: s.code, ร้าน: s.name, ...map(r) })));
  add("2 KPI1 แบบรับเข้า", each((d) => d.intake, (r) => ({ นับ: okTxt(r.ok), เลขOpp: r.id, วันที่เปิด: d10(r.date), เดือน: r.p, ประเภท: r.type, สินค้า: r.prod, สินค้าย่อย: r.sub, สถานะOpp: r.stage, ผู้เปิด: r.by, เหตุผลที่ไม่นับ: r.why })));
  add("3 KPI2 ผลตรวจร้าน", each((d) => d.evals, (r) => ({ นับ: okTxt(r.ok), เลขผลตรวจ: r.id, วันที่ตรวจ: d10(r.date), เดือน: r.p, ผู้ตรวจ: r.by, "คะแนน (%)": r.pct, ผล: r.result, เหตุผลที่ไม่นับ: r.why })));
  add("4 KPI2 แบบประเมิน", each((d) => d.csat, (r) => ({ Top2Box: r.top2 ? "ใช่" : "ไม่ใช่", วันที่ประเมิน: d10(r.date), เดือน: r.p, คะแนนรวม: r.score, วัตถุประสงค์: r.purpose, สินค้า: r.prod, สิ่งที่ควรปรับปรุง: r.note })));
  add("5 KPI2 ผู้ใช้บริการ", each((d) => d.served, (r) => ({ นับ: okTxt(r.ok), ที่มา: r.src, เลขงาน: r.ref, ลูกค้า: r.cust, วันที่: d10(r.date), เดือน: r.p, เหตุผลที่ไม่นับ: r.why })));
  add("6 KPI3 สินค้า", each((d) => d.product, (r) => ({ นับ: okTxt(r.ok), เดือน: r.p, กลุ่มสินค้า: r.g5 ?? `${r.grp} (ไม่นับ)`, COMPANY_NAME: r.grp, รหัสกลุ่มลูกค้า: r.cg, กลุ่มลูกค้า: r.cgName, "บทบาทลูกค้า (BW)": r.bw, ช่องทาง: r.ch, จำนวนรายการ: r.n, ยอด: r.a, เหตุผลที่ไม่นับ: r.why })));
  add("7 KPI3 งานบริการ", each((d) => d.service, (r) => ({ นับ: okTxt(r.ok), ที่มา: r.src, เลขโครงการ: r.ref, "ลูกค้า / โครงการ": r.cust, วันที่: d10(r.date), เดือน: r.p, กลุ่ม: r.g3, กลุ่มย่อย: r.sub, ยอด: r.a, เหตุผลที่ไม่นับ: r.why })));
  add("8 ประวัติการปรับ", (logs ?? []).filter((l) => !dealer || l.dealer_code === dealer).map((l) => ({ วันเวลา: l.at, ผู้ปรับ: l.by_email, รหัสร้าน: l.dealer_code, ร้าน: stores.find((s) => s.code === l.dealer_code)?.name ?? null, การปรับ: l.change, เหตุผล: l.reason })));
  add("9 เกณฑ์และวันที่ข้อมูล", [
    { หัวข้อ: "รอบ", รายละเอียด: `${round.name} (${round.code}) · ${round.period_from} ถึง ${round.period_to} · สถานะ ${round.stage}` },
    { หัวข้อ: "คำนวณล่าสุด", รายละเอียด: `${round.computed_at ?? "-"} · ข้อมูลสินค้าถึง ${round.data_through ?? "-"}` },
    { หัวข้อ: "KPI1 แบบรับเข้าหลังคา", รายละเอียด: `${R.intake.requireProduct ? "แบบรับเข้าที่ระบุสินค้า" : "แบบรับเข้าทั้งหมด (Material + Solution)"} · ${R.intake.s1}–${R.intake.s2 - 1} แบบ = ${R.intake.r1} บาท · ${R.intake.s2}+ แบบ = ${R.intake.r2} บาท` },
    { หัวข้อ: "KPI2 มาตรฐานร้าน + ความพึงพอใจ", รายละเอียด: `Store Standard เฉลี่ย ≥ ${R.quality.std * 100}% และ Top 2 Box (คะแนนรวม 9–10) ≥ ${R.quality.top2 * 100}% และลูกค้าตอบ ≥ ${R.quality.resp * 100}% ของผู้ใช้บริการ = ${R.quality.reward} บาท` },
    { หัวข้อ: "ผู้ใช้บริการ", รายละเอียด: "Opp CRM ที่เปิดในช่วงโปรแกรม (ตัดซ้ำด้วยบัญชีลูกค้า ไม่รวมงานสำรวจ BA) · ลูกค้า 1 รายนับครั้งเดียวต่อร้าน ภายในช่วงโปรแกรม" },
    { หัวข้อ: "KPI3 Total Sales Out", รายละเอียด: `สินค้า HPB (DI ลูกค้า Home Owner / Local Contractor · 5 กลุ่ม · ไม่นับสินค้างานบริการ / GL-METAL SHEET) + งานบริการ B2C 3 กลุ่ม (Rudy OB/NONRES + BA) · ${R.sales.s1 / 1e6}–${R.sales.s2 / 1e6} MB = ${R.sales.p1 * 100}% · ${R.sales.s2 / 1e6} MB+ = ${R.sales.p2 * 100}% ตั้งแต่บาทแรก` },
    { หัวข้อ: "รวมร้าน", รายละเอียด: Object.entries(R.merge ?? {}).map(([a, b]) => `${a} -> ${b}`).join(", ") || "-" },
  ]);
  // บีบอัด zip (ค่าเริ่มต้นของ SheetJS ไม่บีบ) — Vercel จำกัดขนาด response ~4.5 MB
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
  await sb.from("hse_override_log").insert({ round_id: round.id, dealer_code: dealer, action: "download", change: `ดาวน์โหลด Excel ${dealer ? `ร้าน ${dealer}` : "ทุกร้าน"}`, by_email: ctx.viewAs ? `${ctx.viewAs.adminEmail} (ดูในฐานะ ${ctx.email})` : ctx.email });
  const fname = `HSE-${round.code}${dealer ? `_${dealer}` : "_all"}.xlsx`;
  // ไฟล์ใหญ่ (ทุกร้าน) เกินลิมิต response ของ Vercel (~4.5 MB) -> อัปโหลดเข้า bucket private แล้ว redirect ไปลิงก์ชั่วคราว 5 นาที
  if (buf.length > 3 * 1024 * 1024) {
    const path = `hse/${round.code}/${Date.now()}_${fname}`;
    const { error: upErr } = await sb.storage.from("data-uploads").upload(path, buf, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true });
    if (upErr) return NextResponse.json({ ok: false, error: `upload: ${upErr.message}` }, { status: 500 });
    const { data: signed, error: sErr } = await sb.storage.from("data-uploads").createSignedUrl(path, 300, { download: fname });
    if (sErr || !signed) return NextResponse.json({ ok: false, error: sErr?.message ?? "sign failed" }, { status: 500 });
    return NextResponse.redirect(signed.signedUrl, 302);
  }
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${fname}"`, "Cache-Control": "no-store" },
  });
}
