"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/commission/session";
import { VIEW_AS_ROLE_LABEL, fetchViewAsUsers, startViewAs, type ViewAsUser } from "@/lib/commission/view-as";

/** ดูในฐานะผู้ใช้: เลือกผู้ใช้ แล้วเปิดแอปตามสิทธิ์ของคนนั้น (อ่านอย่างเดียว) — เฉพาะ admin ที่ได้รับอนุญาต */
const ROLE_ORDER = ["dealer", "sales", "store_lead", "area", "coach", "area_head", "sales_central", "finance", "accounting", "refund_approver", "designer", "marketing", "admin"];

const rank = (r: string) => { const i = ROLE_ORDER.indexOf(r); return i < 0 ? 99 : i; };
const LEAD_POS: Record<string, string> = { store_mgr: "ผู้จัดการร้าน", store_exec: "ผู้บริหารร้าน" };
/** ผู้จัดการ/ผู้บริหารร้านเป็น role sales แต่แยกกลุ่มเพื่อหาง่าย */
const kindOf = (u: ViewAsUser) => (u.role === "sales" && u.position && LEAD_POS[u.position] ? "store_lead" : u.role);

export function ViewAsScreen() {
  const { session } = useSession();
  const router = useRouter();
  const [users, setUsers] = useState<ViewAsUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const [showTest, setShowTest] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetchViewAsUsers().then((r) => {
      if (!r.ok) setError(r.error === "forbidden" ? "บัญชีนี้ไม่มีสิทธิ์ใช้ \"ดูในฐานะผู้ใช้\"" : r.error === "unauthenticated" ? "ต้อง login ด้วยบัญชีจริง" : r.error);
      else setUsers(r.users);
    });
  }, []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    (users ?? []).forEach((u) => m.set(kindOf(u), (m.get(kindOf(u)) ?? 0) + 1));
    return ROLE_ORDER.filter((r) => m.has(r)).map((r) => ({ role: r, n: m.get(r)! }));
  }, [users]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (users ?? []).filter((u) =>
      (!role || kindOf(u) === role) && (showTest || !u.isTest) &&
      (!s || [u.name, u.email, u.dealerName, u.dealerCode, u.repCode].some((x) => x?.toLowerCase().includes(s))),
    ).sort((a, b) => rank(kindOf(a)) - rank(kindOf(b)) || (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "", "th")).slice(0, 200);
  }, [users, q, role, showTest]);

  const go = async (u: ViewAsUser) => {
    setBusy(u.id);
    const r = await startViewAs(u.id);
    if (!r.ok) {
      setError(r.error);
      setBusy(null);
      return;
    }
    router.replace(r.href);
  };

  if (session && !session.isAdmin) return <p className="p-6 text-[13px] text-slate-500">หน้านี้สำหรับผู้ดูแลระบบ</p>;
  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
      <div className="mb-3 flex items-center gap-2">
        <Link href="/app/home" aria-label="กลับ" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm"><Icon name="arrow_back" /></Link>
        <div>
          <h1 className="text-[18px] font-bold text-slate-900">ดูในฐานะผู้ใช้</h1>
          <p className="text-[12px] text-slate-500">เห็นเมนู หน้าจอ และข้อมูลเดียวกับผู้ใช้คนนั้น · อ่านอย่างเดียว · หมดเวลาเมื่อไม่ได้ใช้งาน 60 นาที</p>
        </div>
      </div>

      {error && <p className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700">{error}</p>}

      <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Icon name="search" className="text-slate-400" style={{ fontSize: 18 }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ อีเมล ร้าน รหัสร้าน หรือรหัสพนักงาน" className="w-full bg-transparent text-[13px] outline-none" />
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        <button onClick={() => setRole(null)} className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1", !role ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200")}>ทั้งหมด {users?.length ?? ""}</button>
        {counts.map((c) => (
          <button key={c.role} onClick={() => setRole(role === c.role ? null : c.role)} className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1", role === c.role ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-600 ring-slate-200")}>
            {VIEW_AS_ROLE_LABEL[c.role] ?? c.role} {c.n}
          </button>
        ))}
        <label className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-slate-500">
          <input type="checkbox" checked={showTest} onChange={(e) => setShowTest(e.target.checked)} /> แสดงบัญชีทดสอบ
        </label>
      </div>

      {!users && !error && <p className="py-10 text-center text-[13px] text-slate-400">กำลังโหลดรายชื่อ…</p>}
      <ul className="space-y-1.5">
        {shown.map((u) => (
          <li key={u.id} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[13.5px] font-bold text-slate-900">{u.name ?? u.email ?? u.id}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">{kindOf(u) === "store_lead" ? LEAD_POS[u.position!] : VIEW_AS_ROLE_LABEL[u.role] ?? u.role}</span>
                {u.isTest && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700">ทดสอบ</span>}
              </div>
              <div className="truncate text-[11.5px] text-slate-500">{[u.dealerName ?? u.dealerCode, u.repCode, u.email].filter(Boolean).join(" · ")}</div>
            </div>
            <button onClick={() => go(u)} disabled={!!busy} className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50">
              <Icon name="visibility" style={{ fontSize: 16 }} />{busy === u.id ? "กำลังเปิด…" : "ดูในฐานะ"}
            </button>
          </li>
        ))}
        {users && shown.length === 0 && <li className="py-8 text-center text-[13px] text-slate-400">ไม่พบผู้ใช้</li>}
      </ul>
    </div>
  );
}
