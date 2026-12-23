"use client";
/* "ดูผลประโยชน์" (หน้าเครื่องมือของ Area / Coach / หัวหน้า Area)
   - ร้านค้า: เลือกร้านที่ดูแล -> "ดูในมุมร้านค้า" (view-as อ่านอย่างเดียว + มีบันทึก ; ออกแล้วกลับหน้านี้)
   - พนักงาน: เลือกร้าน + พนักงาน -> หน้าพนักงานเดิม (อ่านอย่างเดียว ; เลือกด้วยรหัสพนักงาน ไม่ต้องมีบัญชี login) */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/commission/icon";
import { SearchableSelect, type ComboOption } from "@/components/commission/searchable-select";
import { setAreaStaff, useSession } from "@/lib/commission/session";
import { fetchStores, type StoreInfo } from "@/lib/commission/employee-store";
import { fetchSaleReps, type SaleRep } from "@/lib/commission/sale-reps-store";
import { startViewAs } from "@/lib/commission/view-as";
import { cn } from "@/lib/utils";
import { SectionTitle, glass } from "./shared";

type Mode = "store" | "staff";

function PickerSheet({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const { session } = useSession();
  const router = useRouter();
  const areaStores = session?.areaStores;
  const [stores, setStores] = useState<StoreInfo[] | null>(null);
  const [model, setModel] = useState("");
  const [dealer, setDealer] = useState("");
  const [reps, setReps] = useState<{ dealer: string; list: SaleRep[] } | null>(null);
  const [rep, setRep] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    fetchStores().then((l) => { if (!stop) setStores(l.filter((s) => s.isActive && (areaStores ?? []).includes(s.code))); }).catch(() => { if (!stop) setStores([]); });
    return () => { stop = true; };
  }, [areaStores]);
  useEffect(() => {
    if (mode !== "staff" || !dealer) return;
    let stop = false;
    fetchSaleReps(dealer).then((l) => { if (!stop) setReps({ dealer, list: l }); }).catch(() => { if (!stop) setReps({ dealer, list: [] }); });
    return () => { stop = true; };
  }, [mode, dealer]);

  const list = stores ?? [];
  const models = [...new Set(list.map((s) => s.model).filter((x): x is string => !!x))].sort();
  const storeOptions: ComboOption[] = list.filter((s) => !model || s.model === model).map((s) => ({ value: s.code, label: s.name, sub: `รหัส ${s.code}${s.region ? " · " + s.region : ""}`, tag: s.model ?? undefined }));
  const repList = reps && reps.dealer === dealer ? reps.list : null;
  const repOptions: ComboOption[] = (repList ?? []).map((r) => ({ value: r.repCode, label: r.name, sub: r.crCode ?? r.repCode }));
  const ready = mode === "store" ? !!dealer : !!dealer && !!rep;

  const go = async () => {
    setErr(null);
    if (mode === "staff") {
      setAreaStaff(dealer, rep, repList?.find((r) => r.repCode === rep)?.name ?? null);
      router.push("/app/home-staff");
      return;
    }
    setBusy(true);
    const r = await startViewAs("", { dealerCode: dealer, returnTo: "/app/tools" });
    if (r.ok) router.replace(r.href); else { setErr(r.error); setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="flex max-h-[88vh] min-h-[72vh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-xl sm:min-h-[460px] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div><h3 className="text-[15px] font-bold text-slate-900">{mode === "store" ? "ดูผลประโยชน์ร้านค้า" : "ดูผลประโยชน์พนักงาน"}</h3><p className="text-[11px] text-slate-500">{mode === "store" ? "เลือกร้านที่ดูแล · เห็นเหมือนที่ร้านเห็น (อ่านอย่างเดียว)" : "เลือกร้าน แล้วเลือกพนักงาน · อ่านอย่างเดียว"}</p></div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 18 }} /></button>
        </div>
        {/* flex-1: ให้พื้นที่ยืดเต็มหน้าต่าง ไม่งั้นรายการร้าน (dropdown แบบ absolute) ถูกตัดที่ขอบล่างของกล่องที่เลื่อนได้ */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {models.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {["", ...models].map((m) => <button key={m || "all"} type="button" onClick={() => { setModel(m); setDealer(""); setRep(""); }} className={cn("rounded-full px-3 py-1 text-[11.5px] font-semibold ring-1", model === m ? "bg-[#d32029] text-white ring-[#d32029]" : "bg-white text-slate-600 ring-slate-200")}>{m || "ทุกโมเดล"}</button>)}
            </div>
          )}
          <div>
            <label className="mb-0.5 block px-0.5 text-[10px] text-slate-500">ร้าน ({storeOptions.length}) — พิมพ์ค้นได้</label>
            <SearchableSelect options={storeOptions} value={dealer || null} onChange={(v) => { setDealer(v); setRep(""); }} placeholder={stores === null ? "กำลังโหลดร้าน..." : "เลือกหรือพิมพ์ค้นหาร้าน"} searchPlaceholder="พิมพ์ชื่อร้าน / รหัส" emptyText="ไม่พบร้านที่ค้นหา" />
          </div>
          {mode === "staff" && dealer && (
            <div>
              <label className="mb-0.5 block px-0.5 text-[10px] text-slate-500">พนักงานในร้าน — พิมพ์ค้นได้</label>
              {repList === null ? <p className="py-2 text-center text-[12px] text-slate-400">กำลังโหลดรายชื่อ...</p> : repList.length === 0 ? <p className="py-2 text-center text-[12px] text-slate-400">ร้านนี้ไม่มีพนักงานในระบบ</p> : (
                <SearchableSelect options={repOptions} value={rep || null} onChange={setRep} placeholder="เลือกหรือพิมพ์ค้นหาพนักงาน" searchPlaceholder="พิมพ์ชื่อพนักงาน" emptyText="ไม่พบพนักงานที่ค้นหา" />
              )}
            </div>
          )}
          {err && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{err}</p>}
          <button type="button" disabled={!ready || busy} onClick={go} className={cn("w-full rounded-xl py-2.5 text-[13px] font-bold text-white transition disabled:opacity-40", mode === "store" ? "bg-[#d32029]" : "bg-sky-600")}>
            {busy ? "กำลังเปิด…" : mode === "store" ? "ดูในมุมร้านค้า" : "เข้าดูมุมมองพนักงาน"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AreaBenefitCards() {
  const [open, setOpen] = useState<Mode | null>(null);
  const cards: { m: Mode; t: string; s: string; i: string; tone: string; ring: string }[] = [
    { m: "store", t: "ดูผลประโยชน์ร้านค้า", s: "เลือกร้าน · เห็นเหมือนที่ร้านเห็น (อ่านอย่างเดียว)", i: "storefront", tone: "bg-red-50 text-[#d32029]", ring: "ring-red-100" },
    { m: "staff", t: "ดูผลประโยชน์พนักงาน", s: "เลือกร้าน + พนักงาน · เห็นแบบที่พนักงานเห็น", i: "badge", tone: "bg-sky-50 text-sky-700", ring: "ring-sky-100" },
  ];
  return (
    <>
      <SectionTitle icon="visibility" title="ดูผลประโยชน์" />
      <div className="grid gap-2 sm:grid-cols-2">
        {cards.map((c) => (
          <button key={c.m} type="button" onClick={() => setOpen(c.m)} className={cn(glass, "flex items-center gap-3 p-3.5 text-left ring-1 transition hover:-translate-y-0.5", c.ring)}>
            <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl", c.tone)}><Icon name={c.i} /></span>
            <span className="min-w-0 flex-1"><b className="block text-[13.5px] text-slate-900">{c.t}</b><span className="block text-[11.5px] text-slate-500">{c.s}</span></span>
            <Icon name="chevron_right" className="text-slate-300" />
          </button>
        ))}
      </div>
      {open && <PickerSheet mode={open} onClose={() => setOpen(null)} />}
    </>
  );
}