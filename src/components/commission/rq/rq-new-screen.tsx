"use client";
/* เบิกใหม่ : ป้าย/อุปกรณ์ให้ร้าน (โค้ช/Admin) · เบิกส่วนกลาง (Admin คีย์เอง ไม่ต้องอนุมัติ) */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { fetchStores, type StoreInfo } from "@/lib/commission/employee-store";
import { OTHER_WHY, REASONS, SUPPORT_MAX, EXCHANGE_WHY, createRq, fetchRqPeople, fetchRqSettings, fetchRqSkus, money, type RqPerson, type RqRole, type RqSku } from "@/lib/commission/rq-store";
import { Icon, Stepper, btn, card, inp } from "./rq-ui";

export function RqNewScreen() {
  const router = useRouter();
  const [role, setRole] = useState<RqRole>("none");
  const [skus, setSkus] = useState<RqSku[] | null>(null);
  const [stores, setStores] = useState<StoreInfo[]>([]);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<"equip" | "central" | "shirt" | "support" | "buy">("equip");
  const [buyer, setBuyer] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [price, setPrice] = useState(399);
  const [people, setPeople] = useState<RqPerson[] | null>(null);
  const [pl, setPl] = useState<Record<string, { sku: string; qty: number }[]>>({});
  const personKind = kind === "shirt" || kind === "support";
  const [dealer, setDealer] = useState("");
  const [ship, setShip] = useState("รับเอง");
  const [why, setWhy] = useState("");
  const [otherWhy, setOtherWhy] = useState("");
  const [who, setWho] = useState("");
  const [unit, setUnit] = useState("");
  const [q, setQ] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>("ป้ายและอุปกรณ์");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([fetchRqSkus(), fetchStores()]).then(([s, st]) => { if (!live) return; setRole(s.role); setSkus(s.skus.filter((x) => x.active)); setStores(st.filter((x) => x.isActive)); })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    fetchRqSettings().then((s) => { if (live) setPrice(s.price); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!(personKind || kind === "buy") || !dealer) return;
    let live = true;
    fetchRqPeople(dealer).then((r) => { if (live) { setPeople(r.people); setPl({}); } }).catch((e) => { if (live) { setPeople([]); setMsg(e instanceof Error ? e.message : "โหลดรายชื่อไม่สำเร็จ"); } });
    return () => { live = false; };
  }, [dealer, personKind, kind]);
  const shown = useMemo(() => (people ?? []).filter((p) => (kind === "shirt" ? p.canShirt : kind === "support" ? p.canSupport : false)), [people, kind]);
  const sizeSkus = useMemo(() => (skus ?? []).filter((s) => s.grp === "เสื้อชาย" || s.grp === "เสื้อหญิง"), [skus]);
  const personLines = Object.entries(pl).flatMap(([repCode, es]) => es.filter((e) => e.sku && e.qty > 0).map((e) => ({ repCode, sku: e.sku, qty: e.qty })));
  const exchange = kind === "shirt" && why === EXCHANGE_WHY;
  const personOver = shown.flatMap((p) => {
    const n = (pl[p.repCode] ?? []).reduce((a, e) => a + (e.sku ? e.qty : 0), 0);
    const lim = kind === "support" ? SUPPORT_MAX : exchange ? 2 : p.remaining;
    return n > lim ? [`${p.name} (${n}/${lim})`] : [];
  });
  const setEntry = (rep: string, i: number, patch: Partial<{ sku: string; qty: number }>) => setPl((x) => ({ ...x, [rep]: (x[rep] ?? []).map((e, j) => (j === i ? { ...e, ...patch } : e)) }));


  const groups = useMemo(() => [...new Set((skus ?? []).map((s) => s.grp))].filter((g) => kind === "central" || (kind === "buy" ? g.startsWith("เสื้อ") : g === "ป้ายและอุปกรณ์")), [skus, kind]);
  const purpose = why === OTHER_WHY ? otherWhy.trim() : why;
  const lines: { sku: string; qty: number; repCode?: string }[] = personKind ? personLines : Object.entries(q).filter(([, n]) => n > 0).map(([sku, qty]) => ({ sku, qty }));
  const over = lines.filter((l) => l.qty > Math.max(0, skus?.find((s) => s.id === l.sku)?.available ?? 0));
  const problems = [
    (kind === "equip" || personKind || kind === "buy") && !dealer && "ร้านปลายทาง",
    kind === "buy" && !buyer && "ผู้รับเสื้อ",
    kind === "buy" && buyer === "__other" && !buyerName.trim() && "ชื่อผู้รับเสื้อ",
    personOver.length > 0 && "จำนวนเกินสิทธิ์",
    kind === "central" && !who.trim() && "ชื่อผู้เบิก",
    kind === "central" && !unit.trim() && "หน่วยงาน",
    !purpose && "เหตุผลการเบิก",
    !lines.length && "รายการสินค้า",
  ].filter(Boolean) as string[];

  const submit = async () => {
    setSending(true); setMsg("");
    try {
      const r = await createRq({ buyerRep: buyer === "__other" ? "" : buyer, buyerName, kind, dealerCode: dealer, shipMethod: ship, purpose, centralName: who, centralUnit: unit, lines });
      router.push(`/app/rq/${r.id}`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); setSending(false); }
  };

  if (error) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-rose-700")}>{error}</div></div>;
  if (!skus) return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-400")}>กำลังโหลด…</div></div>;
  if (role !== "coach" && role !== "admin") return <div className="mx-auto max-w-3xl p-4"><div className={cn(card, "p-5 text-[13px] text-slate-500")}>เฉพาะโค้ชและ Admin เบิกได้</div></div>;
  const reasons = REASONS[kind];
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-4">
      <Link href="/app/rq" className="flex items-center gap-1 text-[12.5px] font-bold text-slate-500"><Icon name="arrow_back" style={{ fontSize: 17 }} />กลับ</Link>
      <h1 className="text-[20px] font-bold">เบิกใหม่</h1>
      {(
        <div className="flex gap-1.5">
          {((role === "admin" ? ["equip", "shirt", "support", "buy", "central"] : ["equip", "shirt", "support", "buy"]) as ("equip" | "shirt" | "support" | "buy" | "central")[]).map((k) => <button key={k} onClick={() => { setKind(k); setWhy(""); setQ({}); setPl({}); setBuyer(""); setOpen(k === "buy" ? "เสื้อชาย" : "ป้ายและอุปกรณ์"); }} className={cn("rounded-full px-3.5 py-1.5 text-[12.5px] font-bold", kind === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{{ equip: "ป้าย/อุปกรณ์ให้ร้าน", shirt: "เสื้อให้พนักงาน (โควตาฟรี)", support: "เสื้อสนับสนุนผู้บริหาร/ผู้จัดการ", buy: `ซื้อเสื้อ (${price} บ./ตัว)`, central: "เบิกส่วนกลาง (ไม่ต้องอนุมัติ)" }[k]}</button>)}
        </div>
      )}
      {kind === "central" && <p className="rounded-xl bg-indigo-50 px-3 py-2 text-[12.5px] text-indigo-900">Admin คีย์เบิกให้หน่วยงานส่วนกลาง · ระบุชื่อและหน่วยงาน · <b>ไม่ต้องให้ Area อนุมัติ</b> เข้าคิวจัดส่งทันที</p>}
      <div className={cn(card, "space-y-3 p-4")}>
        <p className="text-[13px] font-bold">1. ผู้เบิกและปลายทาง</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {kind === "central" ? (
            <>
              <label className="text-[11.5px] font-bold text-slate-500">ชื่อผู้เบิก *<input value={who} onChange={(e) => setWho(e.target.value)} className={cn(inp, "mt-1")} /></label>
              <label className="text-[11.5px] font-bold text-slate-500">หน่วยงาน *<input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="เช่น ฝ่ายการตลาด" className={cn(inp, "mt-1")} /></label>
            </>
          ) : (
            <label className="text-[11.5px] font-bold text-slate-500 sm:col-span-2">ร้านปลายทาง *
              <select value={dealer} onChange={(e) => setDealer(e.target.value)} className={cn(inp, "mt-1")}><option value="">เลือกร้านที่ดูแล</option>{stores.map((s) => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>
            </label>
          )}
          {kind === "buy" && dealer && (
            <div className="text-[11.5px] font-bold text-slate-500 sm:col-span-2">
              <label>ผู้รับเสื้อ (ใบเสนอราคาออกในนามร้านเสมอ) *
                <select value={buyer} onChange={(e) => setBuyer(e.target.value)} className={cn(inp, "mt-1")}>
                  <option value="">เลือกผู้รับเสื้อ</option>
                  {(people ?? []).map((p) => <option key={p.repCode} value={p.repCode}>{p.name}{p.nickname ? ` (${p.nickname})` : ""}</option>)}
                  <option value="__other">อื่นๆ (ระบุชื่อ)</option>
                </select>
              </label>
              {buyer === "__other" && <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} placeholder="ชื่อผู้รับเสื้อ" className={cn(inp, "mt-1.5")} />}
            </div>
          )}
          <label className="text-[11.5px] font-bold text-slate-500">วิธีรับของ<select value={ship} onChange={(e) => setShip(e.target.value)} className={cn(inp, "mt-1")}><option>รับเอง</option><option>ส่งพัสดุ</option></select></label>
          <div className="text-[11.5px] font-bold text-slate-500">
            <label>เหตุผลการเบิก *
              <select value={why} onChange={(e) => setWhy(e.target.value)} className={cn(inp, "mt-1")}><option value="">เลือกเหตุผล</option>{reasons.map((x) => <option key={x}>{x}</option>)}</select>
            </label>
            {why === OTHER_WHY && <input value={otherWhy} onChange={(e) => setOtherWhy(e.target.value)} placeholder="ระบุเหตุผล" className={cn(inp, "mt-1.5")} />}
          </div>
        </div>
      </div>
      {personKind && (
        <div className={cn(card, "p-4")}>
          <p className="text-[13px] font-bold">2. เลือกคนและไซส์ <span className="text-[11.5px] font-normal text-slate-400">{kind === "shirt" ? (exchange ? "เปลี่ยนไซส์ไม่นับโควตา · ไม่เกิน 2 ตัวต่อคน" : "ฟรี 2 ตัว/ปี · เข้าทำงานไม่ถึง 1 ปี 4 ตัว · เกินโควตาต้องซื้อเพิ่ม") : `ผู้บริหาร/ผู้จัดการร้าน ฟรี ไม่เกิน ${SUPPORT_MAX} ตัวต่อคนต่อใบ`}</span></p>
          {!dealer && <p className="mt-2 text-[12.5px] text-slate-400">เลือกร้านปลายทางก่อน</p>}
          {dealer && !people && <p className="mt-2 text-[12.5px] text-slate-400">กำลังโหลดรายชื่อ…</p>}
          {dealer && people && shown.length === 0 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">{kind === "shirt" ? "ร้านนี้ไม่มีพนักงานขายที่ active ในระบบ" : "ร้านนี้ยังไม่มีผู้บริหาร/ผู้จัดการร้านในระบบ · ให้ Admin เพิ่มข้อมูลพนักงานก่อน"}</p>}
          <div className="mt-2 divide-y divide-slate-100">
            {shown.map((p) => {
              const es = pl[p.repCode] ?? [];
              const n = es.reduce((a, e) => a + (e.sku ? e.qty : 0), 0);
              const lim = kind === "support" ? SUPPORT_MAX : exchange ? 2 : p.remaining;
              return (
                <div key={p.repCode} className="space-y-1.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-[13px] font-bold">{p.name}{p.nickname ? ` (${p.nickname})` : ""}</span>
                    {kind === "shirt" && !exchange && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", p.remaining === 0 ? "bg-rose-100 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{p.isNew ? "พนักงานใหม่ · " : ""}ใช้แล้ว {p.used}/{p.quota} · เหลือ {p.remaining}</span>}
                    <button type="button" disabled={lim === 0} onClick={() => setPl((x) => ({ ...x, [p.repCode]: [...(x[p.repCode] ?? []), { sku: "", qty: 1 }] }))} className={cn(btn, "!px-2.5 !py-1 bg-white text-indigo-700 ring-1 ring-indigo-200")}><Icon name="add" style={{ fontSize: 16 }} />เพิ่มไซส์</button>
                  </div>
                  {es.map((e, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2 pl-2">
                      <select value={e.sku} onChange={(ev) => setEntry(p.repCode, i, { sku: ev.target.value })} className={cn(inp, "!w-auto min-w-[9rem]")}>
                        <option value="">เลือกไซส์</option>
                        {["เสื้อชาย", "เสื้อหญิง"].map((g) => <optgroup key={g} label={g}>{sizeSkus.filter((s) => s.grp === g).map((s) => <option key={s.id} value={s.id}>{s.size} · {Math.max(0, s.available) === 0 ? "หมด" : `เหลือ ${Math.max(0, s.available)}`}</option>)}</optgroup>)}
                      </select>
                      <Stepper value={e.qty} max={9} onChange={(v) => setEntry(p.repCode, i, { qty: v })} />
                      <button type="button" onClick={() => setPl((x) => ({ ...x, [p.repCode]: (x[p.repCode] ?? []).filter((_, j) => j !== i) }))} className="text-[12px] font-bold text-slate-400 hover:text-rose-600">ลบ</button>
                    </div>
                  ))}
                  {n > lim && <p className="pl-2 text-[11.5px] font-bold text-rose-600">เกินสิทธิ์ ({n}/{lim})</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className={cn(card, "p-4", personKind && "hidden")}>  <p className="text-[13px] font-bold">2. รายการสินค้า <span className="text-[11.5px] font-normal text-slate-400">ทุกรายการฟรี · แสดงจำนวนที่เบิกได้ ณ ตอนนี้</span></p>
        <div className="mt-2 space-y-2">
          {groups.map((g) => (
            <div key={g} className="rounded-xl border border-slate-200">
              <button onClick={() => setOpen(open === g ? null : g)} className="flex w-full items-center justify-between px-3 py-2 text-[13px] font-bold"><span>{g}{skus.filter((s) => s.grp === g && (q[s.id] ?? 0) > 0).length > 0 && <span className="ml-2 rounded-full bg-indigo-100 px-2 text-[11px] text-indigo-700">เลือก {skus.filter((s) => s.grp === g && (q[s.id] ?? 0) > 0).length}</span>}</span><Icon name={open === g ? "expand_less" : "expand_more"} /></button>
              {open === g && (
                <div className="divide-y divide-slate-100 border-t border-slate-100">
                  {skus.filter((s) => s.grp === g).map((s) => {
                    const a = Math.max(0, s.available);
                    return (
                      <div key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                        <span className="min-w-0 flex-1 text-[12.5px]">{s.name}</span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", a === 0 ? "bg-rose-100 text-rose-700" : a <= s.minStock ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700")}>{a === 0 ? "หมด" : `เบิกได้ ${a} ${s.unit}`}</span>
                        <Stepper value={q[s.id] ?? 0} onChange={(n) => setQ((x) => ({ ...x, [s.id]: n }))} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
        {kind === "buy" && lines.length > 0 && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px]">รวม {lines.reduce((a, l) => a + l.qty, 0)} ตัว × {price} บาท = <b>{money(lines.reduce((a, l) => a + l.qty, 0) * price)} บาท</b> (รวม VAT 7% · ไม่มีค่าส่ง)</p>}
        {over.length > 0 && kind === "buy" && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">สต็อกในระบบไม่พอ · ระบบจะส่งให้ Admin ยืนยันสต็อกจริงก่อน แล้วจึงส่งใบเสนอราคาให้ร้านได้</p>}
        {over.length > 0 && kind !== "buy" && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">เกินจำนวนที่เบิกได้: {over.map((l) => skus.find((s) => s.id === l.sku)?.name).join(", ")} · ส่งใบเบิกได้ แต่ Admin อาจส่งให้ไม่ครบ (ส่วนที่ขาดจะเป็นค้างส่ง)</p>}
      </div>
      {problems.length > 0 && <p className="text-[11.5px] text-amber-700">ยังขาด: {problems.join(" · ")}</p>}
      {msg && <p className="rounded-xl bg-rose-50 p-3 text-[12.5px] text-rose-700">{msg}</p>}
      <button disabled={problems.length > 0 || sending} onClick={() => void submit()} className={cn(btn, "w-full bg-[#d32029] py-2.5 text-white")}><Icon name="send" style={{ fontSize: 17 }} />{sending ? "กำลังส่ง…" : kind === "buy" ? "ออกใบเสนอราคา" : kind === "central" ? "บันทึกใบเบิกส่วนกลาง (ไม่ต้องอนุมัติ)" : "ส่งใบเบิกให้ Area อนุมัติ"} ({lines.reduce((a, l) => a + l.qty, 0)} ชิ้น)</button>
    </div>
  );
}
