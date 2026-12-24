import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { REAL_AUTH } from "@/lib/supabase/api-scope";
import { createServiceClient } from "@/lib/supabase/service";
import { PROMO_ROLES, PROMO_STATS_ROLES, loadPromotions } from "@/lib/server/promotions";

const ROLE_LABEL: Record<string, string> = {
  sales: "พนักงานขาย", dealer: "ร้านค้า", area: "Area", coach: "Coach", re: "RE", area_head: "หัวหน้า Area", admin: "Admin", marketing: "Marketing",
};

/** GET: รายการโปรโมชั่น + (Admin / Marketing) สถิติการกด 30 วัน ไม่นับบัญชีทดสอบและโหมดดูในฐานะ */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx && REAL_AUTH) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx && !PROMO_ROLES.has(ctx.role)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const items = await loadPromotions();
  if (!ctx || !PROMO_STATS_ROLES.has(ctx.role)) return NextResponse.json({ ok: true, items });

  const since = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const sb = createServiceClient();
  const rows: { promo_key: string; user_id: string | null; role: string | null; dealer_code: string | null }[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await sb.from("promo_clicks").select("promo_key,user_id,role,dealer_code")
      .gte("created_at", since).eq("is_test", false).eq("view_as", false).order("id").range(from, from + 999);
    if (error) return NextResponse.json({ ok: true, items, statsError: error.message });
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const stats = items.map((p) => {
    const mine = rows.filter((r) => r.promo_key === p.key);
    const byRole = new Map<string, Set<string>>();
    mine.forEach((r) => { const k = r.role ?? "-"; const s = byRole.get(k) ?? new Set(); s.add(r.user_id ?? "-"); byRole.set(k, s); });
    return {
      key: p.key,
      clicks: mine.length,
      users: new Set(mine.map((r) => r.user_id)).size,
      stores: new Set(mine.map((r) => r.dealer_code).filter(Boolean)).size,
      byRole: [...byRole.entries()].map(([role, s]) => ({ role, label: ROLE_LABEL[role] ?? role, users: s.size })).sort((a, b) => b.users - a.users),
      shares: rows.filter((r) => r.promo_key === `${p.key}:copy` || r.promo_key === `${p.key}:line`).length,
    };
  });
  return NextResponse.json({ ok: true, items, stats, days: 30 });
}
