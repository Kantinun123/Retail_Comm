/* ส่งอีเมลแจ้งเตือนผ่าน Resend (REST API ไม่ต้องติดตั้ง package)
   env:
   - RESEND_API_KEY   (secret, server เท่านั้น)
   - EMAIL_ENABLED=1  ส่งจริง ; ไม่ตั้ง = ไม่ส่งอะไรเลย (push / กระดิ่งในแอปทำงานตามเดิม)
   - EMAIL_FROM       ค่าเริ่มต้น "Retail Comm <noreply@retail-com.com>" (ต้องเป็นโดเมนที่ยืนยันใน Resend)
   - EMAIL_REDIRECT_TO  (ทดสอบ) ส่งทุกฉบับไปที่อีเมลนี้แทนผู้รับจริง ใส่ผู้รับจริงไว้ในหัวเรื่อง
   - EMAIL_TEST_TO      อีเมลรับแทนบัญชีทดสอบ (is_test) ; ไม่ตั้ง = บัญชีทดสอบไม่ได้รับอีเมล
   หาอีเมลผู้รับ: auth.users.email ; บัญชีที่ใช้ชื่อผู้ใช้ภายใน (@retail-comm.local เช่น พนักงานขาย) -> sale_reps.email ของ rep_code
   ไม่ใส่ข้อมูลอ่อนไหวในอีเมล (เลขบัญชี, เลขผู้เสียภาษี, เบอร์ลูกค้า, ไฟล์แนบ) — มีลิงก์เข้าแอปแทน */
import type { createServiceClient } from "@/lib/supabase/service";

