-- ข้อมูลช่วยกรอกฟอร์มขอคืนเงิน: 1 แถว = 1 order (SO) ของ Rudy ที่ออก SO แล้วหรือมีใบเสร็จ (จาก rudy_project_all.xlsx + win_contract_all.xlsx)
-- มีชื่อลูกค้า / เลขผู้เสียภาษี -> เข้าถึงผ่าน service_role เท่านั้น (RLS เปิด ไม่มี policy) ; API ค้นตามขอบเขตร้านของผู้ใช้
create table if not exists public.refund_lookup (
  so_no text primary key,
  project_no text not null,
  project_name text,
  place text,
  solution text,
  h5 text,
  job_group text,
  dealer_code text,
  cust_category text,
  cust_name text,
  tax_id text,
  doc_status text,
  receipts jsonb not null default '[]'::jsonb,
  paid_total numeric not null default 0,
  order_date date,
  synced_at timestamptz not null default now()
);
create index if not exists refund_lookup_project_idx on public.refund_lookup (project_no);
create index if not exists refund_lookup_dealer_idx on public.refund_lookup (dealer_code);
alter table public.refund_lookup enable row level security;

create table if not exists public.refund_lookup_receipts (
  receipt_no text primary key,
  so_no text not null references public.refund_lookup(so_no) on delete cascade
);
create index if not exists refund_lookup_receipts_so_idx on public.refund_lookup_receipts (so_no);
alter table public.refund_lookup_receipts enable row level security;

-- ใบเสร็จที่ใช้ขอคืนไปแล้ว (เตือนใช้ซ้ำ) : ค้นจาก refund_requests.receipt_no
create index if not exists refund_requests_receipt_idx on public.refund_requests (receipt_no);