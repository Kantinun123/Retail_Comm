import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { assistantContact, assistantRole } from "@/lib/server/assistant";
import { pushToUser } from "@/lib/server/push";
/**
 * น้องเลขา: คำถามที่ตอบไม่ได้
 * POST { question, sendToAdmin } -> บันทึก (ทุกบทบาท) ; sendToAdmin = แจ้ง push ผู้ติดต่อ (admin)
 * GET (admin) -> คำถามที่ยังไม่ได้แก้ 30 วันล่าสุด รวมคำถามที่เหมือนกัน
 */
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { question?: unknown; sendToAdmin?: unknown } | null;
  const question = norm(String(body?.question ?? "")).slice(0, 500);
  if (question.length < 2) return NextResponse.json({ ok: false, error: "empty" }, { status: 400 });
  const send = body?.sendToAdmin === true;
  // บัญชีทดสอบ: ไม่บันทึก (ไม่ให้ปนกับคำถามจริงที่ Admin ดู)
  if (ctx.isTest) return NextResponse.json({ ok: true, test: true });
  const sb = createServiceClient();
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  // คำถามเดิมของคนเดิมภายใน 10 นาที = อัปเดตแถวเดิม (กดส่งให้ผู้ดูแลหลังถาม)
  const { data: dup } = await sb.from("assistant_questions").select("id, sent_to_admin").eq("user_id", ctx.userId).eq("question", question).gte("created_at", since).limit(1);
  let already = false;
  if (dup?.length) {
    already = !!dup[0].sent_to_admin;
    if (send && !already) await sb.from("assistant_questions").update({ sent_to_admin: true }).eq("id", dup[0].id);
  } else {
    const { error } = await sb.from("assistant_questions").insert({ user_id: ctx.userId, role: assistantRole(ctx), dealer_code: ctx.dealerCode, question, sent_to_admin: send });
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (send && !already && !ctx.isTest) {
    const { data: admin } = await sb.from("profiles").select("id").ilike("email", assistantContact().email).eq("status", "approved").maybeSingle();
    if (admin?.id) await pushToUser(sb, admin.id as string, { title: "น้องเลขา: มีคำถามส่งถึงคุณ", body: question.slice(0, 120), url: "/app/chat?q=" + encodeURIComponent("คำถามที่น้องเลขาตอบไม่ได้"), tag: "assistant-question" });
  }
  return NextResponse.json({ ok: true });
}
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const days = 30;
  const { data, error } = await createServiceClient()
    .from("assistant_questions")
    .select("question, role, sent_to_admin, created_at")
    .eq("resolved", false)
    .gte("created_at", new Date(Date.now() - days * 864e5).toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const by = new Map<string, { q: string; n: number; roles: Set<string>; last: string; sent: number }>();
  for (const r of data ?? []) {
    const k = String(r.question).toLowerCase().replace(/\s+/g, "");
    const g = by.get(k) ?? { q: r.question as string, n: 0, roles: new Set<string>(), last: r.created_at as string, sent: 0 };
    g.n++;
    if (r.role) g.roles.add(r.role as string);
    if (r.sent_to_admin) g.sent++;
    by.set(k, g);
  }
  const rows = [...by.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, 50).map((g) => ({ ...g, roles: [...g.roles] }));
  return NextResponse.json({ ok: true, days, rows });
}