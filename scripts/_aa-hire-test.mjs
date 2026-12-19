import { cookieFor } from "./_qp-api-test.mjs";
const B = "http://localhost:3000";
const call = async (ck, path, method = "GET", body) => { const r = await fetch(B + path, { method, headers: { cookie: ck, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
const area = await cookieFor("test.area@retail-comm.local"), admin = await cookieFor("kantinkn@scg.com");
const payload = { name: "ทดสอบ แอปบัญชี", nickname: "ทดสอบAA", position: "se", level: null, phone: "0800000000", email: "test.aa@example.com", lineId: null, birthDate: null, startDate: null, education: null, major: null, notes: "ทดสอบ" };
const c = await call(area, "/api/employee-requests", "POST", { dealerCode: "5100895", payload, appKeys: ["crm", "qcb", "qcp", "bogus"] });
console.log("create", c.s, JSON.stringify(c.j));
const list = await call(area, "/api/employee-requests?status=pending");
const mine = list.j?.requests?.find((r) => r.id === c.j?.id);
console.log("keys", JSON.stringify(mine?.appKeys));
const ap = await call(admin, "/api/admin/employee-requests", "POST", { id: c.j.id, action: "approve" });
console.log("approve", ap.s, JSON.stringify(ap.j));
const ck = await call(admin, "/app" === "" ? "" : "/api/app-accounts?rep=" + ap.j?.repCode);
console.log("items", ck.j?.items?.filter((i) => i.status !== "na").map((i) => i.key + ":" + i.status).join(","));
console.log("REP", ap.j?.repCode, "REQ", c.j?.id);

