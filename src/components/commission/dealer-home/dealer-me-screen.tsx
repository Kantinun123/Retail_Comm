"use client";
/* ฉัน (หน้าใหม่ร้านค้า): ข้อมูลร้าน + ผู้ติดต่อ (ร้านแก้ชื่อ/เบอร์ได้ ; ที่อยู่ หมุด รูปร้าน = Admin) -> Area / Coach ของร้าน
   -> พนักงานขายของร้าน (Level ซ่อนไว้ก่อน) + ขอเพิ่มพนักงาน -> ตั้งค่า -> ช่วยเหลือ -> ออกจากระบบ */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { PushToggle } from "@/components/commission/push-toggle";
import { doLogout, useSession } from "@/lib/commission/session";
import { useTeamData } from "@/lib/commission/team-data";
import { POSITION_LABEL, type Employee } from "@/lib/commission/employee-store";
import { cn } from "@/lib/utils";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { useStoreCode } from "./dealer-work-screen";

const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const lineUrl = (id: string) => `https://line.me/ti/p/~${encodeURIComponent(id.replace(/^@/, ""))}`;
function Avatar({ e, size = 44, tone = "bg-indigo-100 text-indigo-700" }: { e: Pick<Employee, "name" | "nickname" | "photoUrl">; size?: number; tone?: string }) {
  if (e.photoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={e.photoUrl} alt={e.name} className="shrink-0 rounded-full border border-slate-200 object-cover" style={{ width: size, height: size }} />;
  return <span className={cn("grid shrink-0 place-items-center rounded-full font-bold", tone)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{(e.nickname ?? e.name).trim().charAt(0)}</span>;
}

function ContactEditor({ canEdit }: { canEdit: boolean }) {
  const [d, setD] = useState<{ fullName: string; phone: string } | null>(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ fullName: "", phone: "" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stop = false;
    fetch("/api/account/profile", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!stop && j.ok) setD({ fullName: j.fullName ?? "", phone: j.phone ?? "" }); }).catch(() => {});
    return () => { stop = true; };
  }, []);
  async function save() {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/account/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json().catch(() => ({ ok: false }));
    setBusy(false);
    if (!j.ok) { setMsg({ ok: false, t: j.error ?? "บันทึกไม่สำเร็จ" }); return; }
    setD(form); setEdit(false); setMsg({ ok: true, t: "บันทึกแล้ว" });
  }
  if (!d) return null;
  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      {!edit ? (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-[12.5px]">
            <p className="text-slate-500">ผู้ติดต่อของร้าน</p>
            <p className="font-bold text-slate-800">{d.fullName || <span className="text-amber-700">ยังไม่ได้ระบุ</span>}</p>
            <p className="text-slate-600">{d.phone || <span className="text-amber-700">ยังไม่มีเบอร์</span>}</p>
          </div>
          {canEdit && <button type="button" onClick={() => { setForm(d); setEdit(true); }} className="rounded-lg bg-slate-100 px-3 py-1.5 text-[12px] font-semibold text-slate-700">แก้ไข</button>}
        </div>
      ) : (
        <div className="space-y-2">
          <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="ชื่อผู้ติดต่อ" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="เบอร์โทร" inputMode="tel" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={save} className="flex-1 rounded-xl bg-[#d32029] py-2 text-[13px] font-bold text-white">{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
            <button type="button" onClick={() => setEdit(false)} className="rounded-xl bg-white px-4 py-2 text-[13px] font-semibold ring-1 ring-slate-200">ยกเลิก</button>
          </div>
        </div>
      )}
      {msg && <p className={cn("mt-1.5 text-[11.5px] font-semibold", msg.ok ? "text-emerald-700" : "text-rose-600")}>{msg.t}</p>}
      <p className="mt-1.5 text-[10.5px] text-slate-400">ที่อยู่ หมุดร้าน และรูปร้าน แจ้งผู้ดูแลระบบหรือ Area / Coach เพื่อแก้ไข</p>
    </div>
  );
}

