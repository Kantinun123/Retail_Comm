import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/supabase/auth-context";
import { createServiceClient } from "@/lib/supabase/service";
import { ITEM_BY_ID, SIDE_OF, closesOn, type EvalRole } from "@/lib/commission/store-audit-items";
import { todayTH } from "@/lib/commission/store-audit-items";
import { computeScore, ensureSubmission, isClosed, loadAnswers, periodOf, prevPeriod, sideOf, storeEmps, validateSubmit, validPeriod, visibility } from "@/lib/server/store-audit";

/**
 * ประเมินร้านค้า 2027
 * GET ?dealer&period -> ข้อมูลร้าน/พนักงาน/คำตอบที่ผู้ใช้มีสิทธิ์เห็น + คะแนน (ถ้าเปิดให้เห็น)
 * PUT { dealer, period, source: dealer|area, action: save|submit|reopen, answers?, emps? }
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const dealer = sp.get("dealer") ?? ctx.dealerCode ?? "";
  const period = sp.get("period") ?? periodOf();
  if (!dealer || !validPeriod(period)) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  const sb = createServiceClient();
  const v = await visibility(sb, ctx, dealer, period);
  if (!v) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const [{ data: d }, emps] = await Promise.all([
    sb.from("dealers").select("code, name, model, region, is_active").eq("code", dealer).maybeSingle(),
    storeEmps(sb, dealer),
  ]);
  if (!d) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const dAns = v.showD && v.dSub ? await loadAnswers(sb, v.dSub.id) : null;
  const aAns = v.showA && v.aSub ? await loadAnswers(sb, v.aSub.id) : null;
  const absent = new Map((aAns?.emps ?? (v.aSub && v.side !== "dealer" ? (await loadAnswers(sb, v.aSub.id)).emps : [])).map((e) => [e.rep_code, e]));
  const score = v.resultsOk ? await computeScore(sb, dealer, period, v.trial) : null;
  // ข้อที่คนนอกพบ (รอแก้ไข) + คำแนะนำข้อพฤติกรรม (เฉพาะ Area/Admin)
  let findings: unknown[] = [];
  let coachNotes: { item: string; comment: string | null }[] = [];
  if (v.side !== "se") {
    await sb.from("sa_findings").update({ status: "expired" }).eq("dealer_code", dealer).eq("period", period).eq("is_trial", v.trial).eq("status", "open").lt("due_on", todayTH());
    const { data: fs } = await sb.from("sa_findings").select("id, item_id, status, due_on, store_note, evidence_at, decided_name, decided_at, decision_note, third_submission_id").eq("dealer_code", dealer).eq("period", period).eq("is_trial", v.trial).order("id");
    const ids = (fs ?? []).map((f) => f.id as number), subIds = [...new Set((fs ?? []).map((f) => f.third_submission_id as number))];
    const { data: ph } = ids.length ? await sb.from("sa_photos").select("id, item_id, submission_id, finding_id").in("submission_id", subIds) : { data: [] as { id: number; item_id: string; submission_id: number; finding_id: number | null }[] };
    findings = (fs ?? []).map((f) => ({ ...f, third_submission_id: undefined, foundPhotos: (ph ?? []).filter((p) => p.submission_id === f.third_submission_id && p.item_id === f.item_id && p.finding_id == null).map((p) => p.id), evidencePhotos: (ph ?? []).filter((p) => p.finding_id === f.id).map((p) => p.id) }));
    if (v.side === "area" || v.side === "admin") {
      const { data: ts } = await sb.from("sa_submissions").select("id").eq("dealer_code", dealer).eq("period", period).eq("is_trial", v.trial).eq("source", "third").eq("status", "submitted");
      const tid = (ts ?? []).map((t) => t.id as number);
      if (tid.length) {
        const { data: fa } = await sb.from("sa_answers").select("item_id, comment").in("submission_id", tid).eq("ans", "f");
        const inF = new Set((fs ?? []).map((f) => f.item_id as string));
        coachNotes = (fa ?? []).filter((a) => !inF.has(a.item_id as string)).map((a) => ({ item: a.item_id as string, comment: (a.comment as string | null) ?? null }));
      }
    }
  }
  // พนักงานขาย (SE) เห็นเฉพาะผลของตัวเอง
  const onlyMe = v.side === "se" ? ctx.repCode : null;
  const filt = <T extends { emp_rep: string }>(rows: T[]) => (onlyMe ? rows.filter((r) => r.emp_rep === onlyMe) : rows);
  return NextResponse.json({
    ok: true,
    mode: v.mode, trial: v.trial, period, closesOn: closesOn(period), closed: v.closed, canPrev: !isClosed(prevPeriod(periodOf())), prevPeriod: prevPeriod(periodOf()),
    side: v.side, me: { userId: ctx.userId },
    dealer: d,
    emps: emps.map((e) => ({ rep: e.rep_code, name: e.name, nickname: e.nickname, photo: e.photo_url, role: e.eval_role, startDate: e.start_date, absent: absent.get(e.rep_code)?.absent ?? false, snapshotRole: absent.get(e.rep_code)?.eval_role ?? null })),
    dealerSub: v.dSub ? { id: v.dSub.id, status: v.dSub.status, by: v.dSub.submitter_name, at: v.dSub.submitted_at, mine: v.dSub.submitted_by === ctx.userId } : null,
    areaSub: v.aSub ? { id: v.aSub.id, status: v.aSub.status, by: v.aSub.submitter_name, role: v.aSub.submitter_role, at: v.aSub.submitted_at, mine: v.aSub.submitted_by === ctx.userId } : null,
    dealerData: dAns && v.side !== "se" ? { answers: dAns.answers, photos: dAns.photos } : null,
    areaData: aAns ? { answers: filt(aAns.answers), photos: filt(aAns.photos) } : null,
    findings, coachNotes,
    score: score && v.side !== "se" ? { total: score.total, storePts: score.storePts, staffPts: score.staffPts, byItem: score.byItem, areaMissing: score.areaMissing, dealerMissing: score.dealerMissing } : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

interface PutBody {
  dealer?: string; period?: string; source?: "dealer" | "area"; action?: "save" | "submit" | "reopen";
  answers?: { item: string; emp?: string; ans?: "p" | "f" | null; comment?: string | null }[];
  emps?: { rep: string; role: EvalRole; absent?: boolean }[];
}

export async function PUT(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as PutBody | null;
  const dealer = b?.dealer ?? "", period = b?.period ?? "", source = b?.source, action = b?.action ?? "save";
  if (!dealer || !validPeriod(period) || (source !== "dealer" && source !== "area")) return NextResponse.json({ ok: false, error: "bad request" }, { status: 400 });
  const sb = createServiceClient();
  const { data: dl } = await sb.from("dealers").select("code").eq("code", dealer).maybeSingle();
  if (!dl) return NextResponse.json({ ok: false, error: "ไม่พบร้าน" }, { status: 404 });
  const side = sideOf(ctx, dealer);
  if (!side) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const r = await ensureSubmission(sb, ctx, side, dealer, period, source);
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  const sub = r.sub;
  if (action === "reopen") {
    if (sub.status === "submitted") await sb.from("sa_submissions").update({ status: "draft", submitted_at: null, updated_at: new Date().toISOString() }).eq("id", sub.id);
    return NextResponse.json({ ok: true, status: "draft" });
  }
  if (sub.status === "submitted") return NextResponse.json({ ok: false, error: "ส่งผลแล้ว กด \"แก้ไขคำตอบ\" ก่อนแก้" }, { status: 409 });

  const valid = await storeEmps(sb, dealer);
  const validRep = new Map(valid.map((e) => [e.rep_code, e]));
  // พนักงาน (เฉพาะ Area/Coach): บันทึกหน้าที่ + สแนปช็อต
  if (source === "area") {
    const incoming = new Map((b?.emps ?? []).filter((e) => validRep.has(e.rep) && ["sale", "est", "both"].includes(e.role)).map((e) => [e.rep, e] as const));
    const rows = valid.map((e) => {
      const i = incoming.get(e.rep_code);
      return { submission_id: sub.id, rep_code: e.rep_code, name: e.name, nickname: e.nickname, eval_role: (i?.role ?? e.eval_role ?? "both") as EvalRole, absent: !!i?.absent };
    });
    if (rows.length) {
      // รักษาค่า absent เดิมถ้าไม่ได้ส่งมา
      if (!b?.emps) {
        const { data: old } = await sb.from("sa_emps").select("rep_code, eval_role, absent").eq("submission_id", sub.id);
        const om = new Map((old ?? []).map((o) => [o.rep_code as string, o]));
        for (const x of rows) { const o = om.get(x.rep_code); if (o) { x.absent = !!o.absent; x.eval_role = o.eval_role as EvalRole; } }
      }
      await sb.from("sa_emps").upsert(rows, { onConflict: "submission_id,rep_code" });
    }
    await sb.from("sa_emps").delete().eq("submission_id", sub.id).not("rep_code", "in", `(${valid.map((e) => `"${e.rep_code}"`).join(",") || '""'})`);
    for (const [rep, i] of incoming) if (validRep.get(rep)?.eval_role !== i.role) await sb.from("sale_reps").update({ eval_role: i.role }).eq("rep_code", rep);
  }
  // คำตอบ
  const up: { submission_id: number; item_id: string; emp_rep: string; ans: string | null; comment: string | null; updated_at: string }[] = [];
  const del: { item: string; emp: string }[] = [];
  for (const a of b?.answers ?? []) {
    const it = ITEM_BY_ID[a.item];
    if (!it) continue;
    const staff = SIDE_OF(it.g) === "staff";
    if (source === "dealer" && staff) continue;
    const emp = staff ? String(a.emp ?? "") : "";
    if (staff && !validRep.has(emp)) continue;
    const comment = a.comment ? String(a.comment).slice(0, 300) : null;
    const ans = a.ans === "p" || a.ans === "f" ? a.ans : null;
    if (!ans && !comment) del.push({ item: a.item, emp }); else up.push({ submission_id: sub.id, item_id: a.item, emp_rep: emp, ans, comment, updated_at: new Date().toISOString() });
  }
  if (up.length) { const { error } = await sb.from("sa_answers").upsert(up, { onConflict: "submission_id,item_id,emp_rep" }); if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 }); }
  for (const x of del) await sb.from("sa_answers").delete().eq("submission_id", sub.id).eq("item_id", x.item).eq("emp_rep", x.emp);
  await sb.from("sa_submissions").update({ updated_at: new Date().toISOString() }).eq("id", sub.id);

  if (action === "submit") {
    const errors = await validateSubmit(sb, sub);
    if (source === "area") {
      const { data: em } = await sb.from("sa_emps").select("rep_code, absent").eq("submission_id", sub.id);
      for (const e of em ?? []) {
        if (e.absent) continue;
        if (!validRep.get(e.rep_code as string)?.eval_role) errors.unshift(`ยังไม่ระบุหน้าที่ของ ${validRep.get(e.rep_code as string)?.nickname ?? e.rep_code}`);
      }
    }
    if (errors.length) return NextResponse.json({ ok: false, error: "ยังกรอกไม่ครบ", errors: errors.slice(0, 30), more: Math.max(0, errors.length - 30) }, { status: 422 });
    await sb.from("sa_submissions").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", sub.id);
    return NextResponse.json({ ok: true, status: "submitted" });
  }
  return NextResponse.json({ ok: true, status: "draft" });
}