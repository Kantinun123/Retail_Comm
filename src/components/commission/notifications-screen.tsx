"use client";
/* หน้าแจ้งเตือนเต็ม: ย้อนดูข้อความเก่า (90 วัน) แยกหมวด กรองยังไม่อ่าน ค้นหา — ข้อมูลจาก /api/notifications */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./icon";
import { NOTIF_CATS, type NotifCat } from "@/lib/commission/notification-category";
import { setIconBadge } from "./notification-bell";
import { cn } from "@/lib/utils";

interface Item { id: number; title: string; body: string | null; url: string | null; tag: string | null; n: number; created_at: string; read_at: string | null; cat: NotifCat }
interface Resp { ok: boolean; items: Item[]; unread: number; counts: Record<string, { total: number; unread: number }>; total: number; hasMore: boolean; keepDays: number }

const PAGE = 30;
const catMeta = (k: string) => NOTIF_CATS.find((c) => c.key === k) ?? NOTIF_CATS[NOTIF_CATS.length - 1];

function dayKey(ms: number) {
  const d = new Date(ms);
  const t = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(t) - start(d)) / 864e5);
  if (diff <= 0) return "วันนี้";
  if (diff === 1) return "เมื่อวาน";
  if (diff < 7) return "สัปดาห์นี้";
  return d.toLocaleDateString("th-TH", { month: "long", year: "numeric" });
}

function timeText(ms: number) {
  const d = new Date(ms);
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
}

