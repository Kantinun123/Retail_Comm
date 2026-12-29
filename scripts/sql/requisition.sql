-- เบิกอุปกรณ์ + เสื้อ (เฟส 1: สต็อก + ใบเบิกทั่วไป/ส่วนกลาง)
-- ตารางทั้งหมดเปิด RLS ไม่มี policy = เข้าถึงผ่าน service role (API) เท่านั้น

create table if not exists public.rq_skus (
  id text primary key,
  grp text not null,
  name text not null,
  unit text not null default 'ชิ้น',
  gender text check (gender in ('ชาย', 'หญิง')),
  size text,
  min_stock int not null default 0,
  on_hand int not null default 0 check (on_hand >= 0),
  sort int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.rq_moves (
  id bigserial primary key,
  sku_id text not null references public.rq_skus (id),
  delta int not null,
  type text not null check (type in ('รับเข้า', 'จ่ายออก', 'ปรับยอด')),
  ref text,
  by_name text,
  is_test boolean not null default false,
  at timestamptz not null default now()
);
create index if not exists rq_moves_sku_idx on public.rq_moves (sku_id, at desc);

create table if not exists public.rq_counters (period text primary key, n int not null default 0);
create or replace function public.rq_next_no() returns text language plpgsql as $$
declare p text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM'); v int;
begin
  insert into public.rq_counters as c (period, n) values (p, 1) on conflict (period) do update set n = c.n + 1 returning c.n into v;
  return 'RQ-' || p || '-' || lpad(v::text, 4, '0');
end $$;

create table if not exists public.rq_requests (
  id bigserial primary key,
  req_no text not null unique,
  kind text not null check (kind in ('equip', 'shirt', 'support', 'buy', 'central')),
  status text not null check (status in ('pending_area', 'pending_admin', 'shipped', 'backorder', 'received', 'closed_short', 'rejected', 'unavailable', 'cancelled')),
  is_test boolean not null default false,
  requester_id uuid not null,
  requester_name text,
  dealer_code text,
  store_label text,
  purpose text not null,
  ship_method text not null default 'รับเอง' check (ship_method in ('รับเอง', 'ส่งพัสดุ')),
  central_name text,
  central_unit text,
  tracking text,
  price numeric,
  reject_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rq_requests_status_idx on public.rq_requests (status);
create index if not exists rq_requests_dealer_idx on public.rq_requests (dealer_code);
create index if not exists rq_requests_requester_idx on public.rq_requests (requester_id);

create table if not exists public.rq_lines (
  id bigserial primary key,
  request_id bigint not null references public.rq_requests (id) on delete cascade,
  sku_id text not null references public.rq_skus (id),
  qty int not null check (qty > 0),
  sent int not null default 0 check (sent >= 0),
  who_name text,
  rep_code text
);
create index if not exists rq_lines_req_idx on public.rq_lines (request_id);

create table if not exists public.rq_events (
  id bigserial primary key,
  request_id bigint not null references public.rq_requests (id) on delete cascade,
  actor_id uuid,
  actor_name text,
  kind text not null,
  text text,
  tone text check (tone in ('ok', 'warn', 'bad')),
  tracking text,
  at timestamptz not null default now()
);
create index if not exists rq_events_req_idx on public.rq_events (request_id, at);

create table if not exists public.rq_files (
  id bigserial primary key,
  request_id bigint not null references public.rq_requests (id) on delete cascade,
  event_id bigint references public.rq_events (id) on delete set null,
  kind text not null check (kind in ('ship_photo', 'slip', 'receipt')),
  path text not null,
  name text,
  size int,
  mime text,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists rq_files_req_idx on public.rq_files (request_id);

create table if not exists public.rq_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.rq_skus enable row level security;
alter table public.rq_moves enable row level security;
alter table public.rq_counters enable row level security;
alter table public.rq_requests enable row level security;
alter table public.rq_lines enable row level security;
alter table public.rq_events enable row level security;
alter table public.rq_files enable row level security;
alter table public.rq_settings enable row level security;

-- ปรับสต็อกแบบ atomic (ห้ามติดลบ) + บันทึกสต็อกการ์ด
create or replace function public.rq_apply_move(p_sku text, p_delta int, p_type text, p_ref text, p_by text, p_test boolean)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update public.rq_skus set on_hand = on_hand + p_delta, updated_at = now() where id = p_sku and on_hand + p_delta >= 0 returning on_hand into v;
  if v is null then raise exception 'stock_insufficient:%', p_sku; end if;
  insert into public.rq_moves (sku_id, delta, type, ref, by_name, is_test) values (p_sku, p_delta, p_type, p_ref, p_by, coalesce(p_test, false));
  return v;
end $$;
revoke all on function public.rq_apply_move(text, int, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.rq_apply_move(text, int, text, text, text, boolean) to service_role;
revoke all on function public.rq_next_no() from public, anon, authenticated;
grant execute on function public.rq_next_no() to service_role;

-- storage ส่วนตัวสำหรับรูปหลักฐานการส่ง / สลิป / ใบเสร็จ
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rq-files', 'rq-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

-- สินค้าเริ่มต้น (สต็อกเริ่ม 0 — Admin รับเข้า/ตั้งยอดนับจริงเองในแอป)
insert into public.rq_skus (id, grp, name, unit, gender, size, min_stock, sort) values
  ('stand', 'ป้ายและอุปกรณ์', 'ป้ายตั้งโต๊ะแบบพับ A4', 'ชิ้น', null, null, 30, 10),
  ('flash', 'ป้ายและอุปกรณ์', 'Flash Drive SanDisk 128 GB', 'ชิ้น', null, null, 10, 20),
  ('price', 'ป้ายและอุปกรณ์', 'ป้ายใส่ราคา สีใส 4x10 cm.', 'ชิ้น', null, null, 50, 30),
  ('m-S', 'เสื้อชาย', 'เสื้อ ชาย S (37-39 นิ้ว)', 'ตัว', 'ชาย', 'S', 5, 100),
  ('m-M', 'เสื้อชาย', 'เสื้อ ชาย M (39-41 นิ้ว)', 'ตัว', 'ชาย', 'M', 5, 101),
  ('m-L', 'เสื้อชาย', 'เสื้อ ชาย L (41-43 นิ้ว)', 'ตัว', 'ชาย', 'L', 5, 102),
  ('m-XL', 'เสื้อชาย', 'เสื้อ ชาย XL (43-45 นิ้ว)', 'ตัว', 'ชาย', 'XL', 5, 103),
  ('m-2XL', 'เสื้อชาย', 'เสื้อ ชาย 2XL (45-47 นิ้ว)', 'ตัว', 'ชาย', '2XL', 5, 104),
  ('m-3XL', 'เสื้อชาย', 'เสื้อ ชาย 3XL (47-49 นิ้ว)', 'ตัว', 'ชาย', '3XL', 5, 105),
  ('m-4XL', 'เสื้อชาย', 'เสื้อ ชาย 4XL (49-51 นิ้ว)', 'ตัว', 'ชาย', '4XL', 5, 106),
  ('m-5XL', 'เสื้อชาย', 'เสื้อ ชาย 5XL (51-53 นิ้ว)', 'ตัว', 'ชาย', '5XL', 5, 107),
  ('m-6XL', 'เสื้อชาย', 'เสื้อ ชาย 6XL (53-55 นิ้ว)', 'ตัว', 'ชาย', '6XL', 5, 108),
  ('w-XS', 'เสื้อหญิง', 'เสื้อ หญิง XS (35-37 นิ้ว)', 'ตัว', 'หญิง', 'XS', 5, 200),
  ('w-S', 'เสื้อหญิง', 'เสื้อ หญิง S (37-39 นิ้ว)', 'ตัว', 'หญิง', 'S', 5, 201),
  ('w-M', 'เสื้อหญิง', 'เสื้อ หญิง M (39-41 นิ้ว)', 'ตัว', 'หญิง', 'M', 5, 202),
  ('w-L', 'เสื้อหญิง', 'เสื้อ หญิง L (41-43 นิ้ว)', 'ตัว', 'หญิง', 'L', 5, 203),
  ('w-XL', 'เสื้อหญิง', 'เสื้อ หญิง XL (43-45 นิ้ว)', 'ตัว', 'หญิง', 'XL', 5, 204),
  ('w-2XL', 'เสื้อหญิง', 'เสื้อ หญิง 2XL (45-47 นิ้ว)', 'ตัว', 'หญิง', '2XL', 5, 205),
  ('w-3XL', 'เสื้อหญิง', 'เสื้อ หญิง 3XL (47-49 นิ้ว)', 'ตัว', 'หญิง', '3XL', 5, 206),
  ('w-4XL', 'เสื้อหญิง', 'เสื้อ หญิง 4XL (49-51 นิ้ว)', 'ตัว', 'หญิง', '4XL', 5, 207)
on conflict (id) do nothing;

-- เฟส 3 : ซื้อเสื้อ (ใบเสนอราคา -> ร้านโอน+แนบสลิป -> บัญชีตรวจ -> Admin ส่งของ -> บัญชีแนบใบเสร็จ)
alter table public.rq_requests drop constraint if exists rq_requests_status_check;
alter table public.rq_requests add constraint rq_requests_status_check check (status in ('pending_area','pending_admin','shipped','backorder','received','closed_short','rejected','unavailable','cancelled','buy_stock','buy_draft','buy_sent','buy_paid'));
alter table public.rq_requests add column if not exists buyer_name text, add column if not exists buyer_rep text, add column if not exists hold_until timestamptz, add column if not exists bank jsonb,
  add column if not exists tax_name text, add column if not exists tax_id text, add column if not exists tax_branch text, add column if not exists tax_addr text, add column if not exists tax_phone text,
  add column if not exists slip_note text, add column if not exists paid_at timestamptz, add column if not exists verified_at timestamptz, add column if not exists verified_by text, add column if not exists receipt_done boolean not null default false;
create table if not exists public.rq_settings_log (id bigserial primary key, key text not null, value jsonb not null, by_name text, at timestamptz not null default now());
alter table public.rq_settings_log enable row level security;
insert into public.rq_settings (key, value, updated_by) values ('shirt_price', '{"price": 399}'::jsonb, 'system') on conflict (key) do nothing;
insert into public.rq_settings (key, value, updated_by) values ('bank', '{"bank": "", "branch": "", "accNo": "", "accName": ""}'::jsonb, 'system') on conflict (key) do nothing;
-- รอบอกเสื้อหญิงตามที่ผู้ใช้ยืนยัน (29 ธ.ค. 69)
update public.rq_skus set name = 'เสื้อ หญิง 3XL (47-48 นิ้ว)' where id = 'w-3XL';
update public.rq_skus set name = 'เสื้อ หญิง 4XL (49-50 นิ้ว)' where id = 'w-4XL';
