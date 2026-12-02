import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/** โหมด "ดูในฐานะผู้ใช้" ของ admin (ดู src/lib/server/view-as.ts) — ชื่อ/อายุ cookie ต้องตรงกัน */
const VIEW_AS_COOKIE = "rc_view_as";
const VIEW_AS_IDLE_SECONDS = 60 * 60;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** เส้นทางที่ยังเขียนได้ระหว่างดูในฐานะ: เริ่ม/ออกจากโหมดเอง */
const VIEW_AS_WRITE_OK = ["/api/admin/view-as"];

export async function proxy(request: NextRequest) {
  const viewAs = request.cookies.get(VIEW_AS_COOKIE)?.value;
  const path = request.nextUrl.pathname;
  // อ่านอย่างเดียว: ปฏิเสธทุกคำสั่งเขียนของ API ที่ทางเข้าจุดเดียว (ไม่ต้องพึ่งแต่ละ route)
  if (viewAs && path.startsWith("/api/") && !SAFE_METHODS.has(request.method) && !VIEW_AS_WRITE_OK.some((p) => path === p || path.startsWith(p + "/"))) {
    return NextResponse.json(
      { ok: false, error: "โหมดดูในฐานะผู้ใช้: อ่านอย่างเดียว บันทึก/แก้ไขไม่ได้ (กดออกจากโหมดนี้ก่อน)", code: "view_as_readonly" },
      { status: 403 },
    );
  }
  const res = await updateSession(request);
  // ต่ออายุ cookie (หมดเมื่อไม่ได้ใช้งาน 60 นาที) ; ลายเซ็น/เจ้าของตรวจที่ getAuthContext()
  // (ไม่ต่ออายุที่ route เริ่ม/ออกจากโหมด เพราะ route นั้นตั้ง/ลบ cookie เอง)
  if (viewAs && !res.cookies.get(VIEW_AS_COOKIE) && !VIEW_AS_WRITE_OK.some((p) => path === p || path.startsWith(p + "/"))) {
    res.cookies.set(VIEW_AS_COOKIE, viewAs, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: VIEW_AS_IDLE_SECONDS });
  }
  return res;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - Any file extensions (svg, png, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
