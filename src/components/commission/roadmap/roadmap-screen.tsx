"use client";
/* Project Timeline ของแอป Retail Comm — แผนรายเดือน 5 สายงาน, มุมมองตาม Role, กระดานสถานะ,
   กล่องไอเดีย, อัปเดตประจำเดือน, ดาวน์โหลด Excel / รูป
   เห็นเฉพาะ Admin ; แก้แผนได้เฉพาะผู้ดูแลแผน (canEdit จาก API) ; Admin ทุกคนส่งไอเดีย / โหวตได้ */
import Link from "next/link";
import { useEffect, useState } from "react";
import * as XLSX from "xlsx";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";
import {
  DONE_2026, KIND, PILLARS, ROLES, STATUS, STREAMS, TH_MONTH, YEAR,
  type Idea, type Item, type Kind, type Pillar, type RoleKey, type Status, type StreamKey,
} from "@/lib/roadmap/data";
import { fetchRoadmap, roadmapAction, type RoadmapData } from "@/lib/roadmap/store";
import { posterTimeline, posterUpdate } from "./poster";

/** วันนี้ (เวลาไทย) ถ้าเป็นปีของแผน ใช้เดือนปัจจุบัน ; ก่อนปีแผน = ม.ค. ; หลังปีแผน = ธ.ค. */
function currentMonth(): number {
  const d = new Date(Date.now() + 7 * 3600e3);
  const y = d.getUTCFullYear();
  return y < YEAR ? 1 : y > YEAR ? 12 : d.getUTCMonth() + 1;
}

const SK: StreamKey[] = [1, 2, 3, 4, 5];
const thM = (m: number) => `${TH_MONTH[m - 1]} ${String(YEAR + 543).slice(2)}`;
const span = (i: Item) => (i.start === i.end ? thM(i.start) : `${thM(i.start)} – ${thM(i.end)}`);
const roleLabel = (r: RoleKey | "team") => (r === "team" ? "ทีมงาน" : ROLES.find((x) => x.key === r)?.label ?? r);
const statusOf = (s: Status) => STATUS.find((x) => x.key === s)!;
/** เลยเดือนจบแล้วยังไม่ขึ้นจริง */
const late = (i: Item, now: number) => i.end < now && i.status !== "live" && i.status !== "paused";
const panel = "rounded-2xl bg-[#0c2747]/90 ring-1 ring-[#1e3a5f] backdrop-blur";
const field = "w-full rounded-xl bg-[#071a33] px-3 py-2 text-[13px] text-slate-100 ring-1 ring-[#1e3a5f] outline-none focus:ring-cyan-400";
const chip = (on: boolean) => cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1 transition", on ? "bg-cyan-400 text-[#071a33] ring-cyan-400" : "bg-transparent text-slate-300 ring-[#1e3a5f] hover:ring-cyan-400/60");

type Tab = "timeline" | "roles" | "board" | "ideas" | "update";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "timeline", label: "Timeline รายเดือน", icon: "view_timeline" },
  { key: "roles", label: "ตาม Role", icon: "groups" },
  { key: "board", label: "กระดานสถานะ", icon: "view_kanban" },
  { key: "ideas", label: "กล่องไอเดีย", icon: "lightbulb" },
  { key: "update", label: "อัปเดตประจำเดือน", icon: "campaign" },
];

export function RoadmapScreen() {
  const [data, setData] = useState<RoadmapData | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(1);
  useEffect(() => {
    let off = false;
    fetchRoadmap()
      .then((d) => { if (off) return; setData(d); setLoadErr(""); if (reload === 0) setNow(currentMonth()); })
      .catch((e) => { if (!off) setLoadErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); });
    return () => { off = true; };
  }, [reload]);
  const refresh = () => setReload((n) => n + 1);
  if (loadErr && !data) return <Shell><p className="rounded-xl bg-rose-500/15 p-4 text-[13px] text-rose-200 ring-1 ring-rose-400/40">{loadErr}</p></Shell>;
  if (!data) return <Shell><p className="py-16 text-center text-[13px] text-slate-400">กำลังโหลดแผน...</p></Shell>;
  return <Roadmap data={data} now={now} setNow={setNow} refresh={refresh} />;
}
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-3 rounded-3xl bg-[#071a33] p-5 text-slate-100">
      <Link href="/app/home" className="inline-flex items-center gap-1 text-[12.5px] text-slate-400 hover:text-white"><Icon name="arrow_back" style={{ fontSize: 16 }} />หน้าหลัก</Link>
      {children}
    </div>
  );
}

