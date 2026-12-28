"use client";
/* ฟอร์มแจ้งทำแบบประมาณการ Model GT (ร้าน GT) — ใบเสนอราคาท้ายฟอร์ม: ร้านกดอนุมัติ = PO สั่งซื้อ
   โหมดแก้ไข (?edit=ID): ร้านแก้ตามที่ SE ตีกลับ แล้วอนุมัติใหม่ส่งกลับ */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  FASCIA_OPTS, FEE, HBF, HEAT_OPTS, PLAN_SLOTS, SEA_OPTS, SERVICES, SLA_DAYS, SOLAR_OPTS, SVC_LUMP, SVC_LUMP_SUB, SVC_PRODUCT, SVC_SOLUTION, TERRAINS, baht, dTh,
  createGt, fetchGt, fetchGtCodes, fetchGtList, gtAction, uploadGtFile, validateGtCode,
  type GtCode, type GtFile, type GtReturn, type UploadedGtFile,
} from "@/lib/commission/gt-store";
import { tileComplete, tileLevelTitle, tileLevels } from "@/lib/commission/gt-tiles";
import { QuotationDoc } from "./gt-quotation";
import { quoteData, codeNote } from "./gt-doc";
import { Icon, Radio, SubBox, btn, card, inp, lbl } from "./gt-ui";

type Applied = { code: string; left: number; expiresAt: string | null; system: boolean; org: string; decidedBy: string | null };
const blank = {
  customerName: "", customerPhone: "", custType: "general" as "general" | "hbf", hbfName: "", projectName: "", subdistrict: "", district: "", province: "", mapLink: "", seaDist: "",
  terrain: TERRAINS[0] as string, services: [] as string[], svcProduct: "", svcLump: "", svcLumpSub: "", svcSolution: "", solar: "", heat: "", fascia: "", note: "",
};
const MAP_RE = /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i;

