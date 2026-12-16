"use client";
/* หน้า "ฉัน" แยกตามบทบาท
   - Admin / หัวหน้า Area / Area / Coach -> MyProfileScreen (ข้อมูลของฉัน + ทีม)
   - พนักงานขายหน้าใหม่ (flag NEXT_PUBLIC_SALES_V2 หรือบัญชีทดสอบ) -> SalesMeScreen
   - ร้านค้า / พนักงานขาย -> MemberScreen เดิม (ข้อมูลร้าน, แต้ม, เช็คอิน ฯลฯ) */
import { useSession } from "@/lib/commission/session";
import { useDealerV2, useSalesV2 } from "@/lib/commission/sales-v2";
import { DealerMeScreen } from "./dealer-home/dealer-me-screen";
import { MemberScreen } from "./member-screen";
import { MyProfileScreen } from "./my-profile-screen";
import { SalesMeScreen } from "./sales-home/sales-me-screen";
export function MemberRouter() {
  const { session, ready } = useSession();
  const v2 = useSalesV2();
  const dv2 = useDealerV2();
  if (!ready || !session) return null;
  if (v2) return <SalesMeScreen />;
  if (dv2) return <DealerMeScreen />;
  return session.isAdmin || session.isArea ? <MyProfileScreen /> : <MemberScreen />;
}
