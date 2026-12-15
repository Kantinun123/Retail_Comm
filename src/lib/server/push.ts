import webpush from "web-push";
import type { createServiceClient } from "@/lib/supabase/service";

/* ส่งแจ้งเตือนเด้งบนมือถือ (Web Push) ให้ผู้ใช้ — อุปกรณ์ที่หมดอายุ (404/410) ลบทิ้งอัตโนมัติ */

type Sb = ReturnType<typeof createServiceClient>;

let configured = false;
/** เหตุผลที่ตั้งค่า push ไม่ได้ (ข้อความจาก web-push ไม่มีค่าคีย์) — ใช้แสดงใน cron dry-run */
export let pushConfigError: string | null = null;

// ค่าที่วางใน Vercel อาจติดช่องว่าง/ขึ้นบรรทัด/เครื่องหมายคำพูดมา -> ตัดออกก่อนใช้
const envClean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "").trim();

export function pushConfigured(): boolean {
  if (configured) return true;
  const pub = envClean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = envClean(process.env.VAPID_PRIVATE_KEY);
  if (!pub || !priv) {
    pushConfigError = `missing ${!pub ? "NEXT_PUBLIC_VAPID_PUBLIC_KEY" : ""}${!pub && !priv ? " + " : ""}${!priv ? "VAPID_PRIVATE_KEY" : ""}`;
    return false;
  }
  try {
    // subject ต้องเป็น mailto: หรือ https: — ถ้าใส่มาแค่อีเมล เติม mailto: ให้
    // ค่าไม่ใช่อีเมล/URL (เช่นวางข้อความอธิบายมาผิด) -> ใช้ URL ของแอปแทน (subject เป็นแค่ช่องทางติดต่อ ไม่กระทบการส่ง)
    const subjRaw = envClean(process.env.VAPID_SUBJECT);
    const email = subjRaw.replace(/^mailto:/i, "").trim();
    const subject = /^https:\/\/\S+$/i.test(subjRaw)
      ? subjRaw
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ? `mailto:${email}`
        : "https://retail-comm.vercel.app";
    webpush.setVapidDetails(subject, pub, priv);
  } catch (e) {
    // คีย์/subject ผิดรูปแบบ: ไม่ให้ทั้ง route พัง (500) แค่ถือว่ายังส่งไม่ได้
    pushConfigError = e instanceof Error ? e.message : "invalid VAPID config";
    return false;
  }
  pushConfigError = null;
  configured = true;
  return true;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

/** แท็กที่รวมเป็นรายการเดียวในกระดิ่ง ถ้ายังไม่อ่าน (ข้อความในห้องคุยงานเดียวกัน) */
const MERGE_TAG = /^boq-chat-/;
/** บันทึกลงกล่องแจ้งเตือนในแอป (กระดิ่ง) — ไม่ให้การส่ง push พังถ้าบันทึกไม่ได้ */
export async function saveNotification(sb: Sb, userId: string, msg: PushMessage) {
  if (msg.tag === "test") return; // ข้อความทดสอบตอนเปิด push
  try {
    if (msg.tag && MERGE_TAG.test(msg.tag)) {
      const { data: old } = await sb.from("user_notifications").select("id, n").eq("user_id", userId).eq("tag", msg.tag).is("read_at", null).order("id", { ascending: false }).limit(1).maybeSingle();
      if (old) {
        const n = (old.n as number) + 1;
        await sb.from("user_notifications").update({ n, title: msg.title.replace(/^ข้อความใหม่/, `${n} ข้อความใหม่`), body: msg.body, url: msg.url, created_at: new Date().toISOString() }).eq("id", old.id);
        return;
      }
    }
    await sb.from("user_notifications").insert({ user_id: userId, title: msg.title.slice(0, 200), body: msg.body?.slice(0, 500) ?? null, url: msg.url, tag: msg.tag ?? null });
  } catch {
    /* ignore */
  }
}
/** ส่งให้ทุกอุปกรณ์ของผู้ใช้ + บันทึกลงกระดิ่งในแอปเสมอ ; คืนจำนวนอุปกรณ์ที่ส่งสำเร็จ */
export async function pushToUser(sb: Sb, userId: string, msg: PushMessage): Promise<number> {
  await saveNotification(sb, userId, msg);
  if (!pushConfigured()) return 0;
  // จำนวนที่ยังไม่อ่าน แนบไปกับ push เพื่อให้ไอคอนแอปแสดงตัวเลข (Badging API)
  let unread: number | undefined;
  try {
    const { count } = await sb.from("user_notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null);
    unread = count ?? undefined;
  } catch { /* ไม่มีตัวเลขก็ส่ง push ได้ */ }
  const payload = JSON.stringify({ ...msg, unread });
  const { data: subs } = await sb.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        payload,
        { TTL: 12 * 3600 }
      );
      sent++;
      await sb.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_subscriptions").delete().eq("id", s.id);
    }
  }
  return sent;
}
