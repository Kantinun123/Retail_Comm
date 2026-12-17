import { createServiceClient } from "@/lib/supabase/service";

/** สวิตช์เก็บการเปิดหน้า (ตาราง usage_config แถวเดียว) — cache 60 วินาทีในหน่วยความจำ */
let cache: { at: number; enabled: boolean; since: string | null } | null = null;
export async function getUsageConfig(force = false): Promise<{ enabled: boolean; since: string | null }> {
  if (!force && cache && Date.now() - cache.at < 60_000) return { enabled: cache.enabled, since: cache.since };
  const { data } = await createServiceClient().from("usage_config").select("enabled, enabled_since").eq("id", 1).maybeSingle();
  cache = { at: Date.now(), enabled: data?.enabled === true, since: (data?.enabled_since as string | null) ?? null };
  return { enabled: cache.enabled, since: cache.since };
}
export function dropUsageConfigCache() { cache = null; }

/** ทำชื่อหน้าให้เป็นแบบสรุป: ตัด query/hash ; ส่วนที่เป็นรหัส/เลข/โทเค็น -> ":id" (ไม่เก็บรหัสร้าน/เลขงาน/ชื่อลูกค้า) */
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.split(/[?#]/)[0].trim();
  if (!p.startsWith("/app/") && p !== "/app") return null;
  if (p.length > 120) return null;
  const segs = p.split("/").filter(Boolean).map((s) => (/\d/.test(s) && (s.length >= 4 || /^\d+$/.test(s)) ? ":id" : /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) ? ":id" : s));
  return "/" + segs.join("/");
}
export function deviceOf(ua: string | null): string | null {
  if (!ua) return null;
  if (/iPhone|iPad|iPod/i.test(ua)) return "iPhone/iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows|Macintosh|Linux/i.test(ua)) return "คอมพิวเตอร์";
  return "อื่นๆ";
}