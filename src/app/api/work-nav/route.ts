import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { buildWorkNav } from "@/lib/server/work-nav";
/** เมนูย่อยใต้ "ติดตามงาน" — พนักงานขายเท่านั้น (บทบาทอื่น 403 = ไม่แสดงเมนูย่อย) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "sales" || !ctx.repCode) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  try {
    return NextResponse.json({ ok: true, items: await buildWorkNav(createServiceClient(), ctx) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
