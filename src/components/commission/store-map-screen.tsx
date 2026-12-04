"use client";
/* =============================================================
   แผนที่ร้าน (/app/map) — จุดร้านบนแผนที่จังหวัดของไทย (SVG ไม่ใช้ library)
   - สีจุด: โมเดลร้าน / Area ที่ดูแล / % เป้ายอดสินค้า / % เป้างานบริการ (สะสมถึงเดือนที่ครบล่าสุด)
   - โหมด % : ขนาดจุดตามยอดขายจริง
   - ลาก = เลื่อน, ล้อเมาส์/ปุ่ม +/- = ซูม, กดภาค = ซูมไปร้านในภาคนั้น
   - เห็น: Admin ทุกร้าน ; หัวหน้า Area / Area / Coach เฉพาะร้านที่ดูแล (API กรอง)
   ============================================================= */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "./icon";
import { BottomNav } from "./bottom-nav";
import { useSession, useHomeHref } from "@/lib/commission/session";
import { fetchStoreMap, type MapData, type MapStore } from "@/lib/commission/store-map-store";
import { googleMapsDirections, googleMapsPin } from "@/lib/geo/maps-link";
import MAP from "@/lib/geo/thailand-map.json";
import { cn } from "@/lib/utils";

type Mode = "model" | "area" | "product" | "service";
const MODES: { k: Mode; label: string }[] = [
  { k: "model", label: "โมเดลร้าน" },
  { k: "area", label: "Area ที่ดูแล" },
  { k: "product", label: "% เป้าสินค้า" },
  { k: "service", label: "% เป้างานบริการ" },
];
const TH_MONTH = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const AREA_PALETTE = ["#d32029", "#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#9333ea", "#0f766e"];
const NO_AREA = "ไม่มี Area";

const proj = (lat: number, lng: number): [number, number] => [(lng - MAP.lon0) * MAP.k * MAP.s, (MAP.lat1 - lat) * MAP.s];
const PATHS = MAP.provinces.map((p) => ({
  iso: p.iso,
  th: p.th,
  d: p.rings.map((r) => { let s = `M${r[0]} ${r[1]}`; for (let i = 2; i < r.length; i += 2) s += `L${r[i]} ${r[i + 1]}`; return s + "Z"; }).join(""),
}));
const FULL = { x: 0, y: 0, w: MAP.w, h: MAP.h };
type View = typeof FULL;

const modelColor = (m: string | null) => (m?.includes("Housing") ? "#d32029" : m?.includes("SCG") ? "#f59e0b" : "#0ea5e9");
const pctColor = (p: number | null) => (p == null ? "#94a3b8" : p >= 100 ? "#10b981" : p >= 80 ? "#f59e0b" : "#e11d48");
const areaKey = (s: MapStore) => s.areas[0]?.name ?? NO_AREA;
const mb = (n: number) => (Math.abs(n) >= 1e6 ? `฿${(n / 1e6).toFixed(1)} ล.` : `฿${Math.round(n / 1000).toLocaleString("th-TH")}K`);

