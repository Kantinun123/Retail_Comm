import { cn } from "@/lib/utils";

/** หน้าแมวน้องเลขา (ครอปจากภาพมาสคอต) — วงกลมพื้นชมพูอ่อน ; shape="tile" = สี่เหลี่ยมมุมมนสำหรับหัวหน้า */
export function AssistantAvatar({ size = 36, shape = "circle", className }: { size?: number; shape?: "circle" | "tile"; className?: string }) {
  return (
    <span
      className={cn("inline-block shrink-0 overflow-hidden bg-rose-50 align-middle", shape === "tile" ? "rounded-2xl border border-rose-200" : "rounded-full", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assistant/cat-head.png" alt="" width={size} height={size} className="h-full w-full object-cover" loading="lazy" />
    </span>
  );
}
