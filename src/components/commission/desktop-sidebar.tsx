"use client";
/* เมนูด้านซ้ายบนโน้ตบุ๊ก (lg ขึ้นไป) — ทุกหน้า ทุกบทบาท ; มือถือ/แท็บเล็ตยังใช้เมนูล่าง (BottomNav)
   เมนูหลักเหมือนเมนูล่าง (หน้าหลัก / สอบถาม / แจ้งเตือน / ฉัน) + ทางลัดไปหน้าที่บทบาทนั้นใช้บ่อย
   (ห้องแบบ / Marketing / ทีมคืนเงิน ถูก AppGuard จำกัดหน้าอยู่แล้ว จึงเห็นเฉพาะเมนูของตัวเอง) */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "./icon";
import { NotificationBell } from "./notification-bell";
import { cn } from "@/lib/utils";
import { AREA_HOME, doLogout, useHomeHref, useSession } from "@/lib/commission/session";
import { isAppOwnerRole, isGtTeamRole, isRefundTeamRole, isSaleAdminRole } from "@/lib/commission/types";
import { useAreaV2, useDealerV2, useSalesV2 } from "@/lib/commission/sales-v2";
import { WorkNavSub } from "./work-nav";

type Item = { href: string; icon: string; label: string; match?: (p: string) => boolean };
type Group = { title?: string; items: Item[] };
const ROLE_LABEL: Record<string, string> = { designer: "ห้องแบบ", marketing: "Marketing", finance: "Finance", accounting: "บัญชี", sale_admin: "Sale Admin", refund_approver: "ผู้อนุมัติคืนเงิน", app_owner: "ผู้ดูแลแอป", sales_central: "พนักงานขายส่วนกลาง", admin: "ผู้ดูแลระบบ", sales: "พนักงานขาย", area: "Area / Coach", dealer: "ร้านค้า" };
const under = (base: string) => (p: string) => p === base || p.startsWith(base + "/");

