"use client";
/* /app/work = ติดตามงานของร้าน (หน้าใหม่ร้านค้า) — คนที่ยังไม่เปิดหน้าใหม่กลับหน้าหลัก */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { TEST_ACCOUNT_KEY, useSession } from "@/lib/commission/session";
import { useDealerV2 } from "@/lib/commission/sales-v2";
import { DealerWorkScreen } from "./dealer-work-screen";

export function DealerWorkRouter() {
  const v2 = useDealerV2();
  const { ready, session } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!ready || !session || v2) return;
    const known = session.role !== "dealer" || sessionStorage.getItem(TEST_ACCOUNT_KEY) !== null;
    if (known) router.replace(session.isSales ? "/app/home-staff" : "/app/home");
  }, [ready, session, v2, router]);
  return v2 ? <DealerWorkScreen /> : null;
}