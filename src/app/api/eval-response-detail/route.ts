import { NextRequest, NextResponse } from "next/server";
import { canAccessDealer, getAuthContext, getRealAuthContext, type AuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { buildExcel, loadDetail, parseScope, scopeLabel, showPhone, type MonthCount } from "@/lib/server/eval-response";

/**
 * รายละเอียดสัดส่วนผู้ประเมิน (มีชื่อลูกค้า + พนักงาน)
 * - GET ?mode=month&dealer=CODE&period=YYYY-MM   -> รายการลูกค้าใหม่ (Opp) + ผู้ตอบของเดือนนั้น
 * - GET ?mode=stores                              -> ร้าน x เดือน ในขอบเขต (Admin / Area ที่ดูหลายร้าน)
 * - GET ?mode=excel&dealer=CODE|all&scope=month:YYYY-MM|round:YYYYA|year:YYYY -> ไฟล์ Excel + บันทึกผู้ดาวน์โหลด
 * สิทธิ์: ร้านค้า = ร้านตัวเอง (เบอร์ซ่อนบางส่วน) ; Area / Coach / หัวหน้า Area = ร้านที่ดูแล ; Admin = ทุกร้าน (เบอร์เต็ม)
 * โหมดดูในฐานะ: ขอบเขตตามผู้ใช้ที่ดู ; การซ่อนเบอร์ตามตัวตนจริง ; พนักงานขายไม่เห็น
 */
const ROLES = new Set(["dealer", "area", "coach", "re", "area_head", "admin"]);
const FULL = new Set(["area", "coach", "re", "area_head", "admin"]);
const ROLE_LABEL: Record<string, string> = { dealer: "ร้านค้า", area: "Area", coach: "Coach", re: "Coach", area_head: "หัวหน้า Area", admin: "Admin" };
const deny = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

async function storeCounts(sb: ReturnType<typeof createServiceClient>, ctx: AuthContext): Promise<MonthCount[]> {
  const { data, error } = await sb.rpc("eval_response_by_store");
  if (error) throw new Error(error.message);
  return ((data ?? []) as MonthCount[]).filter((r) => ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(r.code));
}

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return deny(401, "unauthenticated");
  if (!ROLES.has(ctx.role)) return deny(403, "forbidden");
  const real = (await getRealAuthContext()) ?? ctx;
  // เบอร์เต็มตามตัวตนจริง: Area / Admin ที่ดูในมุมร้านค้ายังเห็นเต็ม ; บัญชีร้าน (รวมผู้บริหาร/ผู้จัดการร้าน) เห็นแบบซ่อน
  const full = FULL.has(real.role);
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("mode") ?? "month";
  const sb = createServiceClient();
  try {
    if (mode === "stores") {
      if (ctx.role === "dealer") return deny(403, "forbidden");
      return NextResponse.json({ ok: true, rows: await storeCounts(sb, ctx) });
    }

    if (mode === "month") {
      const dealer = sp.get("dealer") ?? "";
      const period = sp.get("period") ?? "";
      if (!/^\d{4}-\d{2}$/.test(period)) return deny(400, "period ไม่ถูกต้อง");
      if (!dealer || !canAccessDealer(ctx, dealer)) return deny(403, "forbidden");
      const d = await loadDetail(sb, [dealer], { kind: "month", p: period });
      return NextResponse.json({
        ok: true, model: d.model.get(dealer) ?? null, full,
        opps: d.opps.map((x) => ({ ...x, phone: showPhone(x.phone, full) })),
        resp: d.resp,
      });
    }

    if (mode === "excel") {
      const scope = parseScope(sp.get("scope"));
      if (!scope) return deny(400, "scope ไม่ถูกต้อง");
      const dealerParam = sp.get("dealer") ?? "";
      const multi = dealerParam === "all";
      if (multi && ctx.role === "dealer") return deny(403, "forbidden");
      if (!multi && (!dealerParam || !canAccessDealer(ctx, dealerParam))) return deny(403, "forbidden");
      const counts = (await storeCounts(sb, ctx)).filter((c) => multi || c.code === dealerParam);
      const dealers = multi ? [...new Set(counts.map((c) => c.code))] : [dealerParam];
      if (!dealers.length) return deny(404, "ไม่มีร้านในขอบเขต");
      const d = await loadDetail(sb, dealers, scope);
      const { data: me } = await sb.from("profiles").select("full_name, email").eq("id", real.userId).maybeSingle();
      const who = `${(me?.full_name as string | null) ?? real.email ?? real.userId} (${ROLE_LABEL[real.role] ?? real.role})`;
      const buf = buildExcel({ scope, full, who, counts, opps: d.opps, resp: d.resp, names: d.names, multi });
      await sb.from("data_download_log").insert({ user_id: real.userId, email: real.email, role: real.role, view_as_by: ctx.viewAs ? ctx.viewAs.adminId : null, kind: "eval-response", dealer_code: multi ? null : dealerParam, scope: sp.get("scope"), row_count: d.opps.length + d.resp.length });
      const fname = `สัดส่วนผู้ประเมิน_${multi ? "ทุกร้าน" : dealerParam}_${scopeLabel(scope).replace(/\s+/g, "")}.xlsx`;
      if (buf.length > 3 * 1024 * 1024) {
        const path = `eval-response/${Date.now()}_${multi ? "all" : dealerParam}.xlsx`;
        const { error: upErr } = await sb.storage.from("data-uploads").upload(path, buf, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", upsert: true });
        if (upErr) return deny(500, `upload: ${upErr.message}`);
        const { data: signed, error: sErr } = await sb.storage.from("data-uploads").createSignedUrl(path, 300, { download: fname });
        if (sErr || !signed) return deny(500, sErr?.message ?? "sign failed");
        return NextResponse.redirect(signed.signedUrl, 302);
      }
      return new NextResponse(new Uint8Array(buf), {
        headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`, "Cache-Control": "no-store" },
      });
    }
    return deny(400, "invalid mode");
  } catch (e) {
    return deny(500, e instanceof Error ? e.message : "server error");
  }
}
