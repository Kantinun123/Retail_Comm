"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AREA_HOME, doLogin } from "@/lib/commission/session";
import { isAreaRole, setMustChangePassword, syncLeaderInfo } from "@/lib/commission/auth-login";
import { isAppOwnerRole, isGtTeamRole, isRefundTeamRole, isSaleAdminRole } from "@/lib/commission/types";

interface Me {
  role: string;
  name: string | null;
  storeCodes: string[] | null;
  dealerCode: string | null;
  repCode?: string | null;
  mustChangePassword?: boolean;
  leader?: { position: string; mode: "store" | "mine" } | null;
}

/** หลัง login ด้วย Microsoft: อ่านตัวตนจริงจาก /api/me แล้วตั้ง session (identity bridge) */
export default function AuthBridgePage() {
  const router = useRouter();
  const [message, setMessage] = useState("กำลังตรวจสอบสิทธิ์...");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // login ใหม่ = ออกจากโหมด "ดูในฐานะผู้ใช้" ที่อาจค้างอยู่ (cookie) ก่อนอ่านตัวตน
        await fetch("/api/admin/view-as", { method: "DELETE" }).catch(() => {});
        sessionStorage.removeItem("viewAsInfo");
        // ผู้บริหาร/ผู้จัดการร้าน: login ใหม่เริ่มที่หน้าร้าน (ล้างมุมมองส่วนตัวที่เลือกไว้รอบก่อน) ก่อนอ่านตัวตน
        document.cookie = "rc_leader_mode=; path=/; max-age=0; SameSite=Lax";
        const res = await fetch("/api/me", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 403) {
          router.replace("/auth/pending");
          return;
        }
        const json = (await res.json()) as { ok: boolean; me?: Me };
        if (!json.ok || !json.me) {
          setMessage("เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่");
          setTimeout(() => router.replace("/"), 1500);
          return;
        }
        const { role, name, storeCodes } = json.me;
        // ผู้บริหาร/ผู้จัดการร้าน: จำข้อมูลไว้ให้แถบสลับมุมมอง
        syncLeaderInfo(json.me);
        if (role === "admin") {
          doLogin({ role: "admin" });
          router.replace("/app/home");
        } else if (isAreaRole(role)) {
          doLogin({ role: "area", areaStores: storeCodes ?? [], areaName: name ?? undefined, areaKind: role });
          setMustChangePassword(!!json.me.mustChangePassword);
          router.replace(json.me.mustChangePassword ? "/app/change-password" : AREA_HOME);
        } else if (role === "dealer" && json.me.dealerCode) {
          doLogin({ role: "dealer", dealerCode: json.me.dealerCode });
          setMustChangePassword(!!json.me.mustChangePassword);
          router.replace(json.me.mustChangePassword ? "/app/change-password" : "/app/home");
        } else if (role === "designer" || role === "marketing" || isAppOwnerRole(role) || isRefundTeamRole(role) || isSaleAdminRole(role) || isGtTeamRole(role)) {
          doLogin({ role });
          setMustChangePassword(!!json.me.mustChangePassword);
          router.replace(json.me.mustChangePassword ? "/app/change-password" : role === "marketing" ? "/app/boq/overview" : role === "designer" ? "/app/boq" : isSaleAdminRole(role) ? "/app/paylink" : isGtTeamRole(role) ? "/app/gt" : isAppOwnerRole(role) ? "/app/accounts/queue" : "/app/refund");
        } else if (role === "sales" && json.me.repCode && json.me.dealerCode) {
          doLogin({ role: "sales", dealerCode: json.me.dealerCode, repCode: json.me.repCode, repName: name ?? undefined });
          setMustChangePassword(!!json.me.mustChangePassword);
          router.replace(json.me.mustChangePassword ? "/app/change-password" : "/app/home-staff");
        } else {
          // sales ยังใช้ล็อกอินเดโมในรอบนี้
          setMessage("บัญชีประเภทนี้ยังไม่เปิดให้ใช้ Microsoft login");
          setTimeout(() => router.replace("/"), 2000);
        }
      } catch {
        if (!cancelled) setMessage("เกิดข้อผิดพลาด กรุณาลองใหม่");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="min-h-svh flex items-center justify-center text-slate-500 text-sm">
      {message}
    </div>
  );
}
