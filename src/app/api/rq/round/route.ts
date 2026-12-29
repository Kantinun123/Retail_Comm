import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { addRqEvent, rqActorName, rqPeople, txt } from "@/lib/server/rq";
import {
  batchWorkbook, checkSizes, coachIdsFor, currentRound, dealerInScope, notifyAdmins, notifyCoaches, notifyRoundOpen, personFor, roundAllowed, roundRoleOf,
  type AnswerRow, type RoundRow, type SizeQty,
} from "@/lib/server/rq-round";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const SHIRT_POS = ["se", "sale_floor"];

export async function GET(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  const sb = createServiceClient();
  const role = roundRoleOf(ctx);
  if (role === "none") return NextResponse.json({ ok: true, role, enabled: false, round: null });
  const enabled = roundAllowed(ctx, role);
  if (!enabled) return NextResponse.json({ ok: true, role, enabled, round: null });
  const url = new URL(req.url);
  const round = await currentRound(sb, ctx.isTest);
  const excel = url.searchParams.get("excel");
  if (excel) {
    if (role !== "admin" || !round) return bad("forbidden", 403);
    const no = Math.floor(Number(excel));
    const { data: b } = await sb.from("rq_round_batches").select("id").eq("round_id", round.id).eq("no", no).maybeSingle();
    if (!b) return bad("ไม่พบรอบสั่งนี้", 404);
    const buf = await batchWorkbook(sb, round, no);
    return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="shirt-order-${round.year}-batch${no}.xlsx"` } });
  }
  const { data: skus } = await sb.from("rq_skus").select("id, grp, size, gender, sort, on_hand, active").like("grp", "เสื้อ%").eq("active", true).order("sort");
  const skuList = (skus ?? []).map((s) => ({ id: s.id as string, grp: s.grp as string, size: s.size as string, gender: (s.gender as string | null) ?? null }));
  if (!round) return NextResponse.json({ ok: true, role, enabled, round: null, skus: skuList });
  const { data: ans } = await sb.from("rq_round_answers").select("*").eq("round_id", round.id);
  const answers = (ans ?? []) as unknown as AnswerRow[];
  const { data: batches } = await sb.from("rq_round_batches").select("no, cut_at").eq("round_id", round.id).order("no");
  const base = { ok: true, role, enabled, round, skus: skuList, batches: batches ?? [] };

  if (role === "se") {
    const me = await personFor(sb, ctx.dealerCode!, ctx.repCode!, ctx.isTest, round.id);
    return NextResponse.json({ ...base, me, answer: answers.find((a) => a.rep_code === ctx.repCode) ?? null });
  }
  if (role === "coach" || role === "area") {
    const codes = ctx.allowedDealerCodes === "all" ? [] : ctx.allowedDealerCodes;
    const { data: dl } = codes.length ? await sb.from("dealers").select("code, name").in("code", codes).eq("is_active", true).order("code") : { data: [] };
    const stores = await Promise.all((dl ?? []).map(async (d) => {
      const people = (await rqPeople(sb, d.code as string, ctx.isTest)).filter((p) => p.canShirt);
      return { code: d.code as string, name: d.name as string, people: people.map((p) => ({ ...p, answer: answers.find((a) => a.rep_code === p.repCode) ?? null })) };
    }));
    return NextResponse.json({ ...base, stores: stores.filter((s) => s.people.length) });
  }
  // admin
  const { data: reps } = await sb.from("sale_reps").select("rep_code, dealer_code, position").eq("is_active", true).not("dealer_code", "is", null);
  const eligible = (reps ?? []).filter((r) => !r.position || SHIRT_POS.includes(r.position as string));
  const { data: dl } = await sb.from("dealers").select("code, name").eq("is_active", true);
  const dn = new Map((dl ?? []).map((d) => [d.code as string, d.name as string]));
  const byStore = new Map<string, { code: string; name: string; total: number; answered: number; approved: number; later: number; skipped: number; ordered: number }>();
  for (const r of eligible) {
    const c = r.dealer_code as string;
    if (!dn.has(c)) continue;
    byStore.set(c, byStore.get(c) ?? { code: c, name: dn.get(c)!, total: 0, answered: 0, approved: 0, later: 0, skipped: 0, ordered: 0 });
    byStore.get(c)!.total++;
  }
  const counts = { answered: 0, approved: 0, later: 0, skipped: 0, ordered: 0, qty: 0 };
  for (const a of answers) {
    const g = a.status === "distributed" ? "ordered" : a.status;
    counts[g]++;
    if (a.status !== "later" && a.status !== "skipped") counts.qty += a.sizes.reduce((s, x) => s + x.qty, 0);
    const s = a.dealer_code ? byStore.get(a.dealer_code) : null;
    if (s) s[g]++;
  }
  const batchInfo = (batches ?? []).map((b) => ({
    no: b.no as number, cutAt: b.cut_at as string,
    people: answers.filter((a) => a.batch_no === b.no).length,
    qty: answers.filter((a) => a.batch_no === b.no).reduce((s, a) => s + a.sizes.reduce((x, y) => x + y.qty, 0), 0),
    distributed: answers.filter((a) => a.batch_no === b.no && a.status === "distributed").length,
  }));
  return NextResponse.json({ ...base, counts, eligible: eligible.length, stores: [...byStore.values()].sort((a, b) => a.code.localeCompare(b.code)), batchInfo });
}

interface Body { action?: string; title?: string; finalCutoff?: string; repCode?: string; dealerCode?: string; sizes?: unknown; note?: string; batchNo?: number }

export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (!ctx) return bad("unauthenticated", 401);
  if (ctx.viewAs) return bad("view_as_readonly", 403);
  const sb = createServiceClient();
  const role = roundRoleOf(ctx);
  if (!roundAllowed(ctx, role)) return bad("forbidden", 403);
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b?.action) return bad("ข้อมูลไม่ถูกต้อง");
  const name = await rqActorName(sb, ctx);
  const done = (extra?: object) => NextResponse.json({ ok: true, ...extra });
  const round = await currentRound(sb, ctx.isTest);

  if (b.action === "open") {
    if (role !== "admin") return bad("forbidden", 403);
    if (round?.status === "open") return bad("มีรอบที่เปิดอยู่แล้ว กรุณาปิดรอบเดิมก่อน");
    const title = txt(b.title, 120) || `รอบสั่งเสื้อโปโล ${new Date().getFullYear()}`;
    const cut = /^\d{4}-\d{2}-\d{2}$/.test(b.finalCutoff ?? "") ? b.finalCutoff! : null;
    const { data, error } = await sb.from("rq_rounds").insert({ title, year: new Date().getFullYear(), is_test: ctx.isTest, final_cutoff: cut, created_by: ctx.userId }).select("*").single();
    if (error || !data) return bad(error?.message ?? "เปิดรอบไม่สำเร็จ", 500);
    await notifyRoundOpen(sb, data as unknown as RoundRow);
    return done({ id: data.id });
  }
  if (!round) return bad("ยังไม่มีรอบสั่งเสื้อ");

  // ---------- Admin ----------
  if (role === "admin") {
    if (b.action === "close") { await sb.from("rq_rounds").update({ status: "closed" }).eq("id", round.id); return done(); }
    if (b.action === "reopen") { await sb.from("rq_rounds").update({ status: "open" }).eq("id", round.id); return done(); }
    if (b.action === "cutoff") {
      const cut = /^\d{4}-\d{2}-\d{2}$/.test(b.finalCutoff ?? "") ? b.finalCutoff! : null;
      await sb.from("rq_rounds").update({ final_cutoff: cut }).eq("id", round.id); return done();
    }
    if (b.action === "cut") {
      const { data: ap } = await sb.from("rq_round_answers").select("id, dealer_code").eq("round_id", round.id).eq("status", "approved");
      if (!ap?.length) return bad("ยังไม่มีรายการที่โค้ชอนุมัติ");
      const { data: last } = await sb.from("rq_round_batches").select("no").eq("round_id", round.id).order("no", { ascending: false }).limit(1).maybeSingle();
      const no = ((last?.no as number | undefined) ?? 0) + 1;
      const { error } = await sb.from("rq_round_batches").insert({ round_id: round.id, no, cut_by: ctx.userId });
      if (error) return bad(error.message, 500);
      await sb.from("rq_round_answers").update({ status: "ordered", batch_no: no }).in("id", ap.map((x) => x.id as number)).eq("status", "approved");
      await notifyCoaches(sb, [...new Set(ap.map((x) => x.dealer_code as string).filter(Boolean))], ctx.isTest, "ตัดรอบสั่งเสื้อแล้ว", `รอบที่ ${no} · ${ap.length} คนของคุณอยู่ในรอบนี้`);
      return done({ no, people: ap.length });
    }
    if (b.action === "distribute") {
      const no = Math.floor(Number(b.batchNo));
      const { data: ans } = await sb.from("rq_round_answers").select("*").eq("round_id", round.id).eq("batch_no", no).eq("status", "ordered").is("request_id", null);
      const rows = (ans ?? []) as unknown as AnswerRow[];
      if (!rows.length) return bad("ไม่มีรายการรอสร้างใบจัดส่งในรอบนี้");
      const byDealer = new Map<string, AnswerRow[]>();
      for (const r of rows) byDealer.set(r.dealer_code ?? "", [...(byDealer.get(r.dealer_code ?? "") ?? []), r]);
      let made = 0;
      for (const [dealer, list] of byDealer) {
        if (!dealer) continue;
        const { data: d } = await sb.from("dealers").select("code, name").eq("code", dealer).maybeSingle();
        const coachId = (await coachIdsFor(sb, [dealer], ctx.isTest))[0] ?? ctx.userId;
        const { data: cp } = await sb.from("profiles").select("full_name").eq("id", coachId).maybeSingle();
        const { data: no2 } = await sb.rpc("rq_next_no");
        if (!no2) return bad("ออกเลขที่ใบเบิกไม่สำเร็จ", 500);
        const { data: created, error } = await sb.from("rq_requests").insert({
          req_no: no2 as string, kind: "shirt", status: "pending_admin", is_test: ctx.isTest, requester_id: coachId, requester_name: (cp?.full_name as string | null) ?? name,
          dealer_code: dealer, store_label: d ? `${d.code} ${d.name}` : dealer, purpose: `รอบสั่งเสื้อประจำปี ${round.year} (รอบที่ ${no})`, ship_method: "รับเอง",
        }).select("id").single();
        if (error || !created) return bad(error?.message ?? "สร้างใบจัดส่งไม่สำเร็จ", 500);
        const lines = list.flatMap((r) => r.sizes.map((s) => ({ request_id: created.id as number, sku_id: s.sku, qty: s.qty, rep_code: r.rep_code, who_name: r.nickname ? `${r.name} (${r.nickname})` : r.name })));
        const { error: le } = await sb.from("rq_lines").insert(lines);
        if (le) { await sb.from("rq_requests").delete().eq("id", created.id as number); return bad(le.message, 500); }
        await sb.from("rq_round_answers").update({ status: "distributed", request_id: created.id as number }).in("id", list.map((r) => r.id));
        await addRqEvent(sb, created.id as number, ctx, name, "created", `Admin สร้างใบจัดส่งจากรอบสั่งเสื้อประจำปี (รอบที่ ${no}) · ${list.length} คน · ไม่ต้องอนุมัติ`, "ok");
        made++;
      }
      await notifyCoaches(sb, [...byDealer.keys()].filter(Boolean), ctx.isTest, "เสื้อรอบสั่งประจำปีพร้อมจัดส่ง", `รอบที่ ${no} · ติดตามที่ เบิกอุปกรณ์`);
      return done({ made });
    }
    return bad("ไม่รู้จักคำสั่ง");
  }

  // ---------- SE / โค้ช : ตอบไซส์ ----------
  const { data: skus } = await sb.from("rq_skus").select("id, grp, active").like("grp", "เสื้อ%");
  const okSku = new Set((skus ?? []).filter((s) => s.active).map((s) => s.id as string));
  const skuOk = (s: string) => okSku.has(s);
  const upsert = async (rep: string, dealer: string, sizes: SizeQty[], byCoach: boolean, p: { name: string; nickname: string | null }) => {
    const { data: ex } = await sb.from("rq_round_answers").select("id, status").eq("round_id", round.id).eq("rep_code", rep).maybeSingle();
    if (ex && ["approved", "ordered", "distributed"].includes(ex.status as string)) return "ล็อกแล้ว (โค้ชอนุมัติหรือตัดรอบไปแล้ว) แก้ไขไม่ได้";
    const row = { round_id: round.id, rep_code: rep, dealer_code: dealer, name: p.name, nickname: p.nickname, sizes, status: "answered", note: null, answered_by: ctx.userId, answered_by_coach: byCoach, answered_at: new Date().toISOString(), decided_by: null, decided_at: null };
    const { error } = ex ? await sb.from("rq_round_answers").update(row).eq("id", ex.id as number) : await sb.from("rq_round_answers").insert(row);
    return error ? error.message : null;
  };
  if (b.action === "answer" || b.action === "withdraw") {
    if (role !== "se") return bad("forbidden", 403);
    if (round.status !== "open") return bad("รอบนี้ปิดรับแล้ว");
    if (b.action === "withdraw") {
      const { data: ex } = await sb.from("rq_round_answers").select("id, status").eq("round_id", round.id).eq("rep_code", ctx.repCode!).maybeSingle();
      if (!ex || ex.status !== "answered") return bad("ยกเลิกไม่ได้");
      await sb.from("rq_round_answers").delete().eq("id", ex.id as number);
      return done();
    }
    const p = await personFor(sb, ctx.dealerCode!, ctx.repCode!, ctx.isTest, round.id);
    if (!p || !p.canShirt) return bad("บัญชีนี้ไม่อยู่ในกลุ่มที่ได้โควตาเสื้อ");
    const cs = checkSizes(b.sizes, p, skuOk);
    if (!cs.ok) return bad(cs.error);
    const err = await upsert(ctx.repCode!, ctx.dealerCode!, cs.sizes, false, p);
    if (err) return bad(err, 409);
    await notifyCoaches(sb, [ctx.dealerCode!], ctx.isTest, "พนักงานตอบไซส์เสื้อแล้ว", `${p.name} · รออนุมัติในรอบสั่งเสื้อ`);
    return done();
  }
  if (role !== "coach") return bad("forbidden", 403);
  const dealer = txt(b.dealerCode, 20), rep = txt(b.repCode, 30);
  if (!dealer || !dealerInScope(ctx, dealer)) return bad("ร้านนี้ไม่ได้อยู่ในร้านที่คุณดูแล", 403);
  if (b.action === "approve_all") {
    const { data: list } = await sb.from("rq_round_answers").select("id, sizes").eq("round_id", round.id).eq("dealer_code", dealer).eq("status", "answered");
    const ids = (list ?? []).filter((x) => ((x.sizes as SizeQty[]) ?? []).length).map((x) => x.id as number);
    if (ids.length) await sb.from("rq_round_answers").update({ status: "approved", decided_by: ctx.userId, decided_at: new Date().toISOString() }).in("id", ids);
    await notifyAdmins(sb, ctx.isTest, "โค้ชอนุมัติไซส์เสื้อ", `${ids.length} คน · พร้อมตัดรอบสั่ง`);
    return done({ n: ids.length });
  }
  if (!rep) return bad("ไม่พบพนักงานคนนี้ในร้าน");
  const people = await rqPeople(sb, dealer, ctx.isTest);
  const person = people.find((x) => x.repCode === rep && x.canShirt);
  if (!person) return bad("ไม่พบพนักงานคนนี้ในร้าน");
  if (round.status !== "open" && b.action !== "approve") return bad("รอบนี้ปิดรับแล้ว");
  const { data: cur } = await sb.from("rq_round_answers").select("id, status, sizes").eq("round_id", round.id).eq("rep_code", rep).maybeSingle();
  const locked = !!cur && ["ordered", "distributed"].includes(cur.status as string);
  if (locked) return bad("ตัดรอบสั่งไปแล้ว แก้ไขไม่ได้", 409);

  if (b.action === "answer_for") {
    const p = (await personFor(sb, dealer, rep, ctx.isTest, round.id))!;
    const cs = checkSizes(b.sizes, p, skuOk);
    if (!cs.ok) return bad(cs.error);
    const err = await upsert(rep, dealer, cs.sizes, true, person);
    return err ? bad(err, 409) : done();
  }
  if (b.action === "approve") {
    if (!cur || !["answered", "later", "skipped"].includes(cur.status as string) || !((cur.sizes as SizeQty[]) ?? []).length) return bad("ยังไม่มีไซส์ที่ตอบไว้ให้อนุมัติ");
    await sb.from("rq_round_answers").update({ status: "approved", note: null, decided_by: ctx.userId, decided_at: new Date().toISOString() }).eq("id", cur.id as number);
    return done();
  }
  if (b.action === "later" || b.action === "skip") {
    const note = txt(b.note, 300);
    if (!note) return bad("กรุณาระบุเหตุผล");
    const st = b.action === "later" ? "later" : "skipped";
    const row = { status: st, note, decided_by: ctx.userId, decided_at: new Date().toISOString() };
    const { error } = cur ? await sb.from("rq_round_answers").update(row).eq("id", cur.id as number)
      : await sb.from("rq_round_answers").insert({ ...row, round_id: round.id, rep_code: rep, dealer_code: dealer, name: person.name, nickname: person.nickname, sizes: [], answered_by: ctx.userId, answered_by_coach: true });
    return error ? bad(error.message, 500) : done();
  }
  return bad("ไม่รู้จักคำสั่ง");
}