function fitView(pts: [number, number][]): View {
  if (!pts.length) return FULL;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const minSpan = 24, pad = 10;
  if (x1 - x0 < minSpan) { const c = (x0 + x1) / 2; x0 = c - minSpan / 2; x1 = c + minSpan / 2; }
  if (y1 - y0 < minSpan) { const c = (y0 + y1) / 2; y0 = c - minSpan / 2; y1 = c + minSpan / 2; }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

export function StoreMapScreen() {
  const { session } = useSession();
  const homeHref = useHomeHref();
  const [data, setData] = useState<MapData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("model");
  const [region, setRegion] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [warnOnly, setWarnOnly] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View>(FULL);
  const [box, setBox] = useState({ w: 400, h: 700 });
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(null);

  useEffect(() => {
    let stop = false;
    fetchStoreMap().then((r) => {
      if (stop) return;
      if (r.ok) {
        setData(r);
        // เริ่มที่ขอบเขตร้านที่เห็น (Area ที่ดูแลไม่กี่ร้าน = ซูมเข้าให้เลย ; Admin ≈ ทั้งประเทศ)
        const pts = r.stores.filter((s) => s.lat != null && s.lng != null).map((s) => proj(s.lat!, s.lng!));
        if (pts.length) setView(fitView(pts));
      }
      else setErr(r.status === 403 ? "แผนที่ร้านเปิดให้ Admin / หัวหน้า Area / Area / Coach" : r.error);
    });
    return () => { stop = true; };
  }, []);

  // ขนาดจริงของ SVG -> แปลงพิกเซลเป็นหน่วยแผนที่ (จุดคงขนาดบนจอเวลาซูม)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width || 400, h: e.contentRect.height || 700 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);
  const upp = Math.max(view.w / box.w, view.h / box.h); // หน่วยแผนที่ต่อพิกเซล

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    setView((v) => {
      const w = Math.min(FULL.w * 1.2, Math.max(6, v.w * factor)), h = (v.h / v.w) * w;
      const fx = px ?? 0.5, fy = py ?? 0.5;
      return { x: v.x + (v.w - w) * fx, y: v.y + (v.h - h) * fy, w, h };
    });
  }, []);

  // ล้อเมาส์ซูมรอบตำแหน่งเมาส์ (ต้อง non-passive เพื่อกันหน้าเลื่อน)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY > 0 ? 1.2 : 1 / 1.2, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, data]);

  const stores = useMemo(() => data?.stores ?? [], [data]);
  const isAdmin = !!session?.isAdmin;
  const regions = useMemo(() => [...new Set(stores.map((s) => s.region ?? "ไม่ระบุภาค"))].sort((a, b) => a.localeCompare(b, "th")), [stores]);
  const models = useMemo(() => [...new Set(stores.map((s) => s.model ?? "ไม่ระบุ"))].sort(), [stores]);
  const areaColors = useMemo(() => {
    const names = [...new Set(stores.map(areaKey))].filter((n) => n !== NO_AREA).sort((a, b) => a.localeCompare(b, "th"));
    const m = new Map(names.map((n, i) => [n, AREA_PALETTE[i % AREA_PALETTE.length]]));
    m.set(NO_AREA, "#94a3b8");
    return m;
  }, [stores]);
  const colorOf = useCallback((s: MapStore) => {
    if (mode === "model") return modelColor(s.model);
    if (mode === "area") return areaColors.get(areaKey(s)) ?? "#94a3b8";
    return pctColor((mode === "product" ? s.product : s.service).pct);
  }, [mode, areaColors]);

  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    return stores.filter((s) =>
      (!region || (s.region ?? "ไม่ระบุภาค") === region) &&
      (!model || (s.model ?? "ไม่ระบุ") === model) &&
      (!warnOnly || !!s.warn || s.lat == null) &&
      (!t || s.name.toLowerCase().includes(t) || s.code.includes(t) || (s.province ?? "").includes(t)),
    );
  }, [stores, region, model, warnOnly, q]);
  const visibleSet = useMemo(() => new Set(visible.map((s) => s.code)), [visible]);

  const maxActual = useMemo(() => {
    if (mode !== "product" && mode !== "service") return 1;
    return Math.max(1, ...stores.map((s) => (mode === "product" ? s.product : s.service).actual));
  }, [stores, mode]);
  const radiusPx = (s: MapStore) => {
    if (mode !== "product" && mode !== "service") return 5.5;
    const a = (mode === "product" ? s.product : s.service).actual;
    return 3.5 + 9 * Math.sqrt(Math.max(0, a) / maxActual);
  };

  const dots = useMemo(() => {
    const rows = stores.filter((s) => s.lat != null && s.lng != null).map((s) => ({ s, p: proj(s.lat!, s.lng!) }));
    return rows;
  }, [stores]);

  const pickRegion = (r: string | null) => {
    setRegion(r);
    setSel(null);
    const pts = dots.filter((d) => !r || (d.s.region ?? "ไม่ระบุภาค") === r).map((d) => d.p);
    setView(r ? fitView(pts) : FULL);
  };
  const focusStore = (s: MapStore) => {
    setSel(s.code);
    if (s.lat != null && s.lng != null) {
      const [x, y] = proj(s.lat, s.lng);
      setView((v) => {
        const w = Math.min(v.w, 60), h = (v.h / v.w) * w;
        return { x: x - w / 2, y: y - h / 2, w, h };
      });
    }
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, v: view, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) setDragging(true);
    d.moved = true;
    setView({ ...d.v, x: d.v.x - dx * upp, y: d.v.y - dy * upp });
  };
  const onUp = () => { setDragging(false); setTimeout(() => { drag.current = null; }, 0); };
  const clickDot = (s: MapStore) => { if (drag.current?.moved) return; setSel(s.code); };

  const list = useMemo(() => {
    const out = [...visible];
    if (mode === "product" || mode === "service") {
      const v = (s: MapStore) => (mode === "product" ? s.product : s.service).pct ?? Number.POSITIVE_INFINITY;
      out.sort((a, b) => v(a) - v(b));
    } else if (mode === "area") out.sort((a, b) => areaKey(a).localeCompare(areaKey(b), "th") || a.name.localeCompare(b.name, "th"));
    else out.sort((a, b) => (a.region ?? "").localeCompare(b.region ?? "", "th") || a.name.localeCompare(b.name, "th"));
    return out;
  }, [visible, mode]);

  const selStore = sel ? stores.find((s) => s.code === sel) ?? null : null;
  const warnCount = stores.filter((s) => s.warn || s.lat == null).length;
  const legend = mode === "model"
    ? models.map((m) => ({ c: modelColor(m), t: m }))
    : mode === "area"
      ? [...areaColors.entries()].filter(([n]) => stores.some((s) => areaKey(s) === n)).map(([t, c]) => ({ c, t }))
      : [{ c: pctColor(100), t: "≥ 100%" }, { c: pctColor(90), t: "80–99%" }, { c: pctColor(10), t: "< 80%" }, { c: pctColor(null), t: "ไม่มีเป้า" }];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] px-3 pb-24 pt-4 md:px-5">
      <div className="mb-3 flex items-center gap-2">
        <Link href={homeHref} aria-label="กลับ" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm"><Icon name="arrow_back" /></Link>
        <div className="min-w-0">
          <h1 className="text-[18px] font-bold text-slate-900">แผนที่ร้าน</h1>
          {data && (
            <p className="text-[11.5px] text-slate-500">
              {stores.length} ร้าน · มีพิกัด {dots.length} · ยอดสะสม {TH_MONTH[1]}–{TH_MONTH[data.range.months]} {data.range.year + 543}
            </p>
          )}
        </div>
      </div>

      {err && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{err}</p>}
      {!data && !err && <p className="py-16 text-center text-[13px] text-slate-400">กำลังโหลด…</p>}

      {data && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm">
              {MODES.map((m) => (
                <button key={m.k} onClick={() => setMode(m.k)}
                  className={cn("rounded-lg px-3 py-1.5 text-[12px] font-bold transition", mode === m.k ? "bg-[#d32029] text-white" : "text-slate-600 hover:bg-slate-50")}>
                  {m.label}
                </button>
              ))}
            </div>
            {models.length > 1 && (
              <select value={model ?? ""} onChange={(e) => setModel(e.target.value || null)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-700 shadow-sm">
                <option value="">ทุกโมเดล</option>
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            )}
            {isAdmin && warnCount > 0 && (
              <button onClick={() => setWarnOnly((v) => !v)}
                className={cn("flex items-center gap-1 rounded-xl border px-3 py-2 text-[12px] font-bold shadow-sm transition", warnOnly ? "border-amber-400 bg-amber-100 text-amber-900" : "border-amber-200 bg-amber-50 text-amber-800")}>
                <Icon name="warning" style={{ fontSize: 16 }} />ควรตรวจหมุด {warnCount}
              </button>
            )}
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {[null, ...regions].map((r) => (
              <button key={r ?? "all"} onClick={() => pickRegion(r)}
                className={cn("rounded-full border px-3 py-1 text-[11.5px] font-bold transition-all hover:-translate-y-0.5", region === r ? "border-[#d32029] bg-red-50 text-[#d32029]" : "border-slate-200 bg-white text-slate-600")}>
                {r ?? "ทั้งประเทศ"}
              </button>
            ))}
          </div>

          <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-100 bg-sky-50/40 shadow-sm">
              <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className="block w-full touch-none select-none"
                style={{ height: "min(78vh, 760px)", cursor: dragging ? "grabbing" : "grab" }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
                <g>
                  {PATHS.map((p) => (
                    <path key={p.iso} d={p.d} fill="#ffffff" stroke="#cbd5e1" strokeWidth={0.8} vectorEffect="non-scaling-stroke">
                      <title>{p.th}</title>
                    </path>
                  ))}
                </g>
                <g>
                  {[...dots]
                    .sort((a, b) => radiusPx(b.s) - radiusPx(a.s) || (a.s.code === sel ? 1 : b.s.code === sel ? -1 : 0))
                    .map(({ s, p }) => {
                      const on = visibleSet.has(s.code);
                      const r = radiusPx(s) * upp;
                      return (
                        <g key={s.code} onClick={() => clickDot(s)} className="cursor-pointer" opacity={on ? 1 : 0.18}>
                          {s.code === sel && <circle cx={p[0]} cy={p[1]} r={r + 4 * upp} fill="none" stroke="#0f172a" strokeWidth={2 * upp} />}
                          <circle cx={p[0]} cy={p[1]} r={r} fill={colorOf(s)} fillOpacity={0.85} stroke="#fff" strokeWidth={1.2 * upp} />
                          {isAdmin && s.warn && on && <circle cx={p[0] + r * 0.8} cy={p[1] - r * 0.8} r={2.4 * upp} fill="#f59e0b" stroke="#fff" strokeWidth={0.8 * upp} />}
                          <title>{`${s.name} (${s.code})`}</title>
                        </g>
                      );
                    })}
                </g>
              </svg>
              <div className="absolute right-2 top-2 flex flex-col gap-1">
                {[
                  { i: "add", f: () => zoomAt(1 / 1.5), t: "ซูมเข้า" },
                  { i: "remove", f: () => zoomAt(1.5), t: "ซูมออก" },
                  { i: "fit_screen", f: () => { setView(FULL); setRegion(null); }, t: "ทั้งประเทศ" },
                ].map((b) => (
                  <button key={b.i} onClick={b.f} title={b.t} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white/90 text-slate-700 shadow-sm backdrop-blur-md active:scale-95">
                    <Icon name={b.i} style={{ fontSize: 20 }} />
                  </button>
                ))}
              </div>
              <div className="absolute bottom-2 left-2 max-w-[70%] rounded-xl border border-slate-200 bg-white/90 px-2.5 py-1.5 shadow-sm backdrop-blur-md">
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {legend.map((l) => (
                    <span key={l.t} className="flex items-center gap-1 text-[10.5px] font-semibold text-slate-600">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: l.c }} />{l.t}
                    </span>
                  ))}
                </div>
                {(mode === "product" || mode === "service") && <p className="mt-0.5 text-[10px] text-slate-400">ขนาดจุด = ยอดขายจริงสะสม</p>}
              </div>
              <p className="absolute bottom-1 right-2 text-[9px] text-slate-400">เส้นเขตจังหวัด {MAP.attribution}</p>
            </section>

            <aside className="min-w-0 space-y-3">
              {selStore && <StoreCard s={selStore} admin={isAdmin} onClose={() => setSel(null)} />}
              <div className="rounded-2xl border border-slate-100 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-2.5">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นชื่อร้าน / รหัส / จังหวัด"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] outline-none focus:border-red-300" />
                </div>
                <ul className="max-h-[60vh] divide-y divide-slate-50 overflow-y-auto">
                  {list.map((s) => {
                    const m = mode === "product" ? s.product : mode === "service" ? s.service : null;
                    return (
                      <li key={s.code}>
                        <button onClick={() => focusStore(s)} className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left transition hover:bg-slate-50", sel === s.code && "bg-red-50/60")}>
                          <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorOf(s) }} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-slate-800">{s.name}</span>
                            <span className="block truncate text-[10.5px] text-slate-500">
                              {s.province ?? "–"} · {mode === "area" ? areaKey(s) : s.model ?? "–"}
                              {s.lat == null && " · ไม่มีพิกัด"}
                            </span>
                          </span>
                          {m && <span className="shrink-0 text-[12px] font-bold" style={{ color: pctColor(m.pct) }}>{m.pct == null ? "–" : `${m.pct.toFixed(0)}%`}</span>}
                          {isAdmin && s.warn && <Icon name="warning" className="shrink-0 text-amber-500" style={{ fontSize: 16 }} />}
                        </button>
                      </li>
                    );
                  })}
                  {list.length === 0 && <li className="px-3 py-8 text-center text-[12px] text-slate-400">ไม่พบร้าน</li>}
                </ul>
              </div>
            </aside>
          </div>
        </>
      )}
      <BottomNav active={session?.isArea ? "areaHome" : "home"} />
    </div>
  );
}