export function DealerMeScreen() {
  const { session } = useSession();
  const router = useRouter();
  const code = useStoreCode() ?? "";
  const view = useTeamData(code);
  const roster = (view?.roster ?? []).filter((e) => e.isActive);
  const sup = roster.filter((e) => e.isSupervisor).sort((a, b) => (a.roleInStore === "manager" ? 0 : 1) - (b.roleInStore === "manager" ? 0 : 1));
  const team = roster.filter((e) => !e.isSupervisor);
  const ses = team.filter((e) => e.position === "se");
  const phones = (e: Employee) => [e.phone, e.phone2].filter((p): p is string => !!p && !!p.trim());
  const isDealer = session?.role === "dealer";
  return (
    <>
      <SalesHeader title="ฉัน" />
      {!view && <p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}
      {view && (
        <section className={cn(glass, "p-4")}>
          <div className="flex items-center gap-3">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-rose-50 text-[#d32029]"><Icon name="storefront" style={{ fontSize: 30 }} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-bold leading-tight text-slate-900">{view.store?.name ?? session?.dealer.name}</p>
              <p className="text-[12px] text-slate-500">{code} · {view.store?.model ?? ""}{view.store?.region ? ` · ${view.store.region}` : ""}</p>
            </div>
          </div>
          {isDealer && <ContactEditor canEdit={isDealer} />}
        </section>
      )}

      {view && (
        <>
          <SectionTitle icon="supervisor_account" title="Area / Coach ของร้าน" />
          <div className="grid gap-2 md:grid-cols-2">
            {sup.map((e) => (
              <div key={e.repCode} className={cn(glass, "flex flex-wrap items-center gap-3 p-3")}>
                <Avatar e={e} tone="bg-sky-100 text-sky-700" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-slate-800">{e.name}{e.nickname && <span className="font-semibold text-slate-500"> ({e.nickname})</span>}</p>
                  <p className="text-[11px] text-slate-500">{e.roleInStore === "manager" || e.position === "area_mng" ? "Area Manager" : "RE / Coach"}</p>
                </div>
                <div className="flex gap-1.5">
                  {phones(e)[0] && <a href={tel(phones(e)[0])} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700"><Icon name="call" style={{ fontSize: 15 }} />โทร</a>}
                  {e.lineId ? <a href={lineUrl(e.lineId)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2.5 py-1.5 text-[11.5px] font-bold text-green-700"><Icon name="chat" style={{ fontSize: 15 }} />Line</a>
                    : e.email ? <a href={`mailto:${e.email}`} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-700"><Icon name="mail" style={{ fontSize: 15 }} />อีเมล</a> : null}
                </div>
              </div>
            ))}
            {!sup.length && <p className="text-[12px] text-slate-400">ร้านยังไม่มี Area / Coach ในระบบ</p>}
          </div>

          <SectionTitle icon="groups" title={`พนักงานของร้าน (${team.length} คน · SE ${ses.length})`} />
          <div className={cn(glass, "p-4")}>
            <div className="flex flex-wrap gap-4">
              {team.map((e) => (
                <div key={e.repCode} className="flex w-20 flex-col items-center gap-1 text-center">
                  <Avatar e={e} size={52} tone="bg-violet-100 text-violet-700" />
                  <span className="w-full truncate text-[12px] font-bold text-slate-800">{e.nickname ?? e.name.split(/\s+/)[0]}</span>
                  <span className="w-full truncate text-[10.5px] text-slate-400">{e.position === "se" ? "SE" : e.position ? POSITION_LABEL[e.position] : "ยังไม่ระบุตำแหน่ง"}</span>
                  {phones(e)[0] && <a href={tel(phones(e)[0])} className="text-[10.5px] font-semibold text-emerald-700">โทร</a>}
                </div>
              ))}
              {!team.length && <p className="text-[12px] text-slate-400">ยังไม่มีพนักงานในระบบ</p>}
            </div>
            {isDealer && (
              <Link href={`/app/employee-requests?new=1&store=${encodeURIComponent(code)}`} className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-2.5 text-[13px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                <Icon name="person_add" style={{ fontSize: 18 }} />ขอเพิ่มพนักงานใหม่ (ส่งให้ Admin อนุมัติ)
              </Link>
            )}
          </div>
        </>
      )}

      <SectionTitle icon="settings" title="ตั้งค่า" />
      <section className={cn(glass, "divide-y divide-slate-100")}>
        <div className="px-4 py-3"><PushToggle /></div>
        <Link href="/app/change-password" className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
          <Icon name="lock" className="text-indigo-600" />
          <span className="flex-1 text-[13px] font-semibold text-slate-800">เปลี่ยนรหัสผ่าน</span>
          <Icon name="chevron_right" className="text-slate-300" />
        </Link>
      </section>

      <SectionTitle icon="support_agent" title="ช่วยเหลือ" />
      <section className={cn(glass, "flex flex-wrap items-center gap-3 p-4")}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-rose-100 text-[15px] font-bold text-rose-700">ก</span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-slate-800">กันตินันท์ โค้วบุญญะราศรี</p>
          <p className="text-[11.5px] text-slate-500">ผู้ดูแลระบบ · 065-984-4173</p>
        </div>
        <div className="flex gap-1.5">
          <a href="tel:0659844173" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700"><Icon name="call" style={{ fontSize: 15 }} />โทร</a>
          <Link href="/app/chat" className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-700"><Icon name="chat" style={{ fontSize: 15 }} />ถามน้องเลขา</Link>
        </div>
      </section>

      {isDealer && (
        <button onClick={() => { doLogout(); router.replace("/"); }} className="mb-2 mt-4 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white py-3 text-[13px] font-bold text-rose-600 ring-1 ring-rose-200">
          <Icon name="logout" style={{ fontSize: 18 }} />ออกจากระบบ
        </button>
      )}
      <BottomNav active="member" />
    </>
  );
}