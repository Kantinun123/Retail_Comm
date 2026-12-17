-- เก็บการเปิดหน้า (สรุปการใช้งานแอป เฟส 2) — สวิตช์ usage_config.enabled เริ่มต้นปิด ; เข้าถึงผ่าน service role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.usage_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  enabled_since timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.usage_config (id) values (1) on conflict do nothing;
create table if not exists public.usage_events (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  dealer_code text,
  path text not null,
  device text,
  ts timestamptz not null default now()
);
create index if not exists usage_events_ts_idx on public.usage_events (ts desc);
create index if not exists usage_events_user_ts_idx on public.usage_events (user_id, ts desc);
alter table public.usage_config enable row level security;
alter table public.usage_events enable row level security;
revoke all on public.usage_config from anon, authenticated;
revoke all on public.usage_events from anon, authenticated;
revoke all on sequence public.usage_events_id_seq from anon, authenticated;