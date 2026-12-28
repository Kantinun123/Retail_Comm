-- แจ้งทำแบบประมาณการ Model GT — เฟส 1: ตาราง + เลขที่ + bucket (26 ธ.ค. 69)
-- ทุกตาราง RLS เปิด ไม่มี policy = อ่าน/เขียนผ่าน API (service_role) เท่านั้น ; API ตรวจสิทธิ์ด้วย getAuthContext
-- บทบาทใน profiles.role: gt_se (SE ณุ ผู้ทำแบบ ทั้งประเทศ), gt_billing (วางบิล คุณเก๋) ; ร้าน GT = dealer ; จ้อ = sale_admin เดิม ; ผู้อนุมัติโค้ด = ตั้งค่าใน gt_settings
-- เพิ่มอย่างเดียว ไม่แก้ตารางเดิม (ย้อนกลับ: drop table gt_* + function gt_next_no + bucket gt-files)
create table if not exists public.gt_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.gt_counters (period text primary key, n int not null default 0);

-- โค้ดส่วนลดฟรี (ฟรีเต็ม 100%) ผูกกับร้านเดียว ; code ออกตอนอนุมัติ (สถานะ pending ยังไม่มี code)
create table if not exists public.gt_codes (
  id bigserial primary key,
  is_test boolean not null default false,
  dealer_code text not null,
  org text not null,
  reason text not null,
  uses int not null check (uses between 1 and 50),
  days int not null check (days between 1 and 365),
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'cancelled')),
  code text unique,
  expires_at timestamptz,
  system boolean not null default false,
  requested_by uuid references public.profiles(id),
  requested_by_name text,
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_by_name text,
  decided_at timestamptz,
  note text,
  constraint gt_codes_active_has_code check (status <> 'active' or (code is not null and expires_at is not null))
);
create index if not exists gt_codes_dealer_idx on public.gt_codes (dealer_code, status);

create table if not exists public.gt_requests (
  id bigserial primary key,
  req_no text not null unique,
  is_test boolean not null default false,
  status text not null default 'waiting' check (status in (
    'waiting', 'working', 'returned', 'rejected', 'sa_wait', 'sa_doing', 'closed', 'billed', 'cancelled')),
  dealer_code text not null,
  -- ผู้แจ้ง (ทีมขายร้าน) จากบัญชีที่ login
  requester_id uuid not null references public.profiles(id),
  requester_name text not null,
  requester_phone text,
  requester_email text,
  -- ลูกค้า / หน้างาน
  customer_name text not null,
  customer_phone text not null,
  cust_type text not null default 'general' check (cust_type in ('general', 'hbf')),
  hbf_name text,
  project_name text not null,
  subdistrict text not null,
  district text not null,
  province text not null,
  map_link text not null,
  sea_dist text not null,
  terrain text,
  tile_path text[] not null default '{}',
  -- บริการที่ต้องการ
  services text[] not null default '{}',
  svc_product text,
  svc_lump text,
  svc_lump_sub text,
  svc_solution text,
  solar text,
  heat text,
  fascia text,
  note text,
  -- ค่าทำแบบ / โค้ดส่วนลด / อนุมัติใบเสนอราคา (PO)
  fee numeric(12,2) not null default 2500,
  code_id bigint references public.gt_codes(id),
  approved_by text not null,
  approved_at timestamptz not null default now(),
  -- SLA : นับใหม่เมื่อร้านส่งกลับหลังถูกตีกลับ
  sla_from timestamptz not null default now(),
  -- SE ณุ
  rudy_no text,
  rudy_link text,
  se_note text,
  uploaded_at timestamptz,
  reject_reason text,
  -- Sale Admin
  dl_at timestamptz,
  dl_by_name text,
  close_date date,
  -- วางบิล
  billed_at date,
  bill_no text,
  billed_by_name text,
  -- สถานะ Rudy ที่ sync เข้ามา (ใช้ตรวจเทียบ ไม่ปิดงานอัตโนมัติ)
  rudy_found boolean,
  rudy_closed boolean,
  rudy_closed_date date,
  rudy_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gt_requests_rudy_no_fmt check (rudy_no is null or rudy_no ~ '^RD\d{6,}$')
);
create index if not exists gt_requests_status_idx on public.gt_requests (status);
create index if not exists gt_requests_dealer_idx on public.gt_requests (dealer_code, created_at desc);
create index if not exists gt_requests_rudy_idx on public.gt_requests (rudy_no);

-- ไฟล์: plan_roof / plan_floor / plan_elev / plan_detail (จากร้าน) ; quote_se (ใบเสนอราคา/ประมาณการจาก SE)
create table if not exists public.gt_files (
  id bigserial primary key,
  request_id bigint not null references public.gt_requests(id) on delete cascade,
  kind text not null check (kind in ('plan_roof', 'plan_floor', 'plan_elev', 'plan_detail', 'quote_se', 'other')),
  round int not null default 1,
  path text not null unique,
  name text not null,
  size bigint,
  mime text,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists gt_files_request_idx on public.gt_files (request_id);

create table if not exists public.gt_events (
  id bigserial primary key,
  request_id bigint not null references public.gt_requests(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  actor_name text,
  kind text not null,
  text text,
  tone text check (tone in ('ok', 'warn', 'bad')),
  data jsonb
);
create index if not exists gt_events_request_idx on public.gt_events (request_id, at);

-- ตีกลับ : by_role = se (SE ตีกลับให้ร้าน) | sa (Sale Admin ตีกลับให้ SE)
create table if not exists public.gt_returns (
  id bigserial primary key,
  request_id bigint not null references public.gt_requests(id) on delete cascade,
  by_role text not null check (by_role in ('se', 'sa')),
  by_name text,
  items text[] not null default '{}',
  note text not null,
  created_at timestamptz not null default now(),
  fixed_at timestamptz,
  fix_note text
);
create index if not exists gt_returns_request_idx on public.gt_returns (request_id, created_at);

-- ล็อกการใส่โค้ดผิด (กันเดา): นับต่อบัญชีผู้ใช้
create table if not exists public.gt_code_attempts (
  user_id uuid not null references public.profiles(id),
  at timestamptz not null default now()
);
create index if not exists gt_code_attempts_idx on public.gt_code_attempts (user_id, at desc);

alter table public.gt_settings enable row level security;
alter table public.gt_counters enable row level security;
alter table public.gt_codes enable row level security;
alter table public.gt_requests enable row level security;
alter table public.gt_files enable row level security;
alter table public.gt_events enable row level security;
alter table public.gt_returns enable row level security;
alter table public.gt_code_attempts enable row level security;

create or replace function public.gt_next_no()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  p text := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  v int;
begin
  insert into public.gt_counters (period, n) values (p, 1)
  on conflict (period) do update set n = public.gt_counters.n + 1
  returning n into v;
  return 'GT-' || p || '-' || lpad(v::text, 4, '0');
end;
$$;
revoke execute on function public.gt_next_no() from public, anon, authenticated;
grant execute on function public.gt_next_no() to service_role;

-- ผู้อนุมัติโค้ดส่วนลด = พี่หน่อง (Admin แก้ได้ภายหลัง)
insert into public.gt_settings (key, value) values
  ('code_approver_email', '"thummans@scg.com"'::jsonb),
  ('sla_days', '5'::jsonb),
  ('fee', '2500'::jsonb)
on conflict (key) do nothing;

-- ไฟล์ GT (ส่วนตัว: เปิดผ่าน signed URL จาก API เท่านั้น) — 10MB ต่อไฟล์
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gt-files', 'gt-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;
