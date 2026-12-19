import { cookieFor } from "./_qp-api-test.mjs";
const B = "http://localhost:3000";
const get = async (ck) => { const r = await fetch(B + "/api/app-accounts/office", { headers: { cookie: ck } }); return { s: r.status, j: await r.json().catch(() => null) }; };
let pass = 0, fail = 0; const t = (n, ok, x) => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, ok ? "" : JSON.stringify(x)); };
const se = await cookieFor("test.se@retail-comm.local"), area = await cookieFor("test.area@retail-comm.local"), admin = await cookieFor("kantinkn@scg.com"), jus = await cookieFor("kittilam@scg.com"), yo = await cookieFor("gunkanip@scg.com");
t("SE 403", (await get(se)).s === 403); t("Area 403", (await get(area)).s === 403);
t("no cookie 401", (await get("")).s === 401);
const a = await get(admin); t("admin 200 emps[]", a.s === 200 && Array.isArray(a.j.emps), a);
const j = await get(jus); t("sss owner 200", j.s === 200 && Array.isArray(j.j.emps), j);
const y = await get(yo); t("yo owner 200", y.s === 200, y);
t("no secrets in payload", !JSON.stringify(a.j).match(/username|password|comment|phone|email/i), a.j);
// ข้อมูลทดสอบ: SE ขอ -> บัญชีทดสอบไม่เห็นในออฟฟิศของ admin จริง
const rq = await fetch(B + "/api/app-accounts", { method: "POST", headers: { cookie: se, "content-type": "application/json" }, body: JSON.stringify({ action: "request", repCode: "SR0067", keys: ["crm", "qcb"] }) }); t("SE request", rq.status === 200);
const a2 = await get(admin); t("admin office hides test rows", !a2.j.emps.some((e) => e.id === "SR0067"), a2.j.emps.map((e) => e.id));
console.log("pass", pass, "fail", fail);
