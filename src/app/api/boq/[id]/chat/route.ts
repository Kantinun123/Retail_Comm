import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { BOQ_BUCKET, actorName } from "@/lib/server/boq";
import { chatAccess, chatMembers, invitable, loadChatReq, notifyChat } from "@/lib/server/boq-chat";
/**
 * ห้องคุยงาน BOQ
 * GET  ?after=<id>[&people=1]  -> ข้อความใหม่หลัง id + สมาชิก + สิทธิ์ (+ คนที่เชิญได้ / ลิงก์ดูอย่างเดียว) ; บันทึกว่าอ่านแล้ว
 * POST { action: send | image | pin | tick | invite | remove | share | revoke, ... }
 */
type Params = { params: Promise<{ id: string }> };
type Pin = { n: number; x: number; y: number; text: string; by: string; byName: string; at: string };
const SHARE_DAYS = 7;

export async function GET(req: Request, { params }: Params) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const id = Number((await params).id);
  const url = new URL(req.url);
  const after = Math.max(0, Number(url.searchParams.get("after")) || 0);
  const sb = createServiceClient();
  const r = await loadChatReq(sb, id);
  if (!r) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const members = await chatMembers(sb, r);
  const acc = chatAccess(ctx, r, members);
  if (!acc.read) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const [msgs, events] = await Promise.all([
    sb.from("boq_messages").select("id, author_id, author_name, kind, body, data, mentions, created_at").eq("request_id", id).gt("id", after).order("id").limit(500),
    sb.from("boq_events").select("id, at, actor_name, kind, text, tone, data").eq("request_id", id).order("at"),
  ]);
  // รูปในห้อง: ลิงก์ชั่วคราว 1 ชม.
  const rows = await Promise.all(
    (msgs.data ?? []).map(async (m) => {
      const d = (m.data ?? {}) as { path?: string };
      if (m.kind !== "image" || !d.path) return m;
      const { data: s } = await sb.storage.from(BOQ_BUCKET).createSignedUrl(d.path, 3600);
      return { ...m, url: s?.signedUrl ?? null };
    })
  );
  const lastId = rows.length ? (rows[rows.length - 1].id as number) : after;
  if (acc.member && rows.length) {
    await sb.from("boq_reads").upsert({ request_id: id, user_id: ctx.userId, last_read_id: lastId, read_at: new Date().toISOString() }, { onConflict: "request_id,user_id" });
  }
  const people = url.searchParams.get("people") === "1";
  const [inv, links] = await Promise.all([
    people && acc.invite ? invitable(sb, r, members) : Promise.resolve([]),
    acc.share ? sb.from("boq_share_links").select("token, created_by_name, created_at, expires_at").eq("request_id", id).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  return NextResponse.json(
    {
      ok: true,
      me: ctx.userId,
      status: r.status,
      access: { write: acc.write, invite: acc.invite, share: acc.share, isDesigner: r.designer_id === ctx.userId, isOwnerSales: acc.member?.role === "sales" && acc.member.auto },
      members,
      messages: rows,
      events: events.data ?? [],
      invitable: inv,
      shareLinks: (links as { data: unknown[] | null }).data ?? [],
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

interface Body { action?: string; text?: string; mentions?: string[]; path?: string; name?: string; fileId?: number; messageId?: number; x?: number; y?: number; index?: number; done?: boolean; userId?: string; token?: string }

export async function POST(req: Request, { params }: Params) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const id = Number((await params).id);
  const b = ((await req.json().catch(() => null)) ?? {}) as Body;
  const sb = createServiceClient();
  const r = await loadChatReq(sb, id);
  if (!r) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const members = await chatMembers(sb, r);
  const acc = chatAccess(ctx, r, members);
  const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
  if (!acc.read) return bad("forbidden", 403);
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 2000) : "";
  const name = await actorName(sb, ctx);
  const loadMsg = async () => {
    const { data } = await sb.from("boq_messages").select("id, kind, data").eq("id", Number(b.messageId)).eq("request_id", id).maybeSingle();
    return data as { id: number; kind: string; data: Record<string, unknown> } | null;
  };

  switch (b.action) {
    case "send": {
      if (!acc.write) return bad("ห้องนี้ส่งข้อความไม่ได้ (ปิดงานแล้ว หรืออ่านอย่างเดียว)", 403);
      if (!text) return bad("พิมพ์ข้อความก่อน");
      const mentions = [...new Set((b.mentions ?? []).map(String))].filter((u) => members.some((m) => m.userId === u)).slice(0, 20);
      const { error } = await sb.from("boq_messages").insert({ request_id: id, author_id: ctx.userId, author_name: name, kind: "text", body: text, mentions });
      if (error) return bad(error.message, 500);
      await notifyChat(sb, r, members, ctx.userId, name, text, mentions);
      break;
    }
    case "image": {
      if (!acc.write) return bad("forbidden", 403);
      let path: string | null = null;
      let fileName = String(b.name ?? "รูป").slice(0, 200);
      if (b.fileId) {
        // ปักหมุดบนรูป/แบบแปลนที่แนบมากับคำขอ
        const { data: f } = await sb.from("boq_files").select("path, name, kind, mime").eq("id", Number(b.fileId)).eq("request_id", id).maybeSingle();
        if (!f || !/^image\//.test(String(f.mime ?? ""))) return bad("เลือกไฟล์รูปของงานนี้");
        path = f.path as string;
        fileName = f.name as string;
      } else if (typeof b.path === "string" && b.path.startsWith(`req/${id}/chat/`) && !b.path.includes("..")) {
        const { error } = await sb.storage.from(BOQ_BUCKET).createSignedUrl(b.path, 30);
        if (error) return bad("อัปโหลดรูปไม่สำเร็จ ลองใหม่");
        path = b.path;
      } else return bad("ไฟล์ไม่ถูกต้อง");
      await sb.from("boq_messages").insert({ request_id: id, author_id: ctx.userId, author_name: name, kind: "image", body: text || null, data: { path, name: fileName, pins: [] } });
      await notifyChat(sb, r, members, ctx.userId, name, text || "ส่งรูป", []);
      break;
    }
    case "pin": {
      if (!acc.write) return bad("forbidden", 403);
      const m = await loadMsg();
      if (!m || m.kind !== "image") return bad("ไม่พบรูป");
      const x = Number(b.x), y = Number(b.y);
      if (!text || !(x >= 0 && x <= 100 && y >= 0 && y <= 100)) return bad("ใส่ข้อความของหมุด");
      const pins = ((m.data.pins as Pin[] | undefined) ?? []).slice(0, 29);
      pins.push({ n: pins.length + 1, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, text: text.slice(0, 300), by: ctx.userId, byName: name, at: new Date().toISOString() });
      await sb.from("boq_messages").update({ data: { ...m.data, pins } }).eq("id", m.id);
      await notifyChat(sb, r, members, ctx.userId, name, `ปักหมุด ${pins.length}: ${text}`, []);
      break;
    }
    case "tick": {
      // รายการขอแก้: ห้องแบบที่รับงานติ๊กว่าแก้แล้ว
      if (r.designer_id !== ctx.userId || !["working", "revise"].includes(r.status)) return bad("ติ๊กได้เฉพาะห้องแบบที่รับงาน ระหว่างแก้ไข", 403);
      const m = await loadMsg();
      if (!m || m.kind !== "checklist" || m.data.open === false) return bad("ไม่พบรายการ");
      const items = (m.data.items as { t: string; done: boolean }[]).map((it, i) => (i === Number(b.index) ? { ...it, done: !!b.done } : it));
      await sb.from("boq_messages").update({ data: { ...m.data, items } }).eq("id", m.id);
      break;
    }
    case "invite": {
      if (!acc.invite) return bad("forbidden", 403);
      const ok = (await invitable(sb, r, members)).find((p) => p.userId === b.userId);
      if (!ok) return bad("เชิญคนนี้ไม่ได้");
      await sb.from("boq_members").upsert({ request_id: id, user_id: ok.userId, added_by: ctx.userId }, { onConflict: "request_id,user_id", ignoreDuplicates: true });
      await sb.from("boq_events").insert({ request_id: id, actor_id: ctx.userId, actor_name: name, kind: "chat_invite", text: `เชิญ ${ok.name} (${ok.label}) เข้าห้องคุยงาน` });
      await notifyChat(sb, r, [...members, { userId: ok.userId, name: ok.name, role: "", label: ok.label, auto: false, readOnly: false }], ctx.userId, name, `เชิญคุณเข้าห้องคุยงาน`, [ok.userId]);
      break;
    }
    case "remove": {
      if (!acc.invite) return bad("forbidden", 403);
      const target = members.find((m) => m.userId === b.userId && !m.auto);
      if (!target) return bad("นำออกได้เฉพาะคนที่ถูกเชิญ");
      await sb.from("boq_members").delete().eq("request_id", id).eq("user_id", target.userId);
      await sb.from("boq_events").insert({ request_id: id, actor_id: ctx.userId, actor_name: name, kind: "chat_invite", text: `นำ ${target.name} ออกจากห้องคุยงาน` });
      break;
    }
    case "share": {
      if (!acc.share) return bad("สร้างลิงก์ได้เฉพาะพนักงานขายเจ้าของงานและ Area / Coach", 403);
      const token = randomBytes(18).toString("base64url");
      const expires = new Date(Date.now() + SHARE_DAYS * 86400000).toISOString();
      await sb.from("boq_share_links").insert({ token, request_id: id, created_by: ctx.userId, created_by_name: name, expires_at: expires });
      await sb.from("boq_events").insert({ request_id: id, actor_id: ctx.userId, actor_name: name, kind: "share", text: `สร้างลิงก์ดูอย่างเดียว (หมดอายุ ${SHARE_DAYS} วัน)` });
      return NextResponse.json({ ok: true, token, expiresAt: expires });
    }
    case "revoke": {
      if (!acc.share) return bad("forbidden", 403);
      await sb.from("boq_share_links").update({ revoked_at: new Date().toISOString() }).eq("request_id", id).eq("token", String(b.token ?? "")).is("revoked_at", null);
      await sb.from("boq_events").insert({ request_id: id, actor_id: ctx.userId, actor_name: name, kind: "share", text: "ยกเลิกลิงก์ดูอย่างเดียว" });
      break;
    }
    default:
      return bad("unknown action");
  }
  return NextResponse.json({ ok: true });
}
