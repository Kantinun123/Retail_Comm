-- วางแผนการผลิต (6 ธ.ค. 69): snapshot ผลคำนวณ — เขียนโดย scripts/sync-production-plan.mjs, อ่านโดย /api/production (admin)
create table if not exists public.production_plan_snapshots (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  source_file text,
  data_date date,
  stats jsonb,
  data jsonb not null,    -- ตาราง/สรุป (ชื่อร้าน ไม่มีชื่อลูกค้า)
  detail jsonb not null   -- รายใบ (มีชื่อลูกค้า)
);
create index if not exists production_plan_snapshots_created_idx on public.production_plan_snapshots (created_at desc);
alter table public.production_plan_snapshots enable row level security;
revoke all on public.production_plan_snapshots from anon, authenticated;
