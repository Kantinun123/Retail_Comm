"use client";

/* =============================================================
   Auth เฟส 2: login จริงด้วย Supabase (email/password)
   -------------------------------------------------------------
   แนวทาง identity bridge: หลัง login สำเร็จ + ได้ profile ที่ approved
   เขียน role/emp_id/dealer_code ลง sessionStorage keys เดิม (ผ่าน doLogin)
   -> readSession()/useSession()/logic.currentRole() ทำงานเหมือนเดิม
      โดยไม่ต้องแก้ทุก screen
   ============================================================= */
import { createClient } from "@/lib/supabase/client";
import { AREA_HOME, doLogin, LOGGED_OUT_KEY } from "./session";
import type { Role } from "./types";
import { isAppOwnerRole, isGtTeamRole, isRefundTeamRole, isSaleAdminRole } from "@/lib/commission/types";

export interface AuthLoginResult {
  ok: boolean;
  error?: string;
  /** สถานะ profile ถ้าไม่ approved จะบอกไว้ (pending/rejected) */
  status?: string;
  /** role ใน session หลัง login สำเร็จ */
  role?: Role;
  /** บัญชีที่ admin แจกให้ ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน */
  mustChangePassword?: boolean;
}

const MUST_CHANGE_KEY = "mustChangePw";

/** ตั้ง/ล้างธง "ต้องเปลี่ยนรหัสผ่าน" (AppGuard จะพาไปหน้าเปลี่ยนรหัสจนกว่าจะล้าง) */
export function setMustChangePassword(v: boolean) {
  if (v) sessionStorage.setItem(MUST_CHANGE_KEY, "1");
  else sessionStorage.removeItem(MUST_CHANGE_KEY);
}

/** profile.role ที่เป็น Area Manager / Coach (เห็นเฉพาะร้านที่ดูแลตาม rep_store_assignments) */
export function isAreaRole(role: string | null | undefined): boolean {
  return role === "area" || role === "coach" || role === "re" || role === "area_head";
}

/** map profile.role -> Role ของ session (area/coach ใช้ทางแยกใน loginWithEmail)
 *  staff ถือเป็นมุมมองพนักงาน (sales-view) */
function toSessionRole(role: string | null): Role {
  switch (role) {
    case "admin":
      return "admin";
    case "sales":
    case "staff":
      return "sales";
    case "dealer":
    case "area":
    case "re":
    default:
      return "dealer";
  }
}

/** ข้อมูลจาก /api/me ที่ใช้ตั้ง session */
export interface MeInfo {
  role: string;
  name: string | null;
  repCode?: string | null;
  dealerCode: string | null;
  storeCodes: string[] | null;
  mustChangePassword?: boolean;
  email?: string | null;
  /** ผู้บริหาร/ผู้จัดการร้าน: store = ทำงานในนามร้าน (role dealer) ; mine = มุมมองส่วนตัว (role sales) */
  leader?: { position: string; mode: "store" | "mine" } | null;
  /** admin กำลังดูในฐานะผู้ใช้นี้ */
  viewAs?: { adminEmail: string | null; startedAt: string } | null;
}
/** ผู้บริหาร/ผู้จัดการร้าน: จำข้อมูลไว้ให้แถบสลับมุมมอง (ล้างตอนออกจากระบบ) */
export const LEADER_INFO_KEY = "leaderInfo";
export const LEADER_MODE_COOKIE = "rc_leader_mode";
export interface LeaderInfo { position: string; mode: "store" | "mine"; name: string | null }
export function readLeaderInfo(): LeaderInfo | null {
  try { const v = sessionStorage.getItem(LEADER_INFO_KEY); return v ? (JSON.parse(v) as LeaderInfo) : null; } catch { return null; }
}
export function syncLeaderInfo(me: { leader?: { position: string; mode: "store" | "mine" } | null; name?: string | null }) {
  if (me.leader) sessionStorage.setItem(LEADER_INFO_KEY, JSON.stringify({ position: me.leader.position, mode: me.leader.mode, name: me.name ?? null }));
  else sessionStorage.removeItem(LEADER_INFO_KEY);
}
/** sessionStorage key ของแถบ "ดูในฐานะผู้ใช้" (อ่านใน view-as.ts) */
export const VIEW_AS_INFO_KEY = "viewAsInfo";

import { usernameToEmail } from "./username";
export { LOCAL_ACCOUNT_DOMAIN, usernameToEmail } from "./username";

