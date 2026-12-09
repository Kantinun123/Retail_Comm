import { Suspense, type ReactNode } from "react";
import { createServiceClient } from "@/lib/supabase/service";
import { BOQ_BUCKET } from "@/lib/server/boq";
/* ลิงก์ดูอย่างเดียวของงาน BOQ สำหรับคนนอกระบบ (ช่าง / ผู้รับเหมา)
   เห็น: เลขงาน ร้าน จังหวัด ความต้องการ จุดที่ทำ รูป/แบบแปลน และไฟล์ BOQ ล่าสุด
   ไม่เห็น: ห้องคุยงาน ชื่อ/เบอร์ลูกค้า งบประมาณ ข้อมูลพนักงาน ; ลิงก์ไฟล์อายุ 1 ชม. */
export const metadata = { title: "ข้อมูลงาน BOQ (ดูอย่างเดียว)", robots: { index: false, follow: false } };

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-[#f7f4f4] px-4 py-6">
      <Suspense fallback={<p className="py-10 text-center text-[13px] text-slate-400">กำลังโหลด…</p>}>
        <ShareView params={params} />
      </Suspense>
    </main>
  );
}

const Box = ({ children }: { children: ReactNode }) => <section className="mb-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">{children}</section>;
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const dateTh = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

async function ShareView({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const gone = (t: string) => <Box><p className="text-center text-[14px] font-bold text-slate-700">{t}</p><p className="mt-1 text-center text-[12px] text-slate-500">ขอลิงก์ใหม่จากพนักงานขายหรือ Area ที่ส่งให้คุณ</p></Box>;
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return gone("ลิงก์ไม่ถูกต้อง");
  const sb = createServiceClient();
  const { data: link } = await sb.from("boq_share_links").select("request_id, expires_at, revoked_at").eq("token", token).maybeSingle();
  if (!link) return gone("ลิงก์ไม่ถูกต้อง");
  if (link.revoked_at) return gone("ลิงก์นี้ถูกยกเลิกแล้ว");
  if (new Date(link.expires_at as string) < new Date()) return gone("ลิงก์นี้หมดอายุแล้ว");
  const id = link.request_id as number;
  const [{ data: r }, { data: pts }, { data: files }, { data: vers }] = await Promise.all([
    sb.from("boq_requests").select("req_no, dealer_code, province, need, job_type, building_type, status").eq("id", id).maybeSingle(),
    sb.from("boq_points").select("no, product_code, length, width, detail").eq("request_id", id).order("no"),
    sb.from("boq_files").select("id, kind, version, name, path, mime").eq("request_id", id).order("id"),
    sb.from("boq_versions").select("v, submitted_at").eq("request_id", id).order("v", { ascending: false }).limit(1),
  ]);
  if (!r) return gone("ไม่พบงานนี้");
  const [{ data: dealer }, { data: prods }] = await Promise.all([
    sb.from("dealers").select("name").eq("code", r.dealer_code as string).maybeSingle(),
    sb.from("boq_products").select("code, name, unit").in("code", (pts ?? []).map((p) => p.product_code as string)),
  ]);
  const prod = new Map((prods ?? []).map((p) => [p.code as string, p]));
  const latest = vers?.[0]?.v as number | undefined;
  const sign = async (path: string, download?: string) => (await sb.storage.from(BOQ_BUCKET).createSignedUrl(path, 3600, download ? { download } : undefined)).data?.signedUrl ?? null;
  const images = await Promise.all((files ?? []).filter((f) => ["photo", "plan"].includes(f.kind as string) && /^image\//.test(String(f.mime ?? ""))).map(async (f) => ({ id: f.id as number, name: f.name as string, url: await sign(f.path as string) })));
  const docs = await Promise.all((files ?? []).filter((f) => (f.kind === "plan" && !/^image\//.test(String(f.mime ?? ""))) || ((f.kind === "boq" || f.kind === "d3") && f.version === latest)).map(async (f) => ({ id: f.id as number, kind: f.kind as string, name: f.name as string, url: await sign(f.path as string, f.name as string) })));

  return (
    <>
      <div className="mb-3">
        <p className="text-[11px] font-bold text-[#d32029]">Retail Comm · BOQ สินค้า DECAAR · ดูอย่างเดียว</p>
        <h1 className="text-[20px] font-bold text-slate-900">{r.req_no as string}</h1>
        <p className="text-[12px] text-slate-500">{(dealer?.name as string | undefined) ?? r.dealer_code}{r.province ? ` · ${r.province}` : ""} · {r.need === "boq_3d" ? "BOQ + 3D" : "BOQ"} · {r.job_type as string} · {r.building_type as string}</p>
        <p className="mt-1 text-[11px] text-slate-400">ลิงก์หมดอายุ {dateTh(link.expires_at as string)}</p>
      </div>
      <Box>
        <h2 className="mb-2 text-[14px] font-bold">จุดที่ทำ ({(pts ?? []).length} จุด)</h2>
        {(pts ?? []).map((p) => {
          const pr = prod.get(p.product_code as string);
          const size = pr?.unit === "area" ? `${fmt(Number(p.width))} × ${fmt(Number(p.length))} ม. = ${fmt(Number(p.width) * Number(p.length))} ตร.ม.` : `${fmt(Number(p.length))} ม.`;
          return (
            <div key={p.no as number} className="mb-1.5 flex gap-3 rounded-xl bg-slate-50 p-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-900 text-[12px] font-bold text-white">{p.no as number}</span>
              <div><p className="text-[12.5px] font-semibold">{(pr?.name as string | undefined) ?? p.product_code}</p><p className="text-[11.5px] text-emerald-700">{size}{p.detail ? ` · ${p.detail}` : ""}</p></div>
            </div>
          );
        })}
      </Box>
      {images.length > 0 && (
        <Box>
          <h2 className="mb-2 text-[14px] font-bold">รูปหน้างาน / แบบแปลน</h2>
          <div className="grid grid-cols-2 gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {images.map((f) => f.url && <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer"><img src={f.url} alt={f.name} className="aspect-square w-full rounded-xl object-cover" /></a>)}
          </div>
        </Box>
      )}
      <Box>
        <h2 className="mb-2 text-[14px] font-bold">ไฟล์ {latest ? `BOQ ล่าสุด (v${latest})` : "แบบ"}</h2>
        {docs.length ? docs.map((f) => f.url && <a key={f.id} href={f.url} className="mb-1.5 block rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] font-semibold text-sky-700">{f.kind === "d3" ? "แบบ 3D · " : f.kind === "boq" ? "BOQ · " : "แบบแปลน · "}{f.name}</a>) : <p className="text-[12px] text-slate-400">ยังไม่มีไฟล์ BOQ</p>}
      </Box>
      <p className="text-center text-[10.5px] text-slate-400">ข้อมูลนี้ส่งให้เพื่อประกอบการทำงานเท่านั้น · ห้ามเผยแพร่ต่อ</p>
    </>
  );
}
