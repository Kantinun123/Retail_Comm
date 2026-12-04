/* ลิงก์ Google Maps (ไม่ต้องใช้ API key) + แปลงข้อความ/ลิงก์ที่ Admin วางเป็นพิกัด */

export const googleMapsPin = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const googleMapsDirections = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
/** ค้นจากชื่อร้าน + ที่อยู่ (ใช้ตอนยังไม่มีพิกัด หรือให้ Admin เทียบกับหมุดในระบบ) */
export const googleMapsSearch = (text: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}`;

export const inThailand = (lat: number, lng: number) => lat >= 5 && lat <= 21 && lng >= 97 && lng <= 106;

/**
 * ดึงพิกัดจากลิงก์ Google Maps แบบเต็ม หรือข้อความ "lat, lng"
 * ลำดับ: !3d..!4d.. (ตำแหน่งหมุดของสถานที่) > q=/query=/ll=/destination= > @lat,lng (กลางจอ) > ตัวเลขคู่
 */
export function parseLatLng(input: string): { lat: number; lng: number } | null {
  const s = decodeURIComponent(String(input ?? "").trim());
  const pick = (a: string, b: string) => {
    const lat = Number(a), lng = Number(b);
    return Number.isFinite(lat) && Number.isFinite(lng) && inThailand(lat, lng) ? { lat: round6(lat), lng: round6(lng) } : null;
  };
  const N = "(-?\\d{1,3}\\.\\d+)";
  const pats = [
    new RegExp(`!3d${N}!4d${N}`),
    new RegExp(`[?&](?:q|query|ll|destination|center)=(?:loc:)?${N}\\s*,\\s*${N}`),
    new RegExp(`@${N},${N}`),
    new RegExp(`^${N}\\s*[, ]\\s*${N}$`),
  ];
  for (const re of pats) {
    const m = s.match(re);
    if (m) { const p = pick(m[1], m[2]); if (p) return p; }
  }
  return null;
}
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
