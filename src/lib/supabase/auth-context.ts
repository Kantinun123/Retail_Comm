import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { leaderMayViewAs } from "@/lib/server/store-access";
import { AREA_VIEW_AS_ROLES, VIEW_AS_COOKIE, areaMayViewAs, canUseViewAs, decodeViewAs } from "@/lib/server/view-as";

/**
 * ตัวตนผู้ใช้จริงฝั่ง server (จาก cookie session ของ Supabase Auth + profiles)
 * - คืน null ถ้าไม่มี session จริง (รวมถึง anonymous ของโหมดเดโม) หรือโปรไฟล์ยังไม่ approved
 * - allowedDealerCodes: "all" = ทุกร้าน (admin), ไม่งั้นเป็นรายการร้านที่เข้าถึงได้
 *   - area/coach/re : ร้านที่ผูกใน rep_store_assignments ด้วย profiles.rep_code
 *   - area_head     : หัวหน้า Area — ทุกร้านใน rep_store_assignments (มุมมองแบบ Area)
 *   - dealer  : ร้านเดียวตาม profiles.dealer_code
 */
export interface AuthContext {
  userId: string;
  email: string | null;
  role: string;
  repCode: string | null;
  dealerCode: string | null;
  mustChangePassword: boolean;
  allowedDealerCodes: "all" | string[];
  /** บัญชีทดสอบ (ผูกกับคนจริงเพื่อเช็คหน้าจอ) — แก้ข้อมูลส่วนตัวไม่ได้ */
  isTest: boolean;
  /** ผู้บริหารร้าน / ผู้จัดการร้านที่เข้าใช้งานในนามร้าน (role = dealer) หรือเลือกดูมุมมองส่วนตัว (role = sales) ; ใช้บันทึกว่าใครทำจริง */
  leader?: { repCode: string; position: "store_exec" | "store_mgr"; mode: "store" | "mine" };
  /** มีค่าเมื่อ admin กำลัง "ดูในฐานะผู้ใช้" นี้ (อ่านอย่างเดียว) — ตัวตนจริงของผู้ดูอยู่ที่นี่ */
  viewAs?: { adminId: string; adminEmail: string | null; logId: number | null; startedAt: number; /** ผู้ดูแลร้าน (พนักงานที่ Admin เปิดสิทธิ์) เป็นผู้ดู ไม่ใช่ Admin/Area */ byLeader?: boolean };
}

/**
 * ตัวตนที่ใช้คำนวณสิทธิ์ของ request นี้
 * - ปกติ = ผู้ใช้ที่ login
 * - admin ที่ได้รับอนุญาตและมี cookie "ดูในฐานะผู้ใช้" = ผู้ใช้เป้าหมาย (ทุก API จึงเห็นข้อมูล/สิทธิ์เดียวกับผู้ใช้คนนั้น)
 *   งานที่ต้องใช้ตัวตนจริง (เริ่ม/ออกจากโหมดดูในฐานะ) ให้ใช้ getRealAuthContext()
 */
