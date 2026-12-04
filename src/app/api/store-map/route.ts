import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

const MAP_ROLES = new Set(["admin", "area_head", "area", "coach", "re"]);

/** ช่วงสะสมตั้งแต่ ม.ค. ถึงเดือนที่ครบล่าสุด (เดือน ม.ค. ใช้ ม.ค.) ตามเวลาไทย */
function ytdRange() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  const to = m === 1 ? 1 : m - 1;
  return { from: `${y}-01`, to: `${y}-${String(to).padStart(2, "0")}`, year: y, months: to };
}

async function allRows<T>(build: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** GET /api/store-map -> ร้านในขอบเขต + พิกัด + Area/Coach + ยอดสะสมเทียบเป้า (สินค้า / บริการ) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!MAP_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const scope = ctx.allowedDealerCodes;
  if (scope !== "all" && scope.length === 0) return NextResponse.json({ ok: true, range: ytdRange(), stores: [] });

  const sb = createServiceClient();
  let dq = sb.from("dealers").select("code, name, model, region, province, address, lat, lng, geo_source, geo_warn").eq("is_active", true).order("code");
  if (scope !== "all") dq = dq.in("code", scope);
  const { data: dl, error } = await dq;
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const codes = (dl ?? []).map((d) => d.code as string);
  const range = ytdRange();

  type Asg = { rep_code: string; dealer_code: string; role_in_store: string };
  type Kpi = { kind: string; dealer_code: string; actual: number };
  type Tg = { kind: string; dealer_code: string; target: number };
  const kinds = ["product_sales", "service_sales"];
  const [asg, act, tg] = await Promise.all([
    allRows<Asg>((f) => sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store").in("dealer_code", codes).in("role_in_store", ["manager", "coach"]).order("id").range(f, f + 999)),
    allRows<Kpi>((f) => sb.from("kpi_actuals_monthly").select("kind, dealer_code, actual").in("dealer_code", codes).in("kind", kinds).gte("period", range.from).lte("period", range.to).order("kind").order("dealer_code").order("period").order("group3").range(f, f + 999)),
    allRows<Tg>((f) => sb.from("sales_targets").select("kind, dealer_code, target").in("dealer_code", codes).in("kind", kinds).gte("period", range.from).lte("period", range.to).order("id").range(f, f + 999)),
  ]);
  const repCodes = [...new Set(asg.map((a) => a.rep_code))];
  const { data: reps } = repCodes.length
    ? await sb.from("sale_reps").select("rep_code, name, nickname, is_active").in("rep_code", repCodes)
    : { data: [] as { rep_code: string; name: string | null; nickname: string | null; is_active: boolean | null }[] };
  const repName = new Map((reps ?? []).filter((r) => r.is_active !== false).map((r) => [r.rep_code as string, `${r.name ?? r.rep_code}${r.nickname ? ` (${r.nickname})` : ""}`]));

  const sum = new Map<string, number>();
  const add = (k: string, v: number) => sum.set(k, (sum.get(k) ?? 0) + (Number(v) || 0));
  act.forEach((r) => add(`a|${r.kind}|${r.dealer_code}`, r.actual));
  tg.forEach((r) => add(`t|${r.kind}|${r.dealer_code}`, r.target));
  const metric = (kind: string, code: string) => {
    const a = sum.get(`a|${kind}|${code}`) ?? 0, t = sum.get(`t|${kind}|${code}`) ?? 0;
    return { actual: Math.round(a), target: Math.round(t), pct: t > 0 ? Math.round((a / t) * 1000) / 10 : null };
  };
  const admin = ctx.role === "admin";
  const stores = (dl ?? []).map((d) => {
    const mine = asg.filter((a) => a.dealer_code === d.code && repName.has(a.rep_code));
    const pick = (role: string) => mine.filter((a) => a.role_in_store === role).map((a) => ({ code: a.rep_code, name: repName.get(a.rep_code)! }));
    return {
      code: d.code, name: d.name, model: d.model, region: d.region, province: d.province, address: d.address,
      lat: d.lat, lng: d.lng, manual: d.geo_source === "manual", ...(admin ? { warn: d.geo_warn } : {}),
      areas: pick("manager"), coaches: pick("coach"),
      product: metric("product_sales", d.code), service: metric("service_sales", d.code),
    };
  });
  return NextResponse.json({ ok: true, range, stores });
}
