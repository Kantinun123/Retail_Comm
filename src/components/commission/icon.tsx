import { cn } from "@/lib/utils";
import { AssistantAvatar } from "./assistant-avatar";

interface IconProps {
  name: string;
  className?: string;
  fill?: boolean;
  style?: React.CSSProperties;
}

/** Material Symbols Outlined glyph. `fill` toggles the filled variant. */
export function Icon({ name, className, fill, style }: IconProps) {
  // "@assistant" = หน้าแมวน้องเลขา (ใช้ในเมนู) ; fill = เมนูที่เลือกอยู่ -> กรอบสีแดง
  if (name === "@assistant") {
    const size = typeof style?.fontSize === "number" ? style.fontSize : className?.includes("text-2xl") ? 26 : 22;
    return (
      <AssistantAvatar size={size} className={cn("border-[1.5px]", fill ? "border-[#d32029]" : "border-slate-200", className)} />
    );
  }
  return (
    <span
      className={cn("material-symbols-outlined", fill && "fill", className)}
      style={style}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}
