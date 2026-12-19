/* ทะเบียนบัญชีแอปของพนักงาน — ตรรกะฝั่ง server (ใช้ service role ; RLS ไม่มี policy)
   - เก็บถาวรเฉพาะ username ; ข้อความรหัสชั่วคราวเข้ารหัส AES-256-GCM ดูได้ครั้งเดียว หมดอายุ 48 ชม.
   - ทีม SSS = ระบบกดรับงาน (คนแรกที่กดได้งาน, atomic) ; ทีมโย/Admin = ทีมเดียวกันทำได้ทุกคน */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { canAccessDealer, type AuthContext } from "@/lib/supabase/auth-context";
import { pushToUser } from "@/lib/server/push";
import { emailUsers, type MailContent, type MailTone } from "@/lib/server/email";

type Sb = ReturnType<typeof createServiceClient>;
export type TeamKey = "admin" | "yo" | "sss";
export type AppStatus = "none" | "req" | "done" | "na" | "close" | "closed";
export interface AppDef { k: string; t: string; s: string; i: string; team: TeamKey; url: string }
export const APP_CATALOG: AppDef[] = [
  { k: "rc", t: "Retail Comm", s: "แอปนี้ · ผลงาน เครื่องมือ ฟอร์มต่างๆ", i: "storefront", team: "admin", url: "https://retail-comm.vercel.app/" },
  { k: "crm", t: "CRM", s: "Lead / Opportunity", i: "contacts", team: "yo", url: "https://scglhs.outsystemsenterprise.com/SCGLHSCRM/" },
  { k: "rudy", t: "Rudy", s: "โครงการหลังคา / ใบเสนอราคา", i: "roofing", team: "yo", url: "https://roof.merudy.com/" },
  { k: "speedy", t: "Speedy", s: "ใบเสนอราคา Speedy", i: "request_quote", team: "yo", url: "https://speedyquotation.scg.com/v3/login" },
  { k: "rsd", t: "Roof Smart Design", s: "ประมาณการ / ออกแบบหลังคา", i: "architecture", team: "yo", url: "https://smartdesign-reg.com/account/login" },
  { k: "script", t: "App Script", s: "แจ้งขีดแนวอะเส / สำรวจ / ไฟล์งาน", i: "description", team: "admin", url: "https://script.google.com/a/macros/q-chang.com/s/AKfycbwfaBfAEQEKJ3U-ngeXcLwLcLgj90OoVBvJ92P5e-WFTCiB8CR3PJycRWSSOEjVgShf/exec" },
  { k: "qcb", t: "Q-Chang จองสำรวจ", s: "business.q-chang.com", i: "event_available", team: "sss", url: "https://business.q-chang.com/login" },
  { k: "qcp", t: "Q-Chang เช็คสถานะงาน", s: "partner-portal.q-chang.com", i: "home_repair_service", team: "sss", url: "https://partner-portal.q-chang.com/login" },
];
export const appOf = (k: string) => APP_CATALOG.find((a) => a.k === k);
export const SSS_APPS = ["qcb", "qcp"];
export const TEAM_TH: Record<TeamKey, string> = { admin: "Admin", yo: "ทีมโย", sss: "ทีม SSS" };
/** แอปที่ต้องมีตามตำแหน่ง (sale_reps.position) : SE / Area / Coach = ครบ ; ตำแหน่งอื่น = Retail Comm อย่างเดียว */
const ALL_KEYS = APP_CATALOG.map((a) => a.k);
export function templateFor(position: string | null | undefined): string[] {
  return position === "se" || position === "area_mng" || position === "coach" ? ALL_KEYS : ["rc"];
}
/** ขั้นลงทะเบียนข้อมูลรับค่า Incentive ใน BA Portal : เฉพาะ SE */
export const needsIncentiveReg = (position: string | null | undefined) => position === "se";
export const REG_ITEMS = [
  { k: "sign", t: "ลายเซ็น" },
  { k: "bank", t: "ข้อมูลบัญชีธนาคาร" },
  { k: "idaddr", t: "ที่อยู่ตามบัตรประชาชน" },
  { k: "taxaddr", t: "ที่อยู่ที่รับเอกสารหัก ณ ที่จ่าย" },
] as const;
export type RegKey = (typeof REG_ITEMS)[number]["k"];
export interface RegItem { done: boolean; verdict?: "ok" | "bad"; comment?: string }
export type RegStage = "todo" | "review" | "fix" | "approved";