export function GtFormScreen({ editId }: { editId?: number }) {
  const router = useRouter();
  const [boot, setBoot] = useState<{ role: string; shop: string; user: { name: string; phone: string; email: string } } | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState(blank);
  const [tilePath, setTilePath] = useState<string[]>([]);
  const [newFiles, setNewFiles] = useState<UploadedGtFile[]>([]);
  const [oldFiles, setOldFiles] = useState<GtFile[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [busy, setBusy] = useState(0);
  const [codes, setCodes] = useState<GtCode[]>([]);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [codeIn, setCodeIn] = useState("");
  const [codeErr, setCodeErr] = useState("");
  const [ack, setAck] = useState(false);
  const [fixNote, setFixNote] = useState("");
  const [kind, setKind] = useState<"new" | "resubmit" | "approve" | "staffFix">("new");
  const [reqUser, setReqUser] = useState<{ name: string; phone: string; email: string } | null>(null);
  const [ret, setRet] = useState<GtReturn | null>(null);
  const [lockedCode, setLockedCode] = useState<{ code: string | null; note?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [tileOpen, setTileOpen] = useState(false);
  const isStaff = boot?.role === "staff";

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const l = await fetchGtList();
        if (!live) return;
        if ((l.role !== "shop" && l.role !== "staff") || !l.user) { setError("เฉพาะร้าน GT แจ้งงานได้"); return; }
        setBoot({ role: l.role, shop: l.dealerName ?? "", user: l.user });
        if (l.role !== "staff") {
          const c = await fetchGtCodes();
          if (!live) return;
          setCodes(c.items);
        }
        if (editId) {
          const d = await fetchGt(editId);
          if (!live) return;
          const k = d.caps.shopApprove ? "approve" : d.caps.staffResubmit ? "staffFix" : d.caps.resubmit ? "resubmit" : null;
          if (!k) { setError("งานนี้แก้ไขไม่ได้ในขณะนี้"); return; }
          setKind(k);
          const it = d.item;
          setF({
            customerName: it.customerName ?? "", customerPhone: it.customerPhone ?? "", custType: (it.custType as "general" | "hbf") ?? "general", hbfName: it.hbfName ?? "", projectName: it.projectName ?? "",
            subdistrict: it.subdistrict ?? "", district: it.district ?? "", province: it.province ?? "", mapLink: it.mapLink ?? "", seaDist: it.seaDist ?? "", terrain: it.terrain ?? TERRAINS[0],
            services: it.services, svcProduct: it.svcProduct ?? "", svcLump: it.svcLump ?? "", svcLumpSub: it.svcLumpSub ?? "", svcSolution: it.svcSolution ?? "", solar: it.solar ?? "", heat: it.heat ?? "", fascia: it.fascia ?? "", note: it.note ?? "",
          });
          setTilePath(it.tilePath);
          setOldFiles(d.files.filter((x) => PLAN_SLOTS.some((p) => p.kind === x.kind)));
          setRet([...d.returns].reverse().find((x) => x.by_role === (k === "staffFix" ? "shop" : "se") && !x.fixed_at) ?? null);
          setLockedCode(it.code ? { code: it.code } : null);
          setReqUser({ name: it.requesterName ?? "", phone: it.requesterPhone ?? "", email: it.requesterEmail ?? "" });
          if (!it.code && it.codeInput) {
            setCodeIn(it.codeInput);
            if (k === "approve") validateGtCode(it.codeInput).then((r) => { if (live) setApplied(r.code); }).catch((e) => { if (live) setCodeErr(e instanceof Error ? e.message : "ตรวจโค้ดไม่สำเร็จ"); });
          }
        }
      } catch (e) { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    })();
    return () => { live = false; };
  }, [editId]);

  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const has = (s: string) => f.services.includes(s);
  const toggle = (s: string) => {
    if (has(s)) {
      const p: Partial<typeof f> = { services: f.services.filter((x) => x !== s) };
      if (s === SERVICES[0]) p.svcProduct = "";
      if (s === SERVICES[1]) { p.svcLump = ""; p.svcLumpSub = ""; }
      if (s === SERVICES[2]) p.svcSolution = "";
      if (!f.services.filter((x) => x !== s && (x === SERVICES[2] || x === SERVICES[3])).length) p.solar = "";
      set(p);
    } else set({ services: [...f.services, s] });
  };
  const needSolar = has(SERVICES[2]) || has(SERVICES[3]);
  const keptOld = oldFiles.filter((x) => !removed.includes(x.id));
  const haveKind = (kind: string) => keptOld.some((x) => x.kind === kind) || newFiles.some((x) => x.kind === kind);
  const lockedView = !!editId && (!!lockedCode?.code || kind === "resubmit");
  const credit = lockedView ? !!lockedCode?.code : !!applied;
  const fee = credit ? 0 : FEE;
  const usable = codes.filter((c) => c.status === "active" && c.code && (!c.expiresAt || new Date(c.expiresAt) > new Date()) && c.uses - c.used > 0);

  const problems = [
    !f.customerName.trim() && "ชื่อลูกค้า",
    !/^0\d{8,9}$/.test(f.customerPhone.replace(/\D/g, "")) && "เบอร์ลูกค้า",
    f.custType === "hbf" && !f.hbfName && "ชื่อ Home Builder Focus",
    !f.projectName.trim() && "ชื่อโครงการ / บ้านลูกค้า",
    !f.subdistrict.trim() && "ตำบล/แขวง",
    !f.district.trim() && "อำเภอ/เขต",
    !f.province.trim() && "จังหวัด",
    !MAP_RE.test(f.mapLink.trim()) && "ลิงค์โลโคชั่น (Google Map)",
    !f.seaDist && "ระยะห่างจากทะเล",
    !f.services.length && "บริการที่ต้องการ",
    has(SERVICES[0]) && !f.svcProduct && "บริการที่ใช้ (เฉพาะสินค้า)",
    has(SERVICES[1]) && !f.svcLump && "บริการที่ใช้ (เหมามุง)",
    has(SERVICES[1]) && f.svcLump && !f.svcLumpSub && "บริการ Standard",
    has(SERVICES[2]) && !f.svcSolution && "บริการที่ใช้ (Solution)",
    needSolar && !f.solar && "Solar Cell",
    f.services.length > 0 && !f.heat && "วัสดุกันความร้อน",
    f.services.length > 0 && !f.fascia && "ชนิดไม้เชิงชาย",
    tilePath.length > 0 && !tileComplete(tilePath) && "กระเบื้อง (เลือกให้ครบถึงสี)",
    ...PLAN_SLOTS.filter((p) => p.req && !haveKind(p.kind)).map((p) => `แนบ${p.label}`),
    !!editId && kind !== "approve" && !fixNote.trim() && "ข้อความแจ้งสิ่งที่แก้ไข",
    !isStaff && !ack && "กดอนุมัติใบเสนอราคา",
    busy > 0 && "รออัปโหลดไฟล์",
  ].filter(Boolean) as string[];

  const addFiles = async (kind: string, list: FileList | null) => {
    if (!list?.length) return;
    setMsg("");
    for (const file of Array.from(list)) {
      setBusy((n) => n + 1);
      try { const u = await uploadGtFile(file, kind); setNewFiles((x) => [...x, u]); } catch (e) { setMsg(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
      setBusy((n) => n - 1);
    }
  };
  const applyCode = async (raw: string) => {
    setCodeErr("");
    try { const r = await validateGtCode(raw); setApplied(r.code); setCodeIn(r.code.code); } catch (e) { setCodeErr(e instanceof Error ? e.message : "ตรวจโค้ดไม่สำเร็จ"); }
  };
  const submit = async () => {
    setSending(true); setMsg("");
    try {
      const body = { ...f, tilePath, approve: true, files: newFiles };
      if (editId) {
        const act = kind === "approve" ? "shop_approve" : kind === "staffFix" ? "staff_resubmit" : "resubmit";
        const extra = kind === "approve" ? { code: applied?.code ?? "" } : kind === "staffFix" ? { code: codeIn.trim() } : {};
        await gtAction(editId, act, { ...body, ...extra, ...(kind === "approve" ? {} : { fixNote: fixNote.trim() }), removeFileIds: removed });
        router.push(`/app/gt/${editId}`);
      } else {
        const r = await createGt({ ...body, code: isStaff ? codeIn.trim() : applied?.code ?? "" });
        router.push(`/app/gt/${r.id}`);
      }
    } catch (e) { setMsg(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); setSending(false); }
  };

  const preview = useMemo(() => boot ? quoteData({
    no: editId ? String(editId) : undefined, date: new Date().toISOString(), shopName: boot.shop, tel: (reqUser ?? boot.user).phone, email: (reqUser ?? boot.user).email, customerName: f.customerName,
    subdistrict: f.subdistrict, district: f.district, province: f.province, projectName: f.projectName, tilePath, svcProduct: f.svcProduct, svcLump: f.svcLump, svcLumpSub: f.svcLumpSub,
    svcSolution: f.svcSolution, solar: f.solar, heat: f.heat, fascia: f.fascia, credit, fee,
    discountNote: credit ? (lockedView ? codeNote({ code: lockedCode?.code ?? null, system: false, org: "-" }) : codeNote({ code: applied?.code ?? null, system: applied?.system, org: applied?.org, decidedBy: applied?.decidedBy })) : undefined,
    approvedBy: ack ? boot.user.name : undefined, approvedAt: ack ? new Date().toISOString() : undefined,
  }) : null, [boot, reqUser, f, tilePath, credit, fee, ack, applied, lockedCode, editId, lockedView]);

  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!boot) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;

  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href={editId ? `/app/gt/${editId}` : "/app/gt"} className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <div>
        <h1 className="text-[20px] font-bold">{kind === "approve" ? "ตรวจและอนุมัติใบแจ้งทำแบบ" : kind === "staffFix" ? "แก้ไขตามที่ผู้บริหารร้านตีกลับ" : editId ? "แก้ไขตามที่ SE ณุ ตีกลับ" : "แจ้งทำแบบประมาณการ · Model GT"}</h1>
        <p className="text-[12px] text-slate-500">ค่าทำแบบ {baht(FEE)} ต่องาน (รวม VAT) · ประมาณการเสร็จภายใน {SLA_DAYS} วันทำการ</p>
      </div>
      {editId && ret && (
        <div className={cn(card, "border-orange-300 bg-orange-50/70 p-4")}>
          <p className="text-[13px] font-bold text-orange-900">{ret.by_role === "shop" ? "ผู้บริหารร้านตีกลับ" : "SE ตีกลับ"} ({dTh(ret.created_at)})</p>
          <div className="mt-1 flex flex-wrap gap-1.5">{ret.items.map((it) => <span key={it} className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-800">{it}</span>)}</div>
          <p className="mt-1 text-[12.5px] text-slate-700">“{ret.note}”</p>
          <p className="mt-1 text-[11px] text-slate-500">{isStaff ? "แก้ไขข้อมูล / เปลี่ยนไฟล์แนบ แล้วส่งให้ผู้บริหารร้านอนุมัติอีกครั้ง" : "แก้ไขข้อมูล / เปลี่ยนไฟล์แนบ แล้วอนุมัติใบเสนอราคาอีกครั้งเพื่อส่งกลับ"}</p>
        </div>
      )}
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">1. ผู้แจ้ง (ทีมขายร้าน)</p>
        {kind === "approve" && <p className="mt-1 rounded-lg bg-yellow-50 px-3 py-1.5 text-[12px] text-yellow-900">พนักงานคีย์ใบนี้มา · ตรวจ แก้ไขได้ แล้วกดอนุมัติใบเสนอราคาท้ายฟอร์ม งานจึงจะส่งถึง SE ณุ และเริ่มนับ SLA</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {[["ชื่อพนักงาน", (reqUser ?? boot.user).name], ["เบอร์โทร", (reqUser ?? boot.user).phone || "-"], ["อีเมล", (reqUser ?? boot.user).email]].map(([k, v]) => <label key={k}><span className={lbl}>{k}</span><input readOnly value={v} className={cn(inp, "bg-slate-50 text-slate-500")} /></label>)}
        </div>
        <p className="mt-1 text-[11px] text-slate-400">ดึงจากบัญชีที่ login · {isStaff ? "ส่งให้ผู้บริหารร้านอนุมัติก่อนถึง SE ณุ" : "ส่งถึง SE ณุ พร้อมงานนี้"} · ร้าน {boot.shop}</p>
      </div>
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">2. ข้อมูลลูกค้า / หน้างาน</p>
        <div className="mt-2"><span className={lbl}>ประเภทลูกค้า *</span>
          <Radio opts={["ลูกค้าทั่วไป", "Home Builder Focus"]} value={f.custType === "hbf" ? "Home Builder Focus" : "ลูกค้าทั่วไป"} onChange={(v) => set({ custType: v === "Home Builder Focus" ? "hbf" : "general", hbfName: "" })} />
          {f.custType === "hbf" && (
            <label className="mt-2 block"><span className={lbl}>โปรดระบุชื่อ Home Builder Focus *</span>
              <select value={f.hbfName} onChange={(e) => set({ hbfName: e.target.value })} className={inp}><option value="">— เลือก —</option>{HBF.map((h) => <option key={h}>{h}</option>)}</select></label>
          )}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label><span className={lbl}>ชื่อลูกค้า *</span><input value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} className={inp} /></label>
          <label><span className={lbl}>เบอร์ลูกค้า *</span><input inputMode="tel" value={f.customerPhone} onChange={(e) => set({ customerPhone: e.target.value.replace(/[^\d-]/g, "") })} placeholder="08xxxxxxxx" className={inp} /></label>
          <label className="sm:col-span-2"><span className={lbl}>ชื่อโครงการ / บ้านลูกค้า *</span><input value={f.projectName} onChange={(e) => set({ projectName: e.target.value })} placeholder="เช่น SC-ASSET แบบ HARMONY / โรงจอดรถ" className={inp} /></label>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
            <label><span className={lbl}>ตำบล / แขวง *</span><input value={f.subdistrict} onChange={(e) => set({ subdistrict: e.target.value })} className={inp} /></label>
            <label><span className={lbl}>อำเภอ / เขต *</span><input value={f.district} onChange={(e) => set({ district: e.target.value })} className={inp} /></label>
            <label><span className={lbl}>จังหวัด *</span><input value={f.province} onChange={(e) => set({ province: e.target.value })} className={inp} /></label>
          </div>
          <label className="sm:col-span-2"><span className={lbl}>โปรดระบุลิงค์โลโคชั่นหน้างานลูกค้า * (คัดลอกจาก Google Map)</span><input value={f.mapLink} onChange={(e) => set({ mapLink: e.target.value })} placeholder="https://maps.app.goo.gl/..." className={inp} /></label>
          <div><span className={lbl}>พื้นที่ใกล้ทะเล: ระยะห่างจากทะเล *</span><Radio opts={SEA_OPTS} value={f.seaDist} onChange={(v) => set({ seaDist: v })} /></div>
          <label><span className={lbl}>ลักษณะภูมิประเทศ</span><select value={f.terrain} onChange={(e) => set({ terrain: e.target.value })} className={inp}>{TERRAINS.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
      </div>
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">3. บริการที่ต้องการ</p>
        <div className="mt-2"><span className={lbl}>เลือกได้มากกว่า 1 ข้อ *</span>
          <div className="mt-1 flex flex-wrap gap-2">{SERVICES.map((s) => <button key={s} type="button" onClick={() => toggle(s)} className={cn("rounded-xl px-3 py-1.5 text-[12px] font-bold", has(s) ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{has(s) ? "☑ " : "☐ "}{s}</button>)}</div>
        </div>
        {has(SERVICES[0]) && <SubBox title="บริการที่ใช้ (ประมาณการเฉพาะสินค้า) *"><Radio opts={SVC_PRODUCT} value={f.svcProduct} onChange={(v) => set({ svcProduct: v })} /></SubBox>}
        {has(SERVICES[1]) && (
          <SubBox title="บริการที่ใช้ (ประมาณการเหมามุง) *">
            <Radio opts={SVC_LUMP} value={f.svcLump} onChange={(v) => set({ svcLump: v })} />
            {f.svcLump && <><p className="mt-2 text-[12px] font-bold text-indigo-800">กรณีเลือกบริการ Standard โปรดระบุบริการ *</p><Radio opts={SVC_LUMP_SUB} value={f.svcLumpSub} onChange={(v) => set({ svcLumpSub: v })} /></>}
          </SubBox>
        )}
        {has(SERVICES[2]) && <SubBox title="บริการที่ใช้ (ประมาณการ Solution) *"><Radio opts={SVC_SOLUTION} value={f.svcSolution} onChange={(v) => set({ svcSolution: v })} /></SubBox>}
        {needSolar && <SubBox title="มีงานติดตั้ง Solar Cell หรือไม่ *"><Radio opts={SOLAR_OPTS} value={f.solar} onChange={(v) => set({ solar: v })} /></SubBox>}
        <div className="mt-3">
          <button type="button" onClick={() => setTileOpen(!tileOpen)} className="text-[12px] font-bold text-slate-600">กระเบื้อง (ถ้ามี) — เลือกเป็นลำดับ ยี่ห้อ → รุ่น/ลอน → สี {tileOpen || tilePath.length ? "▾" : "▸"}</button>
          {(tileOpen || tilePath.length > 0) && (
            <>
              <div className="mt-1 grid gap-3 sm:grid-cols-2">
                {tileLevels(tilePath).map((opts, d) => (
                  <label key={d}><span className={lbl}>{tileLevelTitle(opts, d)}</span>
                    <select value={tilePath[d] ?? ""} onChange={(e) => setTilePath([...tilePath.slice(0, d), ...(e.target.value ? [e.target.value] : [])])} className={inp}>
                      <option value="">— เลือก —</option>{opts.map((o) => <option key={o.l}>{o.l}</option>)}
                    </select></label>
                ))}
              </div>
              {tilePath.length > 0 && <p className="mt-1 text-[11.5px] text-slate-500">เลือกแล้ว: {tilePath.join(" › ")} <button type="button" onClick={() => setTilePath([])} className="ml-2 text-sky-700 underline">ล้าง</button></p>}
            </>
          )}
        </div>
        {f.services.length > 0 && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div><span className={lbl}>วัสดุกันความร้อน *</span><Radio opts={HEAT_OPTS} value={f.heat} onChange={(v) => set({ heat: v })} /></div>
            <div><span className={lbl}>ชนิดไม้เชิงชาย *</span><Radio opts={FASCIA_OPTS} value={f.fascia} onChange={(v) => set({ fascia: v })} /></div>
          </div>
        )}
        <label className="mt-3 block"><span className={lbl}>หมายเหตุ / รายการอื่นที่ต้องการให้เสนอราคา</span><textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} className={inp} /></label>
        <div className="mt-3">
          <span className={lbl}>แนบแบบ / แปลน (รูปหรือ PDF · ไม่เกิน 10MB ต่อไฟล์)</span>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {PLAN_SLOTS.map((sl) => {
              const mineOld = keptOld.filter((x) => x.kind === sl.kind);
              const mineNew = newFiles.filter((x) => x.kind === sl.kind);
              return (
                <div key={sl.kind} className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[12px] font-bold text-slate-700">{sl.label}{sl.req ? <span className="text-rose-600"> *</span> : <span className="font-normal text-slate-400"> (ถ้ามี)</span>}</p>
                  <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-[11.5px] text-slate-600"><Icon name="attach_file" style={{ fontSize: 15 }} />เลือกไฟล์<input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => { void addFiles(sl.kind, e.target.files); e.target.value = ""; }} /></label>
                  {(mineOld.length > 0 || mineNew.length > 0) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {mineOld.map((x) => <span key={x.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px]">{x.name}<button type="button" onClick={() => setRemoved((r) => [...r, x.id])} className="text-slate-400">×</button></span>)}
                      {mineNew.map((x) => <span key={x.path} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">{x.name}<button type="button" onClick={() => setNewFiles((r) => r.filter((y) => y.path !== x.path))} className="text-emerald-500">×</button></span>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {busy > 0 && <p className="mt-1 text-[11.5px] text-sky-700">กำลังอัปโหลด {busy} ไฟล์…</p>}
        </div>
      </div>
      <div className={cn(card, "p-4")}>
        <p className="text-[13px] font-bold">4. ใบเสนอราคาค่าทำแบบประมาณการ (ร้านอนุมัติ = PO สั่งซื้อ)</p>
        {lockedView ? (
          <div className="mt-2 rounded-xl bg-slate-50 p-3 text-[12px] text-slate-600">{lockedCode?.code ? <>ใช้โค้ด <b className="font-mono">{lockedCode.code}</b> กับงานนี้อยู่แล้ว (ไม่ตัดสิทธิ์เพิ่ม)</> : <>ค่าทำแบบ {baht(FEE)} (วางบิลหลังจบงาน)</>}</div>
        ) : isStaff ? (
          <div className="mt-2 rounded-xl border border-slate-200 p-3">
            <p className="text-[12px] font-bold text-slate-700">มีโค้ดส่วนลดไหม? (ถ้ามี)</p>
            <input value={codeIn} onChange={(e) => setCodeIn(e.target.value.toUpperCase())} placeholder="GT-XXXX-XXXX" className={cn(inp, "mt-1 w-56 font-mono tracking-wider")} />
            <p className="mt-1.5 text-[11.5px] text-slate-500">ผู้บริหารร้านจะตรวจโค้ดและตัดสิทธิ์ตอนอนุมัติ · ไม่มีโค้ด = ค่าทำแบบ {baht(FEE)} (รวม VAT) วางบิลกับร้านหลังจบงาน</p>
          </div>
        ) : (
          <div className="mt-2 rounded-xl border border-slate-200 p-3">
            <p className="text-[12px] font-bold text-slate-700">มีโค้ดส่วนลดไหม?</p>
            {!applied ? (
              <>
                {usable.length > 0 && (
                  <div className="mt-1.5 space-y-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[12px] text-emerald-900"><p className="font-bold">คุณมีโค้ดส่วนลดของร้าน</p>
                    {usable.map((c) => <div key={c.id} className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-white px-2 py-0.5 font-mono font-bold tracking-wider ring-1 ring-emerald-200">{c.code}</span><span className="text-emerald-800">เหลือ {c.uses - c.used} ครั้ง{c.expiresAt ? ` · หมดอายุ ${dTh(c.expiresAt)}` : ""}</span><button type="button" onClick={() => void applyCode(c.code ?? "")} className="rounded-lg bg-emerald-600 px-3 py-1 font-bold text-white">ใช้โค้ดนี้</button></div>)}
                  </div>
                )}
                <p className="mt-2 text-[11.5px] font-bold text-slate-500">{usable.length > 0 ? "หรือพิมพ์โค้ดอื่น" : "พิมพ์โค้ดส่วนลด"}</p>
                <div className="mt-1 flex flex-wrap items-start gap-2">
                  <input value={codeIn} onChange={(e) => { setCodeIn(e.target.value.toUpperCase()); setCodeErr(""); }} placeholder="GT-XXXX-XXXX" className={cn(inp, "mt-0 w-56 font-mono tracking-wider")} />
                  <button type="button" disabled={!codeIn.trim()} onClick={() => void applyCode(codeIn)} className={cn(btn, "bg-slate-900 text-white")}>ใช้โค้ด</button>
                </div>
                {codeErr && <p className="mt-1.5 text-[11.5px] text-rose-700">{codeErr}</p>}
                <p className="mt-1.5 text-[11.5px] text-slate-500">ไม่มีโค้ด = ค่าทำแบบ {baht(FEE)} (รวม VAT) ทีมวางบิลวางบิลกับร้านหลังจบงาน</p>
              </>
            ) : (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900">
                <Icon name="check_circle" style={{ fontSize: 18 }} /><span>ใช้โค้ด <b className="font-mono">{applied.code}</b> · ลดค่าทำแบบ 100% · เหลือ {applied.left} ครั้ง (ก่อนใช้งานนี้){applied.expiresAt ? ` · หมดอายุ ${dTh(applied.expiresAt)}` : ""}</span>
                <button type="button" onClick={() => { setApplied(null); setCodeIn(""); }} className="ml-auto text-[11.5px] font-bold text-slate-500 underline">เอาโค้ดออก</button>
              </div>
            )}
          </div>
        )}
        {preview && <div className="mt-3"><QuotationDoc d={preview} /></div>}
        {!isStaff && <label className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[12.5px]"><input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>ข้าพเจ้า <b>{boot.user.name}</b> ในนามร้าน {boot.shop} อนุมัติใบเสนอราคานี้ ค่าทำแบบ <b>{baht(fee)}</b>{credit && ` (ใช้โค้ด ${lockedView ? lockedCode?.code : applied?.code})`} และขอยืนยันการสั่งซื้อ (ใบนี้นับเป็น PO) · ประมาณการเสร็จภายใน {SLA_DAYS} วันทำการ นับวันถัดไปเป็นวันที่ 1</span></label>}
        {isStaff && <p className="mt-3 rounded-xl bg-yellow-50 p-3 text-[12.5px] text-yellow-900">ใบเสนอราคานี้ต้องให้ผู้บริหารร้านอนุมัติ (PO) ก่อน จึงจะส่งถึง SE ณุ</p>}
      </div>
      {editId && kind !== "approve" && <label className="block"><span className={lbl}>{isStaff ? "ข้อความถึงผู้บริหารร้าน" : "ข้อความถึง SE ณุ"}: แก้ไข / เพิ่มเติมอะไรไปบ้าง *</span><textarea rows={2} value={fixNote} onChange={(e) => setFixNote(e.target.value)} placeholder="เช่น แก้เบอร์ลูกค้าแล้ว และแนบแปลนพื้นชั้น 1-2 กับรูปด้านเพิ่ม" className={inp} /></label>}
      {problems.length > 0 && <p className="text-[11.5px] text-amber-700">ยังขาด: {problems.join(" · ")}</p>}
      {msg && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{msg}</p>}
      <button disabled={problems.length > 0 || sending} onClick={() => void submit()} className={cn(btn, "w-full bg-[#d32029] py-2.5 text-white")}><Icon name="send" style={{ fontSize: 17 }} />{sending ? "กำลังส่ง…" : kind === "approve" ? "อนุมัติใบเสนอราคา และส่งให้ SE ณุ" : isStaff ? "ส่งให้ผู้บริหารร้านอนุมัติ" : editId ? "แก้ไขแล้ว · อนุมัติใบเสนอราคา และส่งกลับให้ SE ณุ" : "อนุมัติใบเสนอราคา และส่งให้ SE ณุ"}</button>
    </div>
  );
}
