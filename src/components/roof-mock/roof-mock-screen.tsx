"use client";

import { useMemo, useRef, useState } from "react";

/* ---------- ชนิดข้อมูล ---------- */
type V3 = [number, number, number];
type RoofType = "gable" | "hip" | "shed";
type Material = "metal" | "tile";
type Face = { pts: V3[]; kind: "wall" | "roof"; hue: number; sat: number; lum: number };
type Seg = { a: V3; b: V3; color: string };

type Params = {
  type: RoofType;
  length: number; // ด้านยาว (ม.)
  width: number; // ด้านกว้าง (ม.)
  angle: number; // องศาความลาดชัน
  overhang: number; // ชายคายื่น (ม.)
  wallH: number; // ความสูงผนังถึงใต้ชายคา (ม.)
  purlin: number; // ระยะแป ตามแนวลาด (ม.)
  material: Material;
  waste: number; // เผื่อเศษ %
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

const TYPE_LABEL: Record<RoofType, string> = {
  gable: "ทรงจั่ว",
  hip: "ทรงปั้นหยา",
  shed: "ทรงเพิงแหงน",
};

/* ตัวอย่างสมมติ ยังไม่ได้อ่านจากแบบจริง */
const SAMPLE: Params = {
  type: "gable",
  length: 12,
  width: 9,
  angle: 30,
  overhang: 0.8,
  wallH: 6.4,
  purlin: 0.9,
  material: "metal",
  waste: 8,
};

const METAL_COVER = 0.76; // หน้ากว้างใช้งานต่อแผ่น (ม.) ค่าสมมติ
const TILE_PER_SQM = 10; // แผ่นต่อ ตร.ม. ค่าสมมติ
const CAP_LEN = 0.9; // ความยาวครอบสันต่อชิ้น (ม.) ค่าสมมติ

/* ---------- คำนวณรูปทรง + ปริมาณ ---------- */
function build(p0: Params) {
  const L0 = clamp(p0.length, 3, 40);
  const W0 = clamp(p0.width, 3, 40);
  const L = Math.max(L0, W0);
  const W = Math.min(L0, W0);
  const a = clamp(p0.angle, 5, 60);
  const o = clamp(p0.overhang, 0, 2);
  const H = clamp(p0.wallH, 2.5, 12);
  const s = clamp(p0.purlin, 0.5, 1.5);
  const waste = clamp(p0.waste, 0, 20);

  const t = Math.tan((a * Math.PI) / 180);
  const c = Math.cos((a * Math.PI) / 180);
  const Lo = L + 2 * o;
  const Wo = W + 2 * o;
  const hx = Lo / 2;
  const hy = Wo / 2;

  const faces: Face[] = [];
  const lines: Seg[] = [];

  // ผนัง
  const wallHue = 35;
  const w = (pts: V3[]) => faces.push({ pts, kind: "wall", hue: wallHue, sat: 12, lum: 82 });
  const bx = L / 2;
  const by = W / 2;
  w([[-bx, -by, 0], [bx, -by, 0], [bx, -by, H], [-bx, -by, H]]);
  w([[-bx, by, 0], [bx, by, 0], [bx, by, H], [-bx, by, H]]);
  w([[-bx, -by, 0], [-bx, by, 0], [-bx, by, H], [-bx, -by, H]]);
  w([[bx, -by, 0], [bx, by, 0], [bx, by, H], [bx, -by, H]]);

  const roof = (pts: V3[]) => faces.push({ pts, kind: "roof", hue: 8, sat: 55, lum: 48 });
  let rise = 0;
  let sl = 0; // ความยาวตามแนวลาด
  let area = 0;
  let ridge = 0;
  let hips = 0;
  let eave = 0;
  let rake = 0;
  let planes = 0;

  if (p0.type === "gable") {
    const run = hy;
    rise = run * t;
    sl = run / c;
    area = 2 * Lo * sl;
    ridge = Lo;
    eave = 2 * Lo;
    rake = 4 * sl;
    planes = 2;
    const z1 = H + rise;
    roof([[-hx, -hy, H], [hx, -hy, H], [hx, 0, z1], [-hx, 0, z1]]);
    roof([[-hx, hy, H], [hx, hy, H], [hx, 0, z1], [-hx, 0, z1]]);
    // หน้าจั่ว (ผนังสามเหลี่ยม)
    faces.push({ pts: [[-hx, -hy, H], [-hx, hy, H], [-hx, 0, z1]], kind: "wall", hue: wallHue, sat: 12, lum: 78 });
    faces.push({ pts: [[hx, -hy, H], [hx, hy, H], [hx, 0, z1]], kind: "wall", hue: wallHue, sat: 12, lum: 78 });
    lines.push({ a: [-hx, 0, z1], b: [hx, 0, z1], color: "#dc2626" });
  } else if (p0.type === "hip") {
    const run = hy;
    rise = run * t;
    sl = run / c;
    const r = (Lo - Wo) / 2;
    area = (Lo * Wo) / c;
    ridge = Lo - Wo;
    hips = 4 * Math.sqrt(2 * run * run + rise * rise);
    eave = 2 * (Lo + Wo);
    planes = 4;
    const z1 = H + rise;
    roof([[-hx, -hy, H], [hx, -hy, H], [r, 0, z1], [-r, 0, z1]]);
    roof([[-hx, hy, H], [hx, hy, H], [r, 0, z1], [-r, 0, z1]]);
    roof([[-hx, -hy, H], [-hx, hy, H], [-r, 0, z1]]);
    roof([[hx, -hy, H], [hx, hy, H], [r, 0, z1]]);
    if (ridge > 0.01) lines.push({ a: [-r, 0, z1], b: [r, 0, z1], color: "#dc2626" });
    for (const [sx, sy, ex] of [[-hx, -hy, -r], [-hx, hy, -r], [hx, -hy, r], [hx, hy, r]] as const) {
      lines.push({ a: [sx, sy, H], b: [ex, 0, z1], color: "#ea580c" });
    }
  } else {
    const run = Wo;
    rise = run * t;
    sl = run / c;
    area = Lo * sl;
    ridge = Lo;
    eave = Lo;
    rake = 2 * sl;
    planes = 1;
    const z1 = H + rise;
    roof([[-hx, -hy, z1], [hx, -hy, z1], [hx, hy, H], [-hx, hy, H]]);
    faces.push({ pts: [[-hx, -hy, H], [-hx, hy, H], [-hx, -hy, z1]], kind: "wall", hue: wallHue, sat: 12, lum: 78 });
    faces.push({ pts: [[hx, -hy, H], [hx, hy, H], [hx, -hy, z1]], kind: "wall", hue: wallHue, sat: 12, lum: 78 });
    lines.push({ a: [-hx, -hy, z1], b: [hx, -hy, z1], color: "#dc2626" });
  }

  // ตรวจย้อน: รวมพื้นที่จากหน้าหลังคาที่วาดจริง
  const drawnArea = faces.filter((f) => f.kind === "roof").reduce((sum, f) => sum + polyArea(f.pts), 0);

  const rows = Math.ceil(sl / s) + 1;
  const purlinRows = rows * planes;
  const areaWaste = area * (1 + waste / 100);
  let pieces: number;
  let pieceNote: string;
  if (p0.material === "tile") {
    pieces = Math.ceil(areaWaste * TILE_PER_SQM);
    pieceNote = `พื้นที่รวมเผื่อเศษ × ${TILE_PER_SQM} แผ่น/ตร.ม.`;
  } else if (p0.type === "hip") {
    pieces = Math.ceil((area / (METAL_COVER * sl)) * (1 + waste / 100));
    pieceNote = `ประมาณ: พื้นที่ ÷ (หน้ากว้าง ${METAL_COVER} ม. × ความยาวลาด) (ทรงปั้นหยาแผ่นยาวไม่เท่ากัน)`;
  } else {
    pieces = Math.ceil(Lo / METAL_COVER) * planes;
    pieceNote = `ceil(ความยาวชายคา ÷ ${METAL_COVER}) × ${planes} ด้าน ยาวแผ่นละ ${sl.toFixed(2)} ม.`;
  }
  const caps = Math.ceil((ridge + hips) / CAP_LEN);

  return {
    faces,
    lines,
    eff: { L, W, a, o, H, s, waste },
    dims: { Lo, Wo, rise, sl },
    q: { area, areaWaste, drawnArea, ridge, hips, eave, rake, rows, purlinRows, pieces, pieceNote, caps, planes },
  };
}

function polyArea(pts: V3[]): number {
  let ax = 0;
  let ay = 0;
  let az = 0;
  const p0 = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const u = [pts[i][0] - p0[0], pts[i][1] - p0[1], pts[i][2] - p0[2]];
    const v = [pts[i + 1][0] - p0[0], pts[i + 1][1] - p0[1], pts[i + 1][2] - p0[2]];
    ax += u[1] * v[2] - u[2] * v[1];
    ay += u[2] * v[0] - u[0] * v[2];
    az += u[0] * v[1] - u[1] * v[0];
  }
  return 0.5 * Math.hypot(ax, ay, az);
}

