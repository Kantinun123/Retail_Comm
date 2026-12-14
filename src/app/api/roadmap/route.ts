import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, getRealAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { DATE_MAX, DATE_MIN, ISO_RE, KINDS, ROLE_KEYS, STATUSES, ymOf, type Idea, type Item, type RoleKey } from "@/lib/roadmap/data";

/**
 * Project Timeline ของแอป (หน้า /app/roadmap) — ทุกปี (เลือกปีที่หน้าจอ)
 * GET  -> แผน + ไอเดีย (เฉพาะ admin)
 * POST -> { action }
 *   item_save / item_delete / item_status / idea_state : เฉพาะอีเมลใน ROADMAP_EDITORS (ค่าเริ่มต้น = ผู้ใช้หลัก)
 *   idea_add / idea_vote                               : admin ทุกคน
 * ใช้ getRealAuthContext ตรวจผู้แก้ (ตัวตนจริง) ; ระหว่าง "ดูในฐานะผู้ใช้" proxy ปฏิเสธคำสั่งเขียนอยู่แล้ว
 * วันที่เก็บใน start_date / end_date ; เขียน year / start_m / end_m คู่กันไว้ให้ข้อมูลเก่ายังอ่านได้
 */
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "Cache-Control": "private, no-store" } });
const bad = (error: string, status = 400) => json({ ok: false, error }, status);
function isEditor(email: string | null | undefined) {
  if (!email) return false;
  const list = (process.env.ROADMAP_EDITORS ?? "kantinkn@scg.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.toLowerCase());
}

interface ItemRow { id: string; title: string; detail: string | null; kind: Item["kind"]; stream: number; roles: string[]; pillar: number | null; start_date: string; end_date: string; status: Item["status"]; progress: number; slips: number; link: string | null; updated_at: string }
const toItem = (r: ItemRow): Item & { updatedAt: string } => ({
  id: r.id, title: r.title, detail: r.detail ?? undefined, kind: r.kind, stream: r.stream as Item["stream"], roles: r.roles.filter((x): x is RoleKey => (ROLE_KEYS as string[]).includes(x)),
  pillar: (r.pillar ?? undefined) as Item["pillar"], start: r.start_date, end: r.end_date, status: r.status, progress: r.progress, slips: r.slips, link: r.link ?? undefined, updatedAt: r.updated_at,
});
/** วันที่ ISO ที่มีจริงและอยู่ในช่วงที่ใช้ได้ */
function validDate(v: unknown): string | null {
  if (typeof v !== "string" || !ISO_RE.test(v) || v < DATE_MIN || v > DATE_MAX) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.role !== "admin") return bad("forbidden", 403);
  const sb = createServiceClient();
  const [it, id, vo] = await Promise.all([
    sb.from("roadmap_items").select("id, title, detail, kind, stream, roles, pillar, start_date, end_date, status, progress, slips, link, updated_at").not("start_date", "is", null).order("start_date").order("id").limit(2000),
    sb.from("roadmap_ideas").select("id, text, from_name, role, state, item_id, created_at").order("created_at", { ascending: false }).limit(1000),
    sb.from("roadmap_idea_votes").select("idea_id, user_id").limit(10000),
  ]);
  const err = it.error ?? id.error ?? vo.error;
  if (err) return bad(err.message, 500);
  const votes = new Map<number, number>();
  const mine = new Set<number>();
  for (const v of vo.data ?? []) { votes.set(v.idea_id, (votes.get(v.idea_id) ?? 0) + 1); if (v.user_id === ctx.userId) mine.add(v.idea_id); }
  const ideas: Idea[] = (id.data ?? []).map((d) => ({
    id: String(d.id), text: d.text, from: d.from_name ?? "ไม่ระบุชื่อ", role: d.role as Idea["role"], votes: votes.get(d.id) ?? 0, createdAt: d.created_at, state: d.state as Idea["state"], itemId: d.item_id ?? undefined, voted: mine.has(d.id),
  }));
  const real = ctx.viewAs ? null : await getRealAuthContext();
  return json({ ok: true, items: ((it.data ?? []) as ItemRow[]).map(toItem), ideas, canEdit: !!real && real.role === "admin" && isEditor(real.email) });
}

