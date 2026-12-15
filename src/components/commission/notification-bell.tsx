"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icon";
import {
  getNotifications,
  initNotifications,
  markAllRead,
  clearNotifications,
  subscribeNotifications,
  unreadCount,
  notifIcon,
  type NotifItem,
} from "@/lib/commission/notifications";
import { useSession } from "@/lib/commission/session";
import { useAdminPending } from "@/lib/commission/admin-pending";
import { useEvalReminder } from "@/lib/commission/eval-reminder";
import { cn } from "@/lib/utils";

/* แจ้งเตือนจากเซิร์ฟเวอร์ (ทุกข้อความที่ระบบส่ง push หาผู้ใช้ — /api/notifications) */
interface ServerNotif { id: number; title: string; body: string | null; url: string | null; tag: string | null; n: number; created_at: string; read_at: string | null }
const tagIcon = (t: string | null, url: string | null) =>
  t?.startsWith("boq-chat") ? "forum" : url?.startsWith("/app/boq") ? "architecture" : url?.startsWith("/app/refund") ? "currency_exchange" : url?.startsWith("/app/exam") ? "quiz" : url?.startsWith("/app/eval") ? "fact_check" : url?.startsWith("/app/hse") ? "military_tech" : url?.startsWith("/app/chat") ? "smart_toy" : "notifications";
const toItem = (n: ServerNotif): NotifItem => ({ id: `s${n.id}`, title: n.title, detail: n.body ?? "", icon: tagIcon(n.tag, n.url), link: n.url ?? undefined, time: new Date(n.created_at).getTime(), read: !!n.read_at });
/** ตัวเลขบนไอคอนแอป (PWA ที่ติดตั้งแล้ว) — เบราว์เซอร์ที่ไม่รองรับจะข้ามไปเงียบ ๆ */
export function setIconBadge(n: number) {
  try {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (n > 0) nav.setAppBadge?.(n)?.catch(() => {});
    else nav.clearAppBadge?.()?.catch(() => {});
  } catch {
    /* ignore */
  }
}