/* ---------- ภาพ 3D (SVG, ไม่ใช้ไลบรารีเพิ่ม) ---------- */
const VW = 640;
const VH = 440;

function Roof3D({ model, yaw, pitch, showLines }: { model: ReturnType<typeof build>; yaw: number; pitch: number; showLines: boolean }) {
  const { Lo, Wo, rise } = model.dims;
  const H = model.eff.H;
  const span = Math.hypot(Lo, Wo, H + rise);
  const scale = 400 / span;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const proj = (p: V3) => {
    const x = p[0];
    const y = p[1];
    const z = p[2] - (H + rise) / 2;
    const xr = x * cy - y * sy;
    const yr = x * sy + y * cy;
    return { sx: VW / 2 + xr * scale, sy: VH / 2 - (z * cp + yr * sp) * scale, d: yr * cp - z * sp };
  };

  const ground: V3[] = [
    [-Lo / 2 - 1, -Wo / 2 - 1, 0],
    [Lo / 2 + 1, -Wo / 2 - 1, 0],
    [Lo / 2 + 1, Wo / 2 + 1, 0],
    [-Lo / 2 - 1, Wo / 2 + 1, 0],
  ];

  const light = [0.35, -0.55, 0.75];
  const shade = (f: Face) => {
    const [p, q, r] = f.pts;
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    const dot = Math.abs((n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / len);
    return `hsl(${f.hue} ${f.sat}% ${Math.round(f.lum * (0.6 + 0.4 * dot))}%)`;
  };

  const sorted = (kind: "wall" | "roof") =>
    model.faces
      .filter((f) => (kind === "roof" ? f.kind === "roof" : f.kind === "wall"))
      .map((f) => {
        const pp = f.pts.map(proj);
        return { f, pp, depth: pp.reduce((s, v) => s + v.d, 0) / pp.length };
      })
      .sort((a, b) => b.depth - a.depth);

  const toPoints = (pp: { sx: number; sy: number }[]) => pp.map((v) => `${v.sx.toFixed(1)},${v.sy.toFixed(1)}`).join(" ");
  const g = ground.map(proj);

  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} className="h-full w-full select-none" role="img" aria-label="แบบจำลองหลังคา 3 มิติ">
      <polygon points={toPoints(g)} fill="#e8eef5" stroke="#cbd5e1" />
      {[...sorted("wall"), ...sorted("roof")].map(({ f, pp }, i) => (
        <polygon key={i} points={toPoints(pp)} fill={shade(f)} stroke="rgba(0,0,0,0.35)" strokeWidth={1} strokeLinejoin="round" />
      ))}
      {showLines &&
        model.lines.map((l, i) => {
          const a = proj(l.a);
          const b = proj(l.b);
          return <line key={i} x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} stroke={l.color} strokeWidth={3} strokeLinecap="round" />;
        })}
    </svg>
  );
}

