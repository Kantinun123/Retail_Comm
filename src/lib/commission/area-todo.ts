"use client";
/* งานที่รอ Area / Coach (นับเฉพาะที่ลงมือทำได้ทันที) — ใช้กับแถบเตือนในหน้าผลงานและตัวเลขบนเมนู "ติดตามงาน"
   - คืนเงินที่รอตัวเองอนุมัติ
   - ร้านที่ยังไม่ได้ตรวจมาตรฐานเดือนนี้ (Area/Coach/RE เท่านั้น ; หัวหน้า Area ไม่ตรวจ)
   cache 2 นาทีในหน่วยความจำ เพื่อไม่ยิงซ้ำทุกครั้งที่เปลี่ยนหน้า */
import { useEffect, useState } from "react";
import { fetchRefundList } from "./refund-store";
import { fetchAuditList } from "./store-audit-client";
import { useSession } from "./session";

export interface AreaTodo { refund: number; audit: number; auditCloses: string | null; total: number }
let cache: { at: number; head: boolean; v: AreaTodo } | null = null;
let pending: Promise<AreaTodo> | null = null;

function load(head: boolean): Promise<AreaTodo> {
  if (cache && cache.head === head && Date.now() - cache.at < 2 * 60e3) return Promise.resolve(cache.v);
  if (pending) return pending;
  pending = Promise.all([fetchRefundList().catch(() => null), head ? Promise.resolve(null) : fetchAuditList().catch(() => null)])
    .then(([r, a]) => {
      const refund = r?.enabled ? r.items.filter((i) => i.status === "pending_approval" && i.approverId === r.me).length : 0;
      const audit = a?.ok && !a.closed ? a.stores.filter((s) => !s.areaStatus).length : 0;
      const v: AreaTodo = { refund, audit, auditCloses: a?.ok ? a.closesOn : null, total: refund + audit };
      cache = { at: Date.now(), head, v };
      return v;
    })
    .finally(() => { pending = null; });
  return pending;
}

/** enabled=false -> ไม่โหลด (คืน null) */
export function useAreaTodo(enabled: boolean): AreaTodo | null {
  const { session } = useSession();
  const [v, setV] = useState<AreaTodo | null>(null);
  const head = session?.areaKind === "area_head";
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    load(head).then((x) => { if (!stop) setV(x); });
    return () => { stop = true; };
  }, [enabled, head]);
  return enabled ? v : null;
}