/** เวลาแบบย่อ "x นาทีที่แล้ว" / วันเวลา */
function timeAgo(ms: number): string {
  const diff = Date.now() - ms;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "เมื่อสักครู่";
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ชั่วโมงที่แล้ว`;
  const d = new Date(ms);
  return d.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function NotificationBell({
  variant = "header",
}: {
  /** "header" = ปุ่มกลมใน header (dropdown เปิดลงล่าง)
   *  "nav" = ช่องใน bottom-nav (ไอคอน+label, dropdown เปิดขึ้นบน) */
  variant?: "header" | "nav" | "sidebar";
}) {
  /* "sidebar" = แถวในเมนูซ้ายบนโน้ตบุ๊ก (dropdown เปิดไปทางขวา) */
  const isNav = variant === "nav";
  const isSide = variant === "sidebar";
  const { session } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotifItem[]>([]);
  const [unread, setUnread] = useState(0);
  // งานที่รอ admin (คำขอสมัคร/รีเซ็ตรหัสผ่าน) — เป็นตัวเลขสดจากฐานข้อมูล ไม่หายจนกว่าจะดำเนินการ
  const pending = useAdminPending(!!session?.isAdmin);
  // Coach / Area: เตือนร้านที่ยังไม่ตรวจประเมินเดือนนี้ (Coach ตั้งแต่วันที่ 15 · Area 5 วันสุดท้าย)
  const evalReminder = useEvalReminder(!!session?.isArea);
  const [toast, setToast] = useState<NotifItem | null>(null);
  const [srv, setSrv] = useState<{ items: NotifItem[]; unread: number }>({ items: [], unread: 0 });
  const srvTop = useRef<number | null>(null);
  const [srvTick, setSrvTick] = useState(0);
  // แจ้งเตือนจากเซิร์ฟเวอร์: โหลดตอนเปิดหน้า + ทุก 60 วินาที (เฉพาะตอนหน้าต่างเปิดอยู่) ; ไม่ได้ login จริง = 401 ข้ามไป
  useEffect(() => {
    let stop = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/notifications", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { ok: boolean; items: ServerNotif[]; unread: number } | null) => {
          if (stop || !j?.ok) return;
          const items = j.items.map(toItem);
          const top = j.items[0]?.id ?? 0;
          if (srvTop.current !== null && top > srvTop.current && items[0] && !items[0].read) {
            setToast(items[0]);
            if (toastTimer.current) clearTimeout(toastTimer.current);
            toastTimer.current = setTimeout(() => setToast(null), 5000);
          }
          srvTop.current = top;
          setSrv({ items, unread: j.unread });
          setIconBadge(j.unread);
        })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 60000);
    return () => { stop = true; clearInterval(t); };
  }, [session?.loggedIn, srvTick]);
  const markSrvRead = (body: { id?: number; all?: boolean }) => {
    fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(() => setSrvTick((n) => n + 1)).catch(() => {});
  };
  const badge = unread + srv.unread + pending.total + (evalReminder ? 1 : 0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const lastSeenId = useRef<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // กลุ่มผู้รับของผู้ใช้ปัจจุบัน (admin / emp:<id> / dealer:<code>)
  const audiences: string[] = (() => {
    if (!session) return [];
    if (session.isAdmin) return ["admin"];
    if (session.isSales && session.empId) return [`emp:${session.empId}`];
    if (session.dealer?.code) return [`dealer:${session.dealer.code}`];
    return [];
  })();
  const audKey = audiences.join(",");

  // init + subscribe
  useEffect(() => {
    initNotifications();
    const myAud = audKey ? audKey.split(",") : [];
    const refresh = () => {
      const list = getNotifications(myAud);
      setItems(list);
      setUnread(unreadCount(myAud));
      // toast เมื่อมีรายการใหม่ (id บนสุดเปลี่ยน)
      const top = list[0];
      if (top && top.id !== lastSeenId.current) {
        // ข้ามการเด้ง toast ครั้งแรกที่โหลด (seed lastSeenId)
        if (lastSeenId.current !== null) {
          setToast(top);
          if (toastTimer.current) clearTimeout(toastTimer.current);
          toastTimer.current = setTimeout(() => setToast(null), 5000);
        }
        lastSeenId.current = top.id;
      }
    };
    // รีเซ็ต toast baseline เมื่อเปลี่ยน audience (เปลี่ยน role)
    lastSeenId.current = null;
    refresh();
    const unsub = subscribeNotifications(refresh);
    return () => {
      unsub();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [audKey]);

  // ปิด dropdown เมื่อคลิกนอกกล่อง
  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  function toggleOpen() {
    const next = !open;
    setOpen(next);
    // เปิดแล้วถือว่าอ่านทั้งหมด (เฉพาะของผู้ใช้ปัจจุบัน)
    if (next && unread > 0) markAllRead(audiences);
    if (next) setSrvTick((n) => n + 1);
  }
  const allItems = [...srv.items, ...items].sort((a, b) => b.time - a.time);

  /** กดที่แจ้งเตือน -> ไปปลายทาง (ถ้ามี) + ปิด dropdown/toast */
  function openNotif(n: NotifItem) {
    setOpen(false);
    setToast(null);
    markAllRead(audiences);
    if (n.id.startsWith("s") && !n.read) markSrvRead({ id: Number(n.id.slice(1)) });
    if (!n.link) return;
    // หน้าฐานข้อมูลเปิดได้เฉพาะแอดมิน
    if (n.link.startsWith("/app/database") && !session?.isAdmin) return;
    router.push(n.link);
  }

  return (
    <>
      <div
        className={cn("relative", isNav ? "flex" : isSide ? "block" : "shrink-0")}
        ref={panelRef}
      >
        {isSide ? (
          <button
            type="button"
            onClick={toggleOpen}
            aria-label="การแจ้งเตือน"
            className={cn("w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition", open ? "bg-red-50 text-[#d32029]" : "text-slate-600 hover:bg-slate-50")}
          >
            <Icon name="notifications" style={{ fontSize: 20 }} fill={badge > 0 || open} />
            <span className="flex-1 text-left">แจ้งเตือน</span>
            {badge > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#d32029] text-white text-[10px] font-bold flex items-center justify-center">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </button>
        ) : isNav ? (
          <button
            type="button"
            onClick={toggleOpen}
            aria-label="การแจ้งเตือน"
            className={cn(
              "relative flex flex-col items-center justify-center space-y-0.5 transition px-0.5 w-full",
              open ? "text-[#d32029]" : "text-slate-400 hover:text-[#d32029]"
            )}
          >
            <span className="relative">
              <Icon name="notifications" className="text-2xl" fill={badge > 0 || open} />
              {badge > 0 && (
                <span className="absolute -top-1 -right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#d32029] text-white text-[9px] font-bold flex items-center justify-center">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </span>
            <span
              className={cn(
                "text-[10px] text-center leading-tight",
                open ? "font-semibold" : "font-medium"
              )}
            >
              แจ้งเตือน
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleOpen}
            aria-label="การแจ้งเตือน"
            className="relative w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-[#a11119] active:scale-95 transition"
          >
            <Icon name="notifications" className="text-xl" fill={badge > 0} />
            {badge > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#d32029] text-white text-[9px] font-bold flex items-center justify-center">
                {badge > 9 ? "9+" : badge}
              </span>
            )}
          </button>
        )}

        {open && (
          <div
            className={cn(
              "absolute w-[310px] max-h-[440px] rounded-2xl bg-white border border-slate-100 shadow-xl z-50 overflow-hidden flex flex-col",
              isNav
                ? "bottom-full right-0 mb-2"
                : isSide
                  ? "left-full bottom-0 ml-2"
                  : "right-0 mt-2"
            )}
          >
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100">
              <span className="text-[13px] font-bold text-slate-700">
                การแจ้งเตือน
              </span>
              {allItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => { clearNotifications(); if (srv.unread) markSrvRead({ all: true }); }}
                  className="text-[11px] font-semibold text-slate-400 hover:text-[#a11119] transition"
                >
                  {srv.items.length ? "อ่านทั้งหมด" : "ล้างทั้งหมด"}
                </button>
              )}
            </div>

            <div className="overflow-y-auto">
              {evalReminder && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    router.push("/app/eval-tracking");
                  }}
                  className="w-full text-left px-3.5 py-2.5 flex items-start space-x-2.5 border-b border-slate-100 bg-blue-50/60 hover:bg-blue-50 transition"
                >
                  <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                    <Icon name="fact_check" className="text-lg" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-slate-700">{evalReminder.title}</p>
                    <p className="text-[11px] text-slate-500">{evalReminder.detail}</p>
                  </div>
                  <Icon name="chevron_right" className="text-slate-300 text-lg shrink-0 self-center" />
                </button>
              )}
              {pending.total > 0 && (
                <ul className="divide-y divide-amber-100 border-b border-slate-100 bg-amber-50/60">
                  {(
                    [
                      { n: pending.employees, icon: "person_add", title: "คำขอเพิ่มพนักงาน", detail: "Coach / Area แจ้งพนักงานใหม่ รอ admin อนุมัติ", href: "/app/employee-requests" },
                      { n: pending.signups, icon: "how_to_reg", title: "คำขอสมัครรออนุมัติ", detail: "ร้านค้าที่สมัครและรอ admin อนุมัติ", href: "/app/admin-users" },
                      { n: pending.resets, icon: "key", title: "คำขอรีเซ็ตรหัสผ่าน", detail: "ร้านค้าขอรหัสผ่านชั่วคราวใหม่", href: "/app/admin-users" },
                    ] as const
                  )
                    .filter((p) => p.n > 0)
                    .map((p) => (
                      <li key={p.title}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            router.push(p.href);
                          }}
                          className="w-full text-left px-3.5 py-2.5 flex items-start space-x-2.5 hover:bg-amber-50 transition"
                        >
                          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <Icon name={p.icon} className="text-lg" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-semibold text-slate-700">
                              {p.title} {p.n} รายการ
                            </p>
                            <p className="text-[11px] text-slate-500">{p.detail}</p>
                          </div>
                          <Icon name="chevron_right" className="text-slate-300 text-lg shrink-0 self-center" />
                        </button>
                      </li>
                    ))}
                </ul>
              )}
              {allItems.length === 0 && pending.total === 0 && !evalReminder ? (
                <div className="px-3.5 py-8 text-center">
                  <Icon
                    name="notifications_off"
                    className="text-3xl text-slate-200"
                  />
                  <p className="text-[12px] text-slate-400 mt-1">
                    ยังไม่มีการแจ้งเตือน
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-50">
                  {allItems.map((n) => {
                    const clickable = !!n.link;
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => openNotif(n)}
                          disabled={!clickable}
                          className={cn(
                            "w-full text-left px-3.5 py-2.5 flex items-start space-x-2.5 transition",
                            !n.read && "bg-red-50/40",
                            clickable && "hover:bg-slate-50 cursor-pointer"
                          )}
                        >
                          <div className="w-8 h-8 rounded-xl bg-red-50 text-[#d32029] flex items-center justify-center shrink-0">
                            <Icon name={notifIcon(n)} className="text-lg" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-semibold text-slate-700">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-slate-500">{n.detail}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {timeAgo(n.time)}
                            </p>
                          </div>
                          {clickable && (
                            <Icon
                              name="chevron_right"
                              className="text-slate-300 text-lg shrink-0 self-center"
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setOpen(false); router.push("/app/notifications"); }}
              className="shrink-0 border-t border-slate-100 py-2.5 text-center text-[12px] font-semibold text-[#d32029] hover:bg-red-50 transition"
            >
              ดูทั้งหมด / ย้อนดูข้อความเก่า
            </button>
          </div>
        )}
      </div>

      {/* Toast เด้งเมื่อมีการอัปเดตใหม่ */}
      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[60] w-[90%] max-w-[360px] animate-fade-up">
          <div className="rounded-2xl bg-white border border-slate-100 shadow-xl px-3.5 py-3 flex items-start space-x-2.5">
            <button
              type="button"
              onClick={() => openNotif(toast)}
              disabled={!toast.link}
              className={cn(
                "flex items-start space-x-2.5 min-w-0 flex-1 text-left",
                toast.link && "cursor-pointer"
              )}
            >
              <div className="w-8 h-8 rounded-xl bg-red-50 text-[#d32029] flex items-center justify-center shrink-0">
                <Icon name={notifIcon(toast)} className="text-lg" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-bold text-slate-700">{toast.title}</p>
                <p className="text-[11px] text-slate-500">{toast.detail}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 text-slate-300 hover:text-slate-500"
            >
              <Icon name="close" style={{ fontSize: 18 }} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
