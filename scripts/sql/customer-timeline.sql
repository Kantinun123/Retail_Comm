-- Timeline ลูกค้า: 1 แถว = 1 งาน (Rudy RD… หรือ BA Q…) พร้อมขั้นทั้งหมด (steps jsonb) — sync โดย scripts/sync-customer-timeline.mjs
-- มีชื่อลูกค้า -> RLS เปิดไม่มี policy + ถอนสิทธิ์ anon/authenticated ; อ่านผ่าน /api/customer-timeline (service role) เท่านั้น
create table if not exists public.customer_timeline_jobs (
  job_id text primary key,
  grp text not null check (grp in ('roof','smart','qchang')),
  sub text,
  dealer_code text not null,
  rep_code text,
  sales_name text,
  customer_name text,
  province text,
  district text,
  solution text,
  created_at_src timestamptz,
  created_date date not null,
  cancelled boolean not null default false,
  lost_reason text,
  opp_id text,
  rudy_project_id text,
  tracking_url text,
  folder_url text,
  steps jsonb not null default '[]'::jsonb,
  next_key text,
  next_owner text,
  last_at timestamptz,
  done_steps int not null default 0,
  total_steps int not null default 0,
  search_text text,
  synced_at timestamptz not null default now()
);
create index if not exists customer_timeline_dealer on public.customer_timeline_jobs (dealer_code, grp);
create index if not exists customer_timeline_rep on public.customer_timeline_jobs (rep_code);
create index if not exists customer_timeline_created on public.customer_timeline_jobs (created_date desc);
alter table public.customer_timeline_jobs enable row level security;
revoke all on public.customer_timeline_jobs from anon, authenticated;
grant all on public.customer_timeline_jobs to service_role;
