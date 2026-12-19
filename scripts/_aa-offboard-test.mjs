import { cookieFor } from "./_qp-api-test.mjs";
const B = "http://localhost:3000";
const call = async (ck, path, method = "GET", body) => { const r = await fetch(B + path, { method, headers: { cookie: ck, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
let pass = 0, fail = 0; const t = (n, ok, x) => { ok ? pass++ : fail++; console.log(ok ? "PASS" : "FAIL", n, ok ? "" : JSON.stringify(x)); };
const se = await cookieFor("test.se@retail-comm.local"), admin = await cookieFor("kantinkn@scg.com");
const rep = "SR0067";
const rq = await call(se, "/api/app-accounts", "POST", { action: "request", repCode: rep, keys: ["crm", "rudy", "qcb"] }); t("request", rq.s === 200, rq);
const d1 = await call(admin, "/api/app-accounts/queue", "POST", { action: "done", repCode: rep, key: "crm", username: "tst_crm" }); t("done crm", d1.s === 200, d1);
const d2 = await call(admin, "/api/app-accounts/queue", "POST", { action: "done", repCode: rep, key: "qcb", username: "tst_qcb" }); t("done qcb", d2.s === 200, d2);
// rudy ยังเป็น req -> ควรถูกยกเลิก
const off = await call(admin, "/api/employees/admin", "PATCH", { repCode: rep, isActive: false }); t("deactivate", off.s === 200 && off.j?.closeTasks === 2, off);
const c1 = await call(admin, "/api/app-accounts?rep=" + rep); const st = Object.fromEntries(c1.j.items.map((i) => [i.key, i.status]));
t("crm/qcb close, rudy na", st.crm === "close" && st.qcb === "close" && st.rudy === "na", st);
const on = await call(admin, "/api/employees/admin", "PATCH", { repCode: rep, isActive: true }); t("reactivate", on.s === 200, on);
const c2 = await call(admin, "/api/app-accounts?rep=" + rep); const st2 = Object.fromEntries(c2.j.items.map((i) => [i.key, i.status]));
t("crm/qcb back to done", st2.crm === "done" && st2.qcb === "done", st2);
const off2 = await call(admin, "/api/employees/admin", "PATCH", { repCode: rep, isActive: false }); t("deactivate again", off2.j?.closeTasks === 2, off2);
const on2 = await call(admin, "/api/employees/admin", "PATCH", { repCode: rep, isActive: true }); t("restore active", on2.s === 200, on2);
console.log("pass", pass, "fail", fail);
