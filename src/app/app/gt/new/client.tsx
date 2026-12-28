"use client";
import { useSearchParams } from "next/navigation";
import { GtFormScreen } from "@/components/commission/gt/gt-form-screen";

export function GtNewClient() {
  const sp = useSearchParams();
  const n = Number(sp.get("edit"));
  return <GtFormScreen editId={Number.isInteger(n) && n > 0 ? n : undefined} />;
}
