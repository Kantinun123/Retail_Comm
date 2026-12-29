import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { RQ_BUCKET, canViewRq, rqAllowed, rqRoleOf, type RqRow } from "@/lib/server/rq";

/** ?id=<rq_files.id> -> redirect ไป signed URL ชั่วคราว (เฉพาะผู้ที่เห็นใบเบิกนั้น) */
export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isFinite(id)) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
  const sb = createServiceClient();
  const role = rqRoleOf(ctx);
  const { data: f } = await sb.from("rq_files").select("id, request_id, path, name").eq("id", id).maybeSingle();
  if (!f || role === "none" || !rqAllowed(ctx, role)) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const { data: r } = await sb.from("rq_requests").select("*").eq("id", f.request_id as number).maybeSingle();
  if (!r || !canViewRq(ctx, role, r as unknown as RqRow)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await sb.storage.from(RQ_BUCKET).createSignedUrl(f.path as string, 300);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "sign failed" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl, 302);
}
