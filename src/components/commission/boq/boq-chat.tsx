"use client";
/* ห้องคุยงาน BOQ (ในหน้ารายละเอียดคำขอ) — API /api/boq/[id]/chat
   ข้อความ + ข้อความระบบ (จาก boq_events) ในเส้นเวลาเดียว ; โหลดข้อความใหม่ทุก 8 วินาทีขณะเปิดหน้า
   ขอข้อมูลเพิ่ม / ตอบห้องแบบ / ขอแก้ BOQ ใช้ action เดิมของคำขอ (SLA หยุด/นับต่อที่ server) */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icon";
import { cn } from "@/lib/utils";
import { NEED_INFO_ITEMS, boqAction, dateTh, fileUrl, uploadBoqFile, type BoqCaps, type BoqFile } from "@/lib/commission/boq-store";
import { card } from "./boq-shared";

interface Member { userId: string; name: string; role: string; label: string; auto: boolean; readOnly: boolean }
interface Pin { n: number; x: number; y: number; text: string; byName: string }
interface Msg { id: number; author_id: string | null; author_name: string; kind: "text" | "image" | "checklist"; body: string | null; data: Record<string, unknown> | null; mentions: string[]; created_at: string; url?: string | null }
interface Ev { id: number; at: string; actor_name: string | null; kind: string; text: string; tone: string | null; data: { items?: string[] } | null }
interface Access { write: boolean; invite: boolean; share: boolean; isDesigner: boolean; isOwnerSales: boolean }
interface Share { token: string; created_by_name: string | null; created_at: string; expires_at: string }
interface ChatData { me: string; status: string; access: Access; members: Member[]; events: Ev[]; shareLinks: Share[] }

const QUICK: Record<string, string[]> = {
  sales: ["ลูกค้ายืนยันแบบแล้ว", "แนบรูปหน้างานเพิ่มแล้ว", "ลูกค้าขอเลื่อนนัด", "ขอเร่งงานนี้ ลูกค้ารอ"],
  designer: ["ขอรูปหน้างานเพิ่ม", "ขอขนาดพื้นที่ (กว้าง × ยาว)", "ขอสี / ผิวที่ลูกค้าเลือก", "ส่ง BOQ แล้ว ตรวจได้เลย"],
  area: ["รับทราบ ติดตามให้", "ช่วยเร่งให้ด้วย", "ลูกค้ารายนี้สำคัญ"],
};
const TONE: Record<string, string> = { sales: "bg-red-100 text-red-700", designer: "bg-sky-100 text-sky-700", area: "bg-violet-100 text-violet-700", coach: "bg-emerald-100 text-emerald-700", marketing: "bg-amber-100 text-amber-700", dealer: "bg-rose-100 text-rose-700" };
const SYS_ICON: Record<string, string> = { created: "add_circle", claimed: "assignment_ind", released: "undo", submitted: "upload_file", revise: "edit_note", need_info: "help", info_provided: "play_circle", approved: "task_alt", quoted: "request_quote", win: "emoji_events", loss: "cancel", cancelled: "block", chat_invite: "person_add", share: "link" };

async function api<T>(id: number, init?: { body: Record<string, unknown> }, q = ""): Promise<T> {
  const res = await fetch(`/api/boq/${id}/chat${q}`, init ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) } : { cache: "no-store" });
  const j = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!j.ok) throw new Error(j.error ?? "ทำรายการไม่สำเร็จ");
  return j as T;
}
const Avatar = ({ m }: { m: Pick<Member, "name" | "role"> }) => <span title={m.name} className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold", TONE[m.role] ?? "bg-slate-100 text-slate-600")}>{m.name.replace(/^\s*\[[^\]]*\]\s*/, "").replace(/^(บจ|บ|หจก|นาย|นางสาว|นาง|คุณ)\.?\s*/, "").slice(0, 1) || "?"}</span>;

