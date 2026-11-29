import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { assistantContact, loadFaqs } from "@/lib/server/assistant";
/** น้องเลขา: ผู้ติดต่อ + FAQ (Google Sheet ทีมแก้เอง ; ลิงก์ Sheet เห็นเฉพาะ admin) */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const { faqs, sheetUrl } = await loadFaqs();
  return NextResponse.json({ ok: true, contact: assistantContact(), faqs, faqSheetUrl: ctx.role === "admin" ? sheetUrl : null });
}