type Body = { action?: string; item?: Partial<Item>; id?: string; status?: string; text?: string; from?: string; role?: string; state?: string; ideaId?: string };
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const ctx = await getRealAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.role !== "admin") return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.action) return bad("ข้อมูลไม่ถูกต้อง");
  const sb = createServiceClient();
  const editor = isEditor(ctx.email);
  const needEditor = ["item_save", "item_delete", "item_status", "idea_state"].includes(b.action);
  if (needEditor && !editor) return bad("แก้แผนได้เฉพาะผู้ดูแลแผน", 403);

  switch (b.action) {
    case "item_save": {
      const i = b.item ?? {};
      const title = txt(i.title, 300);
      const start = validDate(i.start), end = validDate(i.end);
      const stream = Number(i.stream);
      if (title.length < 3) return bad("กรุณาใส่ชื่องาน");
      if (!start || !end) return bad(`วันที่ไม่ถูกต้อง (ใส่ได้ ${DATE_MIN.slice(0, 4)} – ${DATE_MAX.slice(0, 4)})`);
      if (end < start) return bad("วันที่จบต้องไม่ก่อนวันที่เริ่ม");
      if (!(stream >= 1 && stream <= 5)) return bad("กรุณาเลือกสายงาน");
      if (!KINDS.includes(i.kind as Item["kind"])) return bad("ประเภทไม่ถูกต้อง");
      const status = STATUSES.includes(i.status as Item["status"]) ? (i.status as Item["status"]) : "planned";
      const pillar = [1, 2, 3, 4].includes(Number(i.pillar)) ? Number(i.pillar) : null;
      const link = txt(i.link, 500);
      if (link && !/^https?:\/\//i.test(link)) return bad("ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://");
      const s = ymOf(start), e = ymOf(end);
      const row = {
        title, detail: txt(i.detail, 2000) || null, kind: i.kind, stream, roles: [...new Set((i.roles ?? []).filter((r) => (ROLE_KEYS as string[]).includes(r)))],
        pillar, start_date: start, end_date: end, year: s.y, start_m: s.m, end_m: e.y === s.y ? e.m : 12,
        status, progress: status === "live" ? 100 : Math.max(0, Math.min(100, Math.round(Number(i.progress) || 0))), link: link || null,
        updated_at: new Date().toISOString(), updated_by: ctx.email,
      };
      let id = txt(i.id, 20);
      const { data: old } = id ? await sb.from("roadmap_items").select("end_date, status, slips").eq("id", id).maybeSingle() : { data: null };
      if (old) {
        // เลื่อนวันจบออกไป (ที่ไม่ใช่แค่ไอเดีย) = นับว่าเลื่อน 1 ครั้ง
        const slips = old.slips + (old.end_date && end > old.end_date && old.status !== "idea" ? 1 : 0);
        const { error } = await sb.from("roadmap_items").update({ ...row, slips }).eq("id", id);
        if (error) return bad(error.message, 500);
      } else {
        const { data: all } = await sb.from("roadmap_items").select("id");
        const max = Math.max(0, ...(all ?? []).map((x) => Number(String(x.id).slice(1)) || 0));
        id = `R${String(max + 1).padStart(3, "0")}`;
        const { error } = await sb.from("roadmap_items").insert({ ...row, id });
        if (error) return bad(error.message, 500);
      }
      // รับไอเดียเข้าแผน
      const ideaId = Number(b.ideaId);
      if (ideaId) await sb.from("roadmap_ideas").update({ state: "accepted", item_id: id }).eq("id", ideaId).eq("state", "new");
      return json({ ok: true, id });
    }
    case "item_delete": {
      const { error } = await sb.from("roadmap_items").delete().eq("id", txt(b.id, 20));
      return error ? bad(error.message, 500) : json({ ok: true });
    }
    case "item_status": {
      const st = b.status as Item["status"];
      if (!STATUSES.includes(st)) return bad("สถานะไม่ถูกต้อง");
      const patch: Record<string, unknown> = { status: st, updated_at: new Date().toISOString(), updated_by: ctx.email };
      if (st === "live") patch.progress = 100;
      const { error } = await sb.from("roadmap_items").update(patch).eq("id", txt(b.id, 20));
      return error ? bad(error.message, 500) : json({ ok: true });
    }
    case "idea_add": {
      const text = txt(b.text, 1000);
      if (text.length < 5) return bad("ไอเดียสั้นเกินไป");
      const role = b.role === "team" || (ROLE_KEYS as string[]).includes(b.role ?? "") ? (b.role as string) : "team";
      const now = new Date(Date.now() + 7 * 3600e3);
      const { error } = await sb.from("roadmap_ideas").insert({ year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, text, from_name: txt(b.from, 80) || null, role, created_by: ctx.userId });
      return error ? bad(error.message, 500) : json({ ok: true });
    }
    case "idea_vote": {
      const ideaId = Number(b.id);
      if (!ideaId) return bad("ไม่พบไอเดีย");
      const { data: had } = await sb.from("roadmap_idea_votes").select("idea_id").eq("idea_id", ideaId).eq("user_id", ctx.userId).maybeSingle();
      const { error } = had
        ? await sb.from("roadmap_idea_votes").delete().eq("idea_id", ideaId).eq("user_id", ctx.userId)
        : await sb.from("roadmap_idea_votes").insert({ idea_id: ideaId, user_id: ctx.userId });
      return error ? bad(error.message, 500) : json({ ok: true, voted: !had });
    }
    case "idea_state": {
      if (b.state !== "rejected" && b.state !== "new") return bad("สถานะไม่ถูกต้อง");
      const { error } = await sb.from("roadmap_ideas").update({ state: b.state }).eq("id", Number(b.id));
      return error ? bad(error.message, 500) : json({ ok: true });
    }
  }
  return bad("ไม่รู้จักคำสั่ง");
}