export function BoqChat({ id, reqNo, customer, caps, files, onChanged }: { id: number; reqNo: string; customer: string; caps: BoqCaps; files: BoqFile[]; onChanged: () => void }) {
  const [d, setD] = useState<ChatData | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const lastId = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  // โหลด + โหลดข้อความใหม่ทุก 8 วินาที (เฉพาะตอนหน้าเปิดอยู่)
  useEffect(() => {
    let stop = false;
    const load = () =>
      api<ChatData & { messages: Msg[] }>(id, undefined, `?after=${lastId.current}`)
        .then((j) => {
          if (stop) return;
          setD(j);
          setErr("");
          if (j.messages.length) {
            lastId.current = j.messages[j.messages.length - 1].id;
            setMsgs((old) => [...old, ...j.messages.filter((m) => !old.some((o) => o.id === m.id))]);
          }
        })
        .catch((e) => !stop && setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"));
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 8000);
    return () => { stop = true; clearInterval(t); };
  }, [id, tick]);
  // แก้ไขข้อความเดิม (หมุด / ติ๊ก) -> โหลดใหม่ทั้งห้อง
  const reloadAll = () => { lastId.current = 0; setMsgs([]); setTick((n) => n + 1); };
  const refreshNew = () => setTick((n) => n + 1);

  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [msgs.length, d?.events.length]);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("chat") === "1") document.getElementById("boq-chat")?.scrollIntoView({ behavior: "smooth" }); }, []);

  const items = useMemo(() => {
    if (!d) return [];
    const ev = d.events.filter((e) => e.kind !== "edited").map((e): { t: string; ev?: Ev; m?: Msg } => ({ t: e.at, ev: e }));
    const ms = msgs.map((m): { t: string; ev?: Ev; m?: Msg } => ({ t: m.created_at, m }));
    return [...ev, ...ms].sort((a, b) => a.t.localeCompare(b.t));
  }, [d, msgs]);

  if (err && !d) return <section id="boq-chat" className={cn(card, "p-4 text-[12px] text-slate-500")}>{err === "forbidden" ? "ห้องคุยงาน: คุณไม่ได้อยู่ในห้องนี้" : `ห้องคุยงานโหลดไม่สำเร็จ: ${err}`}</section>;
  if (!d) return <section id="boq-chat" className={cn(card, "p-4 text-center text-[12px] text-slate-400")}>กำลังโหลดห้องคุยงาน…</section>;

  const me = d.members.find((m) => m.userId === d.me);
  const myRole = d.access.isDesigner ? "designer" : d.access.isOwnerSales ? "sales" : me && ["area", "coach", "re", "area_head"].includes(me.role) ? "area" : "";
  const closed = ["win", "loss", "cancelled"].includes(d.status);
  const waitingMe = d.status === "need_info" && caps.provideInfo;
  const lastAsk = [...d.events].reverse().find((e) => e.kind === "need_info");

  return (
    <section id="boq-chat" className={cn(card, "flex max-h-[680px] flex-col overflow-hidden")}>
      <Header d={d} id={id} onChanged={refreshNew} reqNo={reqNo} customer={customer} items={items} />
      <div className={cn("flex flex-wrap items-center gap-1.5 px-3 py-1.5 text-[11px]", d.status === "need_info" ? "bg-amber-50 text-amber-800" : closed ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-600")}>
        <Icon name={d.status === "need_info" ? "pause_circle" : closed ? "lock" : "forum"} style={{ fontSize: 15 }} />
        {d.status === "need_info" ? <span><b>ห้องแบบขอข้อมูล</b> · หยุดนับ SLA ห้องแบบจนกว่าทีมขายตอบ</span> : closed ? <span>ปิดงานแล้ว · ห้องคุยเป็นอ่านอย่างเดียว</span> : <span>คุยงานนี้กับห้องแบบและทีม · @ชื่อ เพื่อแจ้งเตือนคนนั้น</span>}
        {waitingMe && <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 font-bold text-white">รอคุณตอบ</span>}
        {!d.access.write && !closed && <span className="ml-auto">อ่านอย่างเดียว</span>}
      </div>

      <div ref={box} className="min-h-[220px] flex-1 space-y-2.5 overflow-y-auto bg-[#f7f4f4] px-3 py-3">
        {items.length === 0 && <p className="py-6 text-center text-[11.5px] text-slate-400">ยังไม่มีข้อความ</p>}
        {items.map((it) => (it.ev ? <SystemLine key={`e${it.ev.id}`} e={it.ev} /> : <Bubble key={`m${it.m!.id}`} m={it.m!} me={d.me} members={d.members} id={id} canPin={d.access.write} canTick={d.access.isDesigner && ["working", "revise"].includes(d.status)} onChanged={reloadAll} />))}
      </div>

      {d.access.write ? (
        <Composer id={id} d={d} myRole={myRole} caps={caps} files={files} waitingMe={waitingMe} lastAsk={lastAsk} onSent={refreshNew} onAction={() => { onChanged(); refreshNew(); }} />
      ) : (
        <p className="border-t border-slate-100 px-3 py-3 text-center text-[11.5px] text-slate-400">{closed ? "ปิดงานแล้ว · ดูย้อนหลังหรือกด 'สรุป PDF'" : "คุณดูห้องนี้ได้อย่างเดียว"}</p>
      )}
    </section>
  );
}

function Header({ d, id, onChanged, reqNo, customer, items }: { d: ChatData; id: number; onChanged: () => void; reqNo: string; customer: string; items: { ev?: Ev; m?: Msg }[] }) {
  const [open, setOpen] = useState(false);
  const closed = ["win", "loss", "cancelled"].includes(d.status);
  const print = () => {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const rows = items.map((it) => it.ev
      ? `<div class="sys">${esc(dateTh(it.ev.at, true))} · ${esc(it.ev.actor_name ?? "")} — ${esc(it.ev.text).replace(/\n/g, "<br>")}</div>`
      : `<div class="msg"><b>${esc(it.m!.author_name)}</b> <span>${esc(dateTh(it.m!.created_at, true))}</span><br>${it.m!.kind === "checklist" ? ((it.m!.data?.items as { t: string; done: boolean }[]) ?? []).map((x) => `${x.done ? "☑" : "☐"} ${esc(x.t)}`).join("<br>") : it.m!.kind === "image" ? `[รูป] ${esc(it.m!.body ?? "")}${((it.m!.data?.pins as Pin[]) ?? []).map((p) => `<br>หมุด ${p.n}: ${esc(p.text)} — ${esc(p.byName)}`).join("")}` : esc(it.m!.body ?? "").replace(/\n/g, "<br>")}</div>`).join("");
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<html><head><meta charset="utf-8"><title>${esc(reqNo)} ห้องคุยงาน</title><style>body{font-family:sans-serif;font-size:12px;padding:24px}h1{font-size:16px}.sys{color:#64748b;margin:6px 0}.msg{border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin:6px 0}.msg span{color:#94a3b8}</style></head><body><h1>สรุปห้องคุยงาน ${esc(reqNo)} · ${esc(customer)}</h1><p>สมาชิก: ${d.members.map((m) => esc(`${m.name} (${m.label})`)).join(", ")}</p>${rows}</body></html>`);
    w.document.close();
    w.print();
  };
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5">
      <h3 className="flex flex-1 items-center gap-1.5 text-[13px] font-bold text-slate-800"><Icon name="forum" className="text-[#d32029]" style={{ fontSize: 18 }} />คุยงาน</h3>
      <button onClick={() => setOpen(true)} className="flex -space-x-1.5" title="สมาชิกห้อง">{d.members.slice(0, 6).map((m) => <Avatar key={m.userId} m={m} />)}{d.members.length > 6 && <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-200 text-[10px] font-bold">+{d.members.length - 6}</span>}</button>
      {(d.access.invite || d.access.share) && <button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600"><Icon name="person_add" style={{ fontSize: 15 }} />เชิญ</button>}
      {closed && <button onClick={print} className="flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white"><Icon name="picture_as_pdf" style={{ fontSize: 15 }} />สรุป PDF</button>}
      {open && <MembersModal d={d} id={id} onClose={() => setOpen(false)} onChanged={onChanged} />}
    </header>
  );
}

function SystemLine({ e }: { e: Ev }) {
  if (e.kind === "need_info") {
    return (
      <div className="mx-auto max-w-[92%] rounded-2xl border border-amber-300 bg-amber-50 p-2.5">
        <p className="flex items-center gap-1 text-[12px] font-bold text-amber-800"><Icon name="help" style={{ fontSize: 16 }} />{e.actor_name} ขอข้อมูลเพิ่ม · หยุดนับ SLA</p>
        <p className="mt-1 whitespace-pre-line text-[12px] text-slate-700">{e.text.replace(/^ขอข้อมูลเพิ่ม:\n?/, "")}</p>
        <p className="mt-0.5 text-[10px] text-slate-400">{dateTh(e.at, true)}</p>
      </div>
    );
  }
  return (
    <div className="flex items-start justify-center gap-1 px-4 text-center text-[10.5px] text-slate-500">
      <Icon name={SYS_ICON[e.kind] ?? "info"} style={{ fontSize: 14 }} className="mt-px shrink-0" />
      <span className="whitespace-pre-line">{e.actor_name ? `${e.actor_name}: ` : ""}{e.text} · {dateTh(e.at, true)}</span>
    </div>
  );
}

function Mention({ text, members }: { text: string; members: Member[] }) {
  const names = members.map((m) => "@" + m.name).sort((a, b) => b.length - a.length);
  const out: ReactNode[] = [];
  let rest = text, k = 0;
  while (rest) {
    const i = rest.indexOf("@");
    if (i < 0) { out.push(rest); break; }
    const hit = names.find((n) => rest.startsWith(n, i));
    out.push(rest.slice(0, i));
    if (hit) { out.push(<b key={k++} className="rounded bg-sky-100 px-0.5 text-sky-700">{hit}</b>); rest = rest.slice(i + hit.length); }
    else { out.push("@"); rest = rest.slice(i + 1); }
  }
  return <>{out}</>;
}

function Bubble({ m, me, members, id, canPin, canTick, onChanged }: { m: Msg; me: string; members: Member[]; id: number; canPin: boolean; canTick: boolean; onChanged: () => void }) {
  const mine = m.author_id === me;
  const who = members.find((x) => x.userId === m.author_id) ?? { name: m.author_name, role: "" };
  const [pinning, setPinning] = useState(false);
  const run = (body: Record<string, unknown>) => api(id, { body }).then(onChanged).catch((e) => alert(e instanceof Error ? e.message : "ไม่สำเร็จ"));
  const pins = ((m.data?.pins as Pin[] | undefined) ?? []);
  const list = (m.data?.items as { t: string; done: boolean }[] | undefined) ?? [];
  const listOpen = m.data?.open !== false;
  return (
    <div className={cn("flex gap-2", mine && "flex-row-reverse")}>
      <Avatar m={{ name: who.name, role: who.role }} />
      <div className={cn("min-w-0 max-w-[82%]", mine && "text-right")}>
        <p className="mb-0.5 text-[10px] text-slate-400">{m.author_name} · {dateTh(m.created_at, true)}</p>
        {m.kind === "text" && <div className={cn("inline-block whitespace-pre-line rounded-2xl px-3 py-2 text-left text-[12.5px]", mine ? "bg-[#d32029] text-white" : "bg-white text-slate-800 shadow-sm")}><Mention text={m.body ?? ""} members={members} /></div>}
        {m.kind === "image" && (
          <div className="inline-block rounded-2xl bg-white p-2 text-left shadow-sm">
            <div className={cn("relative w-[300px] max-w-full overflow-hidden rounded-xl bg-slate-100", pinning && "cursor-crosshair ring-2 ring-[#d32029]")}
              onClick={(e) => {
                if (!pinning) return;
                const r = e.currentTarget.getBoundingClientRect();
                const t = window.prompt("ข้อความของหมุดนี้");
                setPinning(false);
                if (t?.trim()) run({ action: "pin", messageId: m.id, x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, text: t.trim() });
              }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {m.url ? <img src={m.url} alt={String(m.data?.name ?? "รูป")} className="block w-full" /> : <p className="p-6 text-center text-[11px] text-slate-400">โหลดรูปไม่ได้</p>}
              {pins.map((p) => <span key={p.n} className="absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#d32029] text-[10px] font-bold text-white shadow ring-2 ring-white" style={{ left: `${p.x}%`, top: `${p.y}%` }}>{p.n}</span>)}
            </div>
            {m.body && <p className="mt-1 text-[11.5px] text-slate-600">{m.body}</p>}
            {pins.length > 0 && <ol className="mt-1 space-y-0.5">{pins.map((p) => <li key={p.n} className="flex gap-1.5 text-[11.5px]"><span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#d32029] text-[9px] font-bold text-white">{p.n}</span><span>{p.text} <span className="text-slate-400">— {p.byName}</span></span></li>)}</ol>}
            {canPin && <button onClick={() => setPinning(!pinning)} className={cn("mt-1.5 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold", pinning ? "bg-[#d32029] text-white" : "bg-slate-100 text-slate-600")}><Icon name="push_pin" style={{ fontSize: 13 }} />{pinning ? "แตะบนรูปเพื่อปักหมุด" : "ปักหมุดถาม"}</button>}
          </div>
        )}
        {m.kind === "checklist" && (
          <div className="inline-block min-w-[220px] rounded-2xl border border-sky-200 bg-white p-2.5 text-left shadow-sm">
            <p className="flex items-center gap-1 text-[12px] font-bold text-sky-800"><Icon name="edit_note" style={{ fontSize: 16 }} />ขอแก้ BOQ → v{String(m.data?.version ?? "")} · แก้แล้ว {list.filter((x) => x.done).length}/{list.length}{!listOpen && " · ส่งแล้ว"}</p>
            <ul className="mt-1 space-y-1">
              {list.map((it, i) => (
                <li key={i}><label className={cn("flex items-start gap-2 text-[12px]", it.done && "text-slate-400 line-through")}>
                  <input type="checkbox" checked={it.done} disabled={!canTick || !listOpen} onChange={() => run({ action: "tick", messageId: m.id, index: i, done: !it.done })} className="mt-0.5 h-4 w-4 shrink-0 accent-sky-600" />{it.t}
                </label></li>
              ))}
            </ul>
            {canTick && listOpen && <p className="mt-1.5 text-[10.5px] text-slate-500">{list.every((x) => x.done) ? "แก้ครบแล้ว · ส่ง BOQ เวอร์ชันใหม่ได้ที่แผงด้านบน" : "ติ๊กให้ครบก่อนส่ง BOQ เวอร์ชันใหม่"}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function Composer({ id, d, myRole, caps, files, waitingMe, lastAsk, onSent, onAction }: { id: number; d: ChatData; myRole: string; caps: BoqCaps; files: BoqFile[]; waitingMe: boolean; lastAsk?: Ev; onSent: () => void; onAction: () => void }) {
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"" | "ask" | "revise" | "reply" | "plan">("");
  const fileRef = useRef<HTMLInputElement>(null);
  const others = d.members.filter((m) => m.userId !== d.me);
  const showMention = /(^|\s)@[^\s@]*$/.test(text);
  const q = text.match(/@([^\s@]*)$/)?.[1] ?? "";
  const go = async (fn: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    try { await fn(); after(); } catch (e) { alert(e instanceof Error ? e.message : "ไม่สำเร็จ"); } finally { setBusy(false); }
  };
  const send = (t = text) => {
    if (!t.trim() || busy) return;
    const used = mentions.filter((u) => t.includes("@" + (d.members.find((m) => m.userId === u)?.name ?? "\u0000")));
    go(() => api(id, { body: { action: "send", text: t, mentions: used } }), () => { setText(""); setMentions([]); onSent(); });
  };
  const images = files.filter((f) => /^image\//.test(f.mime ?? "") && ["photo", "plan", "old_design", "revise"].includes(f.kind));
  return (
    <footer className="border-t border-slate-100 p-2">
      {waitingMe && (
        <button onClick={() => setModal("reply")} className="mb-1.5 flex w-full items-center justify-center gap-1 rounded-xl bg-rose-500 py-2 text-[12px] font-bold text-white"><Icon name="reply" style={{ fontSize: 16 }} />ตอบห้องแบบ และนับ SLA ต่อ</button>
      )}
      <div className="mb-1.5 flex gap-1 overflow-x-auto pb-0.5">
        {caps.requestInfo && <button onClick={() => setModal("ask")} className="shrink-0 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white">ขอข้อมูลเพิ่ม (หยุด SLA)</button>}
        {caps.review && <button onClick={() => setModal("revise")} className="shrink-0 rounded-full bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white">ขอแก้ BOQ</button>}
        {images.length > 0 && <button onClick={() => setModal("plan")} className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600"><Icon name="push_pin" style={{ fontSize: 12 }} /> ปักหมุดบนรูปงาน</button>}
        {(QUICK[myRole] ?? []).map((t) => <button key={t} disabled={busy} onClick={() => send(t)} className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600">{t}</button>)}
      </div>
      {showMention && (
        <div className="mb-1 flex flex-wrap gap-1">
          {others.filter((m) => m.name.toLowerCase().includes(q.toLowerCase())).map((m) => (
            <button key={m.userId} onClick={() => { setText(text.replace(/@[^\s@]*$/, `@${m.name} `)); setMentions([...new Set([...mentions, m.userId])]); }} className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">@{m.name} <span className="font-normal text-sky-500">{m.label}</span></button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <button disabled={busy} onClick={() => fileRef.current?.click()} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500" title="ส่งรูป"><Icon name="add_photo_alternate" style={{ fontSize: 18 }} /></button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) go(async () => { const up = await uploadBoqFile(f, "chat", id); await api(id, { body: { action: "image", path: up.path, name: up.name, text } }); }, () => { setText(""); onSent(); });
        }} />
        <textarea value={text} rows={1} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="พิมพ์ข้อความ · @ เพื่อเรียกคน" className="max-h-28 min-h-9 min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none focus:border-red-300" />
        <button disabled={busy || !text.trim()} onClick={() => send()} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#d32029] text-white disabled:opacity-40" aria-label="ส่ง"><Icon name="send" style={{ fontSize: 17 }} /></button>
      </div>

      {modal === "ask" && <AskModal busy={busy} onClose={() => setModal("")} onSubmit={(items, t) => go(() => boqAction(id, { action: "request_info", items, text: t }), () => { setModal(""); onAction(); })} />}
      {modal === "revise" && <ListModal title="ขอแก้ BOQ" hint="1 บรรทัด = 1 ข้อ · ห้องแบบติ๊กทีละข้อเมื่อแก้แล้ว และมีเวลาแก้ 1 วันทำการ" busy={busy} onClose={() => setModal("")} onSubmit={(lines) => go(() => boqAction(id, { action: "revise", text: lines.join("\n") }), () => { setModal(""); onAction(); })} />}
      {modal === "reply" && (
        <ReplyModal ask={lastAsk} busy={busy} onClose={() => setModal("")} onSubmit={(t) => go(() => boqAction(id, { action: "provide_info", text: t }), () => { setModal(""); onAction(); })} />
      )}
      {modal === "plan" && (
        <Modal title="ปักหมุดบนรูปงาน" onClose={() => setModal("")}>
          <p className="mb-2 text-[11px] text-slate-500">เลือกรูปหรือแบบแปลนที่แนบมากับคำขอ ระบบส่งรูปเข้าห้องคุย แล้วกด &quot;ปักหมุดถาม&quot; ที่รูปนั้น</p>
          <div className="grid grid-cols-3 gap-2">
            {images.map((f) => (
              <button key={f.id} disabled={busy} onClick={() => go(() => api(id, { body: { action: "image", fileId: f.id, text: "" } }), () => { setModal(""); onSent(); })} className="overflow-hidden rounded-xl border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(f.id)} alt={f.name} className="aspect-square w-full object-cover" />
              </button>
            ))}
          </div>
        </Modal>
      )}
    </footer>
  );
}

function MembersModal({ d, id, onClose, onChanged }: { d: ChatData; id: number; onClose: () => void; onChanged: () => void }) {
  const [people, setPeople] = useState<{ userId: string; name: string; label: string }[] | null>(null);
  const [links, setLinks] = useState<Share[]>(d.shareLinks);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stop = false;
    if (d.access.invite) api<{ invitable: { userId: string; name: string; label: string }[] }>(id, undefined, "?after=999999999&people=1").then((j) => !stop && setPeople(j.invitable)).catch(() => !stop && setPeople([]));
    return () => { stop = true; };
  }, [id, d.access.invite]);
  const act = (body: Record<string, unknown>, after?: (j: Record<string, unknown>) => void) => {
    setBusy(true);
    api<Record<string, unknown>>(id, { body }).then((j) => { after?.(j); onChanged(); }).catch((e) => alert(e instanceof Error ? e.message : "ไม่สำเร็จ")).finally(() => setBusy(false));
  };
  const linkOf = (t: string) => `${window.location.origin}/s/${t}`;
  return (
    <Modal title="สมาชิกห้องคุยงาน" onClose={onClose}>
      <p className="mb-1 text-[11px] font-bold text-slate-400">ในห้อง ({d.members.length})</p>
      {d.members.map((m) => (
        <div key={m.userId} className="flex items-center gap-2 py-1">
          <Avatar m={m} />
          <span className="min-w-0 flex-1 truncate text-[12.5px]">{m.name}<span className="block text-[10.5px] text-slate-400">{m.label}{m.auto ? " · อัตโนมัติ" : " · ถูกเชิญ"}{m.readOnly ? " · อ่านอย่างเดียว" : ""}</span></span>
          {!m.auto && d.access.invite && <button disabled={busy} onClick={() => act({ action: "remove", userId: m.userId })} className="text-[11px] font-bold text-slate-400 hover:text-rose-600">นำออก</button>}
        </div>
      ))}
      {d.access.invite && (
        <>
          <p className="mb-1 mt-3 text-[11px] font-bold text-slate-400">เชิญเพิ่ม</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อ" className="mb-1.5 h-9 w-full rounded-xl border border-slate-200 px-3 text-[12.5px] outline-none" />
          {people == null ? <p className="text-[11px] text-slate-400">กำลังโหลด…</p> : people.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((p) => (
            <div key={p.userId} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate text-[12.5px]">{p.name}<span className="block text-[10.5px] text-slate-400">{p.label}</span></span>
              <button disabled={busy} onClick={() => act({ action: "invite", userId: p.userId }, () => setPeople(people.filter((x) => x.userId !== p.userId)))} className="rounded-full bg-[#d32029] px-2.5 py-1 text-[11px] font-bold text-white">เชิญ</button>
            </div>
          ))}
          {people && people.length === 0 && <p className="text-[11px] text-slate-400">ไม่มีคนที่เชิญเพิ่มได้</p>}
        </>
      )}
      {d.access.share && (
        <div className="mt-3 rounded-xl bg-slate-50 p-2.5">
          <p className="text-[12px] font-bold text-slate-700">คนนอกระบบ (ช่าง / ผู้รับเหมา)</p>
          <p className="text-[10.5px] text-slate-500">ลิงก์ดูอย่างเดียว เห็นจุดที่ทำ รูป/แบบแปลน และ BOQ ล่าสุด ไม่เห็นแชท ชื่อ และเบอร์ลูกค้า · หมดอายุ 7 วัน</p>
          {links.map((l) => (
            <div key={l.token} className="mt-1.5 rounded-lg bg-white p-2">
              <p className="break-all text-[11px] text-sky-700">{linkOf(l.token)}</p>
              <div className="mt-1 flex items-center gap-2 text-[10.5px] text-slate-400">
                <span className="flex-1">หมดอายุ {dateTh(l.expires_at, true)}{l.created_by_name ? ` · ${l.created_by_name}` : ""}</span>
                <button onClick={() => navigator.clipboard?.writeText(linkOf(l.token))} className="font-bold text-sky-700">คัดลอก</button>
                <button disabled={busy} onClick={() => act({ action: "revoke", token: l.token }, () => setLinks(links.filter((x) => x.token !== l.token)))} className="font-bold text-rose-600">ยกเลิก</button>
              </div>
            </div>
          ))}
          <button disabled={busy} onClick={() => act({ action: "share" }, (j) => setLinks([{ token: String(j.token), created_by_name: null, created_at: new Date().toISOString(), expires_at: String(j.expiresAt) }, ...links]))} className="mt-1.5 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white">สร้างลิงก์ดูอย่างเดียว</button>
        </div>
      )}
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 text-left sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center"><p className="flex-1 text-[15px] font-bold">{title}</p><button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-slate-100" aria-label="ปิด"><Icon name="close" style={{ fontSize: 18 }} /></button></div>
        {children}
      </div>
    </div>
  );
}
function ListModal({ title, hint, busy, onClose, onSubmit }: { title: string; hint: string; busy: boolean; onClose: () => void; onSubmit: (lines: string[]) => void }) {
  const [items, setItems] = useState(["", ""]);
  const ok = items.map((x) => x.trim()).filter(Boolean);
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-2 text-[11px] text-slate-500">{hint}</p>
      {items.map((t, i) => <input key={i} value={t} onChange={(e) => setItems(items.map((x, k) => (k === i ? e.target.value : x)))} placeholder={`ข้อ ${i + 1}`} className="mb-1.5 h-9 w-full rounded-xl border border-slate-200 px-3 text-[12.5px] outline-none focus:border-red-300" />)}
      <button onClick={() => setItems([...items, ""])} className="mb-3 text-[11.5px] font-bold text-sky-700">+ เพิ่มข้อ</button>
      <button disabled={!ok.length || busy} onClick={() => onSubmit(ok)} className="w-full rounded-xl bg-[#d32029] py-2 text-[12.5px] font-bold text-white disabled:opacity-40">ส่งคำขอแก้ ({ok.length} ข้อ)</button>
    </Modal>
  );
}
function AskModal({ busy, onClose, onSubmit }: { busy: boolean; onClose: () => void; onSubmit: (items: string[], text: string) => void }) {
  const [items, setItems] = useState<string[]>([]);
  const [text, setText] = useState("");
  return (
    <Modal title="ขอข้อมูลเพิ่มจากทีมขาย" onClose={onClose}>
      <p className="mb-2 text-[11px] text-slate-500">งานเปลี่ยนเป็น &quot;ห้องแบบขอข้อมูล&quot; และหยุดนับ SLA จนกว่าทีมขายตอบ</p>
      {NEED_INFO_ITEMS.map((o) => (
        <label key={o.key} className="flex items-center gap-2 py-1 text-[12.5px]"><input type="checkbox" checked={items.includes(o.key)} onChange={() => setItems(items.includes(o.key) ? items.filter((x) => x !== o.key) : [...items, o.key])} className="h-4 w-4 accent-amber-500" />{o.label}</label>
      ))}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="เขียนว่าขาดข้อมูลอะไร (บังคับ)" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none" />
      <button disabled={!text.trim() || busy} onClick={() => onSubmit(items, text.trim())} className="mt-2 w-full rounded-xl bg-amber-500 py-2 text-[12.5px] font-bold text-white disabled:opacity-40">ส่งคำถาม</button>
    </Modal>
  );
}
function ReplyModal({ ask, busy, onClose, onSubmit }: { ask?: Ev; busy: boolean; onClose: () => void; onSubmit: (t: string) => void }) {
  const [text, setText] = useState("");
  return (
    <Modal title="ตอบห้องแบบ" onClose={onClose}>
      {ask && <p className="mb-2 whitespace-pre-line rounded-xl bg-amber-50 p-2 text-[11.5px] text-amber-900">{ask.text}</p>}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="ตอบข้อมูลที่ห้องแบบขอ (แนบรูปเพิ่มได้ในห้องคุย)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none" />
      <p className="mt-1 text-[10.5px] text-slate-500">ส่งแล้วงานกลับไปที่ห้องแบบคนเดิม และนับ SLA ต่อจากวันที่เหลือ · ต้องแก้จุด/ขนาด ใช้ปุ่ม &quot;เติมข้อมูล&quot; ที่แผงด้านบน</p>
      <button disabled={!text.trim() || busy} onClick={() => onSubmit(text.trim())} className="mt-2 w-full rounded-xl bg-rose-500 py-2 text-[12.5px] font-bold text-white disabled:opacity-40">ส่งคำตอบ</button>
    </Modal>
  );
}
