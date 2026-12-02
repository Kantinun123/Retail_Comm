-- ดูในฐานะผู้ใช้ (Admin view-as, อ่านอย่างเดียว): บันทึกว่า admin คนไหนดูในฐานะใคร เมื่อไร
-- RLS เปิด ไม่มี policy = เข้าถึงผ่าน service_role (API) เท่านั้น
create table if not exists public.admin_view_as_log (
  id bigint generated always as identity primary key,
  admin_id uuid not null references auth.users(id) on delete cascade,
  admin_email text,
  target_id uuid not null references auth.users(id) on delete cascade,
  target_email text,
  target_role text,
  target_name text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text,
  user_agent text
);
create index if not exists admin_view_as_log_admin_idx on public.admin_view_as_log (admin_id, started_at desc);
alter table public.admin_view_as_log enable row level security;
revoke all on public.admin_view_as_log from anon, authenticated;
