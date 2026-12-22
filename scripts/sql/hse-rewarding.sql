-- HSE Rewarding (โปรแกรมผลประโยชน์ร้าน Housing Expert) — ทุกตารางเปิด RLS ไม่มี policy = ใช้ผ่าน service_role (API) เท่านั้น
-- 1) ยอดสินค้า DI สำหรับ KPI3 (sync จากไฟล์ DI ดิบ โดย scripts/sync-hse-product.mjs)
--    ระดับ เดือน × ร้าน × COMPANY_NAME × กลุ่มลูกค้า × บทบาทลูกค้า × เหตุผลไม่นับ
create table if not exists public.hse_product_lines (
  id bigint generated always as identity primary key,
  period text not null,
  dealer_code text not null,
  company_name text not null,
  group5 text,                 -- ROOF / ROOF C&W ACCESSORIES / CW / LANDSCAPE / SFG ; null = ไม่อยู่ใน 5 กลุ่ม
  cust_code text,
  cust_name text,
  bw_role text,
  channel text,
  exclude_reason text,         -- null = นับ ; มีค่า = เหตุผลที่ไม่นับ
  amount numeric not null default 0,
  line_count integer not null default 0,
  synced_at timestamptz not null default now()
);
create index if not exists hse_product_lines_dp on public.hse_product_lines (dealer_code, period);

-- 2) รอบโปรแกรม
create table if not exists public.hse_rounds (
  id bigint generated always as identity primary key,
  code text not null unique,                       -- เช่น H2-2026
  name text not null,
  period_from text not null,                       -- YYYY-MM
  period_to text not null,
  stage text not null default 'draft' check (stage in ('draft','review','locked','published')),
  rules jsonb not null,
  computed_at timestamptz,
  data_through date,
  locked_at timestamptz, locked_by text,
  published_at timestamptz, published_by text,
  notify_on_publish boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3) ผลรายร้าน (ค่าระบบ) + รายละเอียดที่มาของตัวเลข — เขียนทับทุกครั้งที่คำนวณใหม่ ; หลังล็อกห้ามคำนวณใหม่
create table if not exists public.hse_results (
  round_id bigint not null references public.hse_rounds(id) on delete cascade,
  dealer_code text not null,
  dealer_name text,
  region text,
  metrics jsonb not null,
  detail jsonb,
  computed_at timestamptz not null default now(),
  primary key (round_id, dealer_code)
);

-- 4) การปรับของทีม (ค่าปัจจุบัน) + ประวัติ (append only)
create table if not exists public.hse_overrides (
  round_id bigint not null references public.hse_rounds(id) on delete cascade,
  dealer_code text not null,
  k1 smallint check (k1 in (0,1,2)),
  k2 boolean,
  k3 smallint check (k3 in (0,1,2)),
  r3_amount numeric,
  status text check (status in ('pay','nopay','hold')),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (round_id, dealer_code)
);
create table if not exists public.hse_override_log (
  id bigint generated always as identity primary key,
  round_id bigint not null references public.hse_rounds(id) on delete cascade,
  dealer_code text,
  action text not null,       -- override / stage / recompute / publish / unpublish / download
  change text,
  reason text,
  by_email text,
  at timestamptz not null default now()
);
create index if not exists hse_override_log_round on public.hse_override_log (round_id, at desc);

alter table public.hse_product_lines enable row level security;
alter table public.hse_rounds enable row level security;
alter table public.hse_results enable row level security;
alter table public.hse_overrides enable row level security;
alter table public.hse_override_log enable row level security;
revoke all on public.hse_product_lines, public.hse_rounds, public.hse_results, public.hse_overrides, public.hse_override_log from public, anon, authenticated;
grant all on public.hse_product_lines, public.hse_rounds, public.hse_results, public.hse_overrides, public.hse_override_log to service_role;

insert into public.hse_rounds (code, name, period_from, period_to, rules)
values ('H2-2026', 'Housing Expert Rewarding H.2 Y2026', '2026-07', '2026-12', '{
  "model": "Housing Expert",
  "intake": { "s1": 120, "s2": 180, "r1": 6000, "r2": 12000 },
  "quality": { "std": 0.9, "top2": 0.9, "resp": 0.5, "reward": 5000 },
  "sales": { "s1": 12000000, "s2": 18000000, "p1": 0.0005, "p2": 0.001 },
  "merge": { "5100761": "5100676" }
}'::jsonb)
on conflict (code) do nothing;

-- (ธ.ค. 69) ให้ร้านค้าเห็นความคืบหน้าระหว่างรอบ (migration hse_dealer_preview)
alter table public.hse_rounds add column if not exists dealer_progress boolean not null default false;
alter table public.hse_rounds add column if not exists dealer_money boolean not null default false;