function Roadmap({ data, now, setNow, refresh }: { data: RoadmapData; now: number; setNow: (m: number) => void; refresh: () => void }) {
  const plan = data;
  const [tab, setTab] = useState<Tab>("timeline");
  const [viewOnly, setViewOnly] = useState(false);
  const edit = data.canEdit && !viewOnly;
  const [err, setErr] = useState("");
  const [fStream, setFStream] = useState<StreamKey | 0>(0);
  const [fRole, setFRole] = useState<RoleKey | "">("");
  const [fKind, setFKind] = useState<Kind | "">("");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [fromIdea, setFromIdea] = useState<Idea | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const items = plan.items.filter((i) => (!fStream || i.stream === fStream) && (!fRole || i.roles.includes(fRole)) && (!fKind || i.kind === fKind));
  const nLate = plan.items.filter((i) => late(i, now)).length;
  const nLive = plan.items.filter((i) => i.status === "live").length;
  /** เรียก API แล้วโหลดใหม่ ; คืน true เมื่อสำเร็จ */
  const act = async (body: Record<string, unknown>) => {
    setErr("");
    try { await roadmapAction(body); refresh(); return true; } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return false; }
  };
  const save = (it: Item) => act({ action: "item_save", item: it, ideaId: fromIdea?.id });
  const remove = (id: string) => act({ action: "item_delete", id });
  const setStatus = (id: string, s: Status) => { void act({ action: "item_status", id, status: s }); };
  const open = (i: Item) => { setFromIdea(null); setEditing(i); };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const row = (i: Item) => ({
      "รหัส": i.id, "งาน": i.title, "รายละเอียด": i.detail ?? "", "ประเภท": KIND[i.kind].label, "สายงาน": `${i.stream}. ${STREAMS[i.stream].short}`, "ผู้รับผิดชอบ": STREAMS[i.stream].owner,
      "Role ที่ได้ประโยชน์": i.roles.map(roleLabel).join(", "), "ข้อ (4 ข้อของ Role)": i.pillar ? `${i.pillar}. ${PILLARS[i.pillar - 1]}` : "", "เริ่ม": thM(i.start), "จบ": thM(i.end),
      "สถานะ": statusOf(i.status).label, "% คืบหน้า": i.progress, "เลื่อน (ครั้ง)": i.slips, "เลยกำหนด": late(i, now) ? "ใช่" : "", "ลิงก์": i.link ?? "",
      ...Object.fromEntries(TH_MONTH.map((m, k) => [`${m} ${String(YEAR + 543).slice(2)}`, k + 1 >= i.start && k + 1 <= i.end ? "■" : ""])),
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...plan.items].sort((a, b) => a.start - b.start || a.stream - b.stream).map(row)), "Timeline");
    for (const s of SK) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(plan.items.filter((i) => i.stream === s).sort((a, b) => a.start - b.start).map(row)), `สาย${s} ${STREAMS[s].owner}`.slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(plan.ideas.map((d) => ({ "รหัส": d.id, "ไอเดีย": d.text, "จาก": d.from, "Role": roleLabel(d.role), "โหวต": d.votes, "เดือนที่ส่ง": thM(d.month), "สถานะ": d.state === "new" ? "รอพิจารณา" : d.state === "accepted" ? `รับเข้าแผน (${d.itemId ?? ""})` : "ไม่รับ" }))), "ไอเดีย");
    XLSX.writeFile(wb, `RetailComm_Timeline_${YEAR}.xlsx`);
  };
  const poster = async (range: [number, number], label: string) => { setBusy(true); setPosterOpen(false); try { await posterTimeline(plan.items, range, label); } finally { setBusy(false); } };

  return (
    <div className="my-3 overflow-hidden rounded-3xl bg-[#071a33] bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.15),transparent_60%)] text-slate-100">
      <div className="px-4 py-5 lg:px-6">
        <Link href="/app/home" className="mb-2 inline-flex items-center gap-1 text-[12.5px] text-slate-400 hover:text-white"><Icon name="arrow_back" style={{ fontSize: 16 }} />หน้าหลัก</Link>
        {/* หัวหน้า */}
        <header className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assistant/cat-full.png" alt="" className="h-20 w-auto drop-shadow-[0_0_18px_rgba(94,234,212,0.45)]" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold tracking-widest text-cyan-300">เฉพาะ Admin · {data.canEdit ? "คุณแก้แผนได้" : "ดูอย่างเดียว · ส่งไอเดีย / โหวตได้"}</p>
            <h1 className="text-[28px] font-bold leading-tight"><span className="text-cyan-300">RETAIL</span> COMM · Project Timeline {YEAR}</h1>
            <p className="text-[13px] text-slate-400">แผนพัฒนาแอปรายเดือน 5 สายงาน · จะเพิ่ม ปรับปรุง ลด หรือแก้อะไร ช่วงไหน</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={exportExcel} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-[13px] font-bold text-[#071a33] hover:bg-emerald-400"><Icon name="download" style={{ fontSize: 18 }} />Excel</button>
            <div className="relative">
              <button disabled={busy} onClick={() => setPosterOpen(!posterOpen)} className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3 py-2 text-[13px] font-bold text-[#071a33] hover:bg-cyan-300 disabled:opacity-60"><Icon name="image" style={{ fontSize: 18 }} />{busy ? "กำลังสร้างรูป..." : "ทำรูปส่งทีม"}</button>
              {posterOpen && (
                <div className={cn(panel, "absolute right-0 z-30 mt-2 w-56 p-2")}>
                  {([[[1, 12], "ทั้งปี"], [[1, 3], "Q1"], [[4, 6], "Q2"], [[7, 9], "Q3"], [[10, 12], "Q4"]] as [[number, number], string][]).map(([r, l]) => (
                    <button key={l} onClick={() => poster(r, l)} className="block w-full rounded-lg px-3 py-2 text-left text-[13px] hover:bg-white/10">Timeline {l} <span className="text-slate-400">({thM(r[0])} – {thM(r[1])})</span></button>
                  ))}
                  <p className="px-3 pt-1 text-[11px] text-slate-400">รูปอัปเดตรายเดือน อยู่ในแท็บ &quot;อัปเดตประจำเดือน&quot;</p>
                </div>
              )}
            </div>
            {data.canEdit && <button onClick={() => setViewOnly(!viewOnly)} className={cn("inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-bold ring-1", edit ? "bg-amber-400 text-[#071a33] ring-amber-400" : "text-slate-200 ring-[#1e3a5f]")}><Icon name={edit ? "edit" : "visibility"} style={{ fontSize: 18 }} />{edit ? "โหมดแก้ไข" : "ดูแบบทีม (ดูอย่างเดียว)"}</button>}
          </div>
        </header>

        {/* ตัวเลขสรุป */}
        <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="งานในแผนทั้งปี" value={plan.items.length} icon="checklist" />
          <Stat label="ขึ้นจริงแล้ว" value={nLive} icon="rocket_launch" color="text-emerald-300" />
          <Stat label="กำลังทำ" value={plan.items.filter((i) => i.status === "doing").length} icon="construction" color="text-violet-300" />
          <Stat label={`เลยกำหนด ณ ${thM(now)}`} value={nLate} icon="schedule" color={nLate ? "text-rose-300" : "text-slate-300"} />
          <Stat label="ไอเดียรอพิจารณา" value={plan.ideas.filter((d) => d.state === "new").length} icon="lightbulb" color="text-amber-300" />
        </section>

        {/* สายงาน */}
        <section className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {SK.map((s) => {
            const mine = plan.items.filter((i) => i.stream === s);
            const pct = mine.length ? Math.round(mine.reduce((t, i) => t + (i.status === "live" ? 100 : i.progress), 0) / mine.length) : 0;
            return (
              <button key={s} onClick={() => setFStream(fStream === s ? 0 : s)} className={cn(panel, "p-3 text-left transition hover:-translate-y-0.5", fStream === s && "ring-2")} style={fStream === s ? { boxShadow: `0 0 0 2px ${STREAMS[s].color}` } : undefined}>
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold text-[#071a33]" style={{ background: STREAMS[s].color }}>{s}</span>
                  <span className="text-[14px] font-bold">{STREAMS[s].owner}</span>
                  <span className="ml-auto text-[12px] text-slate-400">{mine.length} งาน</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-slate-300">{STREAMS[s].name}</p>
                <div className="mt-2 h-1.5 rounded-full bg-white/10"><div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: STREAMS[s].color }} /></div>
              </button>
            );
          })}
        </section>

        {/* แท็บ + ตัวกรอง */}
        <nav className="mt-5 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={cn("inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-bold", tab === t.key ? "bg-white text-[#071a33]" : "text-slate-300 hover:bg-white/10")}><Icon name={t.icon} style={{ fontSize: 18 }} />{t.label}</button>
          ))}
        </nav>
        {(tab === "timeline" || tab === "board") && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-slate-400">Role:</span>
            <button className={chip(!fRole)} onClick={() => setFRole("")}>ทั้งหมด</button>
            {ROLES.map((r) => <button key={r.key} className={chip(fRole === r.key)} onClick={() => setFRole(fRole === r.key ? "" : r.key)}>{r.label}</button>)}
            <span className="ml-2 text-[12px] text-slate-400">ประเภท:</span>
            {(Object.keys(KIND) as Kind[]).map((k) => <button key={k} className={chip(fKind === k)} onClick={() => setFKind(fKind === k ? "" : k)}>{KIND[k].label}</button>)}
            <label className="ml-auto flex items-center gap-2 text-[12px] text-slate-400">เดือนปัจจุบัน (จำลอง)
              <select value={now} onChange={(e) => setNow(Number(e.target.value))} className={cn(field, "w-auto py-1")}>{TH_MONTH.map((m, k) => <option key={m} value={k + 1}>{thM(k + 1)}</option>)}</select>
            </label>
            {edit && <button onClick={() => { setFromIdea(null); setEditing("new"); }} className="inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3 py-1.5 text-[12.5px] font-bold text-[#071a33]"><Icon name="add" style={{ fontSize: 17 }} />เพิ่มงาน</button>}
          </div>
        )}

        {err && !editing && <p className="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-200 ring-1 ring-rose-400/40">{err}</p>}
        <main className="mt-3">
          {tab === "timeline" && <Timeline items={items} now={now} onOpen={open} />}
          {tab === "roles" && <RolesView items={plan.items} now={now} onOpen={open} />}
          {tab === "board" && <Board items={items} now={now} edit={edit} onOpen={open} onMove={setStatus} />}
          {tab === "ideas" && <Ideas ideas={plan.ideas} items={plan.items} edit={edit} now={now} act={act} onAccept={(d) => { setFromIdea(d); setEditing("new"); }} />}
          {tab === "update" && <Update items={plan.items} ideas={plan.ideas} />}
        </main>

        <footer className="mt-8 flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
          <span>เห็นเฉพาะ Admin · แก้แผนได้เฉพาะผู้ดูแลแผน · Admin ทุกคนส่งไอเดียและโหวตได้ (1 คน 1 โหวตต่อไอเดีย)</span>
        </footer>
      </div>
      {editing && <ItemModal item={editing === "new" ? null : editing} idea={fromIdea} now={now} readOnly={!edit} err={err} onClose={() => { setEditing(null); setFromIdea(null); setErr(""); }}
        onSave={async (it) => { if (await save(it)) { setEditing(null); setFromIdea(null); } }}
        onDelete={async (id) => { if (await remove(id)) setEditing(null); }} />}
    </div>
  );
}

