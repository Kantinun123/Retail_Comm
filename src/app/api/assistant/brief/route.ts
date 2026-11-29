import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { bangkokToday } from "@/lib/server/eval-tracking";
import { buildBrief } from "@/lib/server/assistant";
/** น้องเลขา: สรุปงานเช้านี้ของผู้ใช้ที่ login (ตามบทบาท) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  try {
    const items = await buildBrief(createServiceClient(), ctx);
    return NextResponse.json({ ok: true, today: bangkokToday(), items });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "error" }, { status: 500 });
  }
}