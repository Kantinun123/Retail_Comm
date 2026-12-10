// ตัดภาพตัวละครทีมคืนเงิน (พื้นขาว) ให้พื้นโปร่งใส + ตัดขอบ -> public/refund-office/<key>.png
// ใช้: node scripts/build-refund-characters.mjs [--info]
import { mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
// sharp มากับ next (ไม่ได้ประกาศใน package.json) ; ลิงก์ที่ root ของ node_modules หา @img/colour ไม่เจอ -> โหลดจาก .pnpm ตรง ๆ
const pnpmDir = readdirSync("node_modules/.pnpm").find((d) => d.startsWith("sharp@"));
const sharp = createRequire(resolve(`node_modules/.pnpm/${pnpmDir}/node_modules/sharp/package.json`))("sharp");
const SRC = "commission-app/mockdesk/refund-office/ตำแหน่ง";
const OUT = "public/refund-office";
// ผู้ใช้ให้สลับตามภาพตัวอย่าง: Finance = ผู้ชายถือเครื่องคิดเลข (ไฟล์ บัญชี.jpg), บัญชี = ผู้หญิงถือลูกคิด (ไฟล์ การเงิน.jpg)
const MAP = {
  sales: "พนักงานขาย.jpg", approver: "Area.jpg", customer: "ลูกค้า.jpg", finance: "บัญชี.jpg", accounting: "การเงิน.jpg",
  // ห้องแบบ 3 คน (ใช้ในออฟฟิศ / กระดาน BOQ)
  "designer-pla": "ห้องแบบ (ปลา).jpg", "designer-ink": "ห้องแบบ (อิงค์).jpg", "designer-bank": "ห้องแบบ (แบงค์).jpg",
};
const WHITE = 236; // สีที่สว่างกว่านี้ทุกช่อง + เชื่อมกับขอบภาพ = พื้นหลัง
const SIZE = 360; // ความสูงสูงสุดของไฟล์ผลลัพธ์
mkdirSync(OUT, { recursive: true });
for (const [key, file] of Object.entries(MAP)) {
  const img = sharp(`${SRC}/${file}`).rotate();
  const meta = await img.metadata();
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  if (process.argv.includes("--info")) {
    const px = (x, y) => [...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];
    console.log(key, meta.width, meta.height, "corners", px(2, 2), px(w - 3, 2), px(2, h - 3), px(w - 3, h - 3));
    continue;
  }
  // flood fill จากขอบภาพ เฉพาะพิกเซลที่สว่าง (ไม่ลบสีขาวที่อยู่ในตัวละคร เช่น เสื้อเชิ้ต ตาขาว)
  const bg = new Uint8Array(w * h);
  const light = (i) => data[i * 4] > WHITE && data[i * 4 + 1] > WHITE && data[i * 4 + 2] > WHITE;
  const stack = [];
  for (let x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !light(i)) continue;
    bg[i] = 1;
    const x = i % w, y = (i / w) | 0;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  // ช่องว่างขาวที่ถูกล้อม (ระหว่างขา / ระหว่างแขนกับลำตัว) : กลุ่มพิกเซลขาวจัด (>245) ที่ไม่ติดขอบภาพ
  // ลบเฉพาะกลุ่มที่ใหญ่พอและจุดศูนย์กลางอยู่ช่วงล่าง 25% ของตัวละคร (ช่วงขา ; 40% เคยกินลายเสื้อลูกค้า + บัตรพนักงาน) (ไม่แตะเสื้อเชิ้ต / ตา / บัตรพนักงานที่อยู่ช่วงบน)
  {
    let top0 = h, bot0 = 0;
    for (let i = 0; i < w * h; i++) if (!bg[i]) { const y = (i / w) | 0; if (y < top0) top0 = y; if (y > bot0) bot0 = y; }
    const pure = (i) => data[i * 4] > 245 && data[i * 4 + 1] > 245 && data[i * 4 + 2] > 245;
    const seen = new Uint8Array(w * h);
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || bg[s] || !pure(s)) continue;
      const comp = [];
      const st = [s];
      seen[s] = 1;
      while (st.length) {
        const i = st.pop();
        comp.push(i);
        const x = i % w, y = (i / w) | 0;
        for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
          if (n >= 0 && !seen[n] && !bg[n] && pure(n)) { seen[n] = 1; st.push(n); }
        }
      }
      const cy = comp.reduce((a, i) => a + ((i / w) | 0), 0) / comp.length;
      if (comp.length > 600 && cy > top0 + (bot0 - top0) * 0.75) for (const i of comp) bg[i] = 1;
    }
  }
  // ขอบนุ่ม: พิกเซลที่ติดพื้นหลังและค่อนข้างสว่าง ให้โปร่งบางส่วน
  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) { data[i * 4 + 3] = 0; continue; }
    const x = i % w, y = (i / w) | 0;
    const nearBg = (x > 0 && bg[i - 1]) || (x < w - 1 && bg[i + 1]) || (y > 0 && bg[i - w]) || (y < h - 1 && bg[i + w]);
    if (nearBg) {
      const l = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      if (l > 200) data[i * 4 + 3] = Math.round(255 * (1 - (l - 200) / 55) * 0.9);
    }
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const pad = 4;
  const left = Math.max(0, minX - pad), top = Math.max(0, minY - pad);
  const cw = Math.min(w - left, maxX - minX + 1 + pad * 2), ch = Math.min(h - top, maxY - minY + 1 + pad * 2);
  const out = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left, top, width: cw, height: ch })
    .resize({ height: Math.min(SIZE, ch), fit: "inside" })
    .png({ compressionLevel: 9, palette: true, quality: 90 })
    .toFile(`${OUT}/${key}.png`);
  console.log(key, `${meta.width}x${meta.height} -> crop ${cw}x${ch} -> ${out.width}x${out.height} ${(out.size / 1024).toFixed(0)}KB`);
}
