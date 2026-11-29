-- ติดตาม Lead Online (CRM crm_trn_lead + account + category + opportunity) -> lead_tracking_lines
-- sync โดย scripts/sync-lead-tracking.mjs (job "lead-tracking" ใน sync-runner กลุ่ม sharepoint)
-- มีข้อมูลลูกค้า (ชื่อ/เบอร์/Line) -> RLS เปิดไม่มี policy + ถอนสิทธิ์ anon/authenticated ; อ่านผ่าน /api/lead-tracking (service role) เท่านั้น
create table if not exists public.lead_tracking_lines (
  lead_id text primary key,
  created_at_crm timestamptz not null,
  created_date date not null,
  period text not null,
  updated_at_crm timestamptz,
  updated_date date,
  status text not null,            -- New / Follow-up / Qualified / Disqualified / Cancelled
  status_raw text,
  reason text,
  topic text,
  lead_type text,
  origin text,
  sub_origin text,
  campaign text,
  business_unit text,
  group_owner text,
  dealer_code text,                -- เฉพาะร้าน HE / SCG Home ในแอป ; null = ขายตรง/ทีมอื่น
  lead_owner text,
  updater text,
  rep_code text,
  category text,
  solution text,
  account_id text,
  customer_name text,
  phone text,
  phone2 text,
  line_id text,
  province text,
  district text,
  opp_id text,
  opp_stage text,
  opp_count int not null default 0,
  rudy_ids text[],
  synced_at timestamptz not null default now()
);
create index if not exists lead_tracking_lines_dealer_period on public.lead_tracking_lines (dealer_code, period);
create index if not exists lead_tracking_lines_rep_period on public.lead_tracking_lines (rep_code, period);
create index if not exists lead_tracking_lines_period on public.lead_tracking_lines (period);
alter table public.lead_tracking_lines enable row level security;
revoke all on public.lead_tracking_lines from anon, authenticated;
grant all on public.lead_tracking_lines to service_role;
