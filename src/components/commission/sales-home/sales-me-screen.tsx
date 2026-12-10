"use client";
/* ฉัน (หน้าใหม่พนักงานขาย) — เห็นข้อมูลทันที ไม่ต้องกดเข้าไปอีกชั้น
   โปรไฟล์ (อายุงานจากวันเข้างาน ; Level ซ่อนไว้ก่อน) -> Area / Coach ของร้าน (โทร / Line) -> เพื่อนร่วมทีม (ไม่แสดงเบอร์)
   -> ตั้งค่า (push / เปลี่ยนรหัสผ่าน) -> กิจกรรม (เช็คอิน / ตัวละคร / แต้ม — ของเดิมในหน้าฉัน) -> ช่วยเหลือ -> ออกจากระบบ */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { PushToggle } from "@/components/commission/push-toggle";
import { doLogout, useSession } from "@/lib/commission/session";
import { useTeamData } from "@/lib/commission/team-data";
import { POSITION_LABEL, tenureFromStartDate, type Employee } from "@/lib/commission/employee-store";
import { cn } from "@/lib/utils";
import { SalesHeader, SectionTitle, glass } from "./shared";

const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const lineUrl = (id: string) => `https://line.me/ti/p/~${encodeURIComponent(id.replace(/^@/, ""))}`;
function Avatar({ e, size = 44, tone = "bg-indigo-100 text-indigo-700" }: { e: Pick<Employee, "name" | "nickname" | "photoUrl">; size?: number; tone?: string }) {
  if (e.photoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={e.photoUrl} alt={e.name} className="shrink-0 rounded-full border border-slate-200 object-cover" style={{ width: size, height: size }} />;
  return <span className={cn("grid shrink-0 place-items-center rounded-full font-bold", tone)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{(e.nickname ?? e.name).trim().charAt(0)}</span>;
}
const display = (e: Employee) => (e.nickname ? <>{e.name} <span className="font-semibold text-slate-500">({e.nickname})</span></> : e.name);

export function SalesMeScreen() {
  const { session } = useSession();
  const router = useRouter();
  const view = useTeamData(session?.isSales ? session.dealer.code : "");
  const myId = session?.repCode ?? session?.empId ?? null;
  const roster = (view?.roster ?? []).filter((e) => e.isActive);
  const me = roster.find((e) => e.repCode === myId) ?? null;
  const sup = roster.filter((e) => e.isSupervisor).sort((a, b) => (a.roleInStore === "manager" ? 0 : 1) - (b.roleInStore === "manager" ? 0 : 1));
  const team = roster.filter((e) => !e.isSupervisor && e.repCode !== myId);
  const ten = me ? tenureFromStartDate(me.startDate) : null;
  const phones = (e: Employee) => [e.phone, e.phone2].filter((p): p is string => !!p && !!p.trim());
  const contact = me ? [
    { k: "เบอร์โทร", i: "call", has: phones(me).length > 0 },
    { k: "Line", i: "chat", has: !!me.lineId },
    { k: "อีเมล", i: "mail", has: !!me.email },
  ] : [];
  return (
    <>
      <SalesHeader title="ฉัน" />
      {!view && <p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}

      {/* 1. โปรไฟล์ */}
      {view && (
        <section className={cn(glass, "p-4")}>
          <div className="flex items-center gap-3">
            <Avatar e={me ?? { name: session?.me?.name ?? "?", nickname: null, photoUrl: null }} size={60} />
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-bold text-slate-900">{me ? display(me) : session?.me?.name}</p>
              <p className="truncate text-[12px] text-slate-500">{me?.position ? POSITION_LABEL[me.position] : "พนักงานขาย"} · {view.store?.name ?? session?.dealer.name}</p>
              {ten && <p className="text-[11.5px] text-slate-400">อายุงาน {ten}</p>}
            </div>
          </div>
          {me && (
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
              {contact.map((c) => (
                <div key={c.k} className="flex items-center gap-1.5 text-[11.5px]">
                  <Icon name={c.i} className={c.has ? "text-slate-400" : "text-amber-500"} style={{ fontSize: 16 }} />
                  <span className={c.has ? "text-slate-600" : "font-bold text-amber-700"}>{c.has ? c.k : `ยังไม่มี${c.k}`}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[10.5px] text-slate-400">ข้อมูลผิดหรือไม่ครบ แจ้ง Area / Coach หรือผู้ดูแลระบบเพื่อแก้ไข</p>
        </section>
      )}

      {/* 2. Area / Coach ของร้าน */}
      {view && (
        <>
          <SectionTitle icon="supervisor_account" title="Area / Coach ของร้าน" />
          <div className="grid gap-2 md:grid-cols-2">
            {sup.map((e) => (
              <div key={e.repCode} className={cn(glass, "flex flex-wrap items-center gap-3 p-3")}>
                <Avatar e={e} tone="bg-sky-100 text-sky-700" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-slate-800">{display(e)}</p>
                  <p className="text-[11px] text-slate-500">{e.roleInStore === "manager" || e.position === "area_mng" ? "Area Manager" : "RE / Coach"}</p>
                </div>
                <div className="flex gap-1.5">
                  {phones(e)[0] ? <a href={tel(phones(e)[0])} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700"><Icon name="call" style={{ fontSize: 15 }} />โทร</a>
                    : <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] font-bold text-slate-300"><Icon name="call" style={{ fontSize: 15 }} />โทร</span>}
                  {e.lineId ? <a href={lineUrl(e.lineId)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2.5 py-1.5 text-[11.5px] font-bold text-green-700"><Icon name="chat" style={{ fontSize: 15 }} />Line</a>
                    : e.email ? <a href={`mailto:${e.email}`} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-700"><Icon name="mail" style={{ fontSize: 15 }} />อีเมล</a> : null}
                </div>
              </div>
            ))}
            {!sup.length && <p className="text-[12px] text-slate-400">ร้านยังไม่มี Area / Coach ในระบบ</p>}
          </div>

          {/* 3. เพื่อนร่วมทีมในร้าน (ไม่แสดงเบอร์ — เฉพาะ Area/Coach เท่านั้น) */}
          <SectionTitle icon="groups" title={`เพื่อนร่วมทีมในร้าน (${team.length} คน)`} />
          <div className={cn(glass, "flex flex-wrap gap-4 p-4")}>
            {team.map((e) => (
              <div key={e.repCode} className="flex w-20 flex-col items-center gap-1 text-center">
                <Avatar e={e} size={52} tone="bg-violet-100 text-violet-700" />
                <span className="w-full truncate text-[12px] font-bold text-slate-800">{e.nickname ?? e.name.split(/\s+/)[0]}</span>
                <span className="w-full truncate text-[10.5px] text-slate-400">{e.position === "se" ? "SE" : e.position ? POSITION_LABEL[e.position] : "พนักงานขาย"}</span>
              </div>
            ))}
            {!team.length && <p className="text-[12px] text-slate-400">ไม่มีพนักงานคนอื่นในร้าน</p>}
          </div>
        </>
      )}

      {/* 4. ตั้งค่า */}
      <SectionTitle icon="settings" title="ตั้งค่า" />
      <section className={cn(glass, "divide-y divide-slate-100")}>
        <div className="px-4 py-3"><PushToggle /></div>
        <Link href="/app/change-password" className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
          <Icon name="lock" className="text-indigo-600" />
          <span className="flex-1 text-[13px] font-semibold text-slate-800">เปลี่ยนรหัสผ่าน</span>
          <Icon name="chevron_right" className="text-slate-300" />
        </Link>
      </section>

      {/* 5. กิจกรรม (ของเดิมในหน้าฉัน) */}
      <SectionTitle icon="celebration" title="กิจกรรม" />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          { t: "เช็คอินรายวัน", i: "local_fire_department", href: "/app/check-in" },
          { t: "แต้มกิจกรรม", i: "emoji_events", href: "/app/points" },
          { t: "ประวัติแลกของรางวัล", i: "redeem", href: "/app/my-redemptions" },
          { t: "ตัวละครของฉัน", i: "face", href: "/app/avatar-preview" },
        ].map((x) => (
          <Link key={x.t} href={x.href} className={cn(glass, "flex items-center gap-2.5 p-3 transition hover:-translate-y-0.5")}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Icon name={x.i} style={{ fontSize: 19 }} /></span>
            <span className="min-w-0 text-[12.5px] font-bold leading-tight text-slate-800">{x.t}</span>
          </Link>
        ))}
      </div>

      {/* 6. ช่วยเหลือ */}
      <SectionTitle icon="support_agent" title="ช่วยเหลือ" />
      <section className={cn(glass, "flex flex-wrap items-center gap-3 p-4")}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-rose-100 text-[15px] font-bold text-rose-700">ก</span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-slate-800">กันตินันท์ โค้วบุญญะราศรี</p>
          <p className="text-[11.5px] text-slate-500">ผู้ดูแลระบบ · 065-984-4173</p>
          <p className="text-[11.5px] text-slate-500">kantinkn@scg.com</p>
        </div>
        <div className="flex w-full justify-end gap-1.5 sm:w-auto">
          <a href="tel:0659844173" className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-bold text-emerald-700"><Icon name="call" style={{ fontSize: 15 }} />โทร</a>
          <Link href="/app/chat" className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-700"><Icon name="chat" style={{ fontSize: 15 }} />ถามน้องเลขา</Link>
        </div>
      </section>

      <button onClick={() => { doLogout(); router.replace("/"); }} className="mb-2 mt-4 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white py-3 text-[13px] font-bold text-rose-600 ring-1 ring-rose-200">
        <Icon name="logout" style={{ fontSize: 18 }} />ออกจากระบบ
      </button>
      <BottomNav active="member" />
    </>
  );
}
