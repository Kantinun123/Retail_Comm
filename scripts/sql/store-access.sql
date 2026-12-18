-- สิทธิ์ดูข้อมูลร้านรายคน + ซ่อนผลประโยชน์พนักงาน (Admin เป็นผู้ตั้งเท่านั้น ; เข้าถึงผ่าน service role)
alter table public.dealers add column if not exists hide_staff_benefits boolean not null default false;
alter table public.dealers add column if not exists hide_benefits_note text;
alter table public.sale_reps add column if not exists benefits_override text check (benefits_override in ('hide','show'));
alter table public.sale_reps add column if not exists store_view_access smallint not null default 0 check (store_view_access between 0 and 2);

create table if not exists public.store_access_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  kind text not null,          -- store_hide | person_hide | person_access
  dealer_code text,
  rep_code text,
  old_value text,
  new_value text,
  note text
);
create index if not exists store_access_log_dealer_idx on public.store_access_log (dealer_code, at desc);
alter table public.store_access_log enable row level security;
revoke all on public.store_access_log from anon, authenticated;
revoke all on sequence public.store_access_log_id_seq from anon, authenticated;

-- ---- ขั้นตอนอนุมัติจากร้าน (เฟส 2) ----
-- สิทธิ์ที่ "เพิ่ม" ต้องให้ร้านอนุมัติก่อน ; ผูกกับร้านที่อนุมัติ (ย้ายร้าน = สิทธิ์ไม่ทำงาน)
alter table public.sale_reps add column if not exists store_view_dealer text;
create table if not exists public.store_access_requests (
  id bigserial primary key,
  dealer_code text not null,
  rep_code text not null,
  level smallint not null check (level in (1, 2)),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired','cancelled','revoked')),
  requested_by uuid,
  requested_by_email text,
  requested_at timestamptz not null default now(),
  requested_note text,
  expires_at timestamptz not null default (now() + interval '14 days'),
  decided_at timestamptz,
  decided_by uuid,
  approver_name text,
  approver_position text check (approver_position in ('store_mgr','store_exec')),
  decision_note text
);
create index if not exists store_access_requests_dealer_idx on public.store_access_requests (dealer_code, status, requested_at desc);
create index if not exists store_access_requests_rep_idx on public.store_access_requests (rep_code, status);
alter table public.store_access_requests enable row level security;
revoke all on public.store_access_requests from anon, authenticated;
revoke all on sequence public.store_access_requests_id_seq from anon, authenticated;
