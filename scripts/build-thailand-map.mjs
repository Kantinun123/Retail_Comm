// สร้างแผนที่จังหวัดของไทยแบบย่อ (ใช้วาด SVG ในหน้า /app/map + ตรวจว่าหมุดร้านอยู่จังหวัดไหน)
// ต้นทาง: geoBoundaries THA ADM1 (simplified) — ข้อมูลจาก © OpenStreetMap contributors (ODbL)
//   https://www.geoboundaries.org/api/current/gbOpen/THA/ADM1/  -> simplifiedGeometryGeoJSON
// ใช้: node scripts/build-thailand-map.mjs [--file commission-app/geo/tha-adm1-simplified.geojson]
// ผล: src/lib/geo/thailand-map.json (พิกัดที่ฉายแล้ว หน่วยเดียวกับ viewBox)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const fIdx = process.argv.indexOf("--file");
const FILE = fIdx > -1 ? process.argv[fIdx + 1] : "commission-app/geo/tha-adm1-simplified.geojson";
const OUT = "src/lib/geo/thailand-map.json";

// ISO 3166-2:TH -> ชื่อจังหวัดภาษาไทย (ตรงกับที่ใช้ใน dealers.province / ที่อยู่ SAP)
const TH = {
  "TH-10": "กรุงเทพมหานคร", "TH-11": "สมุทรปราการ", "TH-12": "นนทบุรี", "TH-13": "ปทุมธานี", "TH-14": "พระนครศรีอยุธยา",
  "TH-15": "อ่างทอง", "TH-16": "ลพบุรี", "TH-17": "สิงห์บุรี", "TH-18": "ชัยนาท", "TH-19": "สระบุรี",
  "TH-20": "ชลบุรี", "TH-21": "ระยอง", "TH-22": "จันทบุรี", "TH-23": "ตราด", "TH-24": "ฉะเชิงเทรา",
  "TH-25": "ปราจีนบุรี", "TH-26": "นครนายก", "TH-27": "สระแก้ว", "TH-30": "นครราชสีมา", "TH-31": "บุรีรัมย์",
  "TH-32": "สุรินทร์", "TH-33": "ศรีสะเกษ", "TH-34": "อุบลราชธานี", "TH-35": "ยโสธร", "TH-36": "ชัยภูมิ",
  "TH-37": "อำนาจเจริญ", "TH-38": "บึงกาฬ", "TH-39": "หนองบัวลำภู", "TH-40": "ขอนแก่น", "TH-41": "อุดรธานี",
  "TH-42": "เลย", "TH-43": "หนองคาย", "TH-44": "มหาสารคาม", "TH-45": "ร้อยเอ็ด", "TH-46": "กาฬสินธุ์",
  "TH-47": "สกลนคร", "TH-48": "นครพนม", "TH-49": "มุกดาหาร", "TH-50": "เชียงใหม่", "TH-51": "ลำพูน",
  "TH-52": "ลำปาง", "TH-53": "อุตรดิตถ์", "TH-54": "แพร่", "TH-55": "น่าน", "TH-56": "พะเยา",
  "TH-57": "เชียงราย", "TH-58": "แม่ฮ่องสอน", "TH-60": "นครสวรรค์", "TH-61": "อุทัยธานี", "TH-62": "กำแพงเพชร",
  "TH-63": "ตาก", "TH-64": "สุโขทัย", "TH-65": "พิษณุโลก", "TH-66": "พิจิตร", "TH-67": "เพชรบูรณ์",
  "TH-70": "ราชบุรี", "TH-71": "กาญจนบุรี", "TH-72": "สุพรรณบุรี", "TH-73": "นครปฐม", "TH-74": "สมุทรสาคร",
  "TH-75": "สมุทรสงคราม", "TH-76": "เพชรบุรี", "TH-77": "ประจวบคีรีขันธ์", "TH-80": "นครศรีธรรมราช", "TH-81": "กระบี่",
  "TH-82": "พังงา", "TH-83": "ภูเก็ต", "TH-84": "สุราษฎร์ธานี", "TH-85": "ระนอง", "TH-86": "ชุมพร",
  "TH-90": "สงขลา", "TH-91": "สตูล", "TH-92": "ตรัง", "TH-93": "พัทลุง", "TH-94": "ปัตตานี",
  "TH-95": "ยะลา", "TH-96": "นราธิวาส",
};

// การฉายแบบ equirectangular ปรับด้วย cos(13°) — ตรงพอสำหรับประเทศเดียว และกลับค่าได้ง่าย
const LON0 = 97.3, LAT1 = 20.5, S = 40, K = Math.cos((13 * Math.PI) / 180);
const W = Math.ceil((105.7 - LON0) * K * S), H = Math.ceil((LAT1 - 5.6) * S);
const px = (lon) => (lon - LON0) * K * S;
const py = (lat) => (LAT1 - lat) * S;

function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1e-9;
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const area = (r) => { let s = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; s += x1 * y2 - x2 * y1; } return Math.abs(s / 2); };

const g = JSON.parse(readFileSync(FILE, "utf8"));
const provinces = [];
let vtx = 0;
for (const f of g.features) {
  const iso = f.properties.shapeISO;
  const th = TH[iso];
  if (!th) throw new Error(`ไม่รู้จักรหัส ${iso} (${f.properties.shapeName})`);
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const rings = [];
  for (const poly of polys) {
    const outer = poly[0].map(([lon, lat]) => [px(lon), py(lat)]);
    if (area(outer) < 0.8) continue; // เกาะเล็กมาก
    // วงปิด (จุดแรก = จุดสุดท้าย) -> แบ่งครึ่งก่อนลดจุด ไม่งั้น Douglas-Peucker ทิ้งทั้งวง
    const open = outer.slice(0, -1), mid = Math.floor(open.length / 2);
    const s = [...simplify(open.slice(0, mid + 1), 0.25).slice(0, -1), ...simplify([...open.slice(mid), open[0]], 0.25).slice(0, -1)];
    if (s.length < 4) continue;
    vtx += s.length;
    rings.push(s.flatMap(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
  }
  provinces.push({ iso, th, en: f.properties.shapeName.replace(/ Province$/, ""), rings });
}
provinces.sort((a, b) => a.iso.localeCompare(b.iso));
if (provinces.length !== 77) throw new Error(`จำนวนจังหวัด ${provinces.length} (ควรเป็น 77)`);
mkdirSync("src/lib/geo", { recursive: true });
const out = { w: W, h: H, lon0: LON0, lat1: LAT1, s: S, k: K, attribution: "© OpenStreetMap contributors (geoBoundaries)", provinces };
writeFileSync(OUT, JSON.stringify(out));
console.log(`${OUT}: ${provinces.length} จังหวัด, ${vtx} จุด, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB, viewBox 0 0 ${W} ${H}`);
for (const p of provinces) console.log(p.iso, p.th, "=", p.en);