export async function getAuthContext(): Promise<AuthContext | null> {
  const real = await getRealAuthContext();
  if (!real) return real;
  const isAdminViewer = real.role === "admin" && canUseViewAs(real.email);
  // พนักงานขายอาจเป็นผู้ดูแลร้านที่ Admin เปิดสิทธิ์ดูข้อมูลร้าน -> ตรวจ cookie ก่อน (ไม่มี cookie = คืนตัวตนจริงทันที ไม่เสียเวลา query)
  const maybeLeader = real.role === "sales";
  if (!isAdminViewer && !AREA_VIEW_AS_ROLES.has(real.role) && !maybeLeader) return real;
  let raw: string | undefined;
  try {
    raw = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  } catch {
    return real; // นอก request scope
  }
  const p = decodeViewAs(raw);
  if (!p || p.a !== real.userId) return real;
  const { data: tp } = await createServiceClient()
    .from("profiles")
    .select("role, status, rep_code, dealer_code, must_change_password, is_test, email")
    .eq("id", p.t)
    .maybeSingle();
  // Area/Coach/หัวหน้า Area: ใช้ cookie ได้เฉพาะเป้าหมายที่เป็นบัญชีร้านค้าในร้านที่ดูแล (ตรวจซ้ำทุก request)
  // ผู้ดูแลร้าน (sales ที่ Admin เปิดสิทธิ์): ร้านตัวเอง (ระดับ 1) / พนักงานในร้านตัวเอง (ระดับ 2)
  let byLeader = false;
  if (!isAdminViewer) {
    if (maybeLeader) {
      if (!(tp && (await leaderMayViewAs(real, tp)))) return real;
      byLeader = true;
    } else if (!(tp && areaMayViewAs(real, tp))) return real;
  }
  const target = await contextFromProfile(p.t, (tp?.email as string | null) ?? null, tp);
  if (!target) return null; // ผู้ใช้เป้าหมายยังไม่อนุมัติ/ถูกระงับ = เห็นเหมือนเขา (เข้าไม่ได้)
  // ไม่บังคับเปลี่ยนรหัสผ่านแทนผู้ใช้ (อ่านอย่างเดียว)
  return { ...target, mustChangePassword: false, viewAs: { adminId: real.userId, adminEmail: real.email, logId: p.l, startedAt: p.s, byLeader } };
}

/** ตัวตนจริงของผู้ login (ไม่สนโหมดดูในฐานะ) */
export async function getRealAuthContext(): Promise<AuthContext | null> {
  const sb = await createClient();
  const { data: auth } = await sb.auth.getUser();
  const user = auth.user;
  if (!user || user.is_anonymous) return null;

  const { data: profile } = await sb
    .from("profiles")
    .select("role, status, rep_code, dealer_code, must_change_password, is_test")
    .eq("id", user.id)
    .single();
  return contextFromProfile(user.id, user.email ?? null, profile);
}

/** cookie เลือกมุมมองของผู้บริหาร/ผู้จัดการร้าน (ตั้งจาก client ; มีแต่ค่า "mine" = ลดสิทธิ์เป็นพนักงาน จึงไม่ใช่ช่องโหว่) */
export const LEADER_MODE_COOKIE = "rc_leader_mode";
export interface ProfileForContext {
  role: string | null;
  status: string | null;
  rep_code: string | null;
  dealer_code: string | null;
  must_change_password: boolean | null;
  is_test: boolean | null;
}
/**
 * สร้างขอบเขตสิทธิ์จากโปรไฟล์ (ใช้ร่วมกันระหว่าง request ที่มี cookie และงานเบื้องหลัง เช่น cron แจ้งเตือน)
 * คืน null ถ้าโปรไฟล์ยังไม่ approved / ไม่มี role / พนักงานขายพักงาน
 */
