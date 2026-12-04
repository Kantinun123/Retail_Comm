/* Sync ที่อยู่ + พิกัดร้าน จาก master_import/rept_gp_channelmodel.xlsx -> dealers
   -------------------------------------------------------------
   - คีย์: dealer_code (ตัด 0 นำหน้า) = dealers.code ; 1 ร้านมีหลายแถว (ต่อช่องทาง)
   - ที่อยู่ = sap_address ค่าแรกที่ไม่ว่าง ; พิกัด = คู่ Latitude/Longitude ที่ซ้ำมากที่สุด
   - geo_source = 'manual' (Admin ตั้งหมุดเอง) -> อัปเดตเฉพาะ sap_* ไม่แตะ address/lat/lng
   - address_source = 'manual' (ที่อยู่จากทีม/Admin) -> ไม่ทับที่อยู่ แต่หมุดยังมาจาก SAP และเตือนถ้าหมุดไม่ตรงที่อยู่นี้
   - geo_warn (ควรตรวจหมุด): หมุดอยู่นอกประเทศ / คนละจังหวัดกับที่อยู่ (จากเส้นเขตจังหวัด src/lib/geo/thailand-map.json)
     / คนละอำเภอกับที่อยู่ (ถาม OpenStreetMap Nominatim เฉพาะพิกัดที่เปลี่ยน, เก็บผลใน geo_osm) / ร้าน active อื่นใช้หมุดเดียวกัน
   - กันพัง: จับคู่ร้านได้ต่ำกว่า 70% ของร้าน active -> exit 2 ไม่เขียน

   DRY RUN: node scripts/sync-dealer-location.mjs [--file <path>] [--no-osm]
   APPLY:   node scripts/sync-dealer-location.mjs --apply
*/
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const NO_OSM = process.argv.includes("--no-osm");
const fIdx = process.argv.indexOf("--file");
const FILE = fIdx > -1 ? process.argv[fIdx + 1] : "D:/OneDrive - The Siam Cement Public Company Limited/RSS  System - master_import/rept_gp_channelmodel.xlsx";
const MIN_MATCH = 0.7;

const env = {};
for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/* ---------- แผนที่จังหวัด (พิกัดที่ฉายแล้ว) ---------- */
const MAP = JSON.parse(readFileSync("src/lib/geo/thailand-map.json", "utf8"));
const proj = (lat, lng) => [(lng - MAP.lon0) * MAP.k * MAP.s, (MAP.lat1 - lat) * MAP.s];
function inRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function provinceAt(lat, lng) {
  const [x, y] = proj(lat, lng);
  for (const p of MAP.provinces) if (p.rings.some((r) => inRing(x, y, r))) return p.th;
  return null; // นอกเส้น (ทะเล/ชายแดน หรือเส้นย่อหยาบ)
}

/* ---------- แยกจังหวัด/อำเภอจากที่อยู่ ---------- */
const PROVINCES = new Set(MAP.provinces.map((p) => p.th));
function addrProvince(a) {
  const m = String(a ?? "").trim().match(/(?:จ\.|จังหวัด)?\s*([ก-๙]+)\s*(?:\d{5})?\s*$/);
  return m && PROVINCES.has(m[1]) ? m[1] : null;
}
function addrDistrict(a, prov) {
  const m = String(a ?? "").match(/(?:อ\.|อำเภอ|เขต)\s*([ก-๙]+)/);
  if (!m) return null;
  return m[1] === "เมือง" && prov ? `เมือง${prov}` : m[1];
}
const cleanDistrict = (s) => (s && /^(อำเภอ|เขต)/.test(s) ? s.replace(/^(อำเภอ|เขต)/, "") : null);
function sameDistrict(a, b) {
  if (!a || !b) return true; // ไม่รู้ = ไม่เตือน
  return a === b || a.startsWith(b) || b.startsWith(a);
}

