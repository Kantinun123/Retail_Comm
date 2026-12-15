"use client";
/* ฟอร์มตรวจ: ร้านตรวจเอง (11 ข้อ) / Area-Coach (26 ข้อ + ทักษะรายคน) — บันทึกร่างอัตโนมัติ แนบรูปอัปโหลดทันที */
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import { deleteAuditPhoto, saveAudit, uploadAuditPhoto, type AuditData, type AuditPhotoRow } from "@/lib/commission/store-audit-client";
import { GROUPS, ITEMS, ROLE_LABEL, SIDE_OF, applicable, fmt, itemsOf, staffItemScore, type Ans, type AuditEmp, type EvalRole, type Grid, type GroupKey } from "@/lib/commission/store-audit-items";
import { Banner, CommentField, Criteria, GroupTabs, ItemGuide, NextGroup, PassFail, PhotoField } from "./ui";

const kOf = (item: string, emp = "") => `${item}|${emp}`;
type Cell = { ans: Ans; comment: string };

export function AuditForm({ data, source, onDone }: { data: AuditData; source: "dealer" | "area"; onDone: () => void }) {
  const dealer = data.dealer.code, period = data.period;
  const own = source === "dealer" ? data.dealerData : data.areaData;
  const groups = GROUPS.filter((g) => source === "area" || g.side === "store");
  const [tab, setTab] = useState<GroupKey>(groups[0].key);
  const [cells, setCells] = useState<Record<string, Cell>>(() => Object.fromEntries((own?.answers ?? []).map((a) => [kOf(a.item_id, a.emp_rep), { ans: a.ans ?? undefined, comment: a.comment ?? "" }])));
  const [photos, setPhotos] = useState<Record<string, AuditPhotoRow[]>>(() => { const o: Record<string, AuditPhotoRow[]> = {}; for (const p of own?.photos ?? []) (o[kOf(p.item_id, p.emp_rep)] ??= []).push(p); return o; });
  const [roles, setRoles] = useState<Record<string, EvalRole | undefined>>(() => Object.fromEntries(data.emps.map((e) => [e.rep, e.snapshotRole && data.areaSub ? (e.role ?? undefined) : (e.role ?? undefined)])));
  const [absent, setAbsent] = useState<Record<string, boolean>>(() => Object.fromEntries(data.emps.map((e) => [e.rep, e.absent])));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const dirty = useRef<Set<string>>(new Set());
  const dirtyEmps = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ค่าล่าสุดสำหรับตอนบันทึก (อัปเดตใน event handler ไม่ใช่ตอน render)
  const live = useRef({ cells, roles, absent });

  const emps: AuditEmp[] = useMemo(() => data.emps.map((e) => ({ rep: e.rep, name: e.name, nickname: e.nickname, role: roles[e.rep] ?? "both", absent: !!absent[e.rep] })), [data.emps, roles, absent]);
  const grid: Grid = useMemo(() => { const g: Grid = {}; for (const [k, c] of Object.entries(cells)) { const [item, emp] = k.split("|"); if (emp && c.ans) (g[item] ??= {})[emp] = c.ans; } return g; }, [cells]);

  async function flush(action: "save" | "submit" = "save") {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const keys = [...dirty.current]; dirty.current = new Set();
    const sendEmps = source === "area" && (dirtyEmps.current || action === "submit");
    dirtyEmps.current = false;
    const answers = keys.map((k) => { const [item, emp] = k.split("|"); const c = live.current.cells[k]; return { item, emp, ans: c?.ans ?? null, comment: c?.comment || null }; });
    setState("saving");
    const r = await saveAudit({ dealer, period, source, action, answers, emps: sendEmps ? data.emps.filter((e) => live.current.roles[e.rep]).map((e) => ({ rep: e.rep, role: live.current.roles[e.rep] as EvalRole, absent: !!live.current.absent[e.rep] })) : undefined });
    if (!r.ok) { keys.forEach((k) => dirty.current.add(k)); if (sendEmps) dirtyEmps.current = true; setState("error"); setMsg(r.error ?? "บันทึกไม่สำเร็จ"); setErrors(r.errors ?? []); return r; }
    setState("saved"); setMsg(null);
    return r;
  }
  const schedule = () => { setState("saving"); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { void flush(); }, 700); };
  const setCell = (item: string, emp: string, patch: Partial<Cell>) => { const k = kOf(item, emp); const cur = live.current.cells; const next = { ...cur, [k]: { ans: cur[k]?.ans, comment: cur[k]?.comment ?? "", ...patch } }; live.current.cells = next; setCells(next); dirty.current.add(k); schedule(); };
  const setRole = (rep: string, role: EvalRole) => { const next = { ...live.current.roles, [rep]: role }; live.current.roles = next; setRoles(next); dirtyEmps.current = true; schedule(); };
  const toggleAbsent = (rep: string) => { const na = { ...live.current.absent, [rep]: !live.current.absent[rep] }; live.current.absent = na; setAbsent(na); if (!live.current.roles[rep]) { const nr = { ...live.current.roles, [rep]: "both" as EvalRole }; live.current.roles = nr; setRoles(nr); } dirtyEmps.current = true; schedule(); };

  async function onUpload(item: string, emp: string, file: File) {
    const r = await uploadAuditPhoto({ dealer, period, source, item, emp, file });
    if (!r.ok || !r.id) return r.error ?? "อัปโหลดไม่สำเร็จ";
    setPhotos((p) => ({ ...p, [kOf(item, emp)]: [...(p[kOf(item, emp)] ?? []), { id: r.id as number, item_id: item, emp_rep: emp }] }));
    return null;
  }
  async function onDelete(item: string, emp: string, id: number) {
    const r = await deleteAuditPhoto(id);
    if (r.ok) setPhotos((p) => ({ ...p, [kOf(item, emp)]: (p[kOf(item, emp)] ?? []).filter((x) => x.id !== id) }));
  }

  // ความคืบหน้า
  const need: { key: string; group: GroupKey; ok: boolean; photoOk: boolean }[] = [];
  for (const it of ITEMS) {
    if (source === "dealer" && SIDE_OF(it.g) === "staff") continue;
    if (SIDE_OF(it.g) === "store") need.push({ key: kOf(it.id), group: it.g, ok: !!cells[kOf(it.id)]?.ans, photoOk: !it.photo || (photos[kOf(it.id)]?.length ?? 0) > 0 });
    else for (const e of applicable(it.g, emps)) need.push({ key: kOf(it.id, e.rep), group: it.g, ok: !!cells[kOf(it.id, e.rep)]?.ans, photoOk: !it.photo || (photos[kOf(it.id, e.rep)]?.length ?? 0) > 0 });
  }
  const total = need.length, answered = need.filter((n) => n.ok).length, noPhoto = need.filter((n) => !n.photoOk).length;
  const groupDone = (g: GroupKey) => { const l = need.filter((n) => n.group === g); return l.length > 0 && l.every((n) => n.ok && n.photoOk); };
  const rolesMissing = source === "area" ? data.emps.filter((e) => !absent[e.rep] && !roles[e.rep]).length : 0;
  const ready = answered === total && noPhoto === 0 && rolesMissing === 0;

  async function submit() {
    setSubmitting(true); setErrors([]);
    const r = await flush("submit");
    setSubmitting(false);
    if (r?.ok) onDone();
  }

  const idx = groups.findIndex((g) => g.key === tab);
  const g = groups[idx];
  const next = groups[idx + 1];
  const storeSide = g.side === "store";

  return (
    <div className="space-y-3">
      <Banner tone="amber">
        <b>ปิดรับวันที่ {data.closesOn.split("-").reverse().join("/")}</b> · ตรวจได้ทุกวันของเดือน
        {source === "dealer" ? " · ไม่ส่ง = ส่วนของร้านเป็น 0 คะแนน" : " · ผลตรวจของร้านถูกซ่อนจนกว่าคุณจะส่งผลของตัวเอง"}
        <br />ข้อที่เห็นด้วยตาต้องแนบรูปหลักฐานทั้งผ่านและไม่ผ่าน · ความคิดเห็นเพิ่มได้ ไม่บังคับ
      </Banner>
      <div>
        <div className="mb-1 flex justify-between text-[11.5px] text-slate-500"><span>ตอบแล้ว {answered}/{total}</span><span>{noPhoto > 0 ? `ขาดรูป ${noPhoto} รายการ` : rolesMissing > 0 ? `ยังไม่ระบุหน้าที่ ${rolesMissing} คน` : "รูปครบ"}</span></div>
        <div className="h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-[#d32029] transition-all" style={{ width: `${total ? (answered / total) * 100 : 0}%` }} /></div>
        <p className={cn("mt-1 text-right text-[11px]", state === "error" ? "text-rose-600" : "text-slate-400")}>{state === "saving" ? "กำลังบันทึก…" : state === "saved" ? "บันทึกร่างอัตโนมัติแล้ว ✓" : state === "error" ? msg : ""}</p>
      </div>

      <GroupTabs tabs={groups.map((x) => ({ key: x.key, label: x.label.replace("ในร้าน · ", ""), done: groupDone(x.key) }))} value={tab} onChange={setTab} />
      <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-slate-800"><Icon name={g.icon} style={{ fontSize: 18 }} />{g.label}</h3>

      {!storeSide && (
        <div className="rounded-2xl bg-white p-3 shadow-sm">
          <p className="mb-2 text-[12px] font-semibold text-slate-600">พนักงาน SE ของร้าน · เลือกหน้าที่ในการประเมิน (จำไว้ให้เดือนถัดไป) · กดชื่อเพื่อระบุว่าไม่อยู่/ลา</p>
          {data.emps.length === 0 && <Banner tone="rose">ร้านนี้ไม่มีพนักงานตำแหน่ง SE ในระบบ — หมวดทักษะได้ 0 คะแนน (ตรวจตำแหน่งพนักงานที่หน้า &quot;ร้านค้าและทีมงาน&quot;)</Banner>}
          <ul className="space-y-2">
            {data.emps.map((e) => (
              <li key={e.rep} className={cn("flex flex-wrap items-center gap-2 rounded-xl p-2 ring-1", absent[e.rep] ? "bg-slate-50 ring-slate-200" : "bg-white ring-slate-200")}>
                <button type="button" onClick={() => toggleAbsent(e.rep)} className={cn("flex items-center gap-2 text-left", absent[e.rep] && "opacity-50")}>
                  {e.photo ? <img src={e.photo} alt="" className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-[13px] font-bold text-slate-500">{(e.nickname ?? e.name).slice(0, 1)}</span>}
                  <span><b className={cn("text-[13px]", absent[e.rep] && "line-through")}>{e.nickname ?? e.name}</b><br /><span className="text-[10.5px] text-slate-400">{e.name} · {absent[e.rep] ? "ไม่อยู่/ลา" : e.startDate ? `เข้างาน ${e.startDate}` : e.rep}</span></span>
                </button>
                {!absent[e.rep] && (
                  <div className="ml-auto flex gap-1">
                    {(["sale", "est", "both"] as const).map((r) => <button key={r} type="button" onClick={() => setRole(e.rep, r)} className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1", roles[e.rep] === r ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-300")}>{ROLE_LABEL[r]}</button>)}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {rolesMissing > 0 && <p className="mt-2 text-[11.5px] font-semibold text-amber-700">ยังไม่ระบุหน้าที่ของพนักงาน {rolesMissing} คน (ต้องระบุก่อนส่ง)</p>}
        </div>
      )}

      <div className="space-y-2.5">
        {itemsOf(tab).map((it, i) => {
          const sc = storeSide ? null : staffItemScore(it, grid, emps);
          return (
            <div key={it.id} className={cn("rounded-2xl bg-white p-3 shadow-sm", storeSide && cells[kOf(it.id)]?.ans === "f" && "ring-1 ring-rose-300")}>
              <p className="text-[13.5px] font-semibold leading-snug text-slate-800"><span className="mr-1 text-slate-400">{i + 1}.</span>{it.text} <span className="text-[11px] font-normal text-slate-400">({it.pts} คะแนน)</span></p>
              <Criteria it={it} />
              <ItemGuide it={it} />
              {storeSide ? (
                <>
                  <div className="mt-2"><PassFail v={cells[kOf(it.id)]?.ans} onChange={(a) => setCell(it.id, "", { ans: a })} /></div>
                  {it.photo && <PhotoField hint={it.photo} photos={photos[kOf(it.id)] ?? []} onUpload={(f) => onUpload(it.id, "", f)} onDelete={(id) => onDelete(it.id, "", id)} />}
                  <CommentField value={cells[kOf(it.id)]?.comment ?? ""} onChange={(v) => setCell(it.id, "", { comment: v })} />
                </>
              ) : (
                <>
                  {it.photo && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-700 ring-1 ring-amber-300"><Icon name="photo_camera" style={{ fontSize: 15 }} /> ต้องแนบรูปหลักฐาน แยกตามพนักงานแต่ละคน · {it.photo}</p>}
                  <div className="mt-2 space-y-2">
                    {applicable(it.g, emps).map((e) => {
                      const info = data.emps.find((x) => x.rep === e.rep)!;
                      return (
                        <div key={e.rep}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-[12.5px] text-slate-700">{info.photo ? <img src={info.photo} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-500">{(e.nickname ?? e.name).slice(0, 1)}</span>}{e.nickname ?? e.name} <span className="text-[10px] text-slate-400">{ROLE_LABEL[e.role]}</span></span>
                            <PassFail size="sm" v={cells[kOf(it.id, e.rep)]?.ans} onChange={(a) => setCell(it.id, e.rep, { ans: a })} />
                          </div>
                          {it.photo && <PhotoField compact hint={it.photo} photos={photos[kOf(it.id, e.rep)] ?? []} onUpload={(f) => onUpload(it.id, e.rep, f)} onDelete={(id) => onDelete(it.id, e.rep, id)} />}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11.5px]">
                    <button type="button" onClick={() => applicable(it.g, emps).forEach((e) => setCell(it.id, e.rep, { ans: "p" }))} className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-emerald-200">ผ่านทุกคน</button>
                    <span className="text-slate-500">{sc?.none ? "ไม่มีพนักงาน = 0" : `ผ่าน ${sc?.pass}/${sc?.n} → ${fmt(sc?.score ?? 0)}/${it.pts}`}</span>
                  </div>
                  <CommentField value={cells[kOf(it.id, "")]?.comment ?? ""} onChange={(v) => setCell(it.id, "", { comment: v })} placeholder="เช่น ใครตอบไม่ได้ / ควรโค้ชเรื่องอะไร" />
                </>
              )}
            </div>
          );
        })}
      </div>

      <NextGroup label={next ? next.label.replace("ในร้าน · ", "") : null} onClick={() => setTab(next.key)} />

      {(errors.length > 0 || (state === "error" && msg)) && (
        <Banner tone="rose">
          {msg && <p className="font-semibold">{msg}</p>}
          {errors.length > 0 && <ul className="mt-1 list-disc pl-4">{errors.slice(0, 12).map((e) => <li key={e}>{e}</li>)}</ul>}
        </Banner>
      )}
      <button type="button" disabled={!ready || submitting} onClick={submit} className={cn("w-full rounded-2xl py-3 text-[14.5px] font-bold text-white transition", ready && !submitting ? "bg-[#d32029] active:scale-95" : "bg-slate-300")}>
        {submitting ? "กำลังส่ง…" : ready ? "ส่งผลตรวจ" : `ส่งผลตรวจ (เหลือ ${total - answered} ข้อ${noPhoto ? ` · ขาดรูป ${noPhoto}` : ""}${rolesMissing ? ` · ระบุหน้าที่ ${rolesMissing} คน` : ""})`}
      </button>
    </div>
  );
}