/* ---------- หน้าจอ ---------- */
const fmt = (n: number, d = 2) => n.toLocaleString("th-TH", { minimumFractionDigits: d, maximumFractionDigits: d });

function NumField({ label, unit, value, onChange, step = 0.1 }: { label: string; unit: string; value: number; onChange: (n: number) => void; step?: number }) {
  return (
    <label className="block text-sm">
      <span className="text-slate-600">{label}</span>
      <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-white px-3 focus-within:border-slate-500">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          className="w-full bg-transparent py-2 outline-none"
        />
        <span className="ml-2 text-xs text-slate-500">{unit}</span>
      </div>
    </label>
  );
}

export function RoofMockScreen() {
  const [p, setP] = useState<Params>(SAMPLE);
  const [yaw, setYaw] = useState(-0.6);
  const [pitch, setPitch] = useState(0.5);
  const [showLines, setShowLines] = useState(true);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const model = useMemo(() => build(p), [p]);
  const { q, eff, dims } = model;
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setP((o) => ({ ...o, [k]: v }));
  const areaOk = Math.abs(q.drawnArea - q.area) < 0.01;

  const rows: { name: string; value: string; unit: string; formula: string }[] = [
    { name: "พื้นที่หลังคาจริง", value: fmt(q.area), unit: "ตร.ม.", formula: p.type === "gable" ? "2 × ยาวรวมชายคา × ความยาวลาด" : p.type === "hip" ? "พื้นที่แปลนรวมชายคา ÷ cos(มุม)" : "ยาวรวมชายคา × ความยาวลาด" },
    { name: `พื้นที่เผื่อเศษ ${eff.waste}%`, value: fmt(q.areaWaste), unit: "ตร.ม.", formula: "พื้นที่จริง × (1 + เผื่อเศษ)" },
    { name: p.type === "shed" ? "แนวสันสูง" : "สันหลังคา", value: fmt(q.ridge), unit: "ม.", formula: p.type === "hip" ? "ยาวรวมชายคา − กว้างรวมชายคา" : "ความยาวรวมชายคา" },
    { name: "ตะเข้สัน", value: fmt(q.hips), unit: "ม.", formula: p.type === "hip" ? "4 × √(2 × run² + rise²)" : "ไม่มี" },
    { name: "ชายคา", value: fmt(q.eave), unit: "ม.", formula: "ความยาวขอบล่างของแผ่นลาด" },
    { name: "ปลายจั่ว / ข้างหลังคา", value: fmt(q.rake), unit: "ม.", formula: p.type === "hip" ? "ไม่มี" : "ความยาวลาด × จำนวนขอบข้าง" },
    { name: "แถวแป (ประมาณ)", value: String(q.purlinRows), unit: "แถว", formula: `ceil(ลาด ÷ ${fmt(eff.s, 2)}) + 1 ต่อด้าน × ${q.planes} ด้าน` },
    { name: p.material === "tile" ? "กระเบื้อง" : "เมทัลชีท", value: q.pieces.toLocaleString("th-TH"), unit: "แผ่น", formula: q.pieceNote },
    { name: "ครอบสัน + ตะเข้สัน", value: String(q.caps), unit: "ชิ้น", formula: `ceil((สัน + ตะเข้สัน) ÷ ${CAP_LEN} ม.)` },
  ];

  return (
    <div className="mx-auto max-w-6xl p-4 text-slate-800">
      <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <b>ตัวอย่างเพื่อทดลอง (Mock)</b> ข้อมูลอยู่ในหน้านี้เท่านั้น ไม่บันทึกลงระบบ ตัวเลขเริ่มต้นเป็นค่าสมมติ ยังไม่ได้อ่านจากแบบ &quot;คุณศิริชัย&quot;
        ค่ามาตรฐานของวัสดุ (หน้ากว้างแผ่น, แผ่นต่อ ตร.ม., ความยาวครอบสัน) เป็นค่าสมมติ รอเกณฑ์จริงจากห้องแบบ ผลลัพธ์เป็นประมาณการ ไม่ใช่ตัวเลขสั่งผลิต
      </div>

      <h1 className="mb-1 text-xl font-bold">ถอดปริมาณหลังคาจากรูปทรง + แบบจำลอง 3 มิติ</h1>
      <p className="mb-4 text-sm text-slate-600">กรอกหรือยืนยันตัวเลขจากแบบ ระบบสร้างภาพ 3 มิติให้ตรวจรูปทรง แล้วคำนวณปริมาณพร้อมสูตรที่ตรวจย้อนได้</p>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <div className="mb-1 text-sm text-slate-600">ทรงหลังคา</div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(TYPE_LABEL) as RoofType[]).map((t) => (
                <button
                  key={t}
                  onClick={() => set("type", t)}
                  className={`rounded-xl border px-2 py-2 text-sm transition-all ${p.type === t ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white hover:-translate-y-0.5"}`}
                >
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumField label="ด้านยาวของอาคาร" unit="ม." value={p.length} onChange={(n) => set("length", n)} />
            <NumField label="ด้านกว้างของอาคาร" unit="ม." value={p.width} onChange={(n) => set("width", n)} />
            <NumField label="ความลาดชัน" unit="องศา" value={p.angle} step={1} onChange={(n) => set("angle", n)} />
            <NumField label="ชายคายื่น" unit="ม." value={p.overhang} onChange={(n) => set("overhang", n)} />
            <NumField label="ความสูงผนัง" unit="ม." value={p.wallH} onChange={(n) => set("wallH", n)} />
            <NumField label="ระยะแป (ตามลาด)" unit="ม." value={p.purlin} onChange={(n) => set("purlin", n)} />
          </div>
          <div>
            <div className="mb-1 text-sm text-slate-600">วัสดุมุง</div>
            <div className="grid grid-cols-2 gap-2">
              {([["metal", "เมทัลชีท"], ["tile", "กระเบื้อง"]] as const).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => set("material", k)}
                  className={`rounded-xl border px-2 py-2 text-sm transition-all ${p.material === k ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white hover:-translate-y-0.5"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <NumField label="เผื่อเศษวัสดุ" unit="%" value={p.waste} step={1} onChange={(n) => set("waste", n)} />
          <button onClick={() => setP(SAMPLE)} className="w-full rounded-xl border border-slate-300 py-2 text-sm hover:bg-slate-50">
            คืนค่าตัวอย่างสมมติ
          </button>
          <p className="text-xs text-slate-500">
            ระบบใช้ค่าด้านยาว/ด้านกว้างอัตโนมัติ (ยาวกว่า = แนวสัน) และจำกัดช่วงค่าให้สมเหตุสมผล: ลาด 5–60°, ชายคา 0–2 ม.
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div
              className="h-[320px] cursor-grab touch-none rounded-xl bg-gradient-to-b from-sky-50 to-white active:cursor-grabbing sm:h-[420px]"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!drag.current) return;
                const dx = e.clientX - drag.current.x;
                const dy = e.clientY - drag.current.y;
                drag.current = { x: e.clientX, y: e.clientY };
                setYaw((v) => v + dx * 0.01);
                setPitch((v) => clamp(v + dy * 0.008, 0.05, 1.4));
              }}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              <Roof3D model={model} yaw={yaw} pitch={pitch} showLines={showLines} />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>ลากเพื่อหมุนดู · ขนาดรวมชายคา {fmt(dims.Lo, 1)} × {fmt(dims.Wo, 1)} ม. · สูงจากหลังคา {fmt(dims.rise)} ม. · ความยาวลาด {fmt(dims.sl)} ม.</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={showLines} onChange={(e) => setShowLines(e.target.checked)} />
                แสดงเส้นสัน (แดง) / ตะเข้สัน (ส้ม)
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">ปริมาณที่ถอดได้ ({TYPE_LABEL[p.type]})</h2>
              <span className={`rounded-full px-3 py-1 text-xs ${areaOk ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                ตรวจย้อน: พื้นที่จากภาพ 3D {fmt(q.drawnArea)} ตร.ม. {areaOk ? "ตรงกับสูตร" : "ไม่ตรงกับสูตร"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-3 font-medium">รายการ</th>
                    <th className="py-2 pr-3 text-right font-medium">ปริมาณ</th>
                    <th className="py-2 pr-3 font-medium">หน่วย</th>
                    <th className="py-2 font-medium">สูตร</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.name} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-3">{r.name}</td>
                      <td className="py-2 pr-3 text-right font-semibold tabular-nums">{r.value}</td>
                      <td className="py-2 pr-3 text-slate-500">{r.unit}</td>
                      <td className="py-2 text-xs text-slate-500">{r.formula}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              ยังไม่รวม: โครงทรัส, อะเส, Cutting List, รางน้ำ, ฉนวน, ตะปู/สกรู ซึ่งห้องแบบต้องทำในโปรแกรมเฉพาะ และไม่คิดช่องเปิด/ปล่องบนหลังคา
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