/* ---------- เข้ารหัสข้อความชั่วคราว ---------- */
function key(): Buffer {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");
  return createHmac("sha256", "rc-app-secret-v1").update(base).digest();
}
export function encryptSecret(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function decryptSecret(raw: string): string | null {
  try {
    const [iv, tag, enc] = raw.split(".").map((s) => Buffer.from(s, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
export const SECRET_TTL_MS = 48 * 3600 * 1000;

/* ---------- สิทธิ์ ---------- */
export interface Owner { teams: TeamKey[]; nick: string | null; isAdmin: boolean }
/** ผู้ดูแลแอป: admin = ทุกทีม ; ผู้ใช้ที่อยู่ใน app_owners = ทีมของตน ; อื่นๆ = ไม่ใช่ผู้ดูแล */
export async function ownerOf(sb: Sb, ctx: AuthContext): Promise<Owner | null> {
  if (ctx.role === "admin") return { teams: ["admin", "yo", "sss"], nick: "Admin", isAdmin: true };
  const { data } = await sb.from("app_owners").select("team, nick").eq("user_id", ctx.userId).eq("active", true);
  if (!data?.length) return null;
  return { teams: data.map((r) => r.team as TeamKey), nick: (data[0].nick as string | null) ?? null, isAdmin: false };
}
export interface RepInfo { rep_code: string; name: string; nickname: string | null; position: string | null; dealer_code: string | null; dealer_name: string | null; is_active: boolean | null }
export async function repInfo(sb: Sb, repCode: string): Promise<RepInfo | null> {
  const { data } = await sb.from("sale_reps").select("rep_code, name, nickname, position, dealer_code, dealer_name, is_active").eq("rep_code", repCode).maybeSingle();
  return (data as RepInfo | null) ?? null;
}
/** ดูเช็คลิสต์ของพนักงานคนนี้ได้ไหม : ตัวเอง / admin / Area-Coach-ร้านค้าที่ดูแลร้านนั้น */
export function canViewRep(ctx: AuthContext, rep: RepInfo): boolean {
  if (ctx.role === "admin") return true;
  if (ctx.role === "sales") return ctx.repCode === rep.rep_code;
  return !!rep.dealer_code && ["area", "coach", "re", "area_head", "dealer"].includes(ctx.role) && canAccessDealer(ctx, rep.dealer_code);
}
/** ขอเปิด User ให้พนักงานได้ไหม : admin / Area-Coach ของร้าน / SE เอง */
export const canRequestFor = canViewRep;

/* ---------- บันทึก + แจ้งเตือน ---------- */
export async function addLog(sb: Sb, repCode: string, appKey: string | null, ctx: { userId: string } | null, actor: string, kind: string, text: string) {
  await sb.from("app_account_log").insert({ rep_code: repCode, app_key: appKey, actor_id: ctx?.userId ?? null, actor_name: actor, kind, text });
}
/** สีของอีเมลตามเรื่อง : ค้าง/ส่งกลับแก้ = เหลือง ; เปิด User แล้ว/ผ่าน = เขียว ; ที่เหลือ = ฟ้า */
export const mailToneOf = (title: string): MailTone => (/ค้าง|ส่งกลับ|ต้องแก้|เกิน|ขอปิด/.test(title) ? "warn" : /เปิด User ให้คุณแล้ว|ผ่านการตรวจ/.test(title) ? "ok" : "info");
/** อีเมลแจ้งเตือนบัญชีแอป : ไม่ใส่ User / รหัส / Comment / ข้อมูลส่วนตัว มีแต่หัวข้อกับลิงก์เข้าแอป ; ปิดเองเมื่อไม่ได้ตั้ง EMAIL_ENABLED */
export function accountMail(title: string, body: string, url: string): MailContent {
  return { subject: title, badge: "บัญชีแอปของพนักงาน", tone: mailToneOf(title), title, lead: body, flow: "บัญชีแอป", cta: { label: "เปิดในแอป", url }, note: "รายละเอียด User / รหัสชั่วคราวดูได้ในแอปเท่านั้น (ไม่ส่งทางอีเมล)" };
}
/** isTest = เรื่องของข้อมูลทดสอบ -> ส่งเฉพาะบัญชีทดสอบ (profiles.is_test) ไม่ถึงคนจริง แม้คนจริงเป็นผู้รับงานหรือเป็นเจ้าของ rep_code */
async function push(sb: Sb, ids: (string | null | undefined)[], title: string, body: string, url: string, isTest = false) {
  let list = [...new Set(ids.filter((x): x is string => !!x))];
  if (isTest && list.length) {
    const { data } = await sb.from("profiles").select("id").in("id", list).eq("is_test", true);
    const ok = new Set((data ?? []).map((r) => r.id as string));
    list = list.filter((x) => ok.has(x));
  }
  if (!list.length) return;
  await Promise.all(list.map((u) => pushToUser(sb, u, { title, body, url, tag: `${url}#${title}` }).catch(() => 0)));
  await emailUsers(sb, list, accountMail(title, body, url), [], isTest).catch(() => 0);
}
export async function ownerIds(sb: Sb, team: TeamKey): Promise<string[]> {
  const ids: string[] = [];
  const { data } = await sb.from("app_owners").select("user_id").eq("team", team).eq("active", true);
  ids.push(...(data ?? []).map((r) => r.user_id as string));
  if (team === "admin") {
    const { data: ad } = await sb.from("profiles").select("id").eq("role", "admin").eq("status", "approved").eq("is_test", false);
    ids.push(...(ad ?? []).map((r) => r.id as string));
  }
  return ids;
}
export async function repUserIds(sb: Sb, repCode: string): Promise<string[]> {
  const { data } = await sb.from("profiles").select("id").eq("rep_code", repCode).eq("role", "sales").eq("status", "approved");
  return (data ?? []).map((r) => r.id as string);
}
/** isTest = คำขอจากบัญชีทดสอบ -> ไม่แจ้งผู้ดูแลจริง (กันกระดิ่ง/Push ของคนจริงโดนคำขอทดสอบ) */
/** isTest = คำขอจากข้อมูลทดสอบ -> ไม่แจ้งผู้ดูแลจริง (ผู้ดูแลทุกคนเป็นบัญชีจริง) */
export const notifyTeam = async (sb: Sb, team: TeamKey, title: string, body: string, url = "/app/accounts/queue", isTest = false) => {
  if (isTest) return;
  await push(sb, await ownerIds(sb, team), title, body, url);
};
export const notifyRep = async (sb: Sb, repCode: string, title: string, body: string, url = "/app/accounts", isTest = false) => push(sb, await repUserIds(sb, repCode), title, body, url, isTest);
export const notifyUsers = push;
/** พนักงานคนนี้มีข้อมูลบัญชีแอปที่เป็นข้อมูลทดสอบหรือไม่ (ใช้ตัดสินว่าแจ้งเตือนคนจริงได้ไหม) */
export async function isTestRep(sb: Sb, repCode: string): Promise<boolean> {
  const { data } = await sb.from("app_accounts").select("id").eq("rep_code", repCode).eq("is_test", true).limit(1);
  if (data?.length) return true;
  const { data: g } = await sb.from("app_incentive_reg").select("rep_code").eq("rep_code", repCode).eq("is_test", true).limit(1);
  return !!g?.length;
}

/* ---------- เช็คลิสต์ ---------- */
export interface ChecklistItem {
  key: string; name: string; sub: string; icon: string; url: string; team: TeamKey; status: AppStatus;
  username: string | null; comment: string | null; requestedAt: string | null; doneAt: string | null; days: number;
  claimedBy: string | null; secret: "none" | "ready" | "viewed" | "expired";
}
export interface RegView { stage: RegStage; round: number; items: Record<RegKey, RegItem>; idCopy: boolean; passbook: boolean; approvedAt: string | null; history: string[] }
const emptyItems = (): Record<RegKey, RegItem> => ({ sign: { done: false }, bank: { done: false }, idaddr: { done: false }, taxaddr: { done: false } });
const daysSince = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0);
export async function loadChecklist(sb: Sb, rep: RepInfo): Promise<{ rep: RepInfo; items: ChecklistItem[]; reg: RegView | null }> {
  const tpl = templateFor(rep.position);
  const [{ data: rows }, { data: reg }] = await Promise.all([
    sb.from("app_accounts").select("id, app_key, status, username, comment, requested_at, done_at, claimed_by").eq("rep_code", rep.rep_code),
    sb.from("app_incentive_reg").select("stage, round, items, id_copy, passbook, approved_at, history").eq("rep_code", rep.rep_code).maybeSingle(),
  ]);
  const ids = (rows ?? []).map((r) => r.id as number);
  const { data: secs } = ids.length ? await sb.from("app_account_secrets").select("account_id, expires_at, viewed_at").in("account_id", ids) : { data: [] as { account_id: number; expires_at: string; viewed_at: string | null }[] };
  const secBy = new Map((secs ?? []).map((s) => [s.account_id as number, s]));
  const rowBy = new Map((rows ?? []).map((r) => [r.app_key as string, r]));
  const items: ChecklistItem[] = APP_CATALOG.map((a) => {
    const inTpl = tpl.includes(a.k);
    const r = rowBy.get(a.k);
    // rc = สร้างอัตโนมัติ : ถ้ามีบัญชีอยู่แล้วถือว่ามี User (ชื่อผู้ใช้ = รหัสพนักงาน)
    const status: AppStatus = a.k === "rc" && inTpl ? "done" : !inTpl ? "na" : ((r?.status as AppStatus | undefined) ?? "none");
    const s = r ? secBy.get(r.id as number) : undefined;
    const secret: ChecklistItem["secret"] = !s ? "none" : s.viewed_at ? "viewed" : new Date(s.expires_at).getTime() < Date.now() ? "expired" : "ready";
    return {
      key: a.k, name: a.t, sub: a.s, icon: a.i, url: a.url, team: a.team, status,
      username: a.k === "rc" && inTpl ? rep.rep_code : ((r?.username as string | null) ?? null),
      comment: (r?.comment as string | null) ?? null, requestedAt: (r?.requested_at as string | null) ?? null, doneAt: (r?.done_at as string | null) ?? null,
      days: status === "req" ? daysSince((r?.requested_at as string | null) ?? null) : 0, claimedBy: (r?.claimed_by as string | null) ?? null, secret,
    };
  });
  const regView: RegView | null = needsIncentiveReg(rep.position) && reg
    ? { stage: reg.stage as RegStage, round: reg.round as number, items: { ...emptyItems(), ...((reg.items as Record<RegKey, RegItem>) ?? {}) }, idCopy: !!reg.id_copy, passbook: !!reg.passbook, approvedAt: (reg.approved_at as string | null) ?? null, history: (reg.history as string[]) ?? [] }
    : null;
  return { rep, items, reg: regView };
}
export { emptyItems };

/** สร้างคำขอเปิด User ให้พนักงาน (ข้ามแอปที่มีคำขอ/มี User อยู่แล้ว ; ไม่รับ rc) + บันทึกประวัติ + แจ้งทีมผู้ดูแล — คืนรหัสแอปที่ขอจริง */
export async function requestApps(sb: Sb, rep: RepInfo, keys: string[], actor: { userId: string; name: string; isTest: boolean }): Promise<string[]> {
  const tpl = templateFor(rep.position);
  const valid = [...new Set(keys)].filter((k) => k !== "rc" && tpl.includes(k) && appOf(k));
  if (!valid.length) return [];
  const { data: ex } = await sb.from("app_accounts").select("app_key, status").eq("rep_code", rep.rep_code).in("app_key", valid);
  const busy = new Set((ex ?? []).filter((r) => ["req", "done", "close"].includes(r.status as string)).map((r) => r.app_key as string));
  const todo = valid.filter((k) => !busy.has(k));
  if (!todo.length) return [];
  const now = new Date().toISOString();
  const rows = todo.map((k) => ({ rep_code: rep.rep_code, app_key: k, status: "req", requested_at: now, requested_by: actor.userId, requested_by_name: actor.name, claimed_by: null, claimed_at: null, username: null, comment: null, done_at: null, done_by: null, closed_at: null, is_test: actor.isTest, updated_at: now }));
  const { error } = await sb.from("app_accounts").upsert(rows, { onConflict: "rep_code,app_key" });
  if (error) throw new Error(error.message);
  await addLog(sb, rep.rep_code, null, { userId: actor.userId }, actor.name, "request", `ขอเปิด User: ${todo.map((k) => appOf(k)!.t).join(", ")}`);
  const teams = [...new Set(todo.map((k) => appOf(k)!.team))] as TeamKey[];
  await Promise.all(teams.map((t) => {
    const mine = todo.filter((k) => appOf(k)!.team === t).map((k) => appOf(k)!.t).join(" · ");
    return notifyTeam(sb, t, `ขอเปิด User: ${rep.nickname ?? rep.name}`, `${mine}${t === "sss" ? " · ใครกดรับก่อนได้งาน" : ""}`, "/app/accounts/queue", actor.isTest);
  }));
  return todo;
}

/**
 * พนักงานพักงาน/ย้ายร้าน -> สร้างงาน "ปิด User" ให้ทีมเจ้าของแอป (เฉพาะแอปที่เปิดแล้ว ไม่รวม Retail Comm)
 * คำขอที่ยังไม่ได้เปิด (req) ถูกยกเลิก (na) ; คืนจำนวนแอปที่ต้องปิด
 */
export async function offboardApps(sb: Sb, rep: RepInfo, reason: string, actor: { userId: string; name: string }): Promise<number> {
  const now = new Date().toISOString();
  const { data: rows } = await sb.from("app_accounts").select("id, app_key, status, is_test").eq("rep_code", rep.rep_code).in("status", ["done", "req"]).neq("app_key", "rc");
  const toClose = (rows ?? []).filter((r) => r.status === "done");
  const toCancel = (rows ?? []).filter((r) => r.status === "req");
  if (toCancel.length) await sb.from("app_accounts").update({ status: "na", claimed_by: null, claimed_at: null, updated_at: now }).in("id", toCancel.map((r) => r.id as number));
  if (toClose.length) await sb.from("app_accounts").update({ status: "close", closed_at: now, updated_at: now }).in("id", toClose.map((r) => r.id as number));
  if (!toClose.length && !toCancel.length) return 0;
  await addLog(sb, rep.rep_code, null, { userId: actor.userId }, actor.name, "offboard", `${reason}: ปิด User ${toClose.map((r) => appOf(r.app_key as string)?.t).filter(Boolean).join(", ") || "-"}${toCancel.length ? ` · ยกเลิกคำขอที่ยังไม่เปิด ${toCancel.length}` : ""}`);
  const teams = [...new Set(toClose.map((r) => appOf(r.app_key as string)?.team).filter((t): t is TeamKey => !!t))];
  const test = toClose.every((r) => r.is_test);
  await Promise.all(teams.map((t) => notifyTeam(sb, t, `ขอปิด User: ${rep.nickname ?? rep.name}`, `${reason} · ${toClose.filter((r) => appOf(r.app_key as string)?.team === t).map((r) => appOf(r.app_key as string)!.t).join(" · ")}`, "/app/accounts/queue", test)));
  return toClose.length;
}

/** พนักงานกลับมาทำงาน: งานปิด User ที่ยังไม่ได้ปิดจริง (close) กลับเป็นมี User (done) */
export async function reactivateApps(sb: Sb, rep: RepInfo, actor: { userId: string; name: string }): Promise<number> {
  const { data } = await sb.from("app_accounts").update({ status: "done", closed_at: null, updated_at: new Date().toISOString() }).eq("rep_code", rep.rep_code).eq("status", "close").select("id");
  if (data?.length) await addLog(sb, rep.rep_code, null, { userId: actor.userId }, actor.name, "reactivate", "กลับมาทำงาน: ยกเลิกงานปิด User ที่ยังไม่ดำเนินการ");
  return data?.length ?? 0;
}