export async function contextFromProfile(userId: string, email: string | null, profileIn: ProfileForContext | null): Promise<AuthContext | null> {
  const profile = profileIn ? { ...profileIn } : null;
  if (!profile || profile.status !== "approved" || !profile.role) return null;

  let allowed: "all" | string[] = [];
  if (profile.role === "admin") {
    allowed = "all";
  } else if (profile.role === "area_head") {
    // หัวหน้า Area: เห็นทุกร้านที่มี Area ดูแล (รวมของทุก Area) ในมุมมองแบบ Area
    const svc = createServiceClient();
    const { data } = await svc.from("rep_store_assignments").select("dealer_code");
    allowed = Array.from(new Set((data ?? []).map((r) => r.dealer_code as string)));
  } else if (profile.role === "area" || profile.role === "coach" || profile.role === "re") {
    if (profile.rep_code) {
      const svc = createServiceClient();
      const { data } = await svc
        .from("rep_store_assignments")
        .select("dealer_code")
        .eq("rep_code", profile.rep_code);
      allowed = Array.from(new Set((data ?? []).map((r) => r.dealer_code as string)));
    }
  } else if (profile.role === "sales") {
    // พนักงานขาย: ร้านมาจาก sale_reps ปัจจุบัน (ย้ายร้านแล้วตามทันที) ; พักงาน/ไม่พบ = ไม่มีสิทธิ์
    if (!profile.rep_code) return null;
    const { data: rep } = await createServiceClient()
      .from("sale_reps")
      .select("dealer_code, is_active, position, leader_dealer_access")
      .eq("rep_code", profile.rep_code)
      .maybeSingle();
    if (!rep || rep.is_active === false || !rep.dealer_code) return null;
    profile.dealer_code = rep.dealer_code as string;
    allowed = [profile.dealer_code];
    // ผู้บริหารร้าน / ผู้จัดการร้าน: ทำงานในนามร้านเท่าบัญชีร้าน (role = dealer) ; Admin ปิดสิทธิ์รายคนได้ ; cookie rc_leader_mode=mine = เลือกดูมุมมองส่วนตัว (พนักงาน)
    const pos = rep.position as string | null;
    if ((pos === "store_exec" || pos === "store_mgr") && rep.leader_dealer_access !== false) {
      let mine = false;
      try { mine = (await cookies()).get(LEADER_MODE_COOKIE)?.value === "mine"; } catch { /* นอก request scope */ }
      const leader: NonNullable<AuthContext["leader"]> = { repCode: profile.rep_code, position: pos, mode: mine ? "mine" : "store" };
      if (!mine) {
        return { userId, email, role: "dealer", repCode: profile.rep_code, dealerCode: profile.dealer_code, mustChangePassword: !!profile.must_change_password, allowedDealerCodes: allowed, isTest: profile.is_test === true, leader };
      }
      return { userId, email, role: "sales", repCode: profile.rep_code, dealerCode: profile.dealer_code, mustChangePassword: !!profile.must_change_password, allowedDealerCodes: allowed, isTest: profile.is_test === true, leader };
    }
  } else if (profile.dealer_code) {
    allowed = [profile.dealer_code];
  }

  return {
    userId,
    email,
    role: profile.role,
    repCode: profile.rep_code ?? null,
    dealerCode: profile.dealer_code ?? null,
    mustChangePassword: !!profile.must_change_password,
    allowedDealerCodes: allowed,
    isTest: profile.is_test === true,
  };
}

/**
 * ผู้ใช้ที่ไม่ใช่ admin/พนักงาน (ร้าน / Area / Coach / หัวหน้า Area) ขอดูข้อมูลรายพนักงาน (repCode):
 * พนักงานต้องสังกัดร้านที่ผู้ใช้เข้าถึงได้ (และตรงกับ dealerCode ถ้าระบุมา)
 * — กันการเปลี่ยน repCode ไปดูพนักงานร้านอื่น (RPC รายคนบางตัวไม่สนใจ p_dealer เมื่อมี p_rep)
 * คืนรหัสร้านที่พนักงานสังกัด หรือ null = ไม่อนุญาต
 */
export async function repDealerIfAllowed(ctx: AuthContext, repCode: string, dealerCode: string | null): Promise<string | null> {
  const { data } = await createServiceClient().from("sale_reps").select("dealer_code").eq("rep_code", repCode).maybeSingle();
  const repDealer = (data?.dealer_code as string | null) ?? null;
  if (!repDealer) return ctx.allowedDealerCodes === "all" ? "" : null;
  if (dealerCode && dealerCode !== repDealer) return null;
  return canAccessDealer(ctx, repDealer) ? repDealer : null;
}

/** ร้าน dealerCode อยู่ในขอบเขตของผู้ใช้หรือไม่ */
export function canAccessDealer(ctx: AuthContext, dealerCode: string): boolean {
  return ctx.allowedDealerCodes === "all" || ctx.allowedDealerCodes.includes(dealerCode);
}
