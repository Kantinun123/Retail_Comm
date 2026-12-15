import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { SA_BUCKET, getMode } from "@/lib/server/store-audit";
import { getPass, newPass } from "@/lib/server/store-audit-third";

/** ตั้งค่า (Admin): โหมดทดลอง/ใช้จริง + ล้างข้อมูลทดลอง */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx || ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sb = createServiceClient();
  const [mode, a, b, c] = await Promise.all([
    getMode(sb),
    sb.from("sa_submissions").select("id", { count: "exact", head: true }).eq("is_trial", true),
    sb.from("sa_photos").select("id", { count: "exact", head: true }),
    sb.from("sa_findings").select("id", { count: "exact", head: true }).eq("is_trial", true),
  ]);
  const { data: lf } = await sb.from("sa_config").select("value").eq("key", "live_from").maybeSingle();
  return NextResponse.json({ ok: true, mode, thirdPass: await getPass(sb), liveFrom: lf?.value ?? "2027-01-01", trial: { submissions: a.count ?? 0, photos: b.count ?? 0, findings: c.count ?? 0 } });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx || ctx.role !== "admin") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  const sb = createServiceClient();
  if (body.action === "cleanup") {
    // ลบข้อมูลทดลองทั้งหมด (คำตอบ รูป ผลตรวจ) — ลบไฟล์ใน Storage ก่อน
    const { data: subs } = await sb.from("sa_submissions").select("id").eq("is_trial", true);
    const ids = (subs ?? []).map((s) => s.id as number);
    let files = 0;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { data: ph } = await sb.from("sa_photos").select("path").in("submission_id", chunk);
      const paths = (ph ?? []).map((p) => p.path as string);
      for (let j = 0; j < paths.length; j += 100) { await sb.storage.from(SA_BUCKET).remove(paths.slice(j, j + 100)); files += Math.min(100, paths.length - j); }
    }
    for (let i = 0; i < ids.length; i += 200) await sb.from("sa_submissions").delete().in("id", ids.slice(i, i + 200));
    await sb.from("sa_findings").delete().eq("is_trial", true);
    return NextResponse.json({ ok: true, deleted: { submissions: ids.length, files } });
  }
  if (body.action === "rotate-pass") {
    const pass = newPass();
    await sb.from("sa_config").upsert({ key: "third_pass", value: pass, updated_at: new Date().toISOString(), updated_by: ctx.userId });
    return NextResponse.json({ ok: true, thirdPass: pass });
  }
  if (body.action === "go-live") {
    const { count } = await sb.from("sa_submissions").select("id", { count: "exact", head: true }).eq("is_trial", true);
    if ((count ?? 0) > 0) return NextResponse.json({ ok: false, error: `ยังมีข้อมูลทดลอง ${count} ฉบับ ให้ล้างก่อนเปิดใช้จริง` }, { status: 409 });
    await sb.from("sa_config").upsert({ key: "mode", value: "live", updated_at: new Date().toISOString(), updated_by: ctx.userId });
    return NextResponse.json({ ok: true, mode: "live" });
  }
  if (body.action === "back-to-trial") {
    await sb.from("sa_config").upsert({ key: "mode", value: "trial", updated_at: new Date().toISOString(), updated_by: ctx.userId });
    return NextResponse.json({ ok: true, mode: "trial" });
  }
  return NextResponse.json({ ok: false, error: "bad action" }, { status: 400 });
}