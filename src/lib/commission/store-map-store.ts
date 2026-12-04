/* ที่อยู่/พิกัดร้าน + แผนที่ร้าน (ฝั่ง client) */

export interface StoreLocation {
  code: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  source: "sap" | "manual";
  /** เฉพาะ admin */
  addressSource?: "sap" | "manual";
  warn?: string | null;
  sapAddress?: string | null;
  sapLat?: number | null;
  sapLng?: number | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface MapMetric { actual: number; target: number; pct: number | null }
export interface MapStore {
  code: string;
  name: string;
  model: string | null;
  region: string | null;
  province: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  manual: boolean;
  warn?: string | null;
  areas: { code: string; name: string }[];
  coaches: { code: string; name: string }[];
  product: MapMetric;
  service: MapMetric;
}
export interface MapData { range: { from: string; to: string; year: number; months: number }; stores: MapStore[] }

type R<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

async function getJson<T>(url: string, init?: RequestInit): Promise<R<T>> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.ok) return { ok: false, error: j.error ?? `โหลดไม่สำเร็จ (${res.status})`, status: res.status };
    return j as { ok: true } & T;
  } catch {
    return { ok: false, error: "เชื่อมต่อไม่ได้", status: 0 };
  }
}

export const fetchStoreLocation = (code: string) => getJson<{ location: StoreLocation }>(`/api/stores/location?code=${encodeURIComponent(code)}`);
export const fetchStoreMap = () => getJson<MapData>("/api/store-map");

export const saveStorePin = (code: string, pin: string, address: string | null) =>
  getJson<{ lat: number; lng: number }>("/api/stores/location", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, pin, address }),
  });
export const resetStorePin = (code: string) =>
  getJson<object>("/api/stores/location", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, reset: true }),
  });
