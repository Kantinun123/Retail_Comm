"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { VIEW_AS_ROLE_LABEL, exitViewAs, fetchViewAsStatus, useViewAs } from "@/lib/commission/view-as";

/** แถบเตือนบนสุดระหว่าง admin "ดูในฐานะผู้ใช้" (อ่านอย่างเดียว) + ปุ่มออก
 *  ตรวจกับ server ทุก 5 นาที: ถ้าโหมดหมดอายุแล้ว (ไม่ได้ใช้งาน 60 นาที) กลับเป็น admin เอง */
export function ViewAsBanner() {
  const v = useViewAs();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!v) return;
    let stop = false;
    const check = async () => {
      const s = await fetchViewAsStatus();
      if (stop || !s || s.active) return;
      const href = await exitViewAs();
      if (!stop) router.replace(href);
    };
    void check();
    const t = setInterval(check, 5 * 60 * 1000);
    return () => { stop = true; clearInterval(t); };
  }, [v, router]);

  if (!v) return null;
  const onExit = async () => {
    setBusy(true);
    const href = await exitViewAs();
    router.replace(href);
    setBusy(false);
  };
  return (
    <div className="sticky top-0 z-20 bg-amber-400 text-amber-950 shadow-md lg:pl-60" role="status" aria-label="ดูในฐานะผู้ใช้">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 text-[12.5px]">
        <Icon name="visibility" style={{ fontSize: 18 }} />
        <div className="min-w-0 flex-1 leading-snug">
          <b>กำลังดูในฐานะ</b> {v.name ?? v.email ?? "ผู้ใช้"} · {VIEW_AS_ROLE_LABEL[v.role] ?? v.role}
          <span className="hidden sm:inline"> · อ่านอย่างเดียว บันทึก/แก้ไขไม่ได้</span>
        </div>
        <button onClick={onExit} disabled={busy} className="shrink-0 rounded-full bg-amber-950 px-3 py-1 text-[12px] font-bold text-amber-50 disabled:opacity-60">
          {busy ? "กำลังออก…" : "ออกจากโหมดนี้"}
        </button>
      </div>
    </div>
  );
}
