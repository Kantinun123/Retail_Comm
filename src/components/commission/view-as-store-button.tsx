"use client";
/* ปุ่ม "ดูในมุมร้านค้า" (Area / Coach / RE / หัวหน้า Area) — อ่านอย่างเดียว ; ออกจากโหมดแล้วกลับหน้าเดิม
   แสดงเมื่อเปิดหน้าใหม่ของ Area (useAreaV2) เท่านั้น ; สิทธิ์จริงตรวจที่เซิร์ฟเวอร์ (/api/admin/view-as) */
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "./icon";
import { useSession } from "@/lib/commission/session";
import { useAreaV2 } from "@/lib/commission/sales-v2";
import { startViewAs } from "@/lib/commission/view-as";
import { cn } from "@/lib/utils";

export function ViewAsStoreButton({ code, className }: { code: string; className?: string }) {
  const { session } = useSession();
  const areaV2 = useAreaV2();
  const router = useRouter();
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!areaV2 || !session?.isArea) return null;
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await startViewAs("", { dealerCode: code, returnTo: path || "/app/area-perf" });
    if (r.ok) router.replace(r.href); else { setErr(r.error); setBusy(false); }
  };
  return (
    <div className={className}>
      <button type="button" onClick={go} disabled={busy} className={cn("flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#d32029] py-2 text-[12.5px] font-bold text-white transition-all hover:-translate-y-0.5 disabled:opacity-60")}>
        <Icon name="visibility" style={{ fontSize: 16 }} />{busy ? "กำลังเปิด…" : "ดูในมุมร้านค้า (เห็นเหมือนที่ร้านเห็น · อ่านอย่างเดียว)"}
      </button>
      {err && <p role="alert" className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] text-rose-700">{err}</p>}
    </div>
  );
}