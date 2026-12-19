// ทดสอบ flow บัญชีแอป: SE ขอ -> SSS/ทีมโย/Admin เปิด User -> SE เปิดดูรหัสครั้งเดียว -> Incentive review
import { cookieFor } from "./_qp-api-test.mjs";
const BASE = process.env.QP_BASE ?? "http://localhost:3000";
const call = async (ck, path, method = "GET", body) => {
  const r = await fetch(BASE + path, { method, headers: { cookie: ck, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => null) };
};
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, ok ? "" : JSON.stringify(x)); };
const se = await cookieFor("test.se@retail-comm.local");
const area = await cookieFor("test.area@retail-comm.local");
const admin = await cookieFor("kantinkn@scg.com");

const me = await call(se, "/api/app-accounts");
t("SE GET checklist", me.s === 200 && me.j?.ok, me);
const rep = me.j?.rep?.rep_code;
console.log("rep", rep, "apps", me.j?.items?.map?.((a) => `${a.key}:${a.status}`).join(","));
const keys = (me.j?.items ?? []).filter((a) => a.status === "none").map((a) => a.key);
const rq = await call(se, "/api/app-accounts", "POST", { action: "request", repCode: rep, keys });
t("SE request", rq.s === 200 && rq.j?.ok, rq);
const aq = await call(area, "/api/app-accounts/queue");
t("Area queue 403", aq.s === 403, aq);
const q = await call(admin, "/api/app-accounts/queue");
t("Admin queue", q.s === 200 && q.j?.ok, q);
console.log("sss pool", q.j?.teams?.sss?.pool?.length, "yo open", q.j?.teams?.yo?.open?.length, "admin open", q.j?.teams?.admin?.open?.length);
const mineRep = (e) => e.repCode === rep;
t("in sss pool", q.j?.teams?.sss?.pool?.some(mineRep), q.j?.teams?.sss);
// admin claim blocked? (admin uses assign) -> assign to self if people exist
const done = [];
for (const team of ["admin", "yo", "sss"]) {
  const e = (team === "sss" ? q.j?.teams?.sss?.pool : q.j?.teams?.[team]?.open)?.find(mineRep);
  for (const a of e?.apps ?? []) { const r = await call(admin, "/api/app-accounts/queue", "POST", { action: "done", repCode: rep, key: a.key, username: "tst_" + a.key, secret: a.key === "crm" ? "Temp#123" : "", comment: "ทดสอบ" }); done.push([a.key, r.s, r.j?.error]); }
}
console.log("done", JSON.stringify(done));
t("owners done ok", done.every((d) => d[1] === 200), done);
const me2 = await call(se, "/api/app-accounts");
const crm = me2.j?.items?.find((a) => a.key === "crm");
console.log("crm", JSON.stringify(crm));
const rv = await call(se, "/api/app-accounts", "POST", { action: "reveal", key: "crm" });
t("reveal 1", rv.s === 200 && rv.j?.text === "Temp#123", rv);
const rv2 = await call(se, "/api/app-accounts", "POST", { action: "reveal", key: "crm" });
t("reveal 2 blocked", !(rv2.s === 200 && rv2.j?.text), rv2);
const rv3 = await call(area, "/api/app-accounts", "POST", { action: "reveal", key: "crm" });
t("other reveal blocked", !(rv3.s === 200 && rv3.j?.text), rv3);

const sub = await call(se, "/api/app-accounts", "POST", { action: "reg_submit", done: { sign: true, bank: true, idaddr: true, taxaddr: true }, idCopy: true, passbook: true });
t("reg_submit", sub.s === 200 && sub.j?.ok, sub);
const q2 = await call(admin, "/api/app-accounts/queue");
t("in review", q2.j?.teams?.sss?.review?.some(mineRep), q2.j?.teams?.sss?.review);
const bad = await call(admin, "/api/app-accounts/queue", "POST", { action: "review", repCode: rep, decisions: { sign: { v: "bad", c: "ลายเซ็นไม่ชัด" }, bank: { v: "ok", c: "" }, idaddr: { v: "ok", c: "" }, taxaddr: { v: "ok", c: "" } } });
t("review fix", bad.s === 200, bad);
const sub2 = await call(se, "/api/app-accounts", "POST", { action: "reg_submit", done: { sign: true, bank: true, idaddr: true, taxaddr: true }, idCopy: true, passbook: true });
t("resubmit", sub2.s === 200, sub2);
const ok = await call(admin, "/api/app-accounts/queue", "POST", { action: "review", repCode: rep, decisions: { sign: { v: "ok", c: "" } } });
t("approve", ok.s === 200, ok);
const me3 = await call(se, "/api/app-accounts");
t("stage approved", me3.j?.reg?.stage === "approved", me3.j?.reg);
console.log("pass", pass, "fail", fail);