type Sb = ReturnType<typeof createServiceClient>;
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");
/** เหตุผลที่ยังส่งอีเมลไม่ได้ (null = พร้อมส่ง) — ใช้เขียน log โดยไม่พิมพ์ค่า key */
export const emailDisabledReason = () => (clean(process.env.EMAIL_ENABLED) !== "1" ? "EMAIL_ENABLED is not 1" : !clean(process.env.RESEND_API_KEY) ? "RESEND_API_KEY missing" : null);
export const emailEnabled = () => emailDisabledReason() === null;
const FROM = () => clean(process.env.EMAIL_FROM) || "Retail Comm <noreply@retail-com.com>";
const APP_URL = "https://retail-comm.vercel.app";
const INTERNAL = /@retail-comm\.local$/i;
const VALID = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type MailTone = "info" | "ok" | "warn" | "bad";
export interface MailContent {
  subject: string; badge: string; tone: MailTone; title: string; lead: string; flow: string;
  rows?: [string, string][]; box?: { title: string; items: string[] }; cta: { label: string; url: string }; note?: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TONE: Record<MailTone, [string, string]> = { info: ["#e0f2fe", "#0369a1"], ok: ["#d1fae5", "#047857"], warn: ["#fef3c7", "#92400e"], bad: ["#fee2e2", "#b91c1c"] };

/** HTML แบบ inline style (ใช้ได้ทั้ง Outlook / Gmail / มือถือ) ; ตารางกว้างไม่เกิน 600px */
export function renderEmail(m: MailContent): { html: string; text: string } {
  const [bg, fg] = TONE[m.tone];
  const url = m.cta.url.startsWith("http") ? m.cta.url : `${APP_URL}${m.cta.url}`;
  const rows = (m.rows ?? []).map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;color:#64748b;width:130px;vertical-align:top;border-bottom:1px solid #f1f5f9">${esc(k)}</td><td style="padding:8px 0;color:#1e293b;font-weight:600;border-bottom:1px solid #f1f5f9">${esc(v)}</td></tr>`).join("");
  const box = m.box ? `<div style="margin:16px 0;padding:14px 16px;border-radius:12px;background:${m.tone === "bad" ? "#fef2f2" : "#fffbeb"}"><p style="margin:0 0 6px;font-weight:700;color:#1e293b">${esc(m.box.title)}</p><ul style="margin:0;padding-left:20px;color:#334155">${m.box.items.map((i) => `<li style="margin:2px 0">${esc(i)}</li>`).join("")}</ul></div>` : "";
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:Tahoma,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#d32029;padding:16px 24px;color:#ffffff"><span style="font-size:18px;font-weight:700">Retail Comm</span><span style="float:right;font-size:12px;opacity:.9;padding-top:4px">${esc(m.flow)}</span></td></tr>
<tr><td style="padding:24px">
<span style="display:inline-block;padding:3px 12px;border-radius:999px;background:${bg};color:${fg};font-size:12px;font-weight:700">${esc(m.badge)}</span>
<h2 style="margin:14px 0 6px;font-size:20px;color:#0f172a">${esc(m.title)}</h2>
<p style="margin:0 0 12px;color:#475569">${esc(m.lead)}</p>
${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13.5px">${rows}</table>` : ""}
${box}
<p style="margin:20px 0 6px"><a href="${esc(url)}" style="display:inline-block;background:#d32029;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:700">${esc(m.cta.label)}</a></p>
<p style="margin:0;color:#94a3b8;font-size:11.5px">หรือเปิด ${esc(url)} (ต้อง login)</p>
${m.note ? `<p style="margin:12px 0 0;color:#64748b;font-size:12px"><b>หมายเหตุ:</b> ${esc(m.note)}</p>` : ""}
</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;color:#94a3b8;font-size:11.5px">อีเมลนี้ส่งอัตโนมัติจากระบบ Retail Comm ไม่ต้องตอบกลับ · ข้อมูลอ่อนไหว (เลขบัญชี, เลขผู้เสียภาษี, เบอร์ลูกค้า, ไฟล์แนบ) ดูได้ในแอปเท่านั้น</td></tr>
</table></td></tr></table></body></html>`;
  const text = [m.title, m.lead, ...(m.rows ?? []).map(([k, v]) => `${k}: ${v}`), ...(m.box ? [m.box.title, ...m.box.items.map((i) => `- ${i}`)] : []), `${m.cta.label}: ${url}`].join("\n");
  return { html, text };
}

/** user id -> อีเมลที่ส่งได้จริง (null = ไม่มี / ส่งไม่ได้) + is_test */
async function resolveRecipient(sb: Sb, userId: string): Promise<{ email: string | null; isTest: boolean }> {
  const [{ data: u }, { data: p }] = await Promise.all([
    sb.auth.admin.getUserById(userId),
    sb.from("profiles").select("rep_code, is_test, status").eq("id", userId).maybeSingle(),
  ]);
  const isTest = !!p?.is_test;
  if (p?.status && p.status !== "approved") return { email: null, isTest };
  let email = u?.user?.email ?? null;
  if (email && INTERNAL.test(email)) {
    email = null;
    if (p?.rep_code) {
      const { data: r } = await sb.from("sale_reps").select("email").eq("rep_code", p.rep_code).maybeSingle();
      email = (r?.email as string | null)?.trim() || null;
    }
  }
  return { email: email && VALID.test(email) ? email : null, isTest };
}

/** ส่งอีเมลถึงผู้ใช้ในระบบ (user id) + อีเมลเพิ่มเติม (เช่น ผู้ขอที่เป็นบัญชีพนักงานขายส่วนกลาง) ; ไม่ throw (อีเมลพังต้องไม่ทำให้ขั้นตอนงานพัง) */
export async function emailUsers(sb: Sb, userIds: (string | null | undefined)[], mail: MailContent, extraEmails: (string | null | undefined)[] = [], isTestRequest = false): Promise<number> {
  if (!emailEnabled()) {
    // บอกเหตุผลใน log (ไม่พิมพ์ค่า key / อีเมล)
    console.info(`email skipped: ${emailDisabledReason()}`);
    return 0;
  }
  try {
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    const found = await Promise.all(ids.map((id) => resolveRecipient(sb, id)));
    const testTo = clean(process.env.EMAIL_TEST_TO);
    let to = (isTestRequest ? [] : [...found.filter((f) => !f.isTest).map((f) => f.email), ...extraEmails.map((e) => e?.trim() || null)]).filter((e): e is string => !!e && VALID.test(e) && !INTERNAL.test(e));
    // คำขอทดสอบ / บัญชีทดสอบ -> ส่งที่ EMAIL_TEST_TO เท่านั้น (ไม่ส่งถึงคนจริง)
    if ((isTestRequest || found.some((f) => f.isTest)) && testTo) to.push(testTo);
    to = [...new Set(to.map((e) => e.toLowerCase()))];
    if (!to.length) {
      console.info(`email skipped: no deliverable recipient (${ids.length} user(s)${isTestRequest ? ", test request" : ""}${testTo ? "" : ", EMAIL_TEST_TO not set"})`);
      return 0;
    }
    const redirect = clean(process.env.EMAIL_REDIRECT_TO);
    const subject = redirect ? `[ทดสอบ → ${to.join(", ")}] ${mail.subject}` : mail.subject;
    const { html, text } = renderEmail(mail);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${clean(process.env.RESEND_API_KEY)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: redirect ? [redirect] : to, subject, html, text }),
    });
    if (!res.ok) {
      console.error("email send failed", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return 0;
    }
    console.info(`email sent: ${to.length} recipient(s) · ${mail.subject.slice(0, 80)}`);
    return redirect ? 1 : to.length;
  } catch (e) {
    console.error("email send error", e instanceof Error ? e.message : e);
    return 0;
  }
}
