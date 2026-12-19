"use client";
/* ออฟฟิศบัญชีแอปของพนักงาน (Admin + ผู้ดูแลแอป) : โหลดข้อมูลสรุปทุก 15 วินาที แล้วให้ตัวละครเดินตามสถานะ */
import { useEffect, useMemo, useState } from "react";
import { SalesHeader } from "@/components/commission/sales-home/shared";
import { AccountsViewSwitch } from "@/components/commission/accounts/accounts-view-switch";
import { AppAccountsOffice, sssKeyOfNick, type OfficeApp, type OfficeEmp } from "@/components/commission/accounts/accounts-office";

interface ApiEmp { id: string; nick: string; name: string; store: string; region: string; pos: string; active: boolean; claimNick: string | null; apps: { t: string; team: OfficeApp["team"]; st: string; days: number }[]; reg?: string }
const POLL_MS = 15000;

export function OfficeScreen() {
  const [emps, setEmps] = useState<ApiEmp[] | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let stop = false;
    fetch("/api/app-accounts/office", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (stop) return; if (j.ok) { setEmps(j.emps); setErr(""); } else setErr(j.error === "forbidden" ? "ไม่มีสิทธิ์ดูหน้านี้ (ต้องเป็นผู้ดูแลแอป)" : j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [tick]);
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), POLL_MS); return () => clearInterval(id); }, []);

  const data = useMemo<OfficeEmp[]>(
    () => (emps ?? []).map((e) => ({
      id: e.id, nick: e.nick, name: e.name, store: e.store, region: e.region, pos: e.pos, active: e.active,
      claim: sssKeyOfNick(e.claimNick),
      apps: e.apps.filter((a) => ["req", "done", "close", "closed"].includes(a.st)).map((a) => ({ t: a.t, team: a.team, st: a.st as OfficeApp["st"], days: a.days })),
      reg: e.reg === "todo" || e.reg === "review" || e.reg === "fix" || e.reg === "approved" ? e.reg : undefined,
    })),
    [emps]
  );

  return (
    <>
      <SalesHeader title="ออฟฟิศบัญชีแอป" right={<AccountsViewSwitch current="office" />} />
      {err && <p role="alert" className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}
      {!emps && !err && <p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p>}
      {emps && <AppAccountsOffice emps={data} />}
      {emps && emps.length === 0 && <p className="pb-6 text-center text-[12px] text-slate-400">ยังไม่มีงานบัญชีแอปในระบบ · ตัวละครจะปรากฏเมื่อมีคำขอเปิด User</p>}
    </>
  );
}