export function NotificationsScreen() {
  const router = useRouter();
  const [cat, setCat] = useState<string>("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<{ key: string; items: Item[]; hasMore: boolean; total: number; unread: number; counts: Resp["counts"]; keepDays: number } | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const key = `${cat}|${unreadOnly}|${q}|${tick}`;
  const qs = useCallback(
    (offset: number) => {
      const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
      if (cat) p.set("cat", cat);
      if (unreadOnly) p.set("unread", "1");
      if (q) p.set("q", q);
      return p.toString();
    },
    [cat, unreadOnly, q]
  );

  useEffect(() => {
    let stop = false;
    fetch(`/api/notifications?${qs(0)}`, { cache: "no-store" })
      .then((r) => (r.status === 401 ? Promise.reject(new Error("กรุณาเข้าสู่ระบบด้วยบัญชีจริงเพื่อดูแจ้งเตือน")) : r.json()))
      .then((j: Resp) => {
        if (stop) return;
        if (!j.ok) throw new Error("โหลดไม่สำเร็จ");
        setErr(null);
        setData({ key, items: j.items, hasMore: j.hasMore, total: j.total, unread: j.unread, counts: j.counts, keepDays: j.keepDays });
        setIconBadge(j.unread);
      })
      .catch((e: Error) => { if (!stop) { setErr(e.message); setData({ key, items: [], hasMore: false, total: 0, unread: 0, counts: {}, keepDays: 90 }); } });
    return () => { stop = true; };
  }, [key, qs]);

  const loading = !data || data.key !== key;
  const items = useMemo(() => data?.items ?? [], [data?.items]);

  async function loadMore() {
    if (!data || more) return;
    setMore(true);
    try {
      const j = (await (await fetch(`/api/notifications?${qs(items.length)}`, { cache: "no-store" })).json()) as Resp;
      if (j.ok) setData({ ...data, items: [...data.items, ...j.items], hasMore: j.hasMore });
    } finally {
      setMore(false);
    }
  }

  async function post(body: object) {
    await fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
    setTick((n) => n + 1);
  }

  function open(n: Item) {
    if (!n.read_at) post({ id: n.id });
    if (n.url) router.push(n.url);
  }

  const tabs = useMemo(() => {
    const counts = data?.counts ?? {};
    return NOTIF_CATS.filter((c) => (counts[c.key]?.total ?? 0) > 0 || cat === c.key);
  }, [data?.counts, cat]);

  const groups = useMemo(() => {
    const out: { label: string; rows: Item[] }[] = [];
    for (const r of items) {
      const label = dayKey(new Date(r.created_at).getTime());
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(r);
      else out.push({ label, rows: [r] });
    }
    return out;
  }, [items]);

  const totalUnread = data?.unread ?? 0;
  const catUnread = cat ? data?.counts[cat]?.unread ?? 0 : totalUnread;

  return (
    <div className="pb-6">
      <header className="mb-3 flex items-center gap-2 py-3">
        <button type="button" onClick={() => router.back()} aria-label="ย้อนกลับ" className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95 transition">
          <Icon name="arrow_back" className="text-xl" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] font-bold leading-tight text-[#231313]">แจ้งเตือน</h1>
          <p className="text-[11.5px] text-slate-500">{totalUnread > 0 ? `ยังไม่อ่าน ${totalUnread} รายการ` : "อ่านครบแล้ว"} · เก็บย้อนหลัง {data?.keepDays ?? 90} วัน</p>
        </div>
        {catUnread > 0 && (
          <button type="button" onClick={() => post(cat ? { cat } : { all: true })} className="text-[12px] font-semibold text-[#d32029] px-2.5 py-1.5 rounded-lg hover:bg-red-50 transition">
            {cat ? `อ่านทั้งหมวด (${catUnread})` : "อ่านทั้งหมด"}
          </button>
        )}
      </header>

      <div className="-mx-4 px-4 overflow-x-auto md:mx-0 md:px-0">
        <div className="flex gap-1.5 w-max pb-1">
          <Tab active={cat === ""} onClick={() => setCat("")} label="ทั้งหมด" unread={totalUnread} />
          {tabs.map((c) => (
            <Tab key={c.key} active={cat === c.key} onClick={() => setCat(c.key)} label={c.label} icon={c.icon} unread={data?.counts[c.key]?.unread ?? 0} />
          ))}
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={{ fontSize: 18 }} />
          <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="ค้นในแจ้งเตือน เช่น เลข BOQ / เลขคำขอ" className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-[13px] focus:outline-none focus:border-[#d32029]" />
        </div>
        <button type="button" onClick={() => setUnreadOnly((v) => !v)} aria-pressed={unreadOnly} className={cn("shrink-0 text-[12px] font-semibold px-3 py-2 rounded-xl border transition active:scale-95", unreadOnly ? "bg-[#d32029] text-white border-[#d32029]" : "bg-white text-slate-600 border-slate-200")}>
          ยังไม่อ่าน
        </button>
      </div>

      {err && <p className="mt-3 text-[12px] font-semibold rounded-lg px-3 py-2 bg-amber-50 text-amber-800 border border-amber-200">{err}</p>}

      {loading ? (
        <div className="py-12 text-center">
          <Icon name="progress_activity" className="animate-spin text-3xl text-[#d32029]" />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 py-10 text-center">
          <Icon name="notifications_off" className="text-4xl text-slate-200" />
          <p className="text-[13px] text-slate-400 mt-1">{q || unreadOnly || cat ? "ไม่พบแจ้งเตือนที่ตรงกับตัวกรอง" : "ยังไม่มีการแจ้งเตือน"}</p>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="mb-1.5 px-1 text-[11.5px] font-bold text-slate-400">{g.label}</h2>
              <ul className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-50 overflow-hidden">
                {g.rows.map((n) => {
                  const m = catMeta(n.cat);
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => open(n)} className={cn("w-full text-left px-3.5 py-3 flex items-start gap-2.5 transition hover:bg-slate-50", !n.read_at && "bg-red-50/40")}>
                        <div className="w-9 h-9 rounded-xl bg-red-50 text-[#d32029] flex items-center justify-center shrink-0">
                          <Icon name={m.icon} className="text-lg" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-[13px] text-slate-800", !n.read_at ? "font-bold" : "font-semibold")}>{n.title}</p>
                          {n.body && <p className="text-[12px] text-slate-500 mt-0.5 break-words">{n.body}</p>}
                          <p className="text-[10.5px] text-slate-400 mt-1">
                            <span className="font-semibold">{m.label}</span> · {timeText(new Date(n.created_at).getTime())}
                          </p>
                        </div>
                        {!n.read_at && <span className="mt-1.5 w-2 h-2 rounded-full bg-[#d32029] shrink-0" aria-label="ยังไม่อ่าน" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {data?.hasMore && (
            <button type="button" onClick={loadMore} disabled={more} className="w-full py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-600 active:scale-95 transition disabled:opacity-60">
              {more ? "กำลังโหลด…" : `โหลดเพิ่ม (เหลือ ${(data.total ?? 0) - items.length} รายการ)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Tab({ active, onClick, label, icon, unread }: { active: boolean; onClick: () => void; label: string; icon?: string; unread: number }) {
  return (
    <button type="button" onClick={onClick} className={cn("shrink-0 inline-flex items-center gap-1 text-[12px] font-semibold px-3 py-1.5 rounded-full border transition active:scale-95 whitespace-nowrap", active ? "bg-[#d32029] text-white border-[#d32029]" : "bg-white text-slate-600 border-slate-200")}>
      {icon && <Icon name={icon} style={{ fontSize: 15 }} />}
      {label}
      {unread > 0 && <span className={cn("min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center", active ? "bg-white text-[#d32029]" : "bg-[#d32029] text-white")}>{unread > 99 ? "99+" : unread}</span>}
    </button>
  );
}