-- ขอลิงก์ชำระเงิน Sfinpay (Roof Installation ลูกค้าชำระตรง SCG) — 24 ธ.ค. 69
-- SE (ร้านตัวแทน) ขอ -> Sale Admin (role sale_admin) กดรับงานคนแรก -> ออกลิงก์ใน Sfinpay Quick Pay -> วางลิงก์ -> SE ส่งลูกค้า
-- -> ชำระสำเร็จ (แนบหลักฐาน) / ขอลิงก์ใหม่ (วนกลับ Sale Admin คนเดิม) / งวดถัดไป
-- ทุกตาราง RLS เปิด ไม่มี policy = อ่าน/เขียนผ่าน API (service_role) เท่านั้น
create table if not exists public.paylink_counters (period text primary key, n int not null default 0);
create table if not exists public.paylink_requests (
  id bigserial primary key,
  req_no text not null unique,
  is_test boolean not null default false,
  status text not null default 'waiting' check (status in ('waiting', 'working', 'link_sent', 'next', 'closed', 'cancelled')),
  requester_id uuid not null references public.profiles(id),
  rep_code text,
  dealer_code text,
  requester_name text,
  requester_phone text,
  requester_email text,
  project_no text not null,
  so_no text not null,
  sale_type text not null check (sale_type in ('deposit', 'install')),
  solution text not null,
  cust_name text not null,
  cust_phone text not null,
  cust_type text not null default 'person' check (cust_type in ('person', 'company')),
  tax_id text,
  due_date date not null,
  method text not null check (method in ('qr', 'card')),
  wht boolean not null default false,
  total numeric(14,2) not null check (total > 0),
  pcts int[] not null,
  cur_inst int not null default 0,
  admin_id uuid references public.profiles(id),
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint paylink_wht_company check (not wht or (cust_type = 'company' and tax_id ~ '^\d{13}$'))
);
create index if not exists paylink_requests_status_idx on public.paylink_requests (status);
create index if not exists paylink_requests_requester_idx on public.paylink_requests (requester_id);
create index if not exists paylink_requests_admin_idx on public.paylink_requests (admin_id);
create index if not exists paylink_requests_dealer_idx on public.paylink_requests (dealer_code);
create index if not exists paylink_requests_so_idx on public.paylink_requests (so_no);
-- 1 แถว = 1 ครั้งที่ขอลิงก์ (ครั้งแรก / ขอใหม่ / งวดถัดไป) ; ref_id = Reference ID ใน Sfinpay (ห้ามซ้ำ: SO, SO_1, SO_2 ...)
create table if not exists public.paylink_links (
  id bigserial primary key,
  request_id bigint not null references public.paylink_requests(id) on delete cascade,
  round_no int not null,
  inst int not null,
  kind text not null check (kind in ('first', 'relink', 'next')),
  reason text,
  msg text,
  ref_id text not null unique,
  amount numeric(14,2) not null,
  asked_at timestamptz not null default now(),
  link text,
  sent_at timestamptz,
  sent_by uuid references public.profiles(id),
  expires_at timestamptz,
  paid_at timestamptz,
  proof_path text,
  proof_name text,
  unique (request_id, round_no)
);
create index if not exists paylink_links_request_idx on public.paylink_links (request_id);
create table if not exists public.paylink_events (
  id bigserial primary key,
  request_id bigint not null references public.paylink_requests(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  actor_name text,
  kind text not null,
  text text,
  tone text
);
create index if not exists paylink_events_request_idx on public.paylink_events (request_id, at);
alter table public.paylink_counters enable row level security;
alter table public.paylink_requests enable row level security;
alter table public.paylink_links enable row level security;
alter table public.paylink_events enable row level security;
revoke all on public.paylink_counters, public.paylink_requests, public.paylink_links, public.paylink_events from anon, authenticated;

create or replace function public.paylink_next_no()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  p text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  v int;
begin
  insert into public.paylink_counters (period, n) values (p, 1)
  on conflict (period) do update set n = public.paylink_counters.n + 1
  returning n into v;
  return 'PL-' || p || '-' || lpad(v::text, 4, '0');
end;
$$;
revoke execute on function public.paylink_next_no() from public, anon, authenticated;
grant execute on function public.paylink_next_no() to service_role;

-- หลักฐานการชำระ (ส่วนตัว: เปิดผ่าน signed URL จาก API เท่านั้น)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('paylink-files', 'paylink-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

-- ข้อมูลค้น SO (sync-refund-lookup) : ประเภทงานจาก Rudy sale_type + ยอดรวม VAT + จำนวนงวดตามแผน
alter table public.refund_lookup add column if not exists sale_type text;
alter table public.refund_lookup add column if not exists plan_amount numeric(14,2);
alter table public.refund_lookup add column if not exists plan_installment int;
