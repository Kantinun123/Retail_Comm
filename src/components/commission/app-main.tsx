"use client";
/* กรอบหน้าแอปตามขนาดจอ (ทุกหน้า)
   - มือถือ (< 768px)     : กว้างแบบมือถือ (max-w-md) + เมนูล่าง — เหมือนเดิม
   - แท็บเล็ต (768–1023px) : เนื้อหากว้างขึ้น (max-w-2xl) + เมนูล่าง
   - โน้ตบุ๊ก (≥ 1024px)  : เมนูซ้าย (DesktopSidebar) แทนเมนูล่าง ; เนื้อหา max-w-3xl
     หน้าที่จัด layout จอกว้างแล้ว (isWidePath) ขยายได้ถึง 1280px */
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { DesktopSidebar } from "./desktop-sidebar";
/** หน้าที่จัด layout จอกว้างแล้ว (เพิ่มทีละหน้าเมื่อปรับ layout แล้ว) */
export const WIDE_PREFIXES = [ "/app/hse", "/app/map", "/app/production", "/app/sales-overview", "/app/roadmap",
  "/app/boq", "/app/refund", "/app/accounts", "/app/tools",
  "/app/home", "/app/home-staff", "/app/area-home", "/app/product-sales", "/app/service-sales",
  // หน้าผลประโยชน์รายเดือน (การ์ดเดือน 2–3 คอลัมน์) + รายการร้าน
  "/app/back-margin", "/app/commission-product", "/app/ba-incentive", "/app/ba-profit-share",
  "/app/lhs-commission", "/app/lhs-purchase-discount", "/app/benefit-store", "/app/benefit-staff", "/app/stores",
  // งานติดตาม / จัดการ (การ์ด 2 คอลัมน์)
  "/app/eval-tracking", "/app/line-groups", "/app/leads", "/app/timeline", "/app/quote-plan", "/app/chat", "/app/data-center", "/app/admin-users",
];
export const isWidePath = (p: string | null) => !!p && WIDE_PREFIXES.some((w) => p === w || p.startsWith(w + "/"));
export function AppMain({ children }: { children: React.ReactNode }) {
  const wide = isWidePath(usePathname());
  return (
    <div className="flex-1 flex flex-col w-full lg:pl-60">
      <DesktopSidebar />
      <main
        className={cn(
          "flex-1 flex flex-col relative w-full max-w-md mx-auto px-4 pb-28",
          "md:max-w-2xl md:px-6",
          wide ? "lg:max-w-[1280px] lg:px-8 lg:pb-10" : "lg:max-w-3xl lg:px-8 lg:pb-10"
        )}
      >
        {children}
      </main>
    </div>
  );
}
