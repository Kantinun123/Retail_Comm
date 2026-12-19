import Link from "next/link";
import { Icon } from "@/components/commission/icon";
import { cn } from "@/lib/utils";

/** สลับมุมมองของผู้ดูแลแอป: คิวงาน / ออฟฟิศ */
export function AccountsViewSwitch({ current }: { current: "queue" | "office" }) {
  const items = [{ k: "queue", label: "คิวงาน", icon: "table_rows", href: "/app/accounts/queue" }, { k: "office", label: "ออฟฟิศ", icon: "apartment", href: "/app/accounts/office" }] as const;
  return (
    <div className="flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="tablist" aria-label="มุมมอง">
      {items.map((v) => (
        <Link key={v.k} href={v.href} role="tab" aria-selected={current === v.k} className={cn("inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition", current === v.k ? "bg-slate-900 text-white" : "text-slate-500 hover:text-slate-900")}>
          <Icon name={v.icon} style={{ fontSize: 17 }} /><span className="hidden sm:inline">{v.label}</span>
        </Link>
      ))}
    </div>
  );
}