/* รายการแพลตฟอร์มช่องทางออนไลน์ของร้าน + ตรวจรูปแบบลิงก์ (ใช้ทั้งฝั่งหน้าจอและ API ; แก้รายการที่นี่ที่เดียว) */
export type GroupKey = "main" | "social" | "chat" | "shop" | "map" | "other";
export interface Platform {
  k: string;
  t: string;
  group: GroupKey;
  /** สีพื้นป้าย + ตัวอักษรย่อบนป้าย (ไม่ใช้โลโก้จริงของแบรนด์) */
  color: string;
  short: string;
  /** โดเมนที่ยอมรับ (ว่าง = ลิงก์ https ใดก็ได้) */
  hosts: string[];
  hint: string;
  /** แปลงค่าที่พิมพ์ (เช่น @id) เป็นลิงก์เต็ม */
  normalize?: (v: string) => string | null;
}
export const GROUP_TH: Record<GroupKey, string> = { main: "เว็บไซต์", social: "โซเชียล / วิดีโอ", chat: "แชทกับร้าน", shop: "ร้านค้าออนไลน์", map: "แผนที่ / รีวิว", other: "อื่นๆ" };
const at = (base: string) => (v: string) => (/^@?[\w.\-]+$/.test(v) ? `${base}${v.replace(/^@/, "")}` : null);

export const PLATFORMS: Platform[] = [
  { k: "website", t: "เว็บไซต์", group: "main", color: "#0f172a", short: "WWW", hosts: [], hint: "https://www.ชื่อร้าน.com" },
  { k: "facebook", t: "Facebook Page", group: "social", color: "#1877f2", short: "f", hosts: ["facebook.com", "fb.com", "fb.me", "m.facebook.com"], hint: "https://www.facebook.com/ชื่อเพจ" },
  { k: "fb_group", t: "Facebook กลุ่ม", group: "social", color: "#3b5998", short: "fG", hosts: ["facebook.com", "fb.com"], hint: "https://www.facebook.com/groups/..." },
  { k: "instagram", t: "Instagram", group: "social", color: "#e1306c", short: "IG", hosts: ["instagram.com"], hint: "@ชื่อบัญชี หรือ https://instagram.com/...", normalize: at("https://www.instagram.com/") },
  { k: "tiktok", t: "TikTok", group: "social", color: "#111827", short: "TT", hosts: ["tiktok.com", "vt.tiktok.com"], hint: "@ชื่อบัญชี หรือ https://www.tiktok.com/@...", normalize: (v) => (/^@?[\w.\-]+$/.test(v) ? `https://www.tiktok.com/@${v.replace(/^@/, "")}` : null) },
  { k: "youtube", t: "YouTube", group: "social", color: "#ff0000", short: "YT", hosts: ["youtube.com", "youtu.be", "m.youtube.com"], hint: "https://www.youtube.com/@ช่อง" },
  { k: "lemon8", t: "Lemon8", group: "social", color: "#f5c518", short: "L8", hosts: ["lemon8-app.com", "lemon8.com"], hint: "https://www.lemon8-app.com/@..." },
  { k: "threads", t: "Threads", group: "social", color: "#000000", short: "@", hosts: ["threads.net", "threads.com"], hint: "@ชื่อบัญชี", normalize: at("https://www.threads.net/@") },
  { k: "x", t: "X (Twitter)", group: "social", color: "#1f2937", short: "X", hosts: ["x.com", "twitter.com"], hint: "@ชื่อบัญชี", normalize: at("https://x.com/") },
  { k: "pinterest", t: "Pinterest", group: "social", color: "#e60023", short: "P", hosts: ["pinterest.com", "pin.it"], hint: "https://www.pinterest.com/..." },
  { k: "linkedin", t: "LinkedIn", group: "social", color: "#0a66c2", short: "in", hosts: ["linkedin.com"], hint: "https://www.linkedin.com/company/..." },
  { k: "line_oa", t: "LINE OA", group: "chat", color: "#06c755", short: "LINE", hosts: ["lin.ee", "line.me", "page.line.me"], hint: "@lineid หรือ https://lin.ee/...", normalize: (v) => (/^@[\w.\-]+$/.test(v) ? `https://line.me/R/ti/p/${encodeURIComponent(v)}` : null) },
  { k: "messenger", t: "Messenger", group: "chat", color: "#0084ff", short: "M", hosts: ["m.me", "messenger.com"], hint: "https://m.me/ชื่อเพจ" },
  { k: "whatsapp", t: "WhatsApp", group: "chat", color: "#25d366", short: "WA", hosts: ["wa.me", "whatsapp.com"], hint: "https://wa.me/66..." },
  { k: "wechat", t: "WeChat", group: "chat", color: "#07c160", short: "WC", hosts: ["weixin.qq.com", "wechat.com"], hint: "ลิงก์ QR WeChat" },
  { k: "line_shop", t: "LINE SHOPPING / MyShop", group: "shop", color: "#00b900", short: "LS", hosts: ["shop.line.me", "myshop.line.me", "lin.ee"], hint: "https://shop.line.me/@..." },
  { k: "shopee", t: "Shopee", group: "shop", color: "#ee4d2d", short: "S", hosts: ["shopee.co.th", "shp.ee", "s.shopee.co.th"], hint: "https://shopee.co.th/ชื่อร้าน" },
  { k: "lazada", t: "Lazada", group: "shop", color: "#0f146d", short: "Lz", hosts: ["lazada.co.th", "s.lazada.co.th"], hint: "https://www.lazada.co.th/shop/..." },
  { k: "tiktok_shop", t: "TikTok Shop", group: "shop", color: "#25f4ee", short: "TS", hosts: ["tiktok.com", "shop.tiktok.com", "vt.tiktok.com"], hint: "ลิงก์ร้านใน TikTok Shop" },
  { k: "nocnoc", t: "NocNoc", group: "shop", color: "#ff6a00", short: "NN", hosts: ["nocnoc.com"], hint: "https://nocnoc.com/..." },
  { k: "google_biz", t: "Google Maps / Business", group: "map", color: "#4285f4", short: "G", hosts: ["google.com", "maps.app.goo.gl", "goo.gl", "g.page", "maps.google.com"], hint: "ลิงก์แชร์จาก Google Maps (maps.app.goo.gl/...)" },
  { k: "wongnai", t: "Wongnai", group: "map", color: "#ff2b4d", short: "W", hosts: ["wongnai.com"], hint: "https://www.wongnai.com/..." },
  { k: "other", t: "อื่นๆ (ตั้งชื่อเอง)", group: "other", color: "#64748b", short: "+", hosts: [], hint: "https://..." },
];
export const platformOf = (k: string) => PLATFORMS.find((p) => p.k === k) ?? PLATFORMS[PLATFORMS.length - 1];