/** login ด้วยชื่อผู้ใช้หรืออีเมล + รหัสผ่าน แล้วตั้ง session (identity bridge) */
export async function loginWithEmail(
  username: string,
  password: string
): Promise<AuthLoginResult> {
  const sb = createClient();

  const { data: auth, error: authErr } = await sb.auth.signInWithPassword({
    email: usernameToEmail(username),
    password,
  });
  if (authErr || !auth.user) {
    const bad = /invalid login credentials/i.test(authErr?.message ?? "");
    return { ok: false, error: bad ? "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" : authErr?.message ?? "เข้าสู่ระบบไม่สำเร็จ" };
  }
  // login ใหม่ = ออกจากโหมด "ดูในฐานะผู้ใช้" ที่อาจค้างอยู่ (cookie ของ admin)
  await fetch("/api/admin/view-as", { method: "DELETE" }).catch(() => {});
  sessionStorage.removeItem(VIEW_AS_INFO_KEY);
  sessionStorage.removeItem("areaLandedPerf"); // login ใหม่ -> Area หน้าใหม่เด้งไปหน้าผลงานอีกครั้ง (ดู area-home-screen)

  // อ่าน profile ของผู้ login (RLS: read own profile)
  const { data: profile, error: pErr } = await sb
    .from("profiles")
    .select("status, role, emp_id, dealer_code, reject_reason, must_change_password")
    .eq("id", auth.user.id)
    .single();

  if (pErr || !profile) {
    await sb.auth.signOut();
    return { ok: false, error: "ไม่พบโปรไฟล์ผู้ใช้" };
  }

  if (profile.status !== "approved") {
    // ยังไม่อนุมัติ/ถูกปฏิเสธ -> ไม่ตั้ง session ; ออกจาก Supabase session ด้วย
    await sb.auth.signOut();
    return {
      ok: false,
      status: profile.status,
      error:
        profile.status === "rejected"
          ? `คำขอถูกปฏิเสธ: ${profile.reject_reason ?? "ติดต่อผู้ดูแลระบบ"}`
          : "บัญชียังไม่ได้รับการอนุมัติ",
    };
  }

  // Area / Coach: ร้านที่ดูแล + ชื่อ มาจาก server (/api/me ใช้ rep_store_assignments) — เหมือน /auth/bridge
  if (isAreaRole(profile.role)) {
    const res = await fetch("/api/me", { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; me?: { name?: string | null; storeCodes?: string[] | null } } | null;
    if (!res.ok || !json?.ok || !json.me) {
      await sb.auth.signOut();
      return { ok: false, error: "อ่านข้อมูลร้านที่ดูแลไม่สำเร็จ ลองใหม่อีกครั้ง" };
    }
    doLogin({ role: "area", areaStores: json.me.storeCodes ?? [], areaName: json.me.name ?? undefined, areaKind: profile.role ?? undefined });
    setMustChangePassword(!!profile.must_change_password);
    return { ok: true, role: "area", mustChangePassword: !!profile.must_change_password };
  }

  // พนักงานขาย (บัญชีจริงรายคน): รหัสพนักงาน + ร้านที่สังกัดมาจาก server (/api/me อ่าน sale_reps ปัจจุบัน)
  if (profile.role === "sales") {
    const res = await fetch("/api/me", { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; me?: MeInfo } | null;
    if (!res.ok || !json?.ok || !json.me?.repCode || !json.me.dealerCode) {
      await sb.auth.signOut();
      return { ok: false, error: "ไม่พบข้อมูลพนักงาน หรือพนักงานพักงานอยู่ ติดต่อผู้ดูแลระบบ" };
    }
    // ผู้บริหาร/ผู้จัดการร้าน: login ใหม่เริ่มที่หน้าร้านเสมอ (ล้างมุมมองส่วนตัวที่เลือกไว้รอบก่อน แล้วอ่านตัวตนใหม่)
    let me2: MeInfo = json.me;
    if (json.me.leader) {
      document.cookie = `${LEADER_MODE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
      const r2 = await fetch("/api/me", { cache: "no-store" }).then((x) => x.json() as Promise<{ ok?: boolean; me?: MeInfo }>).catch(() => null);
      if (r2?.ok && r2.me) me2 = r2.me;
    }
    syncLeaderInfo(me2);
    if (me2.role === "dealer" && me2.leader && me2.dealerCode) {
      doLogin({ role: "dealer", dealerCode: me2.dealerCode });
      setMustChangePassword(!!profile.must_change_password);
      return { ok: true, role: "dealer", mustChangePassword: !!profile.must_change_password };
    }
    doLogin({ role: "sales", dealerCode: json.me.dealerCode, repCode: json.me.repCode, repName: json.me.name ?? undefined });
    setMustChangePassword(!!profile.must_change_password);
    return { ok: true, role: "sales", mustChangePassword: !!profile.must_change_password };
  }

  // ห้องแบบ / Marketing (BOQ DECAAR) / ทีมขอคืนเงิน: ไม่ผูกร้าน
  if (profile.role === "designer" || profile.role === "marketing" || isAppOwnerRole(profile.role) || isRefundTeamRole(profile.role) || isSaleAdminRole(profile.role) || isGtTeamRole(profile.role)) {
    doLogin({ role: profile.role });
    setMustChangePassword(!!profile.must_change_password);
    return { ok: true, role: profile.role, mustChangePassword: !!profile.must_change_password };
  }

  // identity bridge: เขียนลง sessionStorage keys เดิม
  const role = toSessionRole(profile.role);
  doLogin({
    role,
    dealerCode: profile.dealer_code ?? undefined,
    empId: role === "sales" ? profile.emp_id ?? undefined : undefined,
  });

  setMustChangePassword(!!profile.must_change_password);
  return { ok: true, role, mustChangePassword: !!profile.must_change_password };
}

/** หน้าแรกหลัง login ตาม role ของ session */
export function homeForRole(role: Role | undefined | null): string {
  if (role === "marketing") return "/app/boq/overview";
  if (role === "designer") return "/app/boq";
  if (isRefundTeamRole(role)) return "/app/refund";
  if (isAppOwnerRole(role)) return "/app/accounts/queue";
  if (isSaleAdminRole(role)) return "/app/paylink";
  if (isGtTeamRole(role)) return "/app/gt";
  return role === "sales" ? "/app/home-staff" : role === "area" ? AREA_HOME : "/app/home";
}

/** มี Supabase session จริง (ไม่ใช่ anonymous ของเดโม) ค้างอยู่ในเครื่องหรือไม่ — อ่านจาก storage ในเครื่อง ไม่ยิง network */
export async function hasRealAuthSession(): Promise<boolean> {
  const { data } = await createClient().auth.getSession();
  return !!data.session && !data.session.user.is_anonymous;
}

/** หน้าที่ปลอดภัยสำหรับ ?next= (ต้องเป็นหน้าในแอป กัน open redirect) */
function safeNext(next: string | null | undefined): string | null {
  return next && /^\/app\/[\w\-/]*$/.test(next) && next !== "/app/change-password" ? next : null;
}

/** เปิดแอปใหม่ (PWA ปิดแล้วเปิด -> sessionStorage ถูกล้าง) แต่ Supabase ยังจำการ login:
 *  สร้าง session ฝั่ง client ใหม่จาก /api/me แล้วคืนหน้าที่ควรไป ; null = ต้อง login ใหม่
 *  - บัญชีถูกระงับ/ยังไม่อนุมัติ -> ออกจาก Supabase session ด้วย ไม่ให้วนซ้ำ */
export async function restoreSession(next?: string | null): Promise<string | null> {
  if (sessionStorage.getItem(LOGGED_OUT_KEY) === "1") return null; // เพิ่งกดออกจากระบบในแท็บนี้
  if (!(await hasRealAuthSession())) return null;
  const res = await fetch("/api/me", { cache: "no-store" });
  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    me?: MeInfo;
  } | null;
  const me = json?.ok ? json.me : undefined;
  if (!res.ok || !me) {
    if (res.status === 401 || res.status === 403) await createClient().auth.signOut();
    return null;
  }
  // server ยังอยู่ในโหมด "ดูในฐานะผู้ใช้" (เช่น เปิดแอปใหม่แล้ว sessionStorage หาย) -> แสดงแถบเตือนให้ตรงกับ server
  if (me.viewAs && !sessionStorage.getItem(VIEW_AS_INFO_KEY)) {
    sessionStorage.setItem(VIEW_AS_INFO_KEY, JSON.stringify({ userId: "", name: me.name, email: me.email ?? null, role: me.role, startedAt: me.viewAs.startedAt }));
  } else if (!me.viewAs) {
    sessionStorage.removeItem(VIEW_AS_INFO_KEY);
  }

  syncLeaderInfo(me);
  let role: Role;
  if (me.role === "admin") {
    role = "admin";
    doLogin({ role });
  } else if (isAreaRole(me.role)) {
    role = "area";
    doLogin({ role, areaStores: me.storeCodes ?? [], areaName: me.name ?? undefined, areaKind: me.role });
  } else if (me.role === "dealer" && me.dealerCode) {
    role = "dealer";
    doLogin({ role, dealerCode: me.dealerCode });
  } else if (me.role === "designer" || me.role === "marketing" || isAppOwnerRole(me.role) || isRefundTeamRole(me.role) || isSaleAdminRole(me.role) || isGtTeamRole(me.role)) {
    role = me.role;
    doLogin({ role });
  } else if (me.role === "sales" && me.repCode && me.dealerCode) {
    role = "sales";
    doLogin({ role, dealerCode: me.dealerCode, repCode: me.repCode, repName: me.name ?? undefined });
  } else {
    return null;
  }
  setMustChangePassword(!!me.mustChangePassword);
  if (me.mustChangePassword) return "/app/change-password";
  return safeNext(next) ?? homeForRole(role);
}

/** ผู้บริหาร/ผู้จัดการร้าน: สลับ หน้าร้าน <-> มุมมองส่วนตัว ; คืนหน้าที่ควรไป (null = สลับไม่ได้) */
export async function switchLeaderMode(mode: "store" | "mine"): Promise<string | null> {
  if (mode === "mine") document.cookie = `${LEADER_MODE_COOKIE}=mine; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
  else document.cookie = `${LEADER_MODE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  sessionStorage.removeItem(LOGGED_OUT_KEY);
  return restoreSession();
}
/** ออกจากระบบทั้ง Supabase session และ sessionStorage */
export async function logoutAll(): Promise<void> {
  const sb = createClient();
  await sb.auth.signOut();
}