function Metric({ label, m }: { label: string; m: MapStore["product"] }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2.5 py-2">
      <p className="text-[10.5px] text-slate-500">{label}</p>
      <p className="text-[14px] font-bold" style={{ color: pctColor(m.pct) }}>{m.pct == null ? "ไม่มีเป้า" : `${m.pct.toFixed(1)}%`}</p>
      <p className="text-[10.5px] text-slate-500">{mb(m.actual)} / {m.target ? mb(m.target) : "–"}</p>
    </div>
  );
}

function StoreCard({ s, admin, onClose }: { s: MapStore; admin: boolean; onClose: () => void }) {
  const has = s.lat != null && s.lng != null;
  return (
    <section className="rounded-2xl border border-red-100 bg-white p-3.5 shadow-sm">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold leading-tight text-slate-900">{s.name}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{s.code} · {s.model ?? "–"} · {s.region ?? "–"}</p>
        </div>
        <button onClick={onClose} aria-label="ปิด" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500"><Icon name="close" style={{ fontSize: 16 }} /></button>
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-600">{s.address ?? "ยังไม่มีที่อยู่"}</p>
      {admin && s.warn && <p className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900">ควรตรวจหมุด: {s.warn}</p>}
      <p className="mt-1.5 text-[11px] text-slate-500">
        Area: {s.areas.map((a) => a.name).join(", ") || "–"} · Coach: {s.coaches.map((a) => a.name).join(", ") || "–"}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Metric label="ยอดสินค้า เทียบเป้า" m={s.product} />
        <Metric label="งานบริการ เทียบเป้า" m={s.service} />
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        {has ? (
          <>
            <a href={googleMapsPin(s.lat!, s.lng!)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 py-2 text-[11.5px] font-bold text-slate-700 active:scale-95">
              <Icon name="map" style={{ fontSize: 16 }} />Maps
            </a>
            <a href={googleMapsDirections(s.lat!, s.lng!)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1 rounded-xl bg-[#d32029] py-2 text-[11.5px] font-bold text-white active:scale-95">
              <Icon name="directions" style={{ fontSize: 16 }} />นำทาง
            </a>
          </>
        ) : (
          <span className="col-span-2 flex items-center justify-center rounded-xl bg-slate-50 text-[11px] text-slate-400">ยังไม่มีพิกัด</span>
        )}
        <Link href={`/app/store/${s.code}`} className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 py-2 text-[11.5px] font-bold text-slate-700 active:scale-95">
          <Icon name="storefront" style={{ fontSize: 16 }} />{admin ? "แก้หมุด" : "ดูร้าน"}
        </Link>
      </div>
    </section>
  );
}