export function DesktopSidebar() {
  const { session } = useSession();
  const home = useHomeHref();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const salesV2 = useSalesV2();
  const dealerV2 = useDealerV2();
  const areaV2 = useAreaV2();
  if (!session) return null;
  const refundTeam = isRefundTeamRole(session.role);
  const boqTeam = session.role === "designer" || session.role === "marketing";
  const ownerTeam = isAppOwnerRole(session.role);
  const saleAdmin = isSaleAdminRole(session.role);
  const gtTeam = isGtTeamRole(session.role);
  const isDealer = !session.isSales && !session.isAdmin && !session.isArea && !refundTeam && !boqTeam && !ownerTeam && !saleAdmin && !gtTeam;

  const groups: Group[] = [];
  if (gtTeam) {
    groups.push({ items: [{ href: "/app/gt", icon: "engineering", label: "แจ้งทำแบบประมาณการ GT", match: under("/app/gt") }] });
  } else if (saleAdmin) {
    groups.push({ items: [{ href: "/app/paylink", icon: "link", label: "ลิงก์ชำระเงิน", match: under("/app/paylink") }, { href: "/app/gt", icon: "engineering", label: "แจ้งทำแบบประมาณการ GT", match: under("/app/gt") }] });
  } else if (ownerTeam) {
    groups.push({ items: [{ href: "/app/accounts/queue", icon: "key", label: "คิวบัญชีแอป", match: under("/app/accounts") }] });
  } else if (refundTeam) {
    groups.push({ items: [{ href: "/app/refund", icon: "currency_exchange", label: "คำขอคืนเงิน", match: under("/app/refund") }] });
  } else if (boqTeam) {
    const g: Item[] = [];
    if (session.role === "marketing") g.push({ href: "/app/boq/overview", icon: "insights", label: "ภาพรวม BOQ", match: (p) => p === "/app/boq/overview" });
    g.push({ href: "/app/boq", icon: "architecture", label: session.role === "designer" ? "งานห้องแบบ" : "รายการงาน BOQ", match: (p) => under("/app/boq")(p) && p !== "/app/boq/overview" });
    groups.push({ items: g });
  } else if (dealerV2) {
    // ร้านค้าหน้าใหม่: เมนูเดียวกับเมนูล่าง
    groups.push({ items: [
      { href: "/app/home", icon: "monitoring", label: "ผลงานของฉัน", match: (p) => p === "/app/home" },
      { href: "/app/work", icon: "checklist", label: "ติดตามงาน", match: (p) => p === "/app/work" },
      { href: "/app/tools", icon: "construction", label: "เครื่องมือ", match: under("/app/tools") },
      { href: "/app/chat", icon: "@assistant", label: "น้องเลขา", match: under("/app/chat") },
    ] });
  } else if (areaV2 && session.isArea) {
    // Area / Coach / หัวหน้า Area หน้าใหม่: เมนูเดียวกับเมนูล่าง
    const wk = { href: AREA_HOME, icon: "checklist", label: "ติดตามงาน", match: (p: string) => p === AREA_HOME };
    const pf = { href: "/app/area-perf", icon: "monitoring", label: "ผลงาน", match: under("/app/area-perf") };
    groups.push({ items: [
      ...(session.areaKind === "coach" || session.areaKind === "re" ? [wk, pf] : [pf, wk]),
      { href: "/app/tools", icon: "construction", label: "เครื่องมือ", match: under("/app/tools") },
      { href: "/app/chat", icon: "@assistant", label: "น้องเลขา", match: under("/app/chat") },
    ] });
  } else if (salesV2) {
    // พนักงานขายหน้าใหม่: เมนูเดียวกับเมนูล่าง (ติดตามงาน / ผลงาน / เครื่องมือ / น้องเลขา ; "ฉัน" อยู่ส่วนล่างของเมนูซ้าย)
    // BOQ / คืนเงิน อยู่ในเครื่องมือ ; Lead / Timeline ขึ้นเป็นงานในติดตามงาน -> ไม่มีกลุ่มทางลัดซ้ำ
    groups.push({ items: [
      { href: "/app/home-staff", icon: "checklist", label: "ติดตามงาน", match: (p) => p === "/app/home-staff" },
      { href: "/app/home-staff/perf", icon: "monitoring", label: "ผลงานของฉัน", match: (p) => p === "/app/home-staff/perf" },
      { href: "/app/tools", icon: "construction", label: "เครื่องมือ", match: under("/app/tools") },
      { href: "/app/chat", icon: "@assistant", label: "น้องเลขา", match: under("/app/chat") },
    ] });
  } else {
    // หน้าหลัก + หน้าข้อมูลที่กำลังดู (Area เลือกร้าน/พนักงาน)
    const main: Item[] = [];
    if (session.isArea) {
      main.push({ href: AREA_HOME, icon: "home", label: "หน้าหลัก", match: (p) => p === AREA_HOME });
      if (session.areaViewRep) main.push({ href: "/app/home-staff", icon: "badge", label: "ข้อมูลพนักงาน", match: (p) => p === "/app/home-staff" });
      else if (session.areaViewDealer) main.push({ href: "/app/home", icon: "storefront", label: "ข้อมูลร้าน", match: (p) => p === "/app/home" });
    } else {
      main.push({ href: home, icon: "home", label: "หน้าหลัก", match: (p) => p === home });
    }
    groups.push({ items: main });

    // ทางลัดตามบทบาท (เหมือนการ์ดในหน้าหลัก)
    const work: Item[] = [];
    if (session.isArea) {
      if (areaV2) work.push({ href: "/app/area-perf", icon: "monitoring", label: "ผลงาน (หน้าใหม่)", match: under("/app/area-perf") });
      work.push({ href: "/app/quote-plan", icon: "request_quote", label: "ใบเสนอราคาแจ้งแผนผลิต", match: (p) => under("/app/quote-plan")(p) && !under("/app/quote-plan/search")(p) }, { href: "/app/quote-plan/search", icon: "manage_search", label: "ค้นหาใบเสนอราคาตามสินค้า", match: under("/app/quote-plan/search") });
      work.push({ href: "/app/sales-overview", icon: "flag", label: "ยอดขายและเป้า", match: under("/app/sales-overview") });
      work.push({ href: "/app/stores", icon: "groups", label: "ร้านที่ดูแลและทีมงาน", match: (p) => under("/app/stores")(p) || under("/app/store")(p) });
      work.push({ href: "/app/map", icon: "map", label: "แผนที่ร้าน", match: under("/app/map") });
      work.push({ href: "/app/eval-tracking", icon: "fact_check", label: "ติดตามการตรวจร้าน", match: under("/app/eval-tracking") });
      work.push({ href: "/app/store-audit", icon: "rule", label: "ตรวจมาตรฐานร้าน", match: under("/app/store-audit") });
      work.push({ href: "/app/line-groups", icon: "forum", label: "ติดตามกลุ่ม Line", match: under("/app/line-groups") });
      work.push({ href: "/app/leads", icon: "contact_phone", label: "ติดตาม Lead Online", match: under("/app/leads") }); work.push({ href: "/app/timeline", icon: "timeline", label: "Timeline ลูกค้า", match: under("/app/timeline") });
      work.push({ href: "/app/employee-requests", icon: "person_add", label: "แจ้งเพิ่มพนักงานใหม่", match: under("/app/employee-requests") });
      work.push({ href: "/app/rep-matching", icon: "link", label: "จับคู่ชื่อพนักงานขาย", match: under("/app/rep-matching") });
      work.push({ href: "/app/accounts", icon: "key", label: "บัญชีแอปของฉัน", match: (p) => p === "/app/accounts" });
    }
    if (session.isAdmin) {
      work.push({ href: "/app/sales-overview", icon: "flag", label: "ยอดขายและเป้า", match: under("/app/sales-overview") });
      work.push({ href: "/app/stores", icon: "groups", label: "ร้านค้าและทีมงาน", match: (p) => under("/app/stores")(p) || under("/app/store")(p) });
      work.push({ href: "/app/map", icon: "map", label: "แผนที่ร้าน", match: under("/app/map") });
      work.push({ href: "/app/quote-plan", icon: "request_quote", label: "ใบเสนอราคาแจ้งแผนผลิต", match: (p) => under("/app/quote-plan")(p) && !under("/app/quote-plan/search")(p) }, { href: "/app/quote-plan/search", icon: "manage_search", label: "ค้นหาใบเสนอราคาตามสินค้า", match: under("/app/quote-plan/search") });
      work.push({ href: "/app/production", icon: "factory", label: "วางแผนการผลิต", match: under("/app/production") });
      work.push({ href: "/app/roadmap", icon: "view_timeline", label: "Project Timeline", match: under("/app/roadmap") });
      work.push({ href: "/app/rep-matching", icon: "link", label: "จับคู่ชื่อพนักงานขาย", match: under("/app/rep-matching") });
      work.push({ href: "/app/accounts/queue", icon: "key", label: "บัญชีแอปพนักงาน", match: under("/app/accounts") });
      work.push({ href: "/app/rep-accounts", icon: "badge", label: "สร้างบัญชีให้พนักงาน", match: under("/app/rep-accounts") });
      work.push({ href: "/app/eval-tracking", icon: "fact_check", label: "ติดตามการตรวจร้าน", match: under("/app/eval-tracking") });
      work.push({ href: "/app/store-audit", icon: "rule", label: "ตรวจมาตรฐานร้าน", match: under("/app/store-audit") });
      work.push({ href: "/app/line-groups", icon: "forum", label: "ติดตามกลุ่ม Line", match: under("/app/line-groups") });
      work.push({ href: "/app/leads", icon: "contact_phone", label: "ติดตาม Lead Online", match: under("/app/leads") }); work.push({ href: "/app/timeline", icon: "timeline", label: "Timeline ลูกค้า", match: under("/app/timeline") });
    }
    if (session.isSales) work.push({ href: "/app/quote-plan", icon: "request_quote", label: "ใบเสนอราคาแจ้งแผนผลิต", match: (p) => under("/app/quote-plan")(p) && !under("/app/quote-plan/search")(p) }, { href: "/app/quote-plan/search", icon: "manage_search", label: "ค้นหาใบเสนอราคาตามสินค้า", match: under("/app/quote-plan/search") });
    if (session.isSales || isDealer) {
      work.push({ href: "/app/leads", icon: "contact_phone", label: "ติดตาม Lead Online", match: under("/app/leads") });
      work.push({ href: "/app/timeline", icon: "timeline", label: "Timeline ลูกค้า", match: under("/app/timeline") });
    }
    if (session.isSales || session.isAdmin || session.isArea) {
      work.push({ href: "/app/boq", icon: "architecture", label: session.isSales ? "คำขอ BOQ ของฉัน" : "รายการงาน BOQ", match: (p) => under("/app/boq")(p) && p !== "/app/boq/overview" && p !== "/app/boq/holidays" && p !== "/app/boq/stores" });
      if (!session.isSales) work.push({ href: "/app/boq/overview", icon: "insights", label: "ภาพรวม BOQ", match: (p) => p === "/app/boq/overview" });
      work.push({ href: "/app/refund", icon: "currency_exchange", label: session.isSales ? "ขอคืนเงินลูกค้า" : "คำขอคืนเงิน", match: under("/app/refund") });
      work.push({ href: "/app/tools", icon: "construction", label: "เครื่องมือช่วยขาย", match: under("/app/tools") });
    }
    if (work.length) groups.push({ title: "งาน", items: work });

    if (session.isAdmin) {
      groups.push({
        title: "จัดการระบบ",
        items: [
          { href: "/app/data-center", icon: "cloud_sync", label: "ศูนย์ข้อมูล", match: under("/app/data-center") },
          { href: "/app/admin-users", icon: "manage_accounts", label: "บัญชีผู้ใช้", match: under("/app/admin-users") },
          { href: "/app/usage", icon: "monitoring", label: "สรุปการใช้งานแอป", match: under("/app/usage") },
          { href: "/app/employee-requests", icon: "person_add", label: "คำขอเพิ่มพนักงาน", match: under("/app/employee-requests") },
          { href: "/app/redemptions", icon: "redeem", label: "อนุมัติแลกของรางวัล", match: under("/app/redemptions") },
          { href: "/app/boq/stores", icon: "storefront", label: "ร้านที่ขอ BOQ ได้", match: (p) => p === "/app/boq/stores" },
          { href: "/app/boq/holidays", icon: "event_busy", label: "วันหยุด (SLA)", match: (p) => p === "/app/boq/holidays" },
        ],
      });
    }
    if (isDealer || session.isSales || session.isAdmin || session.isArea) groups.push({ items: [{ href: "/app/chat", icon: "@assistant", label: "น้องเลขา", match: under("/app/chat") }] });
  }
  const who = session.repName || session.areaName || session.me?.name || (session.role === "dealer" ? session.dealer?.name : null);
  const link = (it: Item) => {
    const active = it.match ? it.match(pathname) : pathname === it.href;
    return (
      <Link key={it.href + it.label} href={it.href} className={cn("flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition", active ? "bg-red-50 text-[#d32029]" : "text-slate-600 hover:bg-slate-50")}>
        <Icon name={it.icon} style={{ fontSize: 20 }} fill={active} />
        <span className="truncate">{it.label}</span>
      </Link>
    );
  };

  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 w-60 flex-col bg-white border-r border-slate-200 z-30">
      <div className="px-5 py-5 border-b border-slate-100">
        <p className="text-[15px] font-bold text-[#d32029]">Retail Comm</p>
        {who && <p className="text-[11.5px] text-slate-600 mt-0.5 truncate">{who}</p>}
        <p className="text-[10.5px] text-slate-400">{ROLE_LABEL[session.role] ?? session.role}</p>
      </div>
      <nav className="flex-1 p-3 space-y-3 overflow-y-auto">
        {groups.map((g, i) => (
          <div key={i} className="space-y-1">
            {g.title && <p className="px-3 pt-1 text-[10.5px] font-bold text-slate-400 uppercase tracking-wide">{g.title}</p>}
            {g.items.map((it) => (salesV2 && it.href === "/app/home-staff" ? <div key={it.href}>{link(it)}<WorkNavSub pathname={pathname} /></div> : link(it)))}
          </div>
        ))}
      </nav>
      <div className="p-3 border-t border-slate-100 space-y-1">
        <NotificationBell variant="sidebar" />
        {link({ href: "/app/member", icon: "person", label: "ฉัน", match: under("/app/member") })}
        <button
          type="button"
          onClick={() => { doLogout(); router.replace("/"); }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-slate-500 hover:bg-slate-50"
        >
          <Icon name="logout" style={{ fontSize: 20 }} />
          ออกจากระบบ
        </button>
      </div>
    </aside>
  );
}
