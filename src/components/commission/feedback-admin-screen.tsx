"use client";
/* ขอความเห็นจากผู้ใช้ (Admin) — จัดการรอบ + สรุปคะแนนต่อ Role + กลุ่มข้อเสนอที่ซ้ำ + รายการความเห็น (ระบุชื่อ)
   ข้อมูลมาจาก /api/admin/feedback (ต้องเป็น Admin ตัวจริง) */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { useHomeHref, useSession } from "@/lib/commission/session";
import { FEEDBACK_GROUP_LABEL, FEEDBACK_GROUP_ORDER, FEEDBACK_RATE, FEEDBACK_STATUS, type FeedbackGroup, type FeedbackStatus } from "@/lib/commission/feedback-shared";
import { cn } from "@/lib/utils";

interface Round { id: number; title: string; starts_on: string; ends_on: string; status: "draft" | "open" | "closed"; audience: "all" | "test" }
interface Resp {
  id: number; role: string; group: FeedbackGroup; name: string | null; store_label: string | null; rating: number; topics: string[];
  message: string | null; status: FeedbackStatus; theme: string | null; admin_note: string | null; created_at: string;
}
interface Data { rounds: Round[]; round: Round | null; responses: Resp[]; eligible: Partial<Record<FeedbackGroup, number>>; prompts: { dismissed: number; snoozed: number } }
const card = "rounded-2xl bg-white border border-slate-200 shadow-sm";
const STATUS_LABEL: Record<Round["status"], string> = { draft: "ร่าง", open: "เปิดรับ", closed: "ปิดแล้ว" };
const fmt = (iso: string) => new Date(iso.length === 10 ? iso + "T00:00:00" : iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
const fmtTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const plusDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

async function call(body: Record<string, unknown>) {
  const r = await fetch("/api/admin/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j.ok !== false, error: (j.error as string | undefined) ?? null };
}

export function FeedbackAdminScreen() {
  const { session, ready } = useSession();
  const homeHref = useHomeHref();
  const isAdmin = !!session?.isAdmin;
  const [data, setData] = useState<Data | null>(null);
  const [roundId, setRoundId] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fg, setFg] = useState<FeedbackGroup | "all">("all");
  const [fs, setFs] = useState<FeedbackStatus | "all">("all");
  const [ft, setFt] = useState<string>("all");
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", startsOn: today(), endsOn: plusDays(today(), 13), audience: "all" as "all" | "test" });

  useEffect(() => {
    if (!ready || !isAdmin) return;
    let stop = false;
    fetch("/api/admin/feedback" + (roundId ? `?roundId=${roundId}` : ""), { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => null) }))
      .then(({ ok, j }) => {
        if (stop) return;
        if (!ok || !j?.ok) setErr(j?.error === "unauthenticated" ? "ต้องเข้าสู่ระบบด้วยบัญชี Admin จริง (ไม่ใช่โหมดเดโม)" : j?.error === "forbidden" ? "เฉพาะ Admin" : "โหลดข้อมูลไม่สำเร็จ");
        else { setErr(null); setData(j as Data); }
        setLoading(false);
      })
      .catch(() => { if (!stop) { setErr("โหลดข้อมูลไม่สำเร็จ"); setLoading(false); } });
    return () => { stop = true; };
  }, [ready, isAdmin, roundId, version]);

  const reload = () => { setLoading(true); setVersion((v) => v + 1); };
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 4000); };
  const responses = useMemo(() => data?.responses ?? [], [data]);

  const byGroup = useMemo(() => FEEDBACK_GROUP_ORDER.map((g) => {
    const rs = responses.filter((x) => x.group === g);
    return { g, n: rs.length, total: data?.eligible[g] ?? 0, avg: rs.length ? rs.reduce((a, x) => a + x.rating, 0) / rs.length : null };
  }).filter((x) => x.n > 0 || x.total > 0), [responses, data]);
  const themes = useMemo(() => {
    const m = new Map<string, { n: number; groups: Set<FeedbackGroup> }>();
    for (const x of responses.filter((r) => r.theme && (fg === "all" || r.group === fg))) {
      const e = m.get(x.theme!) ?? { n: 0, groups: new Set<FeedbackGroup>() }; e.n++; e.groups.add(x.group); m.set(x.theme!, e);
    }
    return [...m].sort((a, b) => b[1].n - a[1].n);
  }, [responses, fg]);
  const topics = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of responses.filter((r) => fg === "all" || r.group === fg)) for (const t of x.topics) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [responses, fg]);
  const rows = responses.filter((x) => (fg === "all" || x.group === fg) && (fs === "all" || x.status === fs) && (ft === "all" || x.theme === ft));
  const totalElig = Object.values(data?.eligible ?? {}).reduce((a, n) => a + (n ?? 0), 0);
  const avg = responses.length ? responses.reduce((a, x) => a + x.rating, 0) / responses.length : null;

  const patch = async (x: Resp, p: Record<string, unknown>) => {
    const r = await call({ action: "updateResponse", id: x.id, ...p });
    if (!r.ok) { flash(r.error === "reason_required" ? "ถ้าเลือก 'ไม่ทำ' ต้องใส่เหตุผลสั้นๆ ก่อน" : "บันทึกไม่สำเร็จ"); return; }
    if (p.status === "done") flash(`แจ้ง ${x.name ?? "ผู้เสนอ"} แล้ว: ข้อเสนอถูกนำไปทำ`);
    if (p.status === "rejected") flash(`แจ้ง ${x.name ?? "ผู้เสนอ"} แล้วพร้อมเหตุผล`);
    reload();
  };
  const setStatus = (x: Resp, s: FeedbackStatus) => {
    if (s === "rejected") {
      const reason = window.prompt("เหตุผลสั้นๆ ที่จะแจ้งผู้เสนอ (เช่น อยู่นอกขอบเขตตอนนี้)", x.admin_note ?? "");
      if (!reason || reason.trim().length < 3) return;
      void patch(x, { status: s, note: reason.trim() });
    } else void patch(x, { status: s });
  };
  const setTheme = (x: Resp) => {
    const t = window.prompt("ชื่อกลุ่มข้อเสนอ (ข้อเสนอที่เรื่องเดียวกันใช้ชื่อเดียวกัน) เว้นว่าง = ไม่จัดกลุ่ม", x.theme ?? "");
    if (t === null) return;
    void patch(x, { theme: t });
  };
  const create = async () => {
    const r = await call({ action: "create", ...form });
    if (!r.ok) { flash(r.error === "dates" ? "วันที่ไม่ถูกต้อง" : "สร้างรอบไม่สำเร็จ"); return; }
    flash("สร้างรอบแล้ว (สถานะ ร่าง) กด 'เปิดรอบ' เมื่อพร้อม");
    setForm((f) => ({ ...f, title: "" })); reload();
  };
  const setRoundStatus = async (id: number, status: Round["status"]) => {
    if (status === "open" && data?.round?.audience !== "test" && !window.confirm("เปิดรอบนี้เลย? ผู้ใช้ทุก Role จะเริ่มเห็น pop up (ไม่รวมบัญชีทดสอบ)")) return;
    const r = await call({ action: "setStatus", id, status });
    if (!r.ok) { flash(r.error === "another_open" ? "มีรอบอื่นเปิดอยู่ ต้องปิดรอบนั้นก่อน" : "เปลี่ยนสถานะไม่สำเร็จ"); return; }
    reload();
  };
  const csv = () => {
    const head = "วันที่,บทบาท,ชื่อ,ร้าน/ขอบเขต,คะแนน(1-4),หัวข้อ,ข้อความ,กลุ่มข้อเสนอ,สถานะ,หมายเหตุ Admin\n";
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = rows.map((x) => [x.created_at.slice(0, 10), FEEDBACK_GROUP_LABEL[x.group], x.name, x.store_label, x.rating, x.topics.join(" / "), x.message, x.theme, FEEDBACK_STATUS.find((s) => s.key === x.status)?.label, x.admin_note].map(q).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + head + body], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `feedback-round-${data?.round?.id ?? ""}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const round = data?.round ?? null;
  return (
    <div className="pb-28">
      <header className="flex items-center justify-between py-3 sticky top-0 bg-[#f7f4f4]/90 backdrop-blur z-20">
        <div className="flex items-center space-x-2.5">
          <Link href={homeHref} aria-label="กลับ" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-600 active:scale-95 transition"><Icon name="arrow_back" className="text-xl" /></Link>
          <div className="flex flex-col"><span className="font-bold text-[16px] text-[#231313] leading-tight">ความเห็นจากผู้ใช้</span><span className="text-[10.5px] font-semibold text-[#b21e1e]">เฉพาะผู้ดูแลระบบ · เห็นชื่อผู้ตอบ</span></div>
        </div>
        <button type="button" onClick={reload} aria-label="โหลดใหม่" className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 active:scale-95 transition"><Icon name="refresh" className="text-xl" /></button>
      </header>
      {ready && !isAdmin && <div className="mt-6 text-center text-sm text-slate-500">หน้านี้สำหรับผู้ดูแลระบบ</div>}
      {isAdmin && (
        <div className="mt-2 space-y-4">
          {err && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</div>}
          {loading && !data && <div className="py-10 text-center text-sm text-slate-400">กำลังโหลด…</div>}

          {/* รอบ */}
          <div className={cn(card, "p-4 space-y-3")}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-bold text-slate-900">รอบ</div>
              {data && data.rounds.length > 0 && (
                <select value={round?.id ?? ""} onChange={(e) => { setLoading(true); setRoundId(Number(e.target.value)); }} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs">
                  {data.rounds.map((r) => <option key={r.id} value={r.id}>{r.title}{r.audience === "test" ? " [ซ้อม]" : ""} · {STATUS_LABEL[r.status]}</option>)}
                </select>
              )}
              {round && <span className="text-xs text-slate-500">{fmt(round.starts_on)} – {fmt(round.ends_on)}</span>}
              {round && round.status !== "closed" && (
                <div className="ml-auto flex gap-2">
                  {round.status === "draft" && <button onClick={() => void setRoundStatus(round.id, "open")} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">เปิดรอบ</button>}
                  {round.status === "open" && <button onClick={() => void setRoundStatus(round.id, "closed")} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white">ปิดรอบ</button>}
                </div>
              )}
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-semibold text-red-700">+ สร้างรอบใหม่ (ค่าเริ่มต้น 14 วัน)</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="ชื่อรอบ เช่น ความเห็นผู้ใช้ รอบ ม.ค. 2027" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <input type="date" value={form.startsOn} onChange={(e) => setForm({ ...form, startsOn: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-2 text-sm" />
                <input type="date" value={form.endsOn} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-2 text-sm" />
                <label className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-4"><input type="checkbox" checked={form.audience === "test"} onChange={(e) => setForm({ ...form, audience: e.target.checked ? "test" : "all" })} />รอบซ้อม (เห็นเฉพาะบัญชีทดสอบ ไม่กระทบผู้ใช้จริง)</label>
                <button onClick={() => void create()} disabled={form.title.trim().length < 2} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">สร้าง</button>
              </div>
            </details>
          </div>

          {round && data && (
            <>
              <div className={cn(card, "flex flex-wrap items-center justify-around gap-4 p-4 text-center")}>
                <div><div className="text-2xl font-extrabold text-slate-900">{responses.length}</div><div className="text-xs text-slate-500">ตอบแล้ว (จาก {totalElig})</div></div>
                <div><div className="text-2xl font-extrabold text-slate-900">{avg ? avg.toFixed(1) : "-"}<span className="text-sm text-slate-400"> /4</span></div><div className="text-xs text-slate-500">คะแนนเฉลี่ย</div></div>
                <div><div className="text-2xl font-extrabold text-slate-900">{responses.filter((x) => x.message).length}</div><div className="text-xs text-slate-500">มีข้อความ</div></div>
                <div><div className="text-2xl font-extrabold text-slate-900">{data.prompts.dismissed}<span className="text-sm text-slate-400"> / {data.prompts.snoozed}</span></div><div className="text-xs text-slate-500">ไม่ถามอีก / เลื่อน</div></div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className={cn(card, "p-4")}>
                  <div className="mb-3 text-sm font-bold text-slate-900">อัตราการตอบและคะแนน แยกตาม Role</div>
                  <div className="space-y-2">
                    {byGroup.map((r) => (
                      <button key={r.g} onClick={() => setFg(fg === r.g ? "all" : r.g)} className={cn("block w-full rounded-xl p-2 text-left", fg === r.g && "bg-red-50 ring-1 ring-red-200")}>
                        <div className="flex items-center justify-between text-xs"><span className="font-semibold text-slate-800">{FEEDBACK_GROUP_LABEL[r.g]}</span><span className="text-slate-500">ตอบ {r.n}/{r.total} · {r.avg ? r.avg.toFixed(1) : "-"}/4</span></div>
                        <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-red-500" style={{ width: `${r.total ? Math.min(100, (r.n / r.total) * 100) : 0}%` }} /></div>
                      </button>
                    ))}
                    {byGroup.length === 0 && <div className="text-xs text-slate-400">ยังไม่มีข้อมูล</div>}
                  </div>
                  <div className="mt-2 text-[11px] text-slate-400">กดที่ Role เพื่อกรองทั้งหน้า</div>
                </div>
                <div className={cn(card, "p-4")}>
                  <div className="mb-3 text-sm font-bold text-slate-900">เรื่องที่พูดซ้ำ{fg !== "all" && ` · ${FEEDBACK_GROUP_LABEL[fg]}`}</div>
                  {themes.length > 0 ? (
                    <div className="space-y-2">
                      {themes.slice(0, 8).map(([t, e]) => (
                        <button key={t} onClick={() => setFt(ft === t ? "all" : t)} className={cn("flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm", ft === t ? "border-red-300 bg-red-50" : "border-slate-200")}>
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{e.n}</span>
                          <span className="flex-1 text-slate-800">{t}</span>
                          <span className="text-[11px] text-slate-400">{[...e.groups].map((g) => FEEDBACK_GROUP_LABEL[g]).join(", ")}</span>
                        </button>
                      ))}
                    </div>
                  ) : <div className="text-xs text-slate-400">ยังไม่มีกลุ่มข้อเสนอ — กด &quot;จัดกลุ่ม&quot; ที่ความเห็นแต่ละรายการเพื่อรวมเรื่องเดียวกัน</div>}
                  {topics.length > 0 && (
                    <div className="mt-3 border-t border-slate-100 pt-3">
                      <div className="mb-1 text-xs font-semibold text-slate-500">หัวข้อที่ผู้ตอบเลือก</div>
                      <div className="flex flex-wrap gap-1.5">{topics.map(([t, n]) => <span key={t} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600">{t} · {n}</span>)}</div>
                    </div>
                  )}
                </div>
              </div>

              <div className={cn(card, "p-4")}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <div className="text-sm font-bold text-slate-900">รายการความเห็น ({rows.length})</div>
                  <select value={fs} onChange={(e) => setFs(e.target.value as FeedbackStatus | "all")} className="ml-auto rounded-lg border border-slate-200 px-2 py-1.5 text-xs"><option value="all">ทุกสถานะ</option>{FEEDBACK_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
                  {(fg !== "all" || fs !== "all" || ft !== "all") && <button onClick={() => { setFg("all"); setFs("all"); setFt("all"); }} className="text-xs text-red-600">ล้างตัวกรอง</button>}
                  <button onClick={csv} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">ดาวน์โหลด CSV</button>
                </div>
                <div className="divide-y divide-slate-100">
                  {rows.map((x) => (
                    <div key={x.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                      <div className="w-full shrink-0 sm:w-44"><div className="text-sm font-semibold text-slate-900">{x.name ?? "(ไม่มีชื่อ)"}</div><div className="text-[11px] text-slate-500">{FEEDBACK_GROUP_LABEL[x.group]}{x.store_label ? ` · ${x.store_label}` : ""}</div><div className="text-[11px] text-slate-400">{fmtTime(x.created_at)} · {FEEDBACK_RATE.find((r) => r.v === x.rating)?.e}</div></div>
                      <div className="flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1">
                          {x.topics.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{t}</span>)}
                          <button onClick={() => setTheme(x)} className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] text-red-700">{x.theme ? `กลุ่ม: ${x.theme}` : "+ จัดกลุ่ม"}</button>
                        </div>
                        {x.message ? <div className="text-sm text-slate-700">{x.message}</div> : <div className="text-xs italic text-slate-400">ให้คะแนนอย่างเดียว</div>}
                        {x.admin_note && <div className="mt-1 text-[11px] text-slate-500">หมายเหตุ Admin: {x.admin_note}</div>}
                      </div>
                      <select value={x.status} onChange={(e) => setStatus(x, e.target.value as FeedbackStatus)} className={cn("rounded-lg border px-2 py-1.5 text-xs", x.status === "done" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : x.status === "considering" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200")}>
                        {FEEDBACK_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                  ))}
                  {rows.length === 0 && <div className="py-8 text-center text-sm text-slate-400">ยังไม่มีรายการ</div>}
                </div>
              </div>
            </>
          )}
          {data && data.rounds.length === 0 && <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีรอบ — สร้างรอบใหม่ด้านบน</div>}
        </div>
      )}
      {msg && <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">{msg}</div>}
      <BottomNav active="home" />
    </div>
  );
}
