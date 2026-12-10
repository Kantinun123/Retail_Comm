/* ภาพตัวละคร + สีประจำห้องแบบ (กระดาน / ออฟฟิศ BOQ)
   จับคู่จากชื่อเล่นในวงเล็บของชื่อ (profiles.full_name เช่น "ฐิติพร จันทนพรชัย (ปลา)") ; ไม่ตรงใคร = null (แสดงไอคอนแทน)
   ภาพสร้างด้วย scripts/build-refund-characters.mjs -> public/refund-office/designer-*.png */
const PEOPLE: { re: RegExp; img: string; color: string }[] = [
  { re: /\(ปลา\)/, img: "/refund-office/designer-pla.png", color: "#db2777" },
  { re: /\(อิ้?งค์\)/, img: "/refund-office/designer-ink.png", color: "#7c3aed" },
  { re: /\(แบงค์\)/, img: "/refund-office/designer-bank.png", color: "#0284c7" },
];
const FALLBACK = ["#0d9488", "#ea580c", "#4f46e5", "#65a30d"];
export function designerLook(name: string | null | undefined, index: number): { img: string | null; color: string } {
  const p = name ? PEOPLE.find((x) => x.re.test(name)) : undefined;
  return p ? { img: p.img, color: p.color } : { img: null, color: FALLBACK[index % FALLBACK.length] };
}
/** ชื่อสั้นสำหรับป้าย: ชื่อเล่นในวงเล็บ ถ้าไม่มีใช้คำแรกของชื่อ (ตัด "[ทดสอบ]") */
export function shortName(name: string | null | undefined): string {
  if (!name) return "-";
  const nick = name.match(/\(([^)]+)\)\s*$/)?.[1];
  if (nick) return nick;
  return name.replace(/^\[ทดสอบ\]\s*/, "").split(/\s+/).slice(0, 2).join(" ");
}
