/* วาดโปสเตอร์ PNG ธีมเดียวกับสไลด์ (พื้นน้ำเงินเข้ม + น้องเลขา) ด้วย Canvas 2D (ใช้ฟอนต์ Prompt ของแอปได้)
   แถบงานวางตามวันที่จริง (ทศนิยมของเดือน) ; ตัดบรรทัดภาษาไทยที่ขอบคำด้วย Intl.Segmenter */
import { KIND, STATUS, STREAMS, monthPos, thMonth, todayIso, type Item, type StreamKey } from "@/lib/roadmap/data";

const W = 1600;
const BG = "#071a33", PANEL = "#0c2747", TEXT = "#e2f1ff", MUTED = "#8fb3d9", CYAN = "#5eead4";

async function setup(h: number) {
  const fam = getComputedStyle(document.body).fontFamily;
  await Promise.all([document.fonts.load(`700 30px ${fam}`), document.fonts.load(`400 16px ${fam}`)]).catch(() => null);
  const c = document.createElement("canvas");
  c.width = W * 2; c.height = h * 2;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  const font = (w: number, px: number) => (g.font = `${w} ${px}px ${fam}`);
  g.fillStyle = BG; g.fillRect(0, 0, W, h);
  g.strokeStyle = "rgba(94,234,212,0.06)"; g.lineWidth = 1;
  for (let x = 0; x < W; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  return { c, g, font };
}
function loadImg(src: string) {
  return new Promise<HTMLImageElement | null>((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
}
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function fit(g: CanvasRenderingContext2D, s: string, max: number) {
  if (g.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && g.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}
/** แบ่ง 2 บรรทัดที่ขอบคำ ; บรรทัดที่ 2 ย่อด้วย … */
function wrap2(g: CanvasRenderingContext2D, s: string, max: number): [string, string] {
  if (g.measureText(s).width <= max) return [s, ""];
  const words = [...new Intl.Segmenter("th", { granularity: "word" }).segment(s)].map((x) => x.segment);
  let a = "", k = 0;
  for (; k < words.length && g.measureText(a + words[k]).width <= max; k++) a += words[k];
  if (!a) return [fit(g, s, max), ""];
  return [a, fit(g, words.slice(k).join("").trimStart(), max)];
}
async function header(g: CanvasRenderingContext2D, font: (w: number, px: number) => void, title: string, sub: string) {
  const cat = await loadImg("/assistant/cat-full.png");
  if (cat) g.drawImage(cat, 40, 22, 110, 110 * (cat.height / cat.width));
  font(700, 40); g.fillStyle = CYAN; g.fillText("RETAIL", 170, 72);
  const w = g.measureText("RETAIL ").width;
  g.fillStyle = "#ffffff"; g.fillText("COMM", 170 + w, 72);
  font(700, 26); g.fillStyle = TEXT; g.fillText(title, 170, 112);
  font(400, 16); g.fillStyle = MUTED; g.fillText(sub, 170, 140);
  g.fillStyle = CYAN; g.fillRect(40, 168, W - 80, 3);
}
function download(c: HTMLCanvasElement, name: string) {
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png"); a.download = name; a.click();
}

/** Timeline แบบ Gantt ตามสายงาน ; ช่วง = เดือนแรก (y0,m0) ถึงเดือนสุดท้าย (y1,m1) */
export async function posterTimeline(items: Item[], from: { y: number; m: number }, to: { y: number; m: number }, label: string) {
  const y0 = from.y;
  const p0 = (from.y - y0) * 12 + from.m - 1, p1 = (to.y - y0) * 12 + to.m; // [p0, p1)
  const months = p1 - p0;
  const list = items.filter((i) => i.status !== "paused" && monthPos(i.end, y0, true) > p0 && monthPos(i.start, y0) < p1);
  const RH = 66, LW = 250, TOP = 200, gx = LW + 60, gw = W - gx - 40, cw = gw / months, MINW = 110;
  // ตำแหน่งบนรูป (งานสั้นขยายเป็น MINW) แล้วจัดแถวตามตำแหน่งนี้ ไม่ให้ทับกัน
  const geo = new Map<string, { x: number; w: number }>();
  for (const i of list) {
    const a = Math.max(monthPos(i.start, y0), p0) - p0, b = Math.min(monthPos(i.end, y0, true), p1) - p0;
    let x = gx + a * cw, w = Math.max(MINW, (b - a) * cw);
    if (x + w > gx + gw) x = Math.max(gx, gx + gw - w);
    geo.set(i.id, { x, w });
  }
  const lanes = ([1, 2, 3, 4, 5] as StreamKey[]).map((s) => {
    const rows: { items: Item[]; end: number }[] = [];
    for (const i of list.filter((x) => x.stream === s).sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end))) {
      const gi = geo.get(i.id)!;
      const row = rows.find((r) => r.end <= gi.x);
      if (row) { row.items.push(i); row.end = gi.x + gi.w + 4; } else rows.push({ items: [i], end: gi.x + gi.w + 4 });
    }
    return { s, rows: rows.map((r) => r.items) };
  });
  const h = TOP + 44 + lanes.reduce((t, l) => t + Math.max(1, l.rows.length) * RH + 18, 0) + 90;
  const { c, g, font } = await setup(h);
  const today = todayIso();
  await header(g, font, `Project Timeline · ${label}`, `${list.length} งาน · 5 สายงาน · อัปเดต ${new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })}`);
  font(700, months > 15 ? 12 : 15);
  for (let k = 0; k < months; k++) {
    const x = gx + k * cw, abs = p0 + k, y = y0 + Math.floor(abs / 12), m = (abs % 12) + 1;
    g.fillStyle = k % 2 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.06)";
    g.fillRect(x, TOP + 30, cw, h - TOP - 110);
    g.fillStyle = m === 1 && k > 0 ? CYAN : TEXT; g.textAlign = "center"; g.fillText(thMonth(y, m), x + cw / 2, TOP + 20);
  }
  g.textAlign = "left";
  // เส้นวันนี้
  const tp = monthPos(today, y0);
  if (tp >= p0 && tp < p1) { const tx = gx + (tp - p0) * cw; g.strokeStyle = CYAN; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(tx, TOP + 30); g.lineTo(tx, h - 80); g.stroke(); g.setLineDash([]); }
  let y = TOP + 44;
  for (const { s, rows } of lanes) {
    const st = STREAMS[s];
    const lh = Math.max(1, rows.length) * RH;
    rr(g, 40, y, LW, lh, 12); g.fillStyle = PANEL; g.fill();
    g.fillStyle = st.color; g.fillRect(40, y, 6, lh);
    font(700, 16); g.fillStyle = st.color; g.fillText(`${s}. ${st.owner}`, 58, y + 26);
    font(400, 13); g.fillStyle = MUTED; g.fillText(fit(g, st.short, LW - 30), 58, y + 46);
    rows.forEach((row, ri) => {
      for (const i of row) {
        const gi = geo.get(i.id)!;
        const x = gi.x + 2, w = gi.w - 4, yy = y + ri * RH + 6;
        rr(g, x, yy, w, RH - 12, 10);
        g.fillStyle = i.status === "live" ? st.color : `${st.color}33`; g.fill();
        g.strokeStyle = st.color; g.lineWidth = 1.5; g.stroke();
        if (w < 40) continue;
        g.fillStyle = i.status === "live" ? BG : TEXT;
        font(700, 11); g.fillText(fit(g, KIND[i.kind].label, w - 16), x + 8, yy + 15);
        font(600, 13);
        const [l1, l2] = wrap2(g, i.title, w - 16);
        g.fillText(l1, x + 8, yy + 32);
        if (l2) g.fillText(l2, x + 8, yy + 48);
      }
    });
    y += lh + 18;
  }
  font(400, 13);
  let lx = 40;
  for (const s of STATUS.filter((x) => x.key !== "paused")) {
    g.fillStyle = s.color; rr(g, lx, h - 52, 14, 14, 4); g.fill();
    g.fillStyle = MUTED; g.fillText(s.label, lx + 20, h - 40); lx += g.measureText(s.label).width + 50;
  }
  g.fillStyle = MUTED; g.textAlign = "right"; g.fillText("แถบทึบ = ขึ้นจริงแล้ว · แถบโปร่ง = วางแผน / กำลังทำ · เส้นประ = วันนี้", W - 40, h - 40); g.textAlign = "left";
  download(c, `RetailComm_Timeline_${label.replace(/\s+/g, "")}.png`);
}

/** อัปเดตประจำเดือน : ขึ้นจริง / กำลังทำ / เลื่อน / ไอเดียใหม่ */
export async function posterUpdate(label: string, file: string, groups: { title: string; color: string; lines: { text: string; stream?: StreamKey }[] }[]) {
  const colW = (W - 80 - 3 * 24) / 4;
  const maxLines = Math.max(1, ...groups.map((x) => x.lines.length));
  const h = 200 + 60 + Math.min(maxLines, 12) * 58 + 110;
  const { c, g, font } = await setup(h);
  await header(g, font, `อัปเดตประจำเดือน ${label}`, "สรุปความคืบหน้าแอป Retail Comm ให้ทีมงาน");
  groups.forEach((grp, k) => {
    const x = 40 + k * (colW + 24), y0 = 200;
    rr(g, x, y0, colW, h - y0 - 60, 16); g.fillStyle = PANEL; g.fill();
    g.fillStyle = grp.color; g.fillRect(x, y0, colW, 5);
    font(700, 20); g.fillStyle = grp.color; g.fillText(`${grp.title} (${grp.lines.length})`, x + 18, y0 + 40);
    grp.lines.slice(0, 12).forEach((l, i) => {
      const yy = y0 + 70 + i * 58;
      if (l.stream) { g.fillStyle = STREAMS[l.stream].color; rr(g, x + 18, yy, 8, 40, 3); g.fill(); }
      font(500, 14); g.fillStyle = TEXT;
      const [l1, l2] = wrap2(g, l.text, colW - 50);
      g.fillText(l1, x + 34, yy + 16);
      g.fillStyle = MUTED; g.fillText(l2, x + 34, yy + 36);
    });
    if (!grp.lines.length) { font(400, 14); g.fillStyle = MUTED; g.fillText("–", x + 18, y0 + 80); }
    if (grp.lines.length > 12) { font(400, 13); g.fillStyle = MUTED; g.fillText(`และอีก ${grp.lines.length - 12} รายการ`, x + 18, h - 80); }
  });
  download(c, `RetailComm_Update_${file}.png`);
}
