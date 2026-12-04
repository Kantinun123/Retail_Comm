import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, canAccessDealer } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { parseLatLng } from "@/lib/geo/maps-link";

/** ลิงก์ย่อของ Google Maps ที่ยอมให้ server ตามไปหาลิงก์เต็ม (กัน SSRF: เฉพาะ host เหล่านี้) */
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl", "g.co"]);
const GOOGLE_HOST = /^(www\.)?google\.[a-z.]+$|^maps\.google\.[a-z.]+$/;

async function resolveShortLink(raw: string): Promise<string> {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return raw; }
  for (let hop = 0; hop < 4 && SHORT_HOSTS.has(url.hostname); hop++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    const loc = res.headers.get("location");
    if (!loc) break;
    const next = new URL(loc, url);
    if (next.protocol !== "https:" || !(SHORT_HOSTS.has(next.hostname) || GOOGLE_HOST.test(next.hostname))) break;
    url = next;
  }
  return url.toString();
}

/** GET /api/stores/location?code= -> ที่อยู่ + พิกัดร้าน (ทุกบทบาทที่เข้าถึงร้านนี้ได้ ; รายละเอียดการตรวจเฉพาะ admin) */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const code = req.nextUrl.searchParams.get("code") ?? "";
  if (!/^\d{4,10}$/.test(code) || !canAccessDealer(ctx, code)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const { data, error } = await createServiceClient()
    .from("dealers")
    .select("code, name, address, lat, lng, geo_source, address_source, geo_warn, sap_address, sap_lat, sap_lng, geo_updated_at, geo_updated_by")
    .eq("code", code)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "ไม่พบร้าน" }, { status: 404 });
  const admin = ctx.role === "admin";
  return NextResponse.json({
    ok: true,
    location: {
      code: data.code,
      name: data.name,
      address: data.address,
      lat: data.lat,
      lng: data.lng,
      source: data.geo_source,
      ...(admin
        ? { addressSource: data.address_source, warn: data.geo_warn, sapAddress: data.sap_address, sapLat: data.sap_lat, sapLng: data.sap_lng, updatedAt: data.geo_updated_at, updatedBy: data.geo_updated_by }
        : {}),
    },
  });
}

/**
 * PATCH /api/stores/location (admin)
 *   { code, pin: "<ลิงก์ Google Maps หรือ lat,lng>", address? } -> ตั้งหมุดเอง (geo_source = manual, sync ไม่ทับ)
 *   { code, reset: true } -> กลับไปใช้ค่าจาก SAP
 */
export async function PATCH(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  if (ctx.role !== "admin" || ctx.viewAs) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  let body: { code?: string; pin?: string; address?: string | null; reset?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "invalid body" }, { status: 400 }); }
  const code = String(body.code ?? "").trim();
  if (!/^\d{4,10}$/.test(code)) return NextResponse.json({ ok: false, error: "รหัสร้านไม่ถูกต้อง" }, { status: 400 });

  const sb = createServiceClient();
  const { data: cur } = await sb.from("dealers").select("code, sap_address, sap_lat, sap_lng").eq("code", code).maybeSingle();
  if (!cur) return NextResponse.json({ ok: false, error: "ไม่พบร้าน" }, { status: 404 });
  const by = ctx.email ?? ctx.userId;
  const now = new Date().toISOString();

  if (body.reset) {
    // warn จะถูกคำนวณใหม่ในรอบ sync ถัดไป
    const { error } = await sb.from("dealers").update({
      geo_source: "sap", address_source: "sap", address: cur.sap_address, lat: cur.sap_lat, lng: cur.sap_lng, geo_warn: null, geo_osm: null, geo_updated_at: now, geo_updated_by: by,
    }).eq("code", code);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const raw = String(body.pin ?? "").trim().slice(0, 2000);
  if (!raw) return NextResponse.json({ ok: false, error: "กรุณาวางลิงก์ Google Maps หรือพิกัด" }, { status: 400 });
  let pos = parseLatLng(raw);
  if (!pos) {
    try { pos = parseLatLng(await resolveShortLink(raw)); } catch { /* ตามลิงก์ไม่ได้ */ }
  }
  if (!pos)
    return NextResponse.json({
      ok: false,
      error: "ลิงก์นี้ไม่มีพิกัด ให้กดค้างที่ตำแหน่งร้านใน Google Maps แล้วคัดลอกตัวเลขพิกัด (เช่น 13.8257, 100.5676) มาวาง",
    }, { status: 400 });
  const address = body.address === undefined ? undefined : String(body.address ?? "").replace(/\s+/g, " ").trim().slice(0, 500) || null;
  const { error } = await sb.from("dealers").update({
    geo_source: "manual", lat: pos.lat, lng: pos.lng, ...(address !== undefined ? { address, address_source: "manual" } : {}), geo_warn: null, geo_updated_at: now, geo_updated_by: by,
  }).eq("code", code);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, lat: pos.lat, lng: pos.lng });
}