/** ลิงก์ที่ห่อด้วยหน้าเตือนของ Facebook / Google / LINE -> ปลายทางจริง */
const REDIRECTS: { host: RegExp; param: string }[] = [
  { host: /^(l|lm|m)\.facebook\.com$/, param: "u" },
  { host: /^(l\.)?messenger\.com$/, param: "u" },
  { host: /^(www\.)?google\.[a-z.]+$/, param: "q" },
  { host: /^l\.instagram\.com$/, param: "u" },
];
/** พารามิเตอร์ติดตาม/แชร์ที่ไม่จำเป็น (ตัดออกให้ลิงก์สั้นและไม่ติดข้อมูลผู้แชร์) */
const TRACKING = /^(utm_.+|fbclid|gclid|igsh|igshid|mibextid|si|_r|_t|is_from_webapp|sender_device|sender_web_id|share_app_id|share_link_id|locale|ref|refsrc|__cft__.*|__tn__|h|xmt|rdid|share_url|sfnsn|_rdr)$/i;
/** แพลตฟอร์มที่ยอมรับ http (เว็บร้านหลายแห่งยังไม่มี https) */
const HTTP_OK = new Set(["website", "other"]);

/** แกะลิงก์ที่ถูกห่อ + ตัดพารามิเตอร์ติดตาม ; คืน URL ใหม่ */
export function cleanUrl(u: URL): URL {
  let cur = u;
  for (let i = 0; i < 3; i++) {
    const r = REDIRECTS.find((x) => x.host.test(cur.hostname.toLowerCase()));
    const inner = r ? cur.searchParams.get(r.param) : null;
    if (!inner || !/^https?:\/\//i.test(inner)) break;
    try { cur = new URL(inner); } catch { break; }
  }
  const out = new URL(cur.toString());
  for (const k of [...out.searchParams.keys()]) if (TRACKING.test(k)) out.searchParams.delete(k);
  out.hash = "";
  return out;
}

/** ตรวจ + แปลงลิงก์ : คืน { url } หรือ { error } */
export function checkLink(k: string, raw: string): { url: string } | { error: string } {
  const p = platformOf(k);
  const v = raw.trim();
  if (!v) return { error: "กรุณาใส่ลิงก์" };
  const fromId = p.normalize?.(v);
  const s = fromId ?? (/^https?:\/\//i.test(v) ? v : `https://${v}`);
  let u: URL;
  try { u = cleanUrl(new URL(s)); } catch { return { error: "รูปแบบลิงก์ไม่ถูกต้อง" }; }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && HTTP_OK.has(p.k))) return { error: "ต้องเป็นลิงก์ https เท่านั้น" };
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (p.hosts.length && !p.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return { error: `ลิงก์ ${p.t} ต้องเป็นโดเมน ${p.hosts.slice(0, 3).join(" / ")}` };
  return { url: u.toString() };
}

/** ข้อความชื่อช่องทาง (ใช้ทั้งหน้าจอและข้อความแชร์) */
export const linkTitle = (k: string, label: string | null | undefined) => (k === "other" ? label || "อื่นๆ" : platformOf(k).t) + (k !== "other" && label ? ` · ${label}` : "");
/** ลิงก์ที่อ่านง่ายในข้อความแชร์ (ตัด https:// และ www.) */
export const prettyUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");