function Stat({ label, value, icon, color = "text-cyan-300" }: { label: string; value: number; icon: string; color?: string }) {
  return (
    <div className={cn(panel, "flex items-center gap-3 p-3")}>
      <Icon name={icon} className={color} style={{ fontSize: 26 }} />
      <div><p className={cn("text-[24px] font-bold leading-none", color)}>{value}</p><p className="mt-1 text-[11.5px] text-slate-400">{label}</p></div>
    </div>
  );
}
function Badges({ i, now }: { i: Item; now: number }) {
  return (
    <>
      <span className={cn("rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1", KIND[i.kind].cls)}>{KIND[i.kind].label}</span>
      {late(i, now) && <span className="rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 ring-1 ring-rose-400/40">เลยกำหนด</span>}
      {i.slips > 0 && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 ring-1 ring-amber-400/30">เลื่อน {i.slips} ครั้ง</span>}
    </>
  );
}

/* ---------- Timeline (Gantt) ---------- */
function Timeline({ items, now, onOpen }: { items: Item[]; now: number; onOpen: (i: Item) => void }) {
  return (
    <section className={cn(panel, "overflow-x-auto p-3")}>
      <div className="min-w-[1100px]">
        <div className="grid grid-cols-[210px_repeat(12,minmax(0,1fr))] gap-px text-center text-[11.5px] font-bold text-slate-300">
          <div />
          {TH_MONTH.map((m, k) => <div key={m} className={cn("rounded-t-lg py-1.5", k + 1 === now ? "bg-cyan-400 text-[#071a33]" : k < 3 || (k >= 6 && k < 9) ? "bg-white/5" : "bg-white/[0.08]")}>{thM(k + 1)}<span className="block text-[9.5px] font-normal opacity-70">Q{Math.floor(k / 3) + 1}</span></div>)}
        </div>
        {SK.map((s) => {
          const list = items.filter((i) => i.stream === s).sort((a, b) => a.start - b.start || b.end - a.end);
          if (!list.length) return null;
          // จัดงานที่ช่วงเดือนไม่ทับกันให้อยู่แถวเดียวกัน
          const rowOf = new Map<string, number>();
          const ends: number[] = [];
          for (const i of list) { let r = ends.findIndex((e) => e < i.start); if (r < 0) { r = ends.length; ends.push(0); } ends[r] = i.end; rowOf.set(i.id, r); }
          return (
            <div key={s} className="mt-2 grid grid-cols-[210px_repeat(12,minmax(0,1fr))] gap-x-px gap-y-1 border-t border-[#1e3a5f] pt-2">
              <div className="row-span-full pr-2" style={{ gridRow: `1 / span ${ends.length}` }}>
                <div className="sticky left-0 flex items-start gap-2 rounded-xl p-2" style={{ background: `${STREAMS[s].color}14` }}>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold text-[#071a33]" style={{ background: STREAMS[s].color }}>{s}</span>
                  <div><p className="text-[13px] font-bold" style={{ color: STREAMS[s].color }}>{STREAMS[s].owner}</p><p className="text-[10.5px] leading-tight text-slate-400">{STREAMS[s].short}</p></div>
                </div>
              </div>
              {list.map((i) => (
                <button key={i.id} onClick={() => onOpen(i)} title={`${i.title}\n${span(i)} · ${statusOf(i.status).label}`}
                  className={cn("group relative flex min-h-[44px] min-w-0 items-start gap-1.5 overflow-hidden rounded-lg px-2 py-1.5 text-left text-[11px] leading-snug ring-1 transition hover:-translate-y-0.5 hover:brightness-110", late(i, now) && "ring-2 ring-rose-400")}
                  style={{ gridColumn: `${i.start + 1} / ${i.end + 2}`, gridRow: (rowOf.get(i.id) ?? 0) + 1, background: i.status === "live" ? STREAMS[s].color : `${STREAMS[s].color}26`, color: i.status === "live" ? "#071a33" : "#e2f1ff", borderColor: STREAMS[s].color, ["--tw-ring-color" as string]: late(i, now) ? undefined : `${STREAMS[s].color}80` }}>
                  {i.status === "doing" && <span className="absolute inset-y-0 left-0 bg-white/10" style={{ width: `${i.progress}%` }} />}
                  <span className="relative line-clamp-2 min-w-0 font-semibold"><span className="mr-1 rounded px-1 text-[9.5px] font-bold" style={{ background: "rgba(7,26,51,0.35)" }}>{KIND[i.kind].label}</span>{i.title}</span>
                  {i.status === "live" && <Icon name="check_circle" className="relative ml-auto shrink-0" style={{ fontSize: 15 }} />}
                </button>
              ))}
            </div>
          );
        })}
        {!items.length && <p className="p-8 text-center text-slate-400">ไม่มีงานตามตัวกรองนี้</p>}
      </div>
      <p className="mt-3 text-[11px] text-slate-400">แถบทึบ = ขึ้นจริงแล้ว · แถบโปร่ง = วางแผน / กำลังทำ (แถบจางในแถบ = % คืบหน้า) · ขอบแดง = เลยเดือนจบแล้วยังไม่ขึ้นจริง · กดแถบเพื่อดู / แก้ไข</p>
    </section>
  );
}

/* ---------- ตาม Role (โครง 4 ข้อ) ---------- */
function RolesView({ items, now, onOpen }: { items: Item[]; now: number; onOpen: (i: Item) => void }) {
  const [role, setRole] = useState<RoleKey>("dealer");
  const mine = items.filter((i) => i.roles.includes(role));
  return (
    <section>
      <div className="flex flex-wrap gap-2">
        {ROLES.map((r) => (
          <button key={r.key} onClick={() => setRole(r.key)} className={cn(chip(role === r.key), "inline-flex items-center gap-1")}><Icon name={r.icon} style={{ fontSize: 15 }} />{r.label} <span className="opacity-70">({items.filter((i) => i.roles.includes(r.key)).length})</span></button>
        ))}
      </div>
      {DONE_2026[role] && <p className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-400/10 px-3 py-1.5 text-[12.5px] font-semibold text-emerald-300 ring-1 ring-emerald-400/30"><Icon name="verified" style={{ fontSize: 16 }} />{DONE_2026[role]}</p>}
      <div className="mt-3 grid gap-3 lg:grid-cols-4">
        {PILLARS.map((p, k) => {
          const list = mine.filter((i) => i.pillar === k + 1).sort((a, b) => a.start - b.start);
          return (
            <div key={p} className={cn(panel, "p-3")}>
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-cyan-400/15 text-[14px] font-bold text-cyan-300 ring-1 ring-cyan-400/40">{k + 1}</span>
                <p className="text-[13.5px] font-bold leading-tight">{p}</p>
              </div>
              <div className="mt-3 space-y-2">
                {list.map((i) => <ItemCard key={i.id} i={i} now={now} onOpen={onOpen} />)}
                {!list.length && <p className="rounded-xl border border-dashed border-[#1e3a5f] p-3 text-center text-[11.5px] text-slate-500">ยังไม่มีงานในข้อนี้</p>}
              </div>
            </div>
          );
        })}
      </div>
      {mine.some((i) => !i.pillar) && (
        <div className={cn(panel, "mt-3 p-3")}>
          <p className="text-[13px] font-bold text-slate-300">งานเบื้องหลัง / ปรับปรุงระบบ ที่ Role นี้ได้ประโยชน์</p>
          <div className="mt-2 grid gap-2 md:grid-cols-2 lg:grid-cols-3">{mine.filter((i) => !i.pillar).map((i) => <ItemCard key={i.id} i={i} now={now} onOpen={onOpen} />)}</div>
        </div>
      )}
    </section>
  );
}
function ItemCard({ i, now, onOpen, actions }: { i: Item; now: number; onOpen: (i: Item) => void; actions?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-[#071a33]/70 p-2.5 ring-1 ring-[#1e3a5f] transition hover:ring-cyan-400/50">
      <button onClick={() => onOpen(i)} className="block w-full text-left">
        <div className="flex flex-wrap items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STREAMS[i.stream].color }} /><span className="text-[10.5px] text-slate-400">{STREAMS[i.stream].owner} · {span(i)}</span><Badges i={i} now={now} /></div>
        <p className="mt-1 text-[12.5px] font-semibold leading-snug">{i.title}</p>
        <div className="mt-1.5 flex items-center gap-2"><div className="h-1 flex-1 rounded-full bg-white/10"><div className="h-1 rounded-full" style={{ width: `${i.status === "live" ? 100 : i.progress}%`, background: statusOf(i.status).color }} /></div><span className="text-[10px]" style={{ color: statusOf(i.status).color }}>{statusOf(i.status).label}</span></div>
      </button>
      {actions}
    </div>
  );
}

/* ---------- กระดานสถานะ ---------- */
function Board({ items, now, edit, onOpen, onMove }: { items: Item[]; now: number; edit: boolean; onOpen: (i: Item) => void; onMove: (id: string, s: Status) => void }) {
  return (
    <section className="grid gap-3 overflow-x-auto lg:grid-cols-5">
      {STATUS.map((st, k) => {
        const list = items.filter((i) => i.status === st.key).sort((a, b) => a.start - b.start);
        return (
          <div key={st.key} className={cn(panel, "min-w-[240px] p-3")}>
            <p className="flex items-center gap-2 text-[13.5px] font-bold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />{st.label}<span className="ml-auto text-slate-400">{list.length}</span></p>
            <div className="mt-3 space-y-2">
              {list.map((i) => (
                <ItemCard key={i.id} i={i} now={now} onOpen={onOpen} actions={edit && (
                  <div className="mt-2 flex gap-1">
                    {k > 0 && <button onClick={() => onMove(i.id, STATUS[k - 1].key)} className="flex-1 rounded-lg bg-white/5 py-1 text-[11px] text-slate-300 hover:bg-white/10">← {STATUS[k - 1].label}</button>}
                    {k < STATUS.length - 1 && <button onClick={() => onMove(i.id, STATUS[k + 1].key)} className="flex-1 rounded-lg bg-white/5 py-1 text-[11px] text-slate-300 hover:bg-white/10">{STATUS[k + 1].label} →</button>}
                  </div>
                )} />
              ))}
              {!list.length && <p className="py-6 text-center text-[11.5px] text-slate-500">–</p>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- กล่องไอเดีย ---------- */
function Ideas({ ideas, items, edit, now, act, onAccept }: { ideas: Idea[]; items: Item[]; edit: boolean; now: number; act: (b: Record<string, unknown>) => Promise<boolean>; onAccept: (d: Idea) => void }) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [role, setRole] = useState<RoleKey | "team">("team");
  const [show, setShow] = useState<"new" | "all">("new");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (text.trim().length < 5 || busy) return;
    setBusy(true);
    if (await act({ action: "idea_add", text: text.trim(), from: from.trim(), role, month: now })) setText("");
    setBusy(false);
  };
  const list = ideas.filter((d) => show === "all" || d.state === "new").sort((a, b) => Number(a.state !== "new") - Number(b.state !== "new") || b.votes - a.votes);
  return (
    <section className="grid gap-3 lg:grid-cols-[380px_1fr]">
      <div className={cn(panel, "space-y-2 p-4")}>
        <p className="flex items-center gap-1.5 text-[14px] font-bold"><Icon name="add_comment" className="text-amber-300" style={{ fontSize: 20 }} />บันทึกไอเดีย</p>
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="อยากให้แอปมีอะไร / ปรับอะไร" className={field} />
        <div className="grid grid-cols-2 gap-2">
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="จากใคร (ไม่บังคับ)" className={field} />
          <select value={role} onChange={(e) => setRole(e.target.value as RoleKey | "team")} className={field}><option value="team">ทีมงาน</option>{ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
        </div>
        <button onClick={add} disabled={text.trim().length < 5 || busy} className="w-full rounded-xl bg-amber-400 py-2 text-[13px] font-bold text-[#071a33] disabled:opacity-40">{busy ? "กำลังบันทึก..." : "บันทึกไอเดีย"}</button>
        <p className="text-[11px] leading-snug text-slate-400">Admin ทุกคนส่งไอเดียและโหวตได้ (กดซ้ำ = ยกเลิกโหวต) · ผู้ดูแลแผนกด &quot;รับเข้าแผน&quot; แล้วไอเดียจะกลายเป็นงานใน Timeline</p>
      </div>
      <div className={cn(panel, "p-4")}>
        <div className="flex items-center gap-2">
          <p className="text-[14px] font-bold">ไอเดีย ({ideas.length})</p>
          <button className={cn(chip(show === "new"), "ml-auto")} onClick={() => setShow("new")}>รอพิจารณา</button>
          <button className={chip(show === "all")} onClick={() => setShow("all")}>ทั้งหมด</button>
        </div>
        <div className="mt-3 space-y-2">
          {list.map((d) => (
            <div key={d.id} className="flex gap-3 rounded-xl bg-[#071a33]/70 p-3 ring-1 ring-[#1e3a5f]">
              <button onClick={() => void act({ action: "idea_vote", id: d.id })} title={d.voted ? "ยกเลิกโหวต" : "โหวต"} className={cn("flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-amber-300", d.voted ? "bg-amber-400/25 ring-1 ring-amber-400/60" : "bg-white/5 hover:bg-white/10")}><Icon name="thumb_up" fill={d.voted} style={{ fontSize: 16 }} /><span className="text-[13px] font-bold">{d.votes}</span></button>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-snug">{d.text}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{d.from} · {roleLabel(d.role)} · {thM(d.month)}{d.state === "accepted" && <span className="ml-1 text-emerald-300">· รับเข้าแผนแล้ว {items.find((i) => i.id === d.itemId) ? `(${d.itemId})` : ""}</span>}{d.state === "rejected" && <span className="ml-1 text-rose-300">· ไม่รับ</span>}</p>
              </div>
              {edit && d.state === "new" && (
                <div className="flex shrink-0 flex-col gap-1">
                  <button onClick={() => onAccept(d)} className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11.5px] font-bold text-[#071a33]">รับเข้าแผน</button>
                  <button onClick={() => void act({ action: "idea_state", id: d.id, state: "rejected" })} className="rounded-lg px-2.5 py-1 text-[11.5px] text-slate-400 ring-1 ring-[#1e3a5f]">ไม่รับ</button>
                </div>
              )}
            </div>
          ))}
          {!list.length && <p className="py-6 text-center text-[12px] text-slate-500">ไม่มีไอเดียรอพิจารณา</p>}
        </div>
      </div>
    </section>
  );
}

/* ---------- อัปเดตประจำเดือน ---------- */
function Update({ items, ideas }: { items: Item[]; ideas: Idea[] }) {
  const [m, setM] = useState(1);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const groups: { title: string; color: string; icon: string; lines: { text: string; stream?: StreamKey }[] }[] = [
    { title: "ขึ้นจริงแล้ว", color: "#34d399", icon: "rocket_launch", lines: items.filter((i) => i.status === "live" && i.end <= m && i.end >= m - 1).map((i) => ({ text: i.title, stream: i.stream })) },
    { title: "กำลังทำ / เริ่มเดือนนี้", color: "#a78bfa", icon: "construction", lines: items.filter((i) => i.status !== "live" && i.status !== "paused" && i.start <= m && i.end >= m).map((i) => ({ text: `${i.title}${i.status === "doing" ? ` (${i.progress}%)` : ""}`, stream: i.stream })) },
    { title: "เลื่อน / เลยกำหนด", color: "#f87171", icon: "schedule", lines: items.filter((i) => late(i, m) || (i.slips > 0 && i.end >= m && i.start <= m)).map((i) => ({ text: `${i.title} (จบ ${thM(i.end)})`, stream: i.stream })) },
    { title: "ไอเดียใหม่", color: "#fbbf24", icon: "lightbulb", lines: ideas.filter((d) => d.month === m).map((d) => ({ text: `${d.text} · ${d.from}` })) },
  ];
  const lineText = [`📣 อัปเดตแอป Retail Comm ประจำเดือน ${TH_MONTH[m - 1]} ${YEAR + 543}`, ...groups.flatMap((g) => [``, `■ ${g.title} (${g.lines.length})`, ...(g.lines.length ? g.lines.map((l) => `• ${l.text}${l.stream ? ` [${STREAMS[l.stream].owner}]` : ""}`) : ["• –"])])].join("\n");
  const copy = async () => { try { await navigator.clipboard.writeText(lineText); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ไม่อนุญาต */ } };
  return (
    <section>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] text-slate-400">เดือน:</span>
        {TH_MONTH.map((x, k) => <button key={x} className={chip(m === k + 1)} onClick={() => setM(k + 1)}>{x}</button>)}
        <div className="ml-auto flex gap-2">
          <button onClick={copy} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-bold ring-1 ring-[#1e3a5f] hover:ring-cyan-400"><Icon name={copied ? "check" : "content_copy"} style={{ fontSize: 17 }} />{copied ? "คัดลอกแล้ว" : "คัดลอกข้อความส่ง LINE"}</button>
          <button disabled={busy} onClick={async () => { setBusy(true); try { await posterUpdate(m, groups); } finally { setBusy(false); } }} className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3 py-2 text-[13px] font-bold text-[#071a33] disabled:opacity-60"><Icon name="image" style={{ fontSize: 17 }} />{busy ? "กำลังสร้าง..." : "ทำรูปอัปเดต"}</button>
        </div>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-4">
        {groups.map((g) => (
          <div key={g.title} className={cn(panel, "p-3")} style={{ borderTop: `4px solid ${g.color}` }}>
            <p className="flex items-center gap-1.5 text-[14px] font-bold" style={{ color: g.color }}><Icon name={g.icon} style={{ fontSize: 19 }} />{g.title}<span className="ml-auto">{g.lines.length}</span></p>
            <ul className="mt-2 space-y-1.5">
              {g.lines.map((l, k) => <li key={k} className="flex gap-2 text-[12.5px] leading-snug">{l.stream && <span className="mt-1 h-3 w-1.5 shrink-0 rounded" style={{ background: STREAMS[l.stream].color }} />}<span>{l.text}</span></li>)}
              {!g.lines.length && <li className="text-[12px] text-slate-500">–</li>}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-400">&quot;ขึ้นจริงแล้ว&quot; นับงานที่สถานะขึ้นจริงและจบเดือนนี้หรือเดือนก่อน · ทำจริงอาจผูกกับ PR บน GitHub ให้เปลี่ยนสถานะเองหลัง merge</p>
    </section>
  );
}

/* ---------- ฟอร์มงาน ---------- */
function ItemModal({ item, idea, now, readOnly, err, onClose, onSave, onDelete }: { item: Item | null; idea: Idea | null; now: number; readOnly: boolean; err: string; onClose: () => void; onSave: (i: Item) => Promise<void>; onDelete: (id: string) => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const run = async (fn: () => Promise<void>) => { setSaving(true); try { await fn(); } finally { setSaving(false); } };
  // งานใหม่ = id ว่าง (server ออกรหัส R###)
  const [f, setF] = useState<Item>(() => item ?? { id: "", title: idea?.text ?? "", kind: "add", stream: 2, roles: idea && idea.role !== "team" ? [idea.role] : [], start: now, end: now, status: "planned", progress: 0, slips: 0 });
  const set = <K extends keyof Item>(k: K, v: Item[K]) => setF((o) => ({ ...o, [k]: v }));
  const ok = f.title.trim().length >= 3 && f.end >= f.start;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className={cn(panel, "max-h-[92vh] w-full max-w-xl overflow-y-auto bg-[#0c2747] p-5")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <p className="text-[16px] font-bold">{readOnly ? "รายละเอียดงาน" : item ? `แก้ไขงาน ${item.id}` : idea ? "รับไอเดียเข้าแผน" : "เพิ่มงาน"}</p>
          <button onClick={onClose} className="ml-auto rounded-full p-1 hover:bg-white/10" aria-label="ปิด"><Icon name="close" /></button>
        </div>
        {readOnly && item ? (
          <div className="mt-3 space-y-2 text-[13px]">
            <div className="flex flex-wrap gap-1"><Badges i={item} now={now} /></div>
            <p className="text-[15px] font-bold">{item.title}</p>
            {item.detail && <p className="text-slate-300">{item.detail}</p>}
            <p className="text-slate-400">สาย {item.stream} {STREAMS[item.stream].owner} · {span(item)} · {statusOf(item.status).label} {item.status === "doing" ? `${item.progress}%` : ""}</p>
            <p className="text-slate-400">Role: {item.roles.map(roleLabel).join(", ") || "-"}</p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <label className="block text-[12px] text-slate-400">ชื่องาน *<input value={f.title} onChange={(e) => set("title", e.target.value)} className={cn(field, "mt-1")} /></label>
            <label className="block text-[12px] text-slate-400">รายละเอียด<textarea rows={2} value={f.detail ?? ""} onChange={(e) => set("detail", e.target.value)} className={cn(field, "mt-1")} /></label>
            <div>
              <p className="text-[12px] text-slate-400">ประเภท</p>
              <div className="mt-1 flex flex-wrap gap-1.5">{(Object.keys(KIND) as Kind[]).map((k) => <button key={k} className={chip(f.kind === k)} onClick={() => set("kind", k)}>{KIND[k].label}</button>)}</div>
            </div>
            <div>
              <p className="text-[12px] text-slate-400">สายงาน / ผู้รับผิดชอบ</p>
              <div className="mt-1 flex flex-wrap gap-1.5">{SK.map((s) => <button key={s} onClick={() => set("stream", s)} className={cn("rounded-full px-3 py-1 text-[12px] font-semibold ring-1", f.stream === s ? "text-[#071a33]" : "text-slate-300 ring-[#1e3a5f]")} style={f.stream === s ? { background: STREAMS[s].color, borderColor: STREAMS[s].color } : undefined}>{s}. {STREAMS[s].owner}</button>)}</div>
            </div>
            <div>
              <p className="text-[12px] text-slate-400">Role ที่ได้ประโยชน์</p>
              <div className="mt-1 flex flex-wrap gap-1.5">{ROLES.map((r) => <button key={r.key} className={chip(f.roles.includes(r.key))} onClick={() => set("roles", f.roles.includes(r.key) ? f.roles.filter((x) => x !== r.key) : [...f.roles, r.key])}>{r.label}</button>)}</div>
            </div>
            <label className="block text-[12px] text-slate-400">อยู่ในข้อไหนของ 4 ข้อ
              <select value={f.pillar ?? 0} onChange={(e) => set("pillar", Number(e.target.value) ? (Number(e.target.value) as Pillar) : undefined)} className={cn(field, "mt-1")}><option value={0}>ไม่อยู่ในข้อใด (งานเบื้องหลัง)</option>{PILLARS.map((p, k) => <option key={p} value={k + 1}>{k + 1}. {p}</option>)}</select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-slate-400">เริ่ม<select value={f.start} onChange={(e) => set("start", Number(e.target.value))} className={cn(field, "mt-1")}>{TH_MONTH.map((m, k) => <option key={m} value={k + 1}>{thM(k + 1)}</option>)}</select></label>
              <label className="text-[12px] text-slate-400">จบ<select value={f.end} onChange={(e) => set("end", Number(e.target.value))} className={cn(field, "mt-1", f.end < f.start && "ring-rose-400")}>{TH_MONTH.map((m, k) => <option key={m} value={k + 1}>{thM(k + 1)}</option>)}</select></label>
            </div>
            {item && f.end > item.end && item.status !== "idea" && <p className="text-[11.5px] text-amber-300">เลื่อนเดือนจบออกไป · ระบบจะนับเป็น &quot;เลื่อน&quot; อีก 1 ครั้ง</p>}
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-slate-400">สถานะ<select value={f.status} onChange={(e) => set("status", e.target.value as Status)} className={cn(field, "mt-1")}>{STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
              <label className="text-[12px] text-slate-400">% คืบหน้า ({f.progress}%)<input type="range" min={0} max={100} step={10} value={f.progress} onChange={(e) => set("progress", Number(e.target.value))} className="mt-3 w-full accent-cyan-400" /></label>
            </div>
            <label className="block text-[12px] text-slate-400">ลิงก์ (PR / หน้าจอ / เอกสาร)<input value={f.link ?? ""} onChange={(e) => set("link", e.target.value)} placeholder="https://" className={cn(field, "mt-1")} /></label>
            {err && <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-[12px] text-rose-200">{err}</p>}
            <div className="flex gap-2 pt-1">
              {item && <button disabled={saving} onClick={() => { if (confirm("ลบงานนี้?")) void run(() => onDelete(item.id)); }} className="rounded-xl px-3 py-2 text-[13px] text-rose-300 ring-1 ring-rose-400/40 disabled:opacity-40">ลบ</button>}
              <button disabled={!ok || saving} onClick={() => void run(() => onSave({ ...f, title: f.title.trim() }))} className="ml-auto rounded-xl bg-cyan-400 px-5 py-2 text-[13px] font-bold text-[#071a33] disabled:opacity-40">{saving ? "กำลังบันทึก..." : "บันทึก"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
