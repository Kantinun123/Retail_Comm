"use client";

/* LHS Commission ฝั่งร้าน (ค่าบริการร้าน SCG Home) — อ่านผ่าน /api/lhs-store-fee */

export interface StoreFeeMonth {
  period: string;
  orderValue: number;
  dealerFee: number;
  feeExVat: number;
  wht: number;
  transfer: number;
  lineCount: number;
}
export interface StoreFeeSummary {
  ok: boolean;
  totalTransfer: number;
  totalFee: number;
  totalOrder: number;
  months: StoreFeeMonth[];
  error?: string;
}
export interface StoreFeeLine {
  dealerCode: string;
  dealerName: string | null;
  orderNumber: string | null;
  documentNumber: string | null;
  customerName: string | null;
  projectName: string | null;
  subSolutionName: string | null;
  soCreatedDate: string | null;
  orderValue: number;
  dealerFee: number;
  feeExVat: number;
  wht: number;
  transfer: number;
}

const n = (v: unknown) => Number(v ?? 0);

export async function fetchStoreFeeSummary(dealerCode: string | null): Promise<StoreFeeSummary> {
  const q = dealerCode ? `?dealerCode=${encodeURIComponent(dealerCode)}` : "";
  const res = await fetch(`/api/lhs-store-fee${q}`, { method: "GET", cache: "no-store" });
  const raw = (await res.json()) as {
    ok?: boolean;
    total_transfer?: number | string;
    total_fee?: number | string;
    total_order?: number | string;
    months?: Record<string, unknown>[];
    error?: string;
  };
  return {
    ok: !!raw.ok,
    totalTransfer: n(raw.total_transfer),
    totalFee: n(raw.total_fee),
    totalOrder: n(raw.total_order),
    months: Array.isArray(raw.months)
      ? raw.months.map((m) => ({
          period: String(m.period),
          orderValue: n(m.order_value),
          dealerFee: n(m.dealer_fee),
          feeExVat: n(m.fee_ex_vat),
          wht: n(m.wht),
          transfer: n(m.transfer),
          lineCount: n(m.line_count),
        }))
      : [],
    error: raw.error,
  };
}

export async function fetchStoreFeeLines(dealerCode: string | null, period: string): Promise<StoreFeeLine[]> {
  const p = new URLSearchParams({ period });
  if (dealerCode) p.set("dealerCode", dealerCode);
  const res = await fetch(`/api/lhs-store-fee?${p.toString()}`, { method: "GET", cache: "no-store" });
  const raw = (await res.json()) as { ok?: boolean; lines?: Record<string, unknown>[] };
  if (!raw.ok || !Array.isArray(raw.lines)) return [];
  return raw.lines.map((r) => ({
    dealerCode: String(r.dealer_code ?? ""),
    dealerName: (r.dealer_name as string | null) ?? null,
    orderNumber: (r.order_number as string | null) ?? null,
    documentNumber: (r.document_number as string | null) ?? null,
    customerName: (r.customer_name as string | null) ?? null,
    projectName: (r.project_name as string | null) ?? null,
    subSolutionName: (r.sub_solution_name as string | null) ?? null,
    soCreatedDate: (r.so_created_date as string | null) ?? null,
    orderValue: n(r.order_value),
    dealerFee: n(r.dealer_fee),
    feeExVat: n(r.dealer_fee_ex_vat),
    wht: n(r.dealer_wht),
    transfer: n(r.dealer_transfer),
  }));
}
