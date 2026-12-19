import { platformOf } from "@/lib/commission/store-link-platforms";
/** ป้ายสีของแพลตฟอร์ม (ตัวอักษรย่อแทนโลโก้จริงของแบรนด์) */
export function PlatformBadge({ k, size = 34, ring = false }: { k: string; size?: number; ring?: boolean }) {
  const p = platformOf(k);
  const light = ["#f5c518", "#25f4ee"].includes(p.color);
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl font-black"
      style={{ width: size, height: size, background: p.color, color: light ? "#111827" : "#fff", fontSize: p.short.length > 2 ? size * 0.28 : size * 0.4, boxShadow: ring ? "0 0 0 2px rgba(255,255,255,.85)" : undefined }}
    >
      {p.short}
    </span>
  );
}