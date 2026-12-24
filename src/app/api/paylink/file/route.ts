import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { PAYLINK_BUCKET, canSeeSensitive, canViewPaylink, paylinkAllowed, type PaylinkRow } from "@/lib/server/paylink";
/** เปิดหลักฐานการชำระ: ?link=<paylink_links.id> -> ตรวจสิทธิ์ แล้ว redirect ไป signed URL (5 นาที) */
export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (!paylinkAllowed(ctx)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("link"));
  if (!Number.isFinite(id) || id <= 0) return NextResponse.json({ ok: false, error: "bad id" }, { status: 400 });
  const sb = createServiceClient();
  const { data: l } = await sb.from("paylink_links").select("request_id, proof_path, proof_name").eq("id", id).maybeSingle();
  if (!l?.proof_path) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const { data: r } = await sb.from("paylink_requests").select("*").eq("id", l.request_id).maybeSingle();
  const row = r as unknown as PaylinkRow | null;
  if (!row || !canViewPaylink(ctx, row) || !canSeeSensitive(ctx, row)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await sb.storage.from(PAYLINK_BUCKET).createSignedUrl(l.proof_path as string, 300);
  if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "sign failed" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl, 302);
}
