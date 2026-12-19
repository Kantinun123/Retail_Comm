"use client";
/* เช็คลิสต์ User ของแอปต่างๆ ของพนักงาน (SE ดูของตัวเอง ; Admin / Area / โค้ช ดูของพนักงานในสิทธิ์ผ่าน ?rep=)
   ขอเปิด User ทีหลังได้ · ข้อความรหัสชั่วคราวดูได้ครั้งเดียว · ขั้นลงทะเบียนข้อมูลรับค่า Incentive (BA Portal) เฉพาะ SE */
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { BottomNav } from "@/components/commission/bottom-nav";
import { SalesHeader, SectionTitle, glass } from "@/components/commission/sales-home/shared";
import { BaManuals } from "@/components/commission/accounts/ba-manuals";
import { cn } from "@/lib/utils";

type Status = "none" | "req" | "done" | "na" | "close" | "closed";
interface Item { key: string; name: string; sub: string; icon: string; url: string; team: "admin" | "yo" | "sss"; status: Status; username: string | null; comment: string | null; requestedAt: string | null; doneAt: string | null; days: number; secret: "none" | "ready" | "viewed" | "expired" }
type RegKey = "sign" | "bank" | "idaddr" | "taxaddr";
interface RegItem { done: boolean; verdict?: "ok" | "bad"; comment?: string }
interface Reg { stage: "todo" | "review" | "fix" | "approved"; round: number; items: Record<RegKey, RegItem>; idCopy: boolean; passbook: boolean; approvedAt: string | null; history: string[] }
interface Data { ok: boolean; error?: string; rep: { rep_code: string; name: string; nickname: string | null; position: string | null; dealer_name: string | null }; items: Item[]; reg: Reg | null; isSelf: boolean; canRequest: boolean }
export const REG_ITEMS: { k: RegKey; t: string; s: string }[] = [
  { k: "sign", t: "ลายเซ็น", s: "เซ็นในพอร์ทัลแล้วกดบันทึก" },
  { k: "bank", t: "ข้อมูลบัญชีธนาคาร", s: "ชื่อธนาคาร · ชื่อบัญชี · เลขบัญชี" },
  { k: "idaddr", t: "ที่อยู่ตามบัตรประชาชน", s: "ตรงกับบัตรประชาชน" },
  { k: "taxaddr", t: "ที่อยู่ที่รับเอกสารหัก ณ ที่จ่าย", s: "ที่อยู่ที่ต้องการรับเอกสาร" },
];
const ST: Record<Status, { l: string; c: string; i: string }> = {
  none: { l: "ยังไม่ได้ขอ", c: "bg-white text-slate-500 ring-slate-300", i: "add_circle_outline" },
  req: { l: "รอทีมเปิด User", c: "bg-amber-50 text-amber-700 ring-amber-200", i: "hourglass_top" },
  done: { l: "มี User แล้ว", c: "bg-emerald-50 text-emerald-700 ring-emerald-200", i: "check_circle" },
  na: { l: "ไม่ต้องใช้", c: "bg-slate-100 text-slate-500 ring-slate-200", i: "remove_circle_outline" },
  close: { l: "รอปิด User", c: "bg-rose-50 text-rose-700 ring-rose-200", i: "person_off" },
  closed: { l: "ปิด User แล้ว", c: "bg-slate-100 text-slate-500 ring-slate-200", i: "lock" },
};
const TEAM_TH = { admin: "Admin", yo: "ทีมโย", sss: "ทีม SSS" } as const;
const STAGE: Record<Reg["stage"], { l: string; c: string }> = {
  todo: { l: "ต้องลงทะเบียน", c: "bg-amber-50 text-amber-700 ring-amber-200" },
  review: { l: "รอ SSS ตรวจ", c: "bg-sky-50 text-sky-700 ring-sky-200" },
  fix: { l: "ส่งกลับแก้", c: "bg-rose-50 text-rose-700 ring-rose-200" },
  approved: { l: "อนุมัติแล้ว", c: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};
const BA_MANUAL = "https://www.canva.com/design/DAG_MsbKrNk/jxl3wZoD0kW0YCu5J0BEug/view";
const dt = (s: string | null) => (s ? new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "");

export function AccountsScreen() {
  const sp = useSearchParams();
  const repQ = sp.get("rep");
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [secret, setSecret] = useState<Record<string, string>>({});
  const [reg, setReg] = useState<{ done: Partial<Record<RegKey, boolean>>; idCopy: boolean; passbook: boolean }>({ done: {}, idCopy: false, passbook: false });

  useEffect(() => {
    let stop = false;
    fetch(`/api/app-accounts${repQ ? `?rep=${encodeURIComponent(repQ)}` : ""}`, { cache: "no-store" }).then((r) => r.json()).then((j: Data) => { if (stop) return; if (j.ok) { setD(j); setErr(""); } else setErr(j.error ?? "โหลดไม่สำเร็จ"); }).catch(() => !stop && setErr("โหลดไม่สำเร็จ"));
    return () => { stop = true; };
  }, [repQ, reload]);

  const post = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/app-accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setErr(j?.error ?? `HTTP ${r.status}`); setBusy(false); return null; }
      setBusy(false); setReload((n) => n + 1);
      return j as { ok: true; text?: string };
    } catch { setErr("บันทึกไม่สำเร็จ"); setBusy(false); return null; }
  }, []);

  if (err && !d) return (<><SalesHeader title="บัญชีแอปของฉัน" /><p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{err === "forbidden" ? "ไม่มีสิทธิ์ดูหน้านี้" : err}</p><BottomNav active="tools" /></>);
  if (!d) return (<><SalesHeader title="บัญชีแอปของฉัน" /><p className="py-10 text-center text-[12.5px] text-slate-400">กำลังโหลด…</p><BottomNav active="tools" /></>);

  const shown = d.items.filter((i) => i.status !== "na");
  const need = shown.length, done = shown.filter((i) => i.status === "done").length;
  const who = d.rep.nickname ?? d.rep.name;
  const none = d.items.filter((i) => i.status === "none");
  const r = d.reg;
  const editable = d.isSelf && r && (r.stage === "todo" || r.stage === "fix");
  const regReady = r ? REG_ITEMS.every((i) => r.items[i.k].verdict === "ok" || reg.done[i.k]) && (r.stage === "fix" || (reg.idCopy && reg.passbook)) : false;

  return (
    <>
      <SalesHeader title={d.isSelf ? "บัญชีแอปของฉัน" : `บัญชีแอปของ ${who}`} />
      {!d.isSelf && <p className="mb-2 rounded-xl bg-violet-50 px-3 py-2 text-[12px] text-violet-800 ring-1 ring-violet-200">{d.rep.name} · {d.rep.dealer_name ?? ""} · รหัส {d.rep.rep_code}</p>}
      {err && <p role="alert" className="mb-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">{err}</p>}
      <section className={cn(glass, "bg-gradient-to-r from-[#a11119] to-[#d32029] p-4 text-white")}>
        <p className="text-[12px] text-white/80">บัญชีแอป</p>
        <p className="text-[26px] font-bold leading-tight">{done} / {need} <span className="text-[13px] font-semibold text-white/80">แอปที่มี User แล้ว</span></p>
        <div className="mt-1.5 h-1.5 rounded-full bg-white/25"><div className="h-1.5 rounded-full bg-white" style={{ width: `${need ? (done / need) * 100 : 0}%` }} /></div>
        {shown.some((i) => i.status === "req") && <p className="mt-1.5 text-[11.5px] text-white/85">ทีมงานกำลังเปิด User ให้ตามที่ขอไว้ เมื่อเสร็จจะแจ้งเตือนที่กระดิ่ง</p>}
      </section>
      {d.canRequest && none.length > 0 && (
        <button disabled={busy} onClick={() => { if (window.confirm(`ขอเปิด User ในแอปที่ยังไม่ได้ขอทั้งหมด (${none.length} แอป)?`)) post({ action: "request", repCode: d.rep.rep_code, keys: none.map((i) => i.key) }); }} className="mt-2 w-full rounded-xl bg-indigo-600 py-2.5 text-[13px] font-bold text-white disabled:opacity-60">ขอเปิด User ที่ยังไม่ได้ขอทั้งหมด ({none.length} แอป)</button>
      )}
      <SectionTitle icon="checklist" title="เช็คลิสต์ User" note="แตะชื่อแอปเพื่อเปิดหน้า login (แท็บใหม่)" />
      <div className="space-y-2">
        {shown.map((a) => (
          <section key={a.key} className={cn(glass, "p-3.5")}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-[#d32029]"><Icon name={a.icon} /></span>
              <div className="min-w-0 flex-1">
                <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13.5px] font-bold text-slate-900 hover:text-indigo-600">{a.name}<Icon name="open_in_new" style={{ fontSize: 14 }} /></a>
                <p className="text-[11.5px] text-slate-500">{a.sub}</p>
                {a.status === "done" && <p className="mt-1 text-[12.5px] text-slate-700">User: <b className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px]">{a.username}</b> <span className="text-[11px] text-slate-400">{a.key === "rc" ? "· ชื่อผู้ใช้ = รหัสพนักงาน" : `· เปิดเมื่อ ${dt(a.doneAt)}`}</span></p>}
                {a.status === "req" && <p className="mt-1 text-[11.5px] text-slate-500">ส่งคำขอถึง {TEAM_TH[a.team]} แล้ว{a.days ? ` · ผ่านมา ${a.days} วัน` : " · วันนี้"}</p>}
                {a.status === "none" && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-[11.5px] text-slate-500">ยังไม่ได้ขอเปิด User ในแอปนี้</span>
                    {d.canRequest && <button disabled={busy} onClick={() => post({ action: "request", repCode: d.rep.rep_code, keys: [a.key] })} className="rounded-lg bg-indigo-600 px-3 py-1 text-[12px] font-bold text-white disabled:opacity-60">ขอเปิด User</button>}
                  </div>
                )}
              </div>
              <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1", ST[a.status].c)}><Icon name={ST[a.status].i} style={{ fontSize: 13 }} />{ST[a.status].l}</span>
            </div>
            {a.status === "done" && a.comment && (
              <div className="mt-2.5 rounded-xl bg-slate-50 p-2.5 ring-1 ring-slate-100">
                <p className="flex items-center gap-1 text-[11.5px] font-bold text-slate-700"><Icon name="chat" style={{ fontSize: 15 }} />Comment จาก {TEAM_TH[a.team]}</p>
                <p className="mt-1 whitespace-pre-line text-[12.5px] text-slate-700">{a.comment}</p>
              </div>
            )}
            {a.status === "done" && a.secret !== "none" && d.isSelf && (
              <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                <p className="flex items-center gap-1 text-[11.5px] font-bold text-amber-800"><Icon name="mail_lock" style={{ fontSize: 15 }} />ข้อความจาก {TEAM_TH[a.team]} · ชั่วคราว</p>
                {secret[a.key] ? (
                  <>
                    <p className="mt-1 whitespace-pre-line rounded-lg bg-white px-2.5 py-2 font-mono text-[12.5px] text-slate-800">{secret[a.key]}</p>
                    <button onClick={() => { setSecret((s) => { const n = { ...s }; delete n[a.key]; return n; }); setReload((n) => n + 1); }} className="mt-1.5 text-[11.5px] font-bold text-rose-600">ปิดและลบข้อความนี้</button>
                  </>
                ) : a.secret === "ready" ? (
                  <>
                    <p className="mt-1 text-[11.5px] text-slate-600">ดูได้ <b>ครั้งเดียว</b> และหายเองใน 48 ชั่วโมง · เป็นรหัสชั่วคราว ให้เปลี่ยนรหัสผ่านทันทีหลัง login · อย่าส่งต่อ</p>
                    <button disabled={busy} onClick={async () => { const j = await post({ action: "reveal", key: a.key }); if (j?.text != null) setSecret((s) => ({ ...s, [a.key]: j.text! })); }} className="mt-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-60">กดเพื่อดูข้อความ</button>
                  </>
                ) : (
                  <p className="mt-1 text-[11.5px] text-slate-500">{a.secret === "expired" ? "ข้อความหมดอายุแล้ว (48 ชั่วโมง)" : "ข้อความนี้ถูกเปิดอ่านแล้วและถูกลบออกจากระบบ"} · ถ้าลืม ให้แจ้งผู้ดูแลแอปส่งใหม่</p>
                )}
              </div>
            )}
            {a.team === "yo" && a.status !== "none" && (
              <p className="mt-2 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500"><Icon name="support_agent" style={{ fontSize: 15 }} />มีปัญหาในการใช้ระบบ? แจ้งทีมโยที่ <a href="https://line.me/R/ti/g/e2RnrbnYRJ" target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-700 underline">กลุ่ม LINE แจ้งปัญหาระบบ</a></p>
            )}
            {a.team === "admin" && (
              <p className="mt-2 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500"><Icon name="support_agent" style={{ fontSize: 15 }} />มีปัญหาในการใช้ระบบ? ถาม <span className="font-bold text-indigo-700">น้องเลขา</span> แล้วกด “ส่งให้ผู้ดูแล”</p>
            )}

            {a.key === "qcp" && a.status === "done" && r && (
              <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon name="assignment_ind" className="text-indigo-600" style={{ fontSize: 20 }} />
                  <p className="min-w-0 flex-1 text-[13px] font-bold text-slate-900">ขั้นต่อไป: ลงทะเบียนข้อมูลรับค่า Incentive ใน BA Portal</p>
                  <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ring-1", STAGE[r.stage].c)}>{STAGE[r.stage].l}</span>
                </div>
                {r.stage === "approved" && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800">พร้อมรับ Incentive ✓ · SSS อนุมัติเมื่อ {dt(r.approvedAt)}</p>}
                {r.stage === "review" && <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-[12.5px] text-sky-800">ส่งให้ทีม SSS แล้ว (รอบ {r.round}) · ทีมจะตรวจเอกสารในพอร์ทัลและแจ้งผลให้ทราบ</p>}
                {editable && (
                  <ol className="mt-2 space-y-1 text-[12px] text-slate-600">
                    <li>1. เข้า <a href="https://partner-portal.q-chang.com/login" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 underline">BA Portal</a> แล้วบันทึกข้อมูล 4 หัวข้อด้านล่าง พร้อมแนบ <b>สำเนาบัตรประชาชน</b> และ <b>สำเนาสมุดบัญชี</b> ในพอร์ทัล (ดู <a href={BA_MANUAL} target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 underline">คู่มือ BA Portal</a>)</li>
                    <li><BaManuals /></li>
                    <li>2. กลับมาติ๊ก “ทำแล้ว” ที่หัวข้อที่บันทึกเสร็จ แล้วกด “ส่งให้ SSS ตรวจ”</li>
                    <li className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">ทีม SSS ตรวจข้อมูลจริงในพอร์ทัล ไม่ต้องแนบรูปในแอปนี้ · ห้ามส่งรูปบัตรประชาชนหรือสมุดบัญชีในแอปนี้</li>
                  </ol>
                )}
                <ul className="mt-2.5 space-y-2">
                  {REG_ITEMS.map((i) => {
                    const it = r.items[i.k] ?? { done: false };
                    const locked = it.verdict === "ok" || !editable;
                    const on = it.verdict === "ok" || (editable ? !!reg.done[i.k] : it.done);
                    return (
                      <li key={i.k} className={cn("flex items-start gap-3 rounded-xl bg-white p-2.5 ring-1", it.verdict === "bad" ? "ring-rose-200" : "ring-slate-100")}>
                        <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md border", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white text-transparent")}><Icon name="check" style={{ fontSize: 16 }} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-bold text-slate-900">{i.t} {it.verdict === "ok" && <span className="ml-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">ผ่านแล้ว</span>}</p>
                          <p className="text-[11px] text-slate-500">{i.s}</p>
                          {it.verdict === "bad" && it.comment && <p className="mt-1 rounded-lg bg-rose-50 px-2 py-1 text-[11.5px] text-rose-700"><b>Comment จาก SSS:</b> {it.comment}</p>}
                        </div>
                        {!locked && <button onClick={() => setReg((x) => ({ ...x, done: { ...x.done, [i.k]: !x.done[i.k] } }))} className={cn("shrink-0 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold", reg.done[i.k] ? "bg-slate-100 text-slate-600" : "bg-indigo-600 text-white")}>{reg.done[i.k] ? "ยกเลิกติ๊ก" : it.verdict === "bad" ? "แก้แล้ว · ติ๊ก" : "ทำแล้ว"}</button>}
                      </li>
                    );
                  })}
                </ul>
                {editable && (
                  <>
                    {r.stage === "todo" && (
                      <div className="mt-2.5 space-y-1.5 text-[12px] text-slate-700">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={reg.idCopy} onChange={(e) => setReg((x) => ({ ...x, idCopy: e.target.checked }))} />ฉันแนบ <b>สำเนาบัตรประชาชน</b> ในพอร์ทัลแล้ว</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={reg.passbook} onChange={(e) => setReg((x) => ({ ...x, passbook: e.target.checked }))} />ฉันแนบ <b>สำเนาสมุดบัญชี</b> ในพอร์ทัลแล้ว</label>
                      </div>
                    )}
                    <button disabled={!regReady || busy} onClick={async () => { const j = await post({ action: "reg_submit", done: reg.done, idCopy: reg.idCopy, passbook: reg.passbook }); if (j) setReg({ done: {}, idCopy: false, passbook: false }); }} className="mt-2.5 w-full rounded-lg bg-indigo-600 py-2.5 text-[13px] font-bold text-white disabled:opacity-40">{r.stage === "fix" ? "ส่งแก้ไขให้ SSS ตรวจอีกครั้ง" : "ส่งให้ SSS ตรวจ"}</button>
                    {!regReady && <p className="mt-1 text-center text-[11px] text-slate-400">{r.stage === "fix" ? "แก้ในพอร์ทัลแล้วติ๊กให้ครบทุกข้อที่ถูกส่งกลับ" : "ติ๊กให้ครบ 4 หัวข้อ และยืนยันการแนบสำเนา 2 ข้อ"}</p>}
                  </>
                )}
                {r.history.length > 0 && <p className="mt-2 text-[10.5px] text-slate-400">ประวัติ: {r.history.join(" → ")}</p>}
              </div>
            )}
          </section>
        ))}
      </div>
      {d.items.some((i) => i.status === "na") && <p className="mt-2 text-[11px] text-slate-400">ไม่ต้องใช้ตามตำแหน่ง: {d.items.filter((i) => i.status === "na").map((i) => i.name).join(" · ")}</p>}
      <div className="h-4" />
      <BottomNav active="tools" />
    </>
  );
}
