import { NextResponse } from "next/server";
import { getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * สรุปการใช้งานแอป (Admin ทุกคน) — GET
 * - ผู้ใช้จริงที่ approved ทุกบัญชี (ไม่รวมบัญชีทดสอบ) + เข้าล่าสุด (auth.users.last_sign_in_at / auth.sessions.refreshed_at) ผ่าน RPC usage_users()
 * - ใช้ตัวตนจริง (ไม่ใช่ "ดูในฐานะผู้ใช้") และต้องเป็น admin เท่านั้น
 * - "เข้าล่าสุด" เป็นค่าโดยประมาณ: ผู้ใช้ที่เปิดแอปค้างไว้ session ต่ออายุเอง ไม่มีการล็อกอินใหม่
 */
export type UsageRoleKey = "area_head" | "area" | "coach" | "dealer" | "sales" | "central";
export interface UsageUser {
  id: string; name: string; roleKey: UsageRoleKey; roleRaw: string; storeCode: string | null; storeName: string | null; model: string | null;
  phone: string | null; accountDays: number; seenDays: number | null; signInDays: number | null; device: string | null; sessions: number;
}
export interface UsageSilentStore { code: string; name: string; model: string | null; accounts: number; seenDays: number | null; area: string | null; coach: string | null }
export interface UsageResult { ok: true; today: string; users: UsageUser[]; silentStores: UsageSilentStore[] }

const ROLE_KEY: Record<string, UsageRoleKey> = {
  area_head: "area_head", area: "area", coach: "coach", re: "coach", dealer: "dealer", sales: "sales", sales_central: "sales",
};
const bkkDate = (d: Date) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const dayDiff = (iso: string | null, todayMs: number) => (iso ? Math.max(0, Math.round((todayMs - Date.parse(bkkDate(new Date(iso)))) / 864e5)) : null);
function device(ua: string | null): string | null {
  if (!ua) return null;
  if (/iPhone|iPad|iPod/i.test(ua)) return "iPhone/iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows|Macintosh|Linux/i.test(ua)) return "คอมพิวเตอร์";
  return "อื่นๆ";
}
const label = (r: { name?: string | null; nickname?: string | null } | undefined) => (r?.name ? `${r.name}${r.nickname ? ` (${r.nickname})` : ""}` : null);

export async function GET() {
  const real = await getRealAuthContext();
  if (!real) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (real.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const sb = createServiceClient();
  try {
    const { data: rows, error } = await sb.rpc("usage_users");
    if (error) throw new Error(error.message);
    type Row = { user_id: string; email: string | null; full_name: string | null; role: string; dealer_code: string | null; rep_code: string | null; phone: string | null; is_test: boolean; created_at: string; last_sign_in_at: string | null; last_seen: string | null; last_agent: string | null; session_count: number };
    const list = ((rows ?? []) as Row[]).filter((r) => !r.is_test);
    const repCodes = [...new Set(list.map((r) => r.rep_code).filter(Boolean))] as string[];
    const [{ data: reps }, { data: dealers }, { data: asg }] = await Promise.all([
      repCodes.length ? sb.from("sale_reps").select("rep_code, name, nickname, dealer_code, phone").in("rep_code", repCodes) : Promise.resolve({ data: [] as { rep_code: string; name: string; nickname: string | null; dealer_code: string | null; phone: string | null }[] }),
      sb.from("dealers").select("code, name, model, is_active"),
      sb.from("rep_store_assignments").select("rep_code, dealer_code, role_in_store"),
    ]);
    const repBy = new Map((reps ?? []).map((r) => [r.rep_code as string, r]));
    const dealerBy = new Map((dealers ?? []).map((d) => [d.code as string, d]));
    const today = bkkDate(new Date());
    const todayMs = Date.parse(today);

    const users: UsageUser[] = list.map((r) => {
      const rep = r.rep_code ? repBy.get(r.rep_code) : undefined;
      const storeCode = r.dealer_code ?? rep?.dealer_code ?? null;
      const d = storeCode ? dealerBy.get(storeCode) : undefined;
      return {
        id: r.user_id,
        name: label(rep) ?? r.full_name ?? r.email ?? "ไม่ระบุชื่อ",
        roleKey: ROLE_KEY[r.role] ?? "central", roleRaw: r.role,
        storeCode, storeName: (d?.name as string | undefined) ?? null, model: (d?.model as string | undefined) ?? null,
        phone: r.phone ?? rep?.phone ?? null,
        accountDays: dayDiff(r.created_at, todayMs) ?? 0, seenDays: dayDiff(r.last_seen, todayMs), signInDays: dayDiff(r.last_sign_in_at, todayMs),
        device: device(r.last_agent), sessions: r.session_count,
      };
    });

    // ร้านเงียบ: ร้านที่เปิดใช้งานและทุกบัญชีของร้าน (ร้านค้า + พนักงาน) ไม่เข้ามาเกิน 14 วัน หรือยังไม่เคยเข้า
    const byStore = new Map<string, UsageUser[]>();
    users.forEach((u) => { if (u.storeCode && (u.roleKey === "dealer" || u.roleKey === "sales")) byStore.set(u.storeCode, [...(byStore.get(u.storeCode) ?? []), u]); });
    const repName = (code: string) => label(repBy.get(code)) ?? null;
    const named = (dealer: string, role: string) => {
      const a = (asg ?? []).find((x) => x.dealer_code === dealer && x.role_in_store === role);
      return a ? repName(a.rep_code as string) ?? null : null;
    };
    // รายชื่อ Area / Coach ของร้านอาจไม่อยู่ในรายการบัญชี -> ดึงชื่อเพิ่ม
    const needNames = [...new Set((asg ?? []).map((a) => a.rep_code as string).filter((c) => !repBy.has(c)))];
    if (needNames.length) {
      const { data: more } = await sb.from("sale_reps").select("rep_code, name, nickname").in("rep_code", needNames);
      (more ?? []).forEach((r) => repBy.set(r.rep_code as string, r as never));
    }
    const silentStores: UsageSilentStore[] = [...byStore.entries()]
      .filter(([code, us]) => dealerBy.get(code)?.is_active !== false && us.every((u) => u.seenDays === null || u.seenDays >= 14))
      .map(([code, us]) => {
        const seen = us.map((u) => u.seenDays).filter((x): x is number => x !== null);
        return { code, name: (dealerBy.get(code)?.name as string) ?? code, model: (dealerBy.get(code)?.model as string | undefined) ?? null, accounts: us.length, seenDays: seen.length ? Math.min(...seen) : null, area: named(code, "manager"), coach: named(code, "coach") };
      })
      .sort((a, b) => (b.seenDays ?? 9999) - (a.seenDays ?? 9999));
    return NextResponse.json({ ok: true, today, users, silentStores } satisfies UsageResult, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "server error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