async function osmLookup(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=14&accept-language=th`;
  const res = await fetch(url, { headers: { "User-Agent": "retail-comm-dealer-location/1.0 (kantinkn@scg.com)" } });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const a = (await res.json()).address ?? {};
  const prov = String(a.province ?? a.state ?? a.city ?? "").replace(/^จังหวัด/, "");
  const dist = a.county ?? a.city_district ?? a.district ?? "";
  return `${lat},${lng}|${dist}|${prov}`;
}

/* ---------- อ่านไฟล์ ---------- */
const wb = XLSX.read(readFileSync(FILE), { type: "buffer" });
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null });
const keyOf = (c) => String(c ?? "").trim().replace(/^0+/, "");
const byCode = new Map();
for (const r of rows) {
  const k = keyOf(r.dealer_code);
  if (!k) continue;
  if (!byCode.has(k)) byCode.set(k, []);
  byCode.get(k).push(r);
}
const num = (v) => { const n = typeof v === "number" ? v : Number(String(v ?? "").trim()); return Number.isFinite(n) && n !== 0 ? n : null; };

const { data: dealers, error } = await sb
  .from("dealers")
  .select("code, name, is_active, geo_source, address_source, address, lat, lng, sap_address, sap_lat, sap_lng, geo_warn, geo_osm")
  .order("code");
if (error) throw error;

const plan = [];
let matched = 0, activeCount = 0, activeMatched = 0;
for (const d of dealers) {
  if (d.is_active) activeCount++;
  const rs = byCode.get(keyOf(d.code)) ?? [];
  if (rs.length) { matched++; if (d.is_active) activeMatched++; }
  const address = rs.map((r) => String(r.sap_address ?? "").replace(/\s+/g, " ").trim()).find((s) => s && !/^x+\s/i.test(s)) ?? null;
  const cnt = new Map();
  for (const r of rs) {
    const lat = num(r.Latitude), lng = num(r.Longitude);
    if (lat == null || lng == null || lat < 5 || lat > 21 || lng < 97 || lng > 106) continue;
    const k = `${lat},${lng}`;
    cnt.set(k, (cnt.get(k) ?? 0) + 1);
  }
  const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const [sapLat, sapLng] = best ? best.split(",").map(Number) : [null, null];
  plan.push({ d, rows: rs.length, address, sapLat, sapLng, pins: cnt.size });
}
if (activeCount && activeMatched / activeCount < MIN_MATCH) {
  console.error(`จับคู่ร้าน active ได้ ${activeMatched}/${activeCount} ต่ำกว่า ${MIN_MATCH * 100}% — ไฟล์อาจผิด ไม่เขียน`);
  process.exit(2);
}

// ร้าน active ที่ใช้หมุดเดียวกัน
const pinOwners = new Map();
for (const p of plan) {
  const manual = p.d.geo_source === "manual";
  const lat = manual ? p.d.lat : p.sapLat, lng = manual ? p.d.lng : p.sapLng;
  p.lat = lat; p.lng = lng;
  if (p.d.is_active && lat != null) {
    const k = `${lat},${lng}`;
    pinOwners.set(k, [...(pinOwners.get(k) ?? []), p.d.code]);
  }
}

let osmCalls = 0;
const updates = [];
for (const p of plan) {
  const { d } = p;
  const manual = d.geo_source === "manual";
  const addrLocked = manual || d.address_source === "manual";
  const address = addrLocked ? d.address : p.address;
  const warn = [];
  let geoOsm = d.geo_osm ?? null;
  if (!manual) {
    if (!p.rows) warn.push("ไม่พบร้านในไฟล์ SAP");
    else if (p.lat == null) warn.push("ไม่มีพิกัดในไฟล์");
    if (p.lat != null) {
      const prov = addrProvince(address);
      const pinProv = provinceAt(p.lat, p.lng);
      if (!pinProv) warn.push("หมุดอยู่นอกเขตจังหวัด (ทะเล/ชายแดน)");
      else if (prov && pinProv !== prov) warn.push(`หมุดอยู่ ${pinProv} แต่ที่อยู่เป็น ${prov}`);
      const key = `${p.lat},${p.lng}`;
      if (!NO_OSM && !(geoOsm ?? "").startsWith(key + "|")) {
        try { geoOsm = await osmLookup(p.lat, p.lng); osmCalls++; await new Promise((r) => setTimeout(r, 1100)); } catch (e) { console.warn(`OSM ${d.code}: ${e.message}`); }
      }
      if (geoOsm?.startsWith(key + "|") && (!pinProv || !prov || pinProv === prov)) {
        const osmDist = cleanDistrict(geoOsm.split("|")[1]);
        const aDist = addrDistrict(address, prov);
        if (!sameDistrict(osmDist, aDist)) warn.push(`หมุดอยู่ อ.${osmDist} แต่ที่อยู่เป็น อ.${aDist}`);
      }
      const others = (pinOwners.get(key) ?? []).filter((c) => c !== d.code);
      if (d.is_active && others.length) warn.push(`ใช้หมุดเดียวกับร้าน ${others.join(", ")}`);
    }
  }
  const next = {
    sap_address: p.address, sap_lat: p.sapLat, sap_lng: p.sapLng,
    ...(manual ? {} : { address, lat: p.sapLat, lng: p.sapLng, geo_warn: warn.length ? warn.join(" ; ") : null }),
    geo_osm: geoOsm,
  };
  const changed = Object.entries(next).some(([k, v]) => (d[k] ?? null) !== (v ?? null));
  if (changed) updates.push({ code: d.code, next, locChanged: !manual && (d.lat !== p.sapLat || d.lng !== p.sapLng || d.address !== address) });
  p.warn = manual ? null : next.geo_warn;
}

console.log(`${APPLY ? "APPLY" : "DRY RUN"} · ไฟล์ ${rows.length} แถว · ร้านในระบบ ${dealers.length} (พบในไฟล์ ${matched}) · active ${activeMatched}/${activeCount}`);
console.log(`มีพิกัด ${plan.filter((p) => p.lat != null).length} · หมุดตั้งเอง ${plan.filter((p) => p.d.geo_source === "manual").length} · ถาม OSM ${osmCalls} ครั้ง · ต้องอัปเดต ${updates.length} ร้าน`);
const warned = plan.filter((p) => p.warn);
console.log(`ควรตรวจหมุด ${warned.length} ร้าน`);
for (const p of warned) console.log(`  ${p.d.code} ${p.d.name}${p.d.is_active ? "" : " (ปิด)"}: ${p.warn}`);

if (!APPLY) process.exit(0);
const now = new Date().toISOString();
for (const u of updates) {
  const patch = { ...u.next, ...(u.locChanged ? { geo_updated_at: now, geo_updated_by: "sync:rept_gp_channelmodel" } : {}) };
  const { error: e } = await sb.from("dealers").update(patch).eq("code", u.code);
  if (e) { console.error(`✗ ${u.code}: ${e.message}`); process.exit(1); }
}
console.log(`อัปเดต ${updates.length} ร้านแล